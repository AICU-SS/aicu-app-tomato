// core/handoff.js — 双灯（多呈现端）无缝接续：会话不搬，只"再挂一盏"
//
// 定位：落实 `doc/🟠-decision/05-双灯无缝接续.md`。
//   场景：工作室一盏、书房一盏，人走过去。灯不动、状态不中断、进度不许对不上。
//
// 三个概念必须分开（混在一起就必然出两套账）：
//   session（会话）：专注这件事本身，由 sessionId + seq 单调事件流定义，唯一权威。
//   intent （意图）：一条"从现在起按这条曲线跑 remainingMs"的指令，幂等、可重投。
//   presentation（呈现）：哪盏灯在亮。**可以有多盏**，每盏只是同一条 intent 的求值器。
//
// 核心判断：不做"迁移（migration）"，做"复制呈现（fan-out）"。
//   迁移 = 状态从 A 搬到 B、A 停 → 有中断窗口、有丢状态风险；
//   复制  = A 不停、B 加入、两盏对同一条 intent 求值 → 零中断，代价是可能"两处同时提醒"。
//   用户要的是"人走灯不灭"，只有后者满足。
//
// 三条纪律：
//   1. 一个 session 同时只有一个 epoch 持有写权（fencing）；多个呈现端只读同一份断言。
//   2. 幂等键 = sessionId|epoch|seq；重复投递 N 次只执行一次（灯不会因为重发而抖）。
//   3. 时间用"剩余时长"重锚，不用"起始时刻 + 对时"。谁先收到谁先跑，差的是传输时延（ms），
//      不是时钟漂移（秒）；每次重锚把误差清零，所以误差**不累积**。
//
// 铁律：零 wx.* / 零浏览器 / 零网络 / 零定时器；时钟全部注入，测试传虚拟时钟。

'use strict';

const V = 1;

// 接受一条 intent 之后会发生什么（每种都必须可观测，不许静默）
const ACTION = Object.freeze({
  RUN: 'run',                 // 正常执行
  IGNORE_DUP: 'ignore-dup',    // 幂等：这条我执行过
  TAKE_OVER: 'take-over',      // epoch 更高：换人持有（旧的自动失权）
  REJECT_STALE: 'reject-stale',// epoch 更低：老权威的迟到指令，拒
  REJECT_SESSION: 'reject-session', // 串台：不是同一个会话
  REJECT_BAD: 'reject-bad',    // 形状非法
  LATE: 'late'                 // 已过 TTL：不执行，但必须记一条（否则"没执行"和"没收到"长一样）
});

const REASON = Object.freeze({
  DUP: 'duplicate',
  STALE_EPOCH: 'stale-epoch',
  SESSION_MISMATCH: 'session-mismatch',
  BAD_SHAPE: 'bad-shape',
  EXPIRED: 'expired',
  NOT_OWNER: 'not-owner',
  SEQ_GAP: 'seq-gap'
});

// 剩余时长边界：短于 1 秒没意义，长于 4 小时一定是笔误
const REMAIN = { min: 1000, max: 4 * 60 * 60 * 1000 };
// TTL 必须比剩余时长厚一点，否则正常番茄会被误判超时（apps/README §10）
const TTL_BUFFER = { min: 60 * 1000, ratio: 0.2 };

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function isNonEmptyStr(v) { return typeof v === 'string' && v.length > 0; }
function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

// 幂等键：三元组。用它而不是时间戳——时间戳会撞、会漂。
function intentId(x) {
  return String(x.sessionId) + '|' + String(x.epoch) + '|' + String(x.seq);
}

// 幂等表：环形定容，记住最近执行过的 key（灯上内存有限，不能无限涨）
function createSeenTable(cap) {
  const limit = (isNum(cap) && cap > 0) ? Math.floor(cap) : 32;
  const ring = [];
  const set = new Set();
  return {
    // 返回 true = 第一次见；false = 重复
    mark(key) {
      if (set.has(key)) return false;
      set.add(key);
      ring.push(key);
      if (ring.length > limit) {
        const old = ring.shift();
        set.delete(old);
      }
      return true;
    },
    has(key) { return set.has(key); },
    size() { return ring.length; },
    cap() { return limit; }
  };
}

// ── 形状校验：不合格的意图一律不执行，且要说清哪一条不合格 ─────────────
function verify(intent) {
  const errors = [];
  if (!isObj(intent)) return { ok: false, errors: ['intent 必须是对象'] };
  if (intent.v !== V) errors.push('v 必须是 ' + V);
  if (!isNonEmptyStr(intent.sessionId)) errors.push('sessionId 必需');
  if (!isNum(intent.epoch) || intent.epoch < 0) errors.push('epoch 必须 ≥0');
  if (!isNum(intent.seq) || intent.seq < 0) errors.push('seq 必须 ≥0');
  if (!isNonEmptyStr(intent.app)) errors.push('app 必需');
  if (!isObj(intent.curve) || !isNonEmptyStr(intent.curve.type)) errors.push('curve.type 必需');
  if (!isNum(intent.remainingMs) || intent.remainingMs < REMAIN.min || intent.remainingMs > REMAIN.max) {
    errors.push('remainingMs 必须在 ' + REMAIN.min + '~' + REMAIN.max);
  }
  if (!isNum(intent.ttlMs) || intent.ttlMs < intent.remainingMs) {
    errors.push('ttlMs 必须 ≥ remainingMs（TTL 比时长还短会误判超时）');
  }
  return { ok: errors.length === 0, errors: errors };
}

// ── 会话状态：本端的"我现在演到哪儿了" ──────────────────────────────
function createState(sessionId) {
  return {
    sessionId: isNonEmptyStr(sessionId) ? sessionId : null,
    epoch: -1,          // 当前呈现权世代；-1 = 还没接过任何意图
    seq: -1,            // 已执行的最大序号
    app: null,
    phase: null,
    remainingMs: 0,
    notAfterMs: 0,      // 本段 TTL 到期时刻（本地单调时钟口径）
    seen: createSeenTable(32)
  };
}

// ── 接受一条意图：唯一的入口，四种结局都必须明确 ─────────────────────
// now 是**本地单调时钟**（不是墙上时间）；灯没有 RTC，也只该用单调钟。
function accept(state, intent, now) {
  const shape = verify(intent);
  if (!shape.ok) {
    return { action: ACTION.REJECT_BAD, reason: REASON.BAD_SHAPE, errors: shape.errors, state: state };
  }
  if (state.sessionId && intent.sessionId !== state.sessionId) {
    // 串台：两盏灯如果各自被不同会话驱动，就是两套账的起点，直接拒
    return { action: ACTION.REJECT_SESSION, reason: REASON.SESSION_MISMATCH, state: state };
  }

  const key = intentId(intent);
  const firstTime = state.seen.mark(key);

  if (intent.epoch < state.epoch) {
    // 老权威的迟到指令：哪怕序号更大也不执行（fencing 的全部意义）
    return { action: ACTION.REJECT_STALE, reason: REASON.STALE_EPOCH, state: state };
  }

  if (!firstTime) {
    // 幂等：重投递不改变任何状态（灯不会因为这帧重发而抖一下）
    return { action: ACTION.IGNORE_DUP, reason: REASON.DUP, state: state };
  }

  const next = {
    sessionId: intent.sessionId,
    epoch: intent.epoch,
    seq: intent.seq,
    app: intent.app,
    phase: intent.phase || null,
    remainingMs: intent.remainingMs,
    notAfterMs: now + intent.ttlMs,
    seen: state.seen
  };

  // 已过 TTL：不执行，但要留下一句"我来晚了"——否则"没执行"与"没收到"不可区分
  if (isNum(intent.notBefore) && now < intent.notBefore) {
    return { action: ACTION.LATE, reason: REASON.EXPIRED, state: state, notice: 'too-early' };
  }

  const action = intent.epoch > state.epoch && state.epoch >= 0 ? ACTION.TAKE_OVER : ACTION.RUN;
  return { action: action, reason: null, state: next };
}

// ── 时间重锚：人到了另一盏灯，别再发"起始时刻 + 总时长" ────────────────
// 传入"这条意图在别处已经跑了多久"，产出新的 remaining。seq 前进，epoch 不变。
function reattach(intent, elapsedMs) {
  const el = isNum(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const remain = clamp(intent.remainingMs - el, 0, REMAIN.max);
  const ttl = Math.max(remain + Math.max(TTL_BUFFER.min, remain * TTL_BUFFER.ratio), remain);
  return {
    v: V,
    sessionId: intent.sessionId,
    epoch: intent.epoch,
    seq: intent.seq + 1,
    app: intent.app,
    phase: intent.phase || null,
    curve: intent.curve,
    remainingMs: Math.max(remain, REMAIN.min),  // 扣到 0 就按最小可执行片段收尾
    ttlMs: ttl,
    issuedAt: intent.issuedAt || 0,
    reattachedFrom: intentId(intent)
  };
}

// ── 扇出：一条意图 → N 盏灯各自的副本 ────────────────────────────────
// 关键：remaining 完全相同，anchor 各自为"本地收到时刻"。所以不需要对时，
// 两盏灯的进度差 = 各自收到时刻之差（毫秒级），而不是时钟漂移（秒级）。
function planFanout(intent, deviceIds) {
  const ids = Array.isArray(deviceIds) ? deviceIds.filter(isNonEmptyStr) : [];
  return ids.map((id) => ({
    deviceId: id,
    intent: Object.assign({}, intent, { intentId: intentId(intent) }),
    anchorsOnReceipt: true   // 提示：执行端以"收到那一刻"为 t0
  }));
}

// 两盏灯进度差（同一次询问下）
function skewMs(a, b) {
  return Math.abs((a.remainingMs || 0) - (b.remainingMs || 0));
}

// 判据：差值不超过一个"上报周期"就算视觉同步（人眼看不出 1 秒的进度差）
function withinTolerance(skew, tolMs) {
  const tol = isNum(tolMs) && tolMs > 0 ? tolMs : 1000;
  return isNum(skew) && skew <= tol;
}

// ── 写权：epoch 就是 fencing token ───────────────────────────────────
// 与 core/write-arbiter.js 的分工：那里管"哪个客户端能写设备"，
// 这里管"哪一代会话能改断言"。两者串联：先拿写权，再校验 epoch。
function canWrite(state, claim) {
  if (!isObj(claim)) return { ok: false, reason: REASON.NOT_OWNER };
  if (!state || state.epoch < 0) return { ok: false, reason: REASON.NOT_OWNER };
  if (claim.epoch !== state.epoch) return { ok: false, reason: REASON.STALE_EPOCH };
  if (isNum(claim.seq) && claim.seq < state.seq) return { ok: false, reason: REASON.SEQ_GAP };
  return { ok: true, reason: null };
}

// 交接：把呈现权交给下一盏灯（epoch+1，旧的立即失权）
function handoff(intent, toOwner) {
  return Object.assign({}, intent, {
    epoch: intent.epoch + 1,
    seq: intent.seq + 1,
    owner: isNonEmptyStr(toOwner) ? toOwner : null,
    handedOffAt: intent.issuedAt || 0
  });
}

module.exports = {
  V,
  ACTION,
  REASON,
  REMAIN,
  TTL_BUFFER,
  intentId,
  createSeenTable,
  verify,
  createState,
  accept,
  reattach,
  planFanout,
  skewMs,
  withinTolerance,
  canWrite,
  handoff
};
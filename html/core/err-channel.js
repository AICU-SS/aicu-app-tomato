// core/err-channel.js — 错误通道层：错了之后怎么办（B38 §2 channel，§3 双向，§5 不变量，§8 背压）
//
// 定位：catalog 说"什么算错"，本模块只管"这条错怎么走"——本地闭环、上行、下行。
//   它不做判决（不许因为"云端说要拦"就拦），也不重新判严重度（那是 catalog 的事）。
//
// 本模块全部的复杂度都来自四件必须同时成立的事：
//   ① 先封印后发送：没落账本就不许上行（B38 §2 纪律 4）
//   ② 不丢：先入本地队列，掉电不丢，重连重放（I1）
//   ③ 不重：uid 单调且永不复用，drain 要 ack 才算送达（I2）
//   ④ 不乱序：下行必须按 ref_uid 配对，不许按"最新那条"推断（I3）
//
// 三条已经想清楚的取舍，写下来免得被"优化"掉：
//   1. **账本断了的时候，通道要能绕过账本喊出来。** 否则 FATAL 自己也被"先落账本"卡死，
//      最该让人知道的那条说不出话。所以 ledger-unavailable 走直通口（onDirect），不进队列。
//   2. **FATAL 有独立容量。** 把 FATAL 和 WARN 塞同一个队列，一次 WARN 洪峰就能把
//      FATAL 挤掉（B38 N9 明写不许）。
//   3. **CORRECT 不直接生效。** 下行说"你错了"不等于"照它改"——进待决，等人或策略确认。
//      这是 B38 §4 第 3 条：反馈可以纠正认知，不能解除保护。
//
// 依据：aicu-ss/doc/B38-错误通道-跨仓标准.md；本仓落点 doc/🟠-decision/08

'use strict';

const catalog = require('./err-catalog');

const { SEV } = catalog;

// ── 默认参数 ─────────────────────────────────────────────────────────

const DEDUP_MS = 60 * 1000;        // 同 code 去重窗口（B38 §8.2）
const MAX_WARN = 64;               // 普通区容量
const MAX_FATAL = 16;              // FATAL 独立容量：按"最坏情况全量抢占"设计，不按平均
const CLOCK_TRUST = Object.freeze({ NO: 0, YES: 1 });

// ── 上下文摘要（B38 §7.1 传指针不传本体）─────────────────────────────
//
// 明确：**这不是密码学摘要**，只是"同一份上下文的稳定指纹"，用来让对端判断
// "是不是同一件事"，并支持按需回本地拉原件。要抗碰撞就换 SHA-256（固件侧有实现，
// HTML 侧没有且不该为这个引入依赖）。所以这里也不承诺抗碰撞，别当它安全。
function ctxHash(ctx) {
  const s = stableStringify(ctx);
  // FNV-1a 64 位（用两个 32 位半区拼，避免 JS 位运算只有 32 位的问题）
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = (h1 ^ c) >>> 0;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (h2 ^ (c + i)) >>> 0;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const out = new Array(16).fill(0);
  out[0] = 0x01;                       // 摘要版本：换算法就换这个字节
  out[1] = Math.min(255, s.length & 0xff);
  for (let i = 0; i < 4; i++) out[2 + i] = (h1 >>> (i * 8)) & 0xff;
  for (let i = 0; i < 4; i++) out[6 + i] = (h2 >>> (i * 8)) & 0xff;
  for (let i = 0; i < 6; i++) out[10 + i] = (h1 ^ (h2 >>> (i * 4))) & 0xff;
  return out;
}

// 键序稳定的序列化：对象键排序，避免 {a,b} 与 {b,a} 出两个不同摘要
function stableStringify(v) {
  if (v === null || v === undefined) return 'null';
  const t = typeof v;
  if (t === 'number') return isFinite(v) ? String(v) : 'NaN';
  if (t === 'boolean') return v ? 'true' : 'false';
  if (t === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (t === 'object') {
    const keys = Object.keys(v).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  }
  return 'null';
}

// ── 通道 ─────────────────────────────────────────────────────────────

function createErrChannel(opts) {
  const o = opts || {};

  // 账本：必须由外部注入。通道不自带存储——带了就会有两个"证据源"。
  const ledger = o.ledger;
  if (!ledger || typeof ledger.append !== 'function') {
    throw new Error('err-channel 必须注入 ledger（提供 append(entry) 与 has(id)）');
  }

  const now = o.now || (() => Date.now());
  const dedupMs = typeof o.dedupWindowMs === 'number' ? o.dedupWindowMs : DEDUP_MS;
  const srcChip = o.srcChip || 'html';
  const chipCap = typeof o.chipCap === 'number' ? o.chipCap : 0;
  const clockTrust = o.clockTrust === CLOCK_TRUST.YES ? CLOCK_TRUST.YES : CLOCK_TRUST.NO;
  const maxWarn = typeof o.maxQueue === 'number' ? o.maxQueue : MAX_WARN;
  const maxFatal = typeof o.maxFatal === 'number' ? o.maxFatal : MAX_FATAL;
  const onDirect = o.onDirect || (() => {});      // 账本不可用时的直通口
  const logger = o.logger || (() => {});

  let uidCounter = 0;
  const fatalQ = [];        // FATAL 独立队列
  const warnQ = [];         // WARN 队列
  const seenUid = new Set();     // I2：已入队的 uid 不再入
  const sentUid = new Set();     // drain 出去但还没 ack 的
  const ackedUid = new Set();    // 已送达
  const dedup = new Map();       // key → { winStart, count, entry }
  const nonceSeen = new Set();   // 下行防重放
  const pending = [];            // CORRECT 待决（不直接生效）
  const knownUid = new Set();    // 本地已知的 uid（下行 ref_uid 必须命中这里）
  const stats = { reported: 0, up: 0, deduped: 0, dropped: 0, refused: 0, direct: 0 };

  function _uid() {
    uidCounter += 1;
    return uidCounter;          // 进程内单调；永不复用（I2）
  }

  // ── 上行帧（B38 §6 最小集）──────────────────────────────────────────
  function _frame(entry) {
    return {
      uid: entry.uid,
      code: entry.code,
      sev: entry.sev,
      at: entry.at,
      src_chip: srcChip,
      chip_cap: chipCap,
      clock_trust: clockTrust,
      ctx_hash: entry.ctxHash,
      count: entry.count,
      seal: entry.seal
    };
  }

  // ── 上报（事件型）──────────────────────────────────────────────────
  //
  // 入参 subject = 一条**已在账本中**的业务记录 ID（被这件事影响的那条）。
  // 这是 08 §3 的入口条件：没有可对账的对象，上报上去只是一句"我这里不对了"。
  // 通道自身的码（0x14xx）豁免——否则账本一坏，连"账本坏了"都报不出去。
  function report(key, args) {
    const a = args || {};
    const e = catalog.must(key);
    const t = now();
    stats.reported += 1;

    const selfCode = e.code >= catalog.SEG.CHANNEL;

    if (!selfCode) {
      if (!a.subject) {
        stats.refused += 1;
        return { ok: false, reason: 'no-subject', msg: '上报前必须指出一条已在账本中的记录（08 §3）' };
      }
      if (typeof ledger.has === 'function' && !ledger.has(a.subject)) {
        stats.refused += 1;
        return { ok: false, reason: 'subject-unknown', msg: '账本里没有这条记录：' + a.subject };
      }
    }

    // 去重窗口：同 key 在窗内只占一个槽，count 累加（B38 §8.2）
    const d = dedup.get(key);
    if (d && (t - d.winStart) < dedupMs) {
      d.count += 1;
      d.entry.count = d.count;
      d.entry.at = t;
      stats.deduped += 1;
      return { ok: true, deduped: true, uid: d.entry.uid, count: d.count, sev: e.sev };
    }

    const hash = ctxHash(a.ctx || {});

    // ① 先落账本（B38 §2 纪律 4）。落不下去 → 不许上行。
    const rec = ledger.append({
      kind: 'error',
      key: key,
      code: e.code,
      sev: e.sev,
      at: t,
      subject: a.subject || null,
      ctxHash: hash,
      count: 1
    });

    if (!rec || rec.ok !== true) {
      stats.refused += 1;
      // 账本自己坏了：走直通口喊出去，不进队列（队列的送达本来要靠账本）
      stats.direct += 1;
      onDirect({ key: key, code: e.code, sev: SEV.FATAL, at: t, why: 'ledger-unavailable' });
      return { ok: false, reason: 'ledger-unavailable', msg: '记录失败，上行已拒发' };
    }

    const entry = {
      uid: _uid(),
      code: e.code,
      key: key,
      sev: e.sev,
      at: t,
      ctxHash: hash,
      count: 1,
      seal: rec.seal || null,
      accountId: rec.id || null
    };
    dedup.set(key, { winStart: t, count: 1, entry: entry });
    knownUid.add(entry.uid);

    // ② 再进队列。INFO 只落本地，不占用上行容量（B38 §8.1）。
    if (!catalog.goesUp(e.sev)) {
      return { ok: true, local: true, uid: entry.uid, sev: e.sev };
    }

    // ③ 没有封印就不许上行。帧里 seal 为空等于让对方收到一份无法验证的东西。
    if (!entry.seal) {
      stats.refused += 1;
      return { ok: true, local: true, uid: entry.uid, sev: e.sev, reason: 'unsealed-kept-local' };
    }

    const q = e.sev === SEV.FATAL ? fatalQ : warnQ;
    const cap = e.sev === SEV.FATAL ? maxFatal : maxWarn;
    if (q.length >= cap) {
      // FATAL 满了也不许丢——FATAL 的容量按"最坏情况全量抢占"设计（B38 §8.1）。
      // 普通区满了才有资格丢最旧的，且必须留痕。
      if (e.sev !== SEV.FATAL) {
        const old = q.shift();
        if (old) { sentUid.delete(old.uid); }
        stats.dropped += 1;
        logger('[err-channel] 普通区满，丢最旧一条 uid=' + (old && old.uid));
      } else {
        // FATAL 队列也满：仍然入队（宁可超容量，也不丢 FATAL）
        logger('[err-channel] FATAL 队列超容量（' + q.length + '/' + cap + '），仍然保留');
      }
    }
    q.push(entry);
    seenUid.add(entry.uid);
    stats.up += 1;
    return { ok: true, uid: entry.uid, sev: e.sev, queued: true };
  }

  // ── 状态型全量求值 → 按档路由 ───────────────────────────────────────
  //
  // 用于"现在是否仍然错着"的持续性故障（页面无应答、账本坏、unknown 被当空闲）。
  // 每次调用都重新求值，靠 dedup 窗口压住重复。
  function evaluateAndReport(ctx, subject) {
    const r = catalog.evaluate(ctx || {});
    const out = [];
    for (const e of r.errors) {
      out.push(report(e.key, { subject: subject, ctx: ctx }));
    }
    return { worst: r.worst, worstName: r.worstName, results: out };
  }

  // ── 取上行（I1 不丢 + I2 不重）──────────────────────────────────────
  //
  // 只返回"还没 drain 过"的帧；取出后进入 sent 集合，等 ack 才真正移除。
  // 掉电时队列在内存里会丢——真实设备要把它落 NVS；本层的接口按"可持久化"设计
  // （entry 全是可序列化的纯数据），换存储不用改调用方。
  function drain(max) {
    const n = typeof max === 'number' ? max : Infinity;
    const out = [];
    // 只标记 sent，**不从队列移除**——移除只发生在 ack。
    // 早先写成"取走就 shift"，网络失败时那一帧既不在队里也没到对端，
    // 就是一次静默丢失，而 I1 说的正是不能丢。
    const scan = (q) => {
      for (const e of q) {
        if (out.length >= n) break;
        if (sentUid.has(e.uid)) continue;      // 已发出未确认：这一轮不重复给
        out.push(_frame(e));
        sentUid.add(e.uid);
      }
    };
    scan(fatalQ);
    scan(warnQ);
    return out;
  }

  // 送达确认。只有 ack 过的才从队列里真正移除。
  function ack(uids) {
    const list = Array.isArray(uids) ? uids : [uids];
    let n = 0;
    for (const u of list) {
      if (!sentUid.has(u) && !seenUid.has(u)) continue;
      ackedUid.add(u);
      sentUid.delete(u);
      for (const q of [fatalQ, warnQ]) {
        const i = q.findIndex((e) => e.uid === u);
        if (i >= 0) q.splice(i, 1);
      }
      n += 1;
    }
    return { ok: true, acked: n };
  }

  // 重传：把"已发出但迟迟没确认"的标记清掉，下次 drain 会再给一遍（I1 的补救路径）
  function retry() {
    const n = sentUid.size;
    sentUid.clear();
    return { ok: true, retried: n };
  }

  // ── 下行（I3 不乱序 + 反馈不解除保护）──────────────────────────────
  function receive(down) {
    const d = down || {};
    const t = now();

    // ref_uid 必填，且必须指向本地已知的一条（B38 §6：允许为空的下行等于允许猜）
    if (d.ref_uid === undefined || d.ref_uid === null) {
      report('frame-no-ref', { ctx: { verdict: d.verdict } });
      return { ok: false, reason: 'no-ref' };
    }
    if (!knownUid.has(d.ref_uid) && !ackedUid.has(d.ref_uid)) {
      report('frame-no-ref', { ctx: { ref_uid: d.ref_uid } });
      return { ok: false, reason: 'ref-unknown' };
    }

    // 防重放
    if (d.nonce !== undefined && d.nonce !== null) {
      if (nonceSeen.has(d.nonce)) {
        report('frame-replay', { ctx: { nonce: d.nonce } });
        return { ok: false, reason: 'replay' };
      }
      nonceSeen.add(d.nonce);
    }

    const verdict = d.verdict;
    const VALID = ['ACK', 'DENY', 'CORRECT'];
    if (VALID.indexOf(verdict) < 0) {
      report('down-unsupported', { ctx: { verdict: verdict } });
      return { ok: false, reason: 'bad-verdict' };
    }

    // ACK / DENY 都只影响"这条错还要不要重发"，不改任何业务状态。
    // 尤其是 DENY：**下行说"这不是错误"，不能反过来让设备把"不确定"当成"空闲"**
    // （B38 §4 第 3 条 + 08 §5 T4）。
    if (verdict === 'ACK' || verdict === 'DENY') {
      return { ok: true, verdict: verdict, applied: false };
    }

    // CORRECT：不直接生效，进待决
    const p = { refUid: d.ref_uid, patch: d.patch || null, ruleVer: d.rule_ver || null, at: t };
    pending.push(p);
    return { ok: true, verdict: 'CORRECT', applied: false, pending: p };
  }

  function pendingList() {
    return pending.slice();
  }

  // 待决项的落地：必须显式确认，且确认方要能承担责任（人，或一条已写进策略的规则）
  function resolvePending(refUid, accept) {
    const i = pending.findIndex((p) => p.refUid === refUid);
    if (i < 0) return { ok: false, reason: 'not-pending' };
    const p = pending.splice(i, 1)[0];
    return { ok: true, accepted: !!accept, item: p };
  }

  function state() {
    return {
      fatalQueued: fatalQ.length,
      warnQueued: warnQ.length,
      sentAwaitingAck: sentUid.size,
      acked: ackedUid.size,
      pending: pending.length,
      dedupKeys: dedup.size,
      stats: Object.assign({}, stats)
    };
  }

  return {
    report,
    evaluateAndReport,
    drain,
    ack,
    retry,
    receive,
    pendingList,
    resolvePending,
    state,
    // 调试/测试用
    _ctxHash: ctxHash
  };
}

module.exports = {
  createErrChannel,
  ctxHash,
  stableStringify,
  CLOCK_TRUST,
  DEDUP_MS,
  MAX_WARN,
  MAX_FATAL
};
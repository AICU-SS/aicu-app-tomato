// core/dual-control.js — 双开双控：两个控制点操作同一段会话，谁按都算
//
// 定位：`doc/🟠-decision/05-双灯无缝接续.md` §11–§14。
//   场景：工作室一盏、书房一盏，**两边都能按**（灯上的物理键 + 手机，或两个房间各一个键）。
//   电工里的"双联双控"：两个开关控制同一盏灯，任一开关拨动都改变状态，没有"主开关"。
//
// 三条判断，缺一条就退化成"谁最后按谁赢"的抖动：
//
//   1. 按钮发的是**目标状态**，不是"翻转"。
//      电工双控之所以可靠，是因为开关位置决定通断（state），不是"拨一下就取反"（toggle）。
//      软件里若做成 toggle，重发一次、丢包重试、两端各按一次，就翻两次回到原状——
//      用户看到"按了没反应"，于是再按，抖动自我放大。**toggle 在本模块里是禁止项。**
//
//   2. 两个控制点共享同一个负载状态，不分主从；但**写入必须过 CAS**。
//      每次 press 带 expectedSeq：期间被别人改过就拒绝并回执当前真实状态，
//      而不是"我以为我改了"。
//
//   3. 两个动作目标相同时**合并（noop）**，不报冲突。
//      两个人同时按"暂停"是同一件事，报冲突只会让用户以为出错。
//
// 铁律：零 wx.* / 零浏览器 / 零网络 / 零定时器；时钟注入。

'use strict';

// 目标状态（不是动作）。start 与 resume 合并为 RUNNING——它们对负载是同一件事。
const STATE = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  ENDED: 'ended'
});
const STATE_LIST = Object.values(STATE);

// 请求的操作 → 目标状态
const OP = Object.freeze({
  START: 'start',     // → running
  RESUME: 'resume',   // → running（与 START 同义，允许两个名字便于界面用词）
  PAUSE: 'pause',     // → paused
  FINISH: 'finish',   // → ended（正常结束）
  ABORT: 'abort'      // → ended（中断，记录里区分）
});
const OP_STATE = Object.freeze({
  start: STATE.RUNNING,
  resume: STATE.RUNNING,
  pause: STATE.PAUSED,
  finish: STATE.ENDED,
  abort: STATE.ENDED
});

// 离线合并时的"更严者"：结束 > 暂停 > 运行。与 light-mixer 的"同级取 max"同源。
const STRICTNESS = Object.freeze({ ended: 3, paused: 2, running: 1, idle: 0 });

// 处理结果（每种都必须可观测，不许静默）
const DISP = Object.freeze({
  APPLIED: 'applied',       // 生效，状态真的变了
  NOOP: 'noop',             // 目标状态 == 当前状态：同一件事，不重复执行
  CONFLICT: 'conflict',     // 期间被别人改过（CAS 失败），回执真实状态
  STALE: 'stale',           // baseSeq 落后于服务端，需先重读
  FORBIDDEN: 'forbidden'    // toggle 等禁止语义
});

const REASON = Object.freeze({
  TOGGLE_FORBIDDEN: 'toggle-forbidden',
  SEQ_STALE: 'seq-stale',
  CONFLICT_LOST: 'conflict-lost',
  BAD_OP: 'bad-op',
  BAD_POINT: 'bad-point',
  ENDED_LOCKED: 'ended-locked',
  MUTE_CONFLICT: 'mute-conflict',   // 静音 CAS 失败（另一侧刚改过）
  BAD_CHANNEL: 'bad-channel',
  // 一灯一会话（decision 07 §4）：想开"新的一段"而当前不是空闲态 → 硬拒。
  // 不是"要不要覆盖"的询问，是这条路根本不存在：换人必须两步（先结束、再开始）。
  SLOT_BUSY: 'slot-busy',
  TTL_TIMEOUT: 'ttl-timeout'
});

// 静音通道：只有"提醒类"能被静音，"告警类"永远不能被静音（CUSTOM-SPEC §1 线三）
const CHANNEL = Object.freeze({ NOTICE: 'notice', ALARM: 'alarm', ABORT: 'abort' });
// 出厂默认：不静音（断电恢复也回到这里，见 restoreOnBoot）
const MUTE_DEFAULT = false;

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function isStr(v) { return typeof v === 'string' && v.length > 0; }

// 负载状态：唯一的一份，被所有控制点共享（这就是"双控"能成立的前提）
function createLoad(opts) {
  const o = opts || {};
  return {
    sessionId: isStr(o.sessionId) ? o.sessionId : null,
    epoch: isNum(o.epoch) ? o.epoch : 0,
    seq: isNum(o.seq) ? o.seq : 0,     // 负载状态版本号（CAS 的锚）
    state: STATE_LIST.indexOf(o.state) >= 0 ? o.state : STATE.IDLE,
    lastPoint: isStr(o.lastPoint) ? o.lastPoint : null,
    lastOp: null,
    // 静音是"输出开关"，不是会话状态：它有自己的版本号，**不推进 seq**
    // （否则静音一次就等于"状态变了一次"，屏幕会误以为会话有变化）
    muted: o.muted === true,
    muteRev: isNum(o.muteRev) ? o.muteRev : 0
  };
}

// 一次按下：带"我以为的版本号"，服务端/合流点按 CAS 处理
function press(load, p) {
  if (!isObj(p)) return { disposition: DISP.FORBIDDEN, reason: REASON.BAD_OP, load: load };
  if (!isStr(p.point)) return { disposition: DISP.FORBIDDEN, reason: REASON.BAD_POINT, load: load };
  if (p.op === 'toggle') {
    // 明确拒绝：toggle 会把"重发"变成"反向操作"，是双控最典型的坑
    return { disposition: DISP.FORBIDDEN, reason: REASON.TOGGLE_FORBIDDEN, load: load };
  }
  const target = OP_STATE[p.op];
  if (!target) return { disposition: DISP.FORBIDDEN, reason: REASON.BAD_OP, load: load };

  // ── 一灯一会话：显式"开新一段"而非空闲态 → 硬拒（decision 07 §4）─────────
  // 判据：newSession=true 表示调用方想开始**另一段**，不是重发当前这段。
  // 若此时仍有会话在跑/暂停，就说明"有人想接替另一个人"——设备不许替人做这个决定。
  // 返回 audit 是为了让调用方落一条记录：否则"按了没反应"事后无从解释。
  if (p.newSession === true && load.state !== STATE.IDLE && load.state !== STATE.ENDED) {
    return {
      disposition: DISP.FORBIDDEN,
      reason: REASON.SLOT_BUSY,
      audit: { point: p.point, op: p.op, reason: REASON.SLOT_BUSY, state: load.state, at: isNum(p.at) ? p.at : null },
      load: load
    };
  }

  // 结束态是终态：再按开始要新会话，不许在同一条负载上"复活"
  if (load.state === STATE.ENDED && target !== STATE.ENDED) {
    return { disposition: DISP.FORBIDDEN, reason: REASON.ENDED_LOCKED, load: load };
  }
  // 目标状态等于当前 → 合并，不报冲突（两个人同时按暂停是同一件事）
  if (load.state === target) {
    return { disposition: DISP.NOOP, reason: null, load: load };
  }
  // CAS：expectedSeq 未给视为"不过问版本"（本地单点场景）；给了就必须匹配
  if (isNum(p.expectedSeq) && p.expectedSeq !== load.seq) {
    return {
      disposition: DISP.CONFLICT,
      reason: REASON.CONFLICT_LOST,
      echo: { state: load.state, seq: load.seq, lastPoint: load.lastPoint },
      load: load
    };
  }
  const next = {
    sessionId: load.sessionId,
    epoch: isNum(p.epoch) ? p.epoch : load.epoch,
    seq: load.seq + 1,
    state: target,
    lastPoint: p.point,
    lastOp: p.op,
    muted: load.muted,
    muteRev: load.muteRev
  };
  return { disposition: DISP.APPLIED, reason: null, load: next };
}

// ── 断电恢复：一律回默认态，不"续上" ─────────────────────────────────
// 判据（用户 2026-12-16 拍板）：**来电时间不确定**——可能是三分钟，也可能是三小时。
// 若恢复成"正在跑的 25 分钟"，用户会看到一段自己没参与、且 TTL 早已过期的专注，
// 屏幕上还写着"还剩 12 分钟"。这比不亮更糟：它是一句过期事实。
// 所以：恢复 = 回默认态（idle、不静音），并把被丢弃的那一段写成一条留痕，
// 让"这段空白"事后可解释（否则断电与"没人用"长得一样）。
function restoreOnBoot(persisted) {
  const had = isObj(persisted) && persisted.state && persisted.state !== STATE.IDLE;
  const load = {
    sessionId: had && isStr(persisted.sessionId) ? persisted.sessionId : null,
    epoch: had && isNum(persisted.epoch) ? persisted.epoch : 0,
    seq: 0,                       // 版本号归零：新一段从 1 起算
    state: STATE.IDLE,
    lastPoint: null,
    lastOp: 'power-on',
    muted: MUTE_DEFAULT,          // 静音也不跨断电
    muteRev: 0
  };
  return {
    load: load,
    reason: had ? 'power-loss' : 'cold-boot',
    discarded: had ? { state: persisted.state, seq: persisted.seq, sessionId: persisted.sessionId || null } : null,
    mustRecord: had              // 有丢弃就必须落一条记录，不许静默
  };
}

// ── 一键静音：目标状态语义，与 toggle 划清 ───────────────────────────
// 传 muted: true / false，不传"翻转"。muteRev 做 CAS，防止两侧同时改。
// 注意：静音**不改变** state / seq —— 它是输出开关，不是会话状态。
function setMute(load, p) {
  if (!isObj(p)) return { disposition: DISP.FORBIDDEN, reason: REASON.BAD_OP, load: load };
  if (!isStr(p.point)) return { disposition: DISP.FORBIDDEN, reason: REASON.BAD_POINT, load: load };
  if (typeof p.muted !== 'boolean') {
    // 只接受明确的布尔目标状态；undefined / 'toggle' 一律拒
    return { disposition: DISP.FORBIDDEN, reason: REASON.TOGGLE_FORBIDDEN, load: load };
  }
  if (load.muted === p.muted) return { disposition: DISP.NOOP, reason: null, load: load };
  if (isNum(p.expectedMuteRev) && p.expectedMuteRev !== load.muteRev) {
    return {
      disposition: DISP.CONFLICT,
      reason: REASON.MUTE_CONFLICT,
      echo: { muted: load.muted, muteRev: load.muteRev, lastPoint: load.lastPoint },
      load: load
    };
  }
  return {
    disposition: DISP.APPLIED,
    reason: null,
    load: Object.assign({}, load, {
      muted: p.muted,
      muteRev: load.muteRev + 1,
      lastPoint: p.point,
      lastOp: p.muted ? 'mute' : 'unmute'
    })
  };
}

// 该不该出声：告警类永远出声，静音只盖住提醒类
function shouldSound(muted, channel) {
  if (channel === CHANNEL.ALARM || channel === CHANNEL.ABORT) return true;
  if (channel === CHANNEL.NOTICE) return muted !== true;
  return false;  // 未知通道一律不响，不猜
}

// ── 第三控制点：手机 ─────────────────────────────────────────────────
// 手机是控制点，但不是"无条件控制点"：同账号 = 直接控制；跨账号（家人代为操作）
// 只给"请求"，由设备侧确认——否则手机就成了绕过物理在场的遥控器。
function canControlPoint(point, ctx) {
  if (!isObj(point) || !isStr(point.id)) return { ok: false, mode: 'deny', reason: REASON.BAD_POINT };
  const c = ctx || {};
  // 物理键天然有权限：能按到它的人就在现场
  if (point.kind === 'button') return { ok: true, mode: 'control', reason: null };
  if (point.kind !== 'app') return { ok: false, mode: 'deny', reason: 'unknown-point-kind' };
  if (!isStr(point.account)) return { ok: false, mode: 'request', reason: 'anonymous-remote' };
  if (isStr(c.ownerAccount) && point.account === c.ownerAccount) {
    return { ok: true, mode: 'control', reason: null };
  }
  return { ok: false, mode: 'request', reason: 'cross-account' };
}

// 物理键建议映射（代码不硬编码手势，只给一张表；最终以硬件定型为准）
const KEYMAP = Object.freeze({
  CLICK: 'session',        // 单击：开始 / 暂停（目标状态由当前 state 决定）
  DOUBLE_CLICK: 'mute',    // 双击：一键静音（与会话动作分开，避免误触把番茄停了）
  LONG_PRESS: 'abort'      // 长按：中断（不可逆，放最不容易误触的手势上）
});

// 回显过滤：屏幕上只接受"不比自己已知的更旧"的状态，避免回显来回跳
function acceptEcho(localSeq, echo) {
  if (!isObj(echo) || !isNum(echo.seq)) return { accept: false, reason: 'bad-echo' };
  if (isNum(localSeq) && echo.seq < localSeq) return { accept: false, reason: REASON.SEQ_STALE };
  return { accept: true, state: echo.state, seq: echo.seq };
}

// 离线合并：两个控制点在断网期各按了一次，重连后要合成一个结果
// 规则：取"更严者"（结束 > 暂停 > 运行），并把被丢弃的那次写成一条留痕
function mergeOffline(a, b) {
  if (!isObj(a) || !isObj(b)) return { state: null, dropped: [], reason: REASON.BAD_OP };
  const sa = STRICTNESS[a.state] === undefined ? -1 : STRICTNESS[a.state];
  const sb = STRICTNESS[b.state] === undefined ? -1 : STRICTNESS[b.state];
  if (sa === sb) {
    // 同一状态：合并成一条，不算冲突；保留 seq 大的一侧做归属
    const win = (a.seq || 0) >= (b.seq || 0) ? a : b;
    return { state: a.state, winner: win.point, dropped: [], reason: 'same-state' };
  }
  const win = sa > sb ? a : b;
  const lose = sa > sb ? b : a;
  return {
    state: win.state,
    winner: win.point,
    dropped: [{ point: lose.point, state: lose.state, reason: 'stricter-wins' }],
    reason: 'stricter-wins'
  };
}

// ── 会话超时到期：自动结束，但必须留原因 ──────────────────────────────
// 为什么需要：一灯一会话是强约束（上面 SLOT_BUSY）。如果前一个人忘了按结束，
// 这盏灯就被锁死。TTL 到期自动 ended 是唯一不需要人回来的解，代价是记录里
// 必须能区分"正常结束"与"超时结束"——否则事后看两条一模一样。
function expire(load, now, opts) {
  const o = opts || {};
  if (!isObj(load)) return { load: load, changed: false, reason: REASON.BAD_OP };
  if (load.state !== STATE.RUNNING && load.state !== STATE.PAUSED) {
    return { load: load, changed: false, reason: null };
  }
  const notAfter = isNum(o.notAfterMs) ? o.notAfterMs : (isNum(load.notAfterMs) ? load.notAfterMs : null);
  if (notAfter === null || !isNum(now) || now < notAfter) {
    return { load: load, changed: false, reason: null };
  }
  return {
    load: Object.assign({}, load, {
      state: STATE.ENDED,
      seq: load.seq + 1,
      lastOp: 'expire',
      lastPoint: null
    }),
    changed: true,
    reason: REASON.TTL_TIMEOUT,
    mustRecord: true
  };
}

// 是不是"可逆动作"：断电/断连期间允不允许继续执行（与 apps/README §10 续跑边界一致）
function isReversible(op) {
  return OP_STATE[op] === STATE.RUNNING || OP_STATE[op] === STATE.PAUSED;
}

// 控制点枚举：双控的"两个位置"是物理事实，不是配置项
//   button@<device> = 灯上的物理键；app@<phone> = 手机界面
function pointId(kind, where) {
  return String(kind) + '@' + String(where);
}

module.exports = {
  STATE,
  STATE_LIST,
  OP,
  OP_STATE,
  STRICTNESS,
  DISP,
  REASON,
  CHANNEL,
  MUTE_DEFAULT,
  KEYMAP,
  createLoad,
  press,
  restoreOnBoot,
  setMute,
  shouldSound,
  canControlPoint,
  acceptEcho,
  mergeOffline,
  isReversible,
  expire,
  pointId
};
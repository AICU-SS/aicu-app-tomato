// core/write-arbiter.js — AICU-SS 番茄灯 · 写权仲裁（多前端共用一台设备时谁说了算）
//
// 定位：落实 `doc/🔵-physical/03-资源占用与共享模型.md` §5 与 `doc/🟠-decision/02-设计决策规约.md` §10。
//   通用教案：`aicu-ss/knowledge/B-电子工程/B13-一个传感器N个消费者-资源三分类与写权归属.md`
//
// 为什么在这一层：仲裁必须放在「唯一能看见全部写请求」的那一层。两个前端直连设备时，
// 设备是唯一观察点，仲裁被迫进固件（违反 bus-protocol「固件不实现业务逻辑」）；
// 两个前端都走中间层（pc/proc-daemon.js）时，观察点上移到本模块，策略可热改、可测试。
//
// 三档（按前端数量增长，不按想象增长）：
//   W1 'single'  单写者：只有第一个 claim 者能写，释放前不给第二人（默认）
//   W2 'lease'   租约：claim 带 TTL，到期自动失效，需 renew 续租（心跳）
//   W3 令牌      显式移交——用 release + 对方 claim 表达，本模块不单独造状态
//
// 两条硬纪律（02 §10.4）：
//   1. 写权一次只有一个持有者，读者数量不限。
//   2. 被覆盖必须可检测：写入必须带 expectedSeq，与当前 seq 一致才算成功（CAS）——
//      这样「我写的时候有没有被别人覆盖」变成一个可返回的布尔，而不是一句「应该没冲突吧」。
//
// 铁律：零 wx.* / 零浏览器 / 零网络 / 零定时器（TTL 用惰性过期，读时判、不挂表）。
//       时钟全部注入，测试传虚拟时钟。

'use strict';

const MODE = Object.freeze({ SINGLE: 'single', LEASE: 'lease' });
const MODE_STATES = Object.freeze(Object.values(MODE));

const REASON = Object.freeze({
  HOLDER: 'held',            // 已有人持有写权
  BAD_TOKEN: 'bad-token',    // token 不匹配
  EXPIRED: 'expired',        // 租约已过期
  NOT_HOLDER: 'not-holder',  // 调用方不是当前写者
  SEQ_MISMATCH: 'seq-mismatch', // CAS 失败：期间被别人写过
  BAD_CLIENT: 'bad-client'   // clientId 非法（白名单防御）
});

const DEFAULT_TTL_MS = 30000;

function _isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

/**
 * createWriteArbiter(opts) — 写权仲裁器（纯内存、纯函数式状态机）
 *   opts.mode        'single' | 'lease'，默认 'single'（W1）
 *   opts.now         () => ms（默认 Date.now；测试注入虚拟时钟）
 *   opts.defaultTtlMs 租约默认 TTL（默认 30000，仅 lease 生效）
 *   opts.logger      (msg) => void（可选，只记拒写原因，不记业务）
 *
 * 返回：
 *   claim(clientId, {ttlMs})  申请写权 → {ok:true, token, writer, expiresAt} | {ok:false, reason, holder?}
 *   renew(token, {ttlMs})     续租（W2）     → {ok, ...}
 *   release(token)            释放            → {ok, reason?}
 *   holder()                  当前持有者       → {writer, token, expiresAt} | null（惰性过期）
 *   isWriter(clientId)        是否当前写者     → bool
 *   canWrite(clientId, token) 准入判断         → {ok, reason?}
 *   write(clientId, token, {expectedSeq}) 受控写 → {ok:true, seq} | {ok:false, reason, currentSeq}
 *   seq()                     当前版本号
 *   status()                  快照（供 /status 暴露给所有前端看「现在谁能写」）
 */
function createWriteArbiter(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const logger = o.logger || (() => {});
  const mode = MODE_STATES.indexOf(o.mode) >= 0 ? o.mode : MODE.SINGLE;
  const defaultTtl = (typeof o.defaultTtlMs === 'number' && o.defaultTtlMs > 0) ? o.defaultTtlMs : DEFAULT_TTL_MS;

  let current = null;      // { writer, token, expiresAt }（single 模式 expiresAt = null）
  let seqCounter = 0;      // 写版本号：每成功写一次 +1（CAS 的锚）
  let tokenCounter = 0;
  let claims = 0;          // 累计申请次数（诊断用）
  let denials = 0;         // 累计拒绝次数

  function _expireIfNeeded() {
    if (!current) return;
    if (current.expiresAt === null) return;      // single 模式永不过期
    if (now() >= current.expiresAt) {
      logger('[write-arbiter] 租约过期释放: ' + current.writer);
      current = null;
    }
  }

  function _deny(reason, extra) {
    denials += 1;
    logger('[write-arbiter] 拒绝写入: ' + reason);
    const out = { ok: false, reason: reason };
    if (extra) Object.assign(out, extra);
    return out;
  }

  function holder() {
    _expireIfNeeded();
    return current ? { writer: current.writer, token: current.token, expiresAt: current.expiresAt } : null;
  }

  function claim(clientId, claimOpts) {
    const c = claimOpts || {};
    if (!_isNonEmptyString(clientId)) return _deny(REASON.BAD_CLIENT);
    claims += 1;
    _expireIfNeeded();
    if (current) {
      denials += 1;
      logger('[write-arbiter] 拒绝写入: held by ' + current.writer);
      return { ok: false, reason: REASON.HOLDER, holder: { writer: current.writer, expiresAt: current.expiresAt } };
    }
    tokenCounter += 1;
    const token = 'wt_' + tokenCounter;
    let expiresAt = null;
    if (mode === MODE.LEASE) {
      const ttl = (typeof c.ttlMs === 'number' && c.ttlMs > 0) ? c.ttlMs : defaultTtl;
      expiresAt = now() + ttl;
    }
    current = { writer: clientId, token: token, expiresAt: expiresAt };
    return { ok: true, token: token, writer: clientId, expiresAt: expiresAt, mode: mode };
  }

  function renew(token, renewOpts) {
    const r = renewOpts || {};
    if (!_isNonEmptyString(token)) return _deny(REASON.BAD_TOKEN);
    if (!current) return _deny(REASON.EXPIRED);
    if (current.token !== token) return _deny(REASON.BAD_TOKEN);
    _expireIfNeeded();
    if (!current) return _deny(REASON.EXPIRED);      // 过期在 token 校验之后也判一次（惰性过期）
    if (current.expiresAt === null) {
      return { ok: true, expiresAt: null };          // single 模式 renew 是幂等的空操作
    }
    const ttl = (typeof r.ttlMs === 'number' && r.ttlMs > 0) ? r.ttlMs : defaultTtl;
    current.expiresAt = now() + ttl;
    return { ok: true, expiresAt: current.expiresAt };
  }

  function release(token) {
    if (!_isNonEmptyString(token)) return _deny(REASON.BAD_TOKEN);
    if (!current) return { ok: true, already: true };
    if (current.token !== token) return _deny(REASON.BAD_TOKEN);
    current = null;
    return { ok: true };
  }

  function isWriter(clientId) {
    const h = holder();
    return !!h && h.writer === clientId;
  }

  function canWrite(clientId, token) {
    if (!_isNonEmptyString(clientId)) return { ok: false, reason: REASON.BAD_CLIENT };
    const h = holder();
    if (!h) return { ok: false, reason: REASON.EXPIRED };
    if (h.writer !== clientId) return _deny(REASON.NOT_HOLDER);
    if (h.token !== token) return _deny(REASON.BAD_TOKEN);
    return { ok: true };
  }

  /**
   * write(clientId, token, {expectedSeq}) — 受控写：CAS + 写权双闸
   *   expectedSeq 必须等于当前 seq 才放行（防「我读的时候是 3，写的时候已经被改成 5」）；
   *   expectedSeq 缺省视为「我不在乎之前是谁写的」（只用于初始化/单写者自证，慎用）。
   *   成功时 seq +1 并返回新 seq；失败时回带 currentSeq，调用方可据此重读再写。
   */
  function write(clientId, token, writeOpts) {
    const w = writeOpts || {};
    const gate = canWrite(clientId, token);
    if (!gate.ok) return { ok: false, reason: gate.reason, currentSeq: seqCounter };
    if (w.expectedSeq !== undefined && w.expectedSeq !== null && w.expectedSeq !== seqCounter) {
      return _deny(REASON.SEQ_MISMATCH, { currentSeq: seqCounter });
    }
    seqCounter += 1;
    return { ok: true, seq: seqCounter };
  }

  function seq() { return seqCounter; }

  function status() {
    _expireIfNeeded();
    return {
      mode: mode,
      seq: seqCounter,
      writer: current ? current.writer : null,
      expiresAt: current ? current.expiresAt : null,
      claims: claims,
      denials: denials,
      // 给前端看的结论：现在有没有人能写、是谁
      writable: current === null
    };
  }

  return {
    mode: mode,
    claim, renew, release, holder, isWriter, canWrite, write, seq, status,
    // 惰性过期的显式入口（测试与调用方可主动推进时间后清账）
    sweep: () => { _expireIfNeeded(); return holder(); }
  };
}

module.exports = {
  createWriteArbiter,
  MODE,
  MODE_STATES,
  REASON,
  DEFAULT_TTL_MS
};
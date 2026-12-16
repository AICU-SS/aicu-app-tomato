// tests/test_err_channel.js — 错误目录与错误通道：什么算错、错了怎么走
//
// 依据：aicu-ss/doc/B38-错误通道-跨仓标准.md（§2 四层 · §5 三不变量 · §6 帧格式 · §8 分级背压）
//       aicu-app-tomato/doc/🟠-decision/08-错误通道与错误模块.md（§3 入口条件 · §5 验收 T1–T6）
//
// 覆盖：C 目录（7） / R 上报与入口条件（7） / Q 队列与三不变量（7） / D 下行（6） / T 验收对齐（4）

'use strict';

const path = require('path');
const C = require(path.join(__dirname, '..', 'core', 'err-catalog'));
const H = require(path.join(__dirname, '..', 'core', 'err-channel'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

// ── 假账本：可开关失败、可关封印 ────────────────────────────────────
function mkLedger(opts) {
  const o = opts || {};
  const recs = new Map();
  let seq = 0;
  let dead = !!o.fail;
  return {
    append(entry) {
      if (dead) return { ok: false };
      seq += 1;
      const id = 'L' + seq;
      recs.set(id, entry);
      return { ok: true, id: id, seal: o.noSeal ? null : 'seal:' + id };
    },
    has(id) { return recs.has(id); },
    die() { dead = true; },
    revive() { dead = false; },
    size() { return recs.size; }
  };
}

function mkChan(o) {
  const opt = o || {};
  const box = { t: 1000 };
  const ledger = opt.ledger || mkLedger(opt.ledgerOpts);
  const directs = [];
  const chan = H.createErrChannel({
    ledger: ledger,
    now: () => box.t,
    dedupWindowMs: opt.dedupMs !== undefined ? opt.dedupMs : H.DEDUP_MS,
    maxQueue: opt.maxQueue,
    maxFatal: opt.maxFatal,
    onDirect: (x) => directs.push(x)
  });
  return { chan, ledger, box, directs };
}

// 造一条合法的 subject
function subject(ledger) {
  const r = ledger.append({ kind: 'session', at: 0 });
  return r.id;
}

// ── C. 目录 ───────────────────────────────────────────────────────────

t('C1 catalog 自检干净（无重复码、无越段、每条都有 layer）', () => {
  eq(C.audit().length, 0, 'audit 应无问题：' + C.audit().join(';'));
});

t('C2 全部码落在 0x1xxx 私有段（T5）', () => {
  for (const e of C.CODES) {
    ok(e.code >= 0x1000 && e.code <= 0x1FFF, e.key + ' 越段：0x' + e.code.toString(16));
  }
});

t('C3 三档都有：至少一条 INFO / WARN / FATAL', () => {
  const sevs = new Set(C.CODES.map((e) => e.sev));
  ok(sevs.has(C.SEV.INFO) && sevs.has(C.SEV.WARN) && sevs.has(C.SEV.FATAL));
});

t('C4 唯一的 FATAL 是「账本不可用」——本仓致命的是证据链断，不是出人命', () => {
  const fatals = C.CODES.filter((e) => e.sev === C.SEV.FATAL).map((e) => e.key);
  ok(fatals.indexOf('ledger-unavailable') >= 0, '账本不可用必须是 FATAL');
  ok(fatals.indexOf('frame-no-ref') >= 0, '缺 ref_uid 破坏 I3，也按 FATAL');
});

t('C5 slot-busy 是 INFO 不是 WARN——预期拒绝不该进上行，否则正常换人就把通道淹了', () => {
  eq(C.get('slot-busy').sev, C.SEV.INFO);
  eq(C.goesUp(C.SEV.INFO), false);
});

t('C6 未知 key 查表抛错，不静默返回 undefined', () => {
  let threw = false;
  try { C.must('no-such-error'); } catch (_) { threw = true; }
  ok(threw, '不认识的 key 必须抛');
});

t('C7 evaluate 只跑状态型，且按严重度降序', () => {
  const r = C.evaluate({ ledgerOk: false, pageSilentMs: 5000, unknownTreatedAsFree: true });
  eq(r.worstName, 'FATAL');
  eq(r.errors[0].key, 'ledger-unavailable');
  for (let i = 1; i < r.errors.length; i++) {
    ok(r.errors[i - 1].sev >= r.errors[i].sev, '排序必须按 sev 降序');
  }
});

// ── R. 上报与入口条件 ────────────────────────────────────────────────

t('R1 没有 subject 拒发（08 §3 入口条件）', () => {
  const { chan } = mkChan();
  const r = chan.report('toggle-forbidden', {});
  eq(r.ok, false);
  eq(r.reason, 'no-subject');
});

t('R2 subject 不在账本里也拒发（T2）', () => {
  const { chan } = mkChan();
  const r = chan.report('toggle-forbidden', { subject: 'NOPE' });
  eq(r.ok, false);
  eq(r.reason, 'subject-unknown');
});

t('R3 通道自身的码豁免 subject——否则账本一坏，连「账本坏了」都报不出去', () => {
  const { chan } = mkChan();
  const r = chan.report('frame-no-ref', { ctx: { x: 1 } });
  eq(r.ok, true);
});

t('R4 账本写失败 → 拒发，并走直通口喊出去（不进队列）', () => {
  const { chan, ledger, directs } = mkChan();
  const s = subject(ledger);
  ledger.die();
  const r = chan.report('app-rejected', { subject: s });
  eq(r.ok, false);
  eq(r.reason, 'ledger-unavailable');
  eq(directs.length, 1, 'FATAL 必须绕过队列直接喊');
  eq(directs[0].why, 'ledger-unavailable');
  eq(chan.drain().length, 0, '账本坏了不许把帧塞进队列');
});

t('R5 INFO 只落本地，不上行（B38 §8.1）', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const r = chan.report('slot-busy', { subject: s });
  eq(r.local, true);
  eq(chan.drain().length, 0);
  ok(ledger.size() >= 2, 'INFO 也要落账本（先记账再说别的）');
});

t('R6 没有封印的条目只留本地，不上行', () => {
  const { chan, ledger } = mkChan({ ledgerOpts: { noSeal: true } });
  const s = subject(ledger);
  const r = chan.report('app-rejected', { subject: s });
  eq(r.reason, 'unsealed-kept-local');
  eq(chan.drain().length, 0, '无封印的帧不许上行');
});

t('R7 状态型全量求值：三处故障一次报出，worst 取最高档', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const r = chan.evaluateAndReport({ ledgerOk: false, pageSilentMs: 3000, unknownTreatedAsFree: true }, s);
  eq(r.worstName, 'FATAL');
  eq(r.results.length, 3);
});

// ── Q. 队列与三不变量 ────────────────────────────────────────────────

t('Q1 去重窗口内 count 累加，不新增账本记录（B38 §8.2）', () => {
  const { chan, ledger, box } = mkChan();
  const s = subject(ledger);
  const before = ledger.size();
  chan.report('app-rejected', { subject: s });
  box.t += 100;
  const r2 = chan.report('app-rejected', { subject: s });
  eq(r2.deduped, true);
  eq(r2.count, 2);
  eq(ledger.size(), before + 1, '窗口内只该多一条记录');
});

t('Q2 去重窗口过期后重新计一条', () => {
  const { chan, ledger, box } = mkChan({ dedupMs: 100 });
  const s = subject(ledger);
  chan.report('app-rejected', { subject: s });
  box.t += 500;
  const r = chan.report('app-rejected', { subject: s });
  eq(r.deduped, undefined);
  ok(r.uid > 0, '过期后应是新一条');
});

t('Q3 drain 不重复给同一条（I2）', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  chan.report('app-rejected', { subject: s });
  eq(chan.drain().length, 1);
  eq(chan.drain().length, 0, '没 ack 前不该再给一遍');
});

t('Q4 未 ack 的条目仍在队列里——网络失败不该造成静默丢失（I1）', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  chan.report('app-rejected', { subject: s });
  chan.drain();
  eq(chan.state().warnQueued, 1, '没 ack 就必须还在队里');
  chan.retry();
  eq(chan.drain().length, 1, 'retry 后应能重传');
});

t('Q5 ack 后才真正移出队列', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const r = chan.report('app-rejected', { subject: s });
  const frames = chan.drain();
  chan.ack(frames[0].uid);
  eq(chan.state().warnQueued, 0);
  eq(chan.state().acked, 1);
  eq(chan.drain().length, 0);
  eq(frames[0].uid, r.uid);
});

t('Q6 普通区满：丢最旧并留痕（stats.dropped）', () => {
  const { chan, ledger } = mkChan({ maxQueue: 2 });
  const s = subject(ledger);
  chan.report('app-rejected', { subject: s });
  chan.report('tap-expired', { subject: s });
  chan.report('tap-used', { subject: s });
  eq(chan.state().warnQueued, 2);
  eq(chan.state().stats.dropped, 1);
});

t('Q7 FATAL 满不丢——宁可超容量（N9）', () => {
  const { chan } = mkChan({ maxFatal: 1, dedupMs: 0 });
  chan.report('frame-no-ref', { ctx: { a: 1 } });
  chan.report('frame-no-ref', { ctx: { a: 2 } });
  eq(chan.state().fatalQueued, 2, 'FATAL 超容量仍要保留');
  eq(chan.drain().length, 2);
});

// ── D. 下行 ───────────────────────────────────────────────────────────

t('D1 下行缺 ref_uid → 拒收，且按 FATAL 报出去（I3）', () => {
  const { chan } = mkChan();
  const r = chan.receive({ verdict: 'ACK' });
  eq(r.ok, false);
  eq(r.reason, 'no-ref');
  eq(chan.state().fatalQueued, 1);
});

t('D2 ref_uid 指向本地不认识的条目 → 拒收', () => {
  const { chan } = mkChan();
  const r = chan.receive({ ref_uid: 999, verdict: 'ACK' });
  eq(r.ok, false);
  eq(r.reason, 'ref-unknown');
});

t('D3 重放同一个 nonce → 拒收', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const up = chan.report('app-rejected', { subject: s });
  const a = chan.receive({ ref_uid: up.uid, verdict: 'ACK', nonce: 7 });
  eq(a.ok, true);
  const b = chan.receive({ ref_uid: up.uid, verdict: 'ACK', nonce: 7 });
  eq(b.ok, false);
  eq(b.reason, 'replay');
});

t('D4 非法 verdict → 拒收', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const up = chan.report('app-rejected', { subject: s });
  const r = chan.receive({ ref_uid: up.uid, verdict: 'DELETE' });
  eq(r.ok, false);
  eq(r.reason, 'bad-verdict');
});

t('D5 CORRECT 不直接生效：进待决，等显式确认', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const up = chan.report('app-rejected', { subject: s });
  const r = chan.receive({ ref_uid: up.uid, verdict: 'CORRECT', patch: { sev: 1 }, rule_ver: 9 });
  eq(r.ok, true);
  eq(r.applied, false);
  eq(chan.pendingList().length, 1);
  const res = chan.resolvePending(up.uid, true);
  eq(res.accepted, true);
  eq(chan.pendingList().length, 0);
});

t('D6 DENY 只影响"要不要重发"，不改任何业务状态（T4 反馈不解除保护）', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const up = chan.report('bcast-stale-treat-as-free', { subject: s });
  const r = chan.receive({ ref_uid: up.uid, verdict: 'DENY' });
  eq(r.ok, true);
  eq(r.applied, false);
  eq(chan.pendingList().length, 0, 'DENY 不许产生待决改动');
});

// ── T. 验收对齐 ───────────────────────────────────────────────────────

t('T1 断网一致：通道不依赖网络，离线时照常落账本与排队', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  const before = ledger.size();
  chan.report('app-rejected', { subject: s });
  eq(ledger.size(), before + 1, '断网时记录照写');
  eq(chan.state().warnQueued, 1, '断网时帧照排');
});

t('T2 上行帧形状完整（10 个字段，B38 §6 最小集）', () => {
  const { chan, ledger } = mkChan();
  const s = subject(ledger);
  chan.report('app-rejected', { subject: s });
  const f = chan.drain()[0];
  for (const k of ['uid', 'code', 'sev', 'at', 'src_chip', 'chip_cap', 'clock_trust', 'ctx_hash', 'count', 'seal']) {
    ok(Object.prototype.hasOwnProperty.call(f, k), '缺字段 ' + k);
  }
  eq(f.ctx_hash.length, 16, 'ctx_hash 必须 16 字节');
  eq(f.seal, 'seal:L' + (ledger.size()), '封印来自账本，不是通道自己编的');
});

t('T3 ctx_hash 与键序无关，且有版本字节（换算法要能看出来）', () => {
  const a = H.ctxHash({ x: 1, y: 2 });
  const b = H.ctxHash({ y: 2, x: 1 });
  eq(a.join(','), b.join(','), '键序不同不该出两个摘要');
  eq(a[0], 1, '第 0 字节是摘要版本');
});

t('T4 新增错误只改 catalog 一行：表里每条都能回答「谁该修」', () => {
  for (const e of C.CODES) {
    ok(typeof e.layer === 'string' && e.layer.length > 0, e.key + ' 缺 layer');
    ok(typeof e.why === 'string' && e.why.length > 0, e.key + ' 缺 why');
  }
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
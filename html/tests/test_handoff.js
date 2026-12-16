// tests/test_handoff.js — 双灯无缝接续：幂等 / epoch 围栏 / 时间重锚 / TTL / 扇出同步
//
// 依据：doc/🟠-decision/05-双灯无缝接续.md（§3 失效模式表 §6 判据）
//
// 覆盖：S 会话与幂等（4） / E 围栏（5） / T 重锚（5） / X TTL 与迟到（3） / F 扇出与同步（4） / W 写权（2）

'use strict';

const path = require('path');
const H = require(path.join(__dirname, '..', 'core', 'handoff'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function notOk(v, msg) { if (v) throw new Error(msg || '断言失败（应为假）'); }

const MIN = 60 * 1000;

function mk(over) {
  const base = {
    v: 1,
    sessionId: 's-01',
    epoch: 0,
    seq: 1,
    app: 'pomodoro',
    phase: 'focus',
    curve: { type: 'ramp', from: 100, to: 0 },
    remainingMs: 25 * MIN,
    ttlMs: 30 * MIN,
    issuedAt: 1000
  };
  return Object.assign(base, over || {});
}

// ── S. 会话身份与幂等 ─────────────────────────────────────────────────
t('S1 三条合法意图串起来：同一会话、seq 递增、每次都 run', () => {
  let st = H.createState(null);
  const r1 = H.accept(st, mk({ seq: 1 }), 0);
  eq(r1.action, H.ACTION.RUN); st = r1.state;
  const r2 = H.accept(st, mk({ seq: 2 }), 1000);
  eq(r2.action, H.ACTION.RUN); st = r2.state;
  eq(st.seq, 2); eq(st.sessionId, 's-01'); eq(st.remainingMs, 25 * MIN);
});

t('S2 同一条意图重投 5 次：只执行 1 次，其余 ignore-dup（灯不许因重发而抖）', () => {
  let st = H.accept(H.createState(null), mk(), 0).state;
  for (let i = 0; i < 5; i++) {
    const r = H.accept(st, mk(), 100 + i);
    eq(r.action, H.ACTION.IGNORE_DUP, '第 ' + (i + 2) + ' 次应判重');
    st = r.state;
  }
  eq(st.seq, 1);
});

t('S3 幂等键 = sessionId|epoch|seq；seq 变即新意图', () => {
  eq(H.intentId(mk()), 's-01|0|1');
  eq(H.intentId(mk({ epoch: 2, seq: 9 })), 's-01|2|9');
  const a = H.intentId(mk({ seq: 1 }));
  const b = H.intentId(mk({ seq: 2 }));
  notOk(a === b);
});

t('S4 幂等表定容：超容量后最老的 key 被淘汰（内存不涨）', () => {
  const tb = H.createSeenTable(3);
  ok(tb.mark('a')); ok(tb.mark('b')); ok(tb.mark('c'));
  eq(tb.size(), 3);
  ok(tb.mark('d'), 'd 是新 key');
  eq(tb.size(), 3, '始终不超过容量');
  notOk(tb.has('a'), 'a 是最老的，已被淘汰');
  ok(tb.mark('a'), 'a 被淘汰后视为新 key');
  eq(tb.size(), 3);
  notOk(tb.has('b'), 'b 被这一轮挤掉');
  ok(tb.has('c') && tb.has('d') && tb.has('a'), '剩下三个是最近标记的');
  notOk(tb.mark('d'), 'd 还在表里 → 判重');
});

// ── E. epoch 围栏 ─────────────────────────────────────────────────────
t('E1 更高 epoch 到达：take-over，旧的立即失权', () => {
  let st = H.createState(null);
  st = H.accept(st, mk({ epoch: 0, seq: 1 }), 0).state;
  const r = H.accept(st, mk({ epoch: 1, seq: 2 }), 5000);
  eq(r.action, H.ACTION.TAKE_OVER);
  eq(r.state.epoch, 1);
  // 旧 epoch 再想写 → 拒
  eq(H.canWrite(r.state, { epoch: 0, seq: 3 }).ok, false);
  eq(H.canWrite(r.state, { epoch: 0, seq: 3 }).reason, H.REASON.STALE_EPOCH);
});

t('E2 更低 epoch 的迟到指令：reject-stale，哪怕 seq 更大也不执行', () => {
  let st = H.createState(null);
  st = H.accept(st, mk({ epoch: 3, seq: 50 }), 0).state;
  const r = H.accept(st, mk({ epoch: 2, seq: 999 }), 100);
  eq(r.action, H.ACTION.REJECT_STALE);
  eq(r.reason, H.REASON.STALE_EPOCH);
  eq(r.state.epoch, 3, '状态不许被旧世代改写');
  eq(r.state.seq, 50);
});

t('E3 跨会话（串台）直接拒：两盏灯被不同会话驱动 = 两套账的起点', () => {
  const st = H.accept(H.createState(null), mk({ sessionId: 's-01' }), 0).state;
  const r = H.accept(st, mk({ sessionId: 's-99', epoch: 9 }), 10);
  eq(r.action, H.ACTION.REJECT_SESSION);
  eq(r.reason, H.REASON.SESSION_MISMATCH);
  eq(r.state.sessionId, 's-01');
});

t('E4 同 epoch 重复投递不会把 epoch 抬高（重发 ≠ 交接）', () => {
  let st = H.createState(null);
  st = H.accept(st, mk({ epoch: 1, seq: 4 }), 0).state;
  const r = H.accept(st, mk({ epoch: 1, seq: 4 }), 50);
  eq(r.action, H.ACTION.IGNORE_DUP);
  eq(r.state.epoch, 1);
});

t('E5 handoff：epoch+1、seq+1、记录新 owner', () => {
  const it = mk({ epoch: 2, seq: 7 });
  const n = H.handoff(it, 'lamp-study');
  eq(n.epoch, 3); eq(n.seq, 8); eq(n.owner, 'lamp-study');
  eq(n.sessionId, it.sessionId, '会话不随交接改变');
  eq(n.remainingMs, it.remainingMs);
});

// ── T. 时间重锚 ───────────────────────────────────────────────────────
t('T1 reattach 扣掉已跑时间：25min 跑 8min → 剩 17min', () => {
  const n = H.reattach(mk({ remainingMs: 25 * MIN }), 8 * MIN);
  eq(n.remainingMs, 17 * MIN);
  eq(n.epoch, 0, '同一呈现权，epoch 不变');
  eq(n.seq, 2, 'seq 前进');
  eq(n.reattachedFrom, 's-01|0|1');
});

t('T2 误差不累积：连着重锚 10 次 ≡ 一次重锚 10 分钟', () => {
  let it = mk({ remainingMs: 25 * MIN });
  for (let i = 0; i < 10; i++) it = H.reattach(it, MIN);
  const once = H.reattach(mk({ remainingMs: 25 * MIN }), 10 * MIN);
  eq(it.remainingMs, once.remainingMs);
  eq(it.remainingMs, 15 * MIN);
});

t('T3 扣到 0 以下按最小可执行片段收尾（不许给灯一个负数）', () => {
  const n = H.reattach(mk({ remainingMs: 5 * MIN }), 6 * MIN);
  eq(n.remainingMs, H.REMAIN.min);
  ok(n.remainingMs > 0);
});

t('T4 TTL 随 remaining 重算，且永远 ≥ remaining（否则正常番茄被误判超时）', () => {
  const n = H.reattach(mk({ remainingMs: 25 * MIN, ttlMs: 30 * MIN }), 20 * MIN);
  ok(n.ttlMs >= n.remainingMs);
  const tiny = H.reattach(mk({ remainingMs: 25 * MIN }), 24 * MIN);
  ok(tiny.ttlMs >= tiny.remainingMs + H.TTL_BUFFER.min - 1, '至少留 60 秒缓冲');
});

t('T5 reattach 后的意图仍然合法（能过 verify）', () => {
  const n = H.reattach(mk(), 3 * MIN);
  const v = H.verify(n);
  ok(v.ok, JSON.stringify(v.errors));
});

// ── X. TTL 与迟到 ─────────────────────────────────────────────────────
t('X1 TTL 太短（ttl < remaining）→ 形状非法，不进执行', () => {
  const v = H.verify(mk({ remainingMs: 25 * MIN, ttlMs: 10 * MIN }));
  notOk(v.ok);
  ok(v.errors.some((e) => e.indexOf('ttlMs') >= 0));
});

t('X2 remainingMs 越界（负数 / 超过 4 小时）→ 拒', () => {
  notOk(H.verify(mk({ remainingMs: 0 })).ok);
  notOk(H.verify(mk({ remainingMs: 5 * 60 * MIN })).ok);
});

t('X3 形状非法的意图：reject-bad，且带出具体哪几条不合格', () => {
  const r = H.accept(H.createState(null), { v: 1, sessionId: 'x' }, 0);
  eq(r.action, H.ACTION.REJECT_BAD);
  eq(r.reason, H.REASON.BAD_SHAPE);
  ok(Array.isArray(r.errors) && r.errors.length >= 4);
});

// ── F. 扇出与同步 ─────────────────────────────────────────────────────
t('F1 一条意图扇出到两盏灯：remaining 完全相同，各自以收到时刻为锚', () => {
  const it = mk({ remainingMs: 18 * MIN });
  const plan = H.planFanout(it, ['lamp-studio', 'lamp-study']);
  eq(plan.length, 2);
  eq(plan[0].intent.remainingMs, plan[1].intent.remainingMs);
  eq(plan[0].intent.intentId, plan[1].intent.intentId, '同一条意图，同一个键');
  ok(plan[0].anchorsOnReceipt && plan[1].anchorsOnReceipt);
});

t('F2 传输时延造成的进度差是毫秒级：30ms 偏差在容差内', () => {
  const plan = H.planFanout(mk({ remainingMs: 18 * MIN }), ['a', 'b']);
  const a = H.reattach(plan[0].intent, 30);   // a 先到，多跑了 30ms
  const b = plan[1].intent;                    // b 刚到
  const d = H.skewMs(a, b);
  eq(d, 30);
  ok(H.withinTolerance(d, 1000));
});

t('F3 真正的漂移（无重锚、各跑各的）会超容差——这就是必须重锚的理由', () => {
  ok(H.withinTolerance(800, 1000));
  notOk(H.withinTolerance(8000, 1000), '8 秒的进度差人眼能看出来');
});

t('F4 缺 one 端时扇出为空数组，不报错（单灯照跑）', () => {
  eq(H.planFanout(mk(), []).length, 0);
  eq(H.planFanout(mk(), null).length, 0);
  eq(H.planFanout(mk(), ['only']).length, 1);
});

// ── W. 写权 ───────────────────────────────────────────────────────────
t('W1 只有当前 epoch 能写；seq 落后（缺口）也拒', () => {
  const st = H.accept(H.createState(null), mk({ epoch: 1, seq: 5 }), 0).state;
  eq(H.canWrite(st, { epoch: 1, seq: 5 }).ok, true);
  eq(H.canWrite(st, { epoch: 1, seq: 3 }).reason, H.REASON.SEQ_GAP);
  eq(H.canWrite(st, { epoch: 2, seq: 6 }).reason, H.REASON.STALE_EPOCH);
});

t('W2 未接过任何意图（epoch=-1）时任何人都不能写', () => {
  const st = H.createState('s-01');
  eq(H.canWrite(st, { epoch: 0, seq: 0 }).reason, H.REASON.NOT_OWNER);
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
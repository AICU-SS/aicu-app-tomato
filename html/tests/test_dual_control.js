// tests/test_dual_control.js — 双开双控：目标状态语义 / CAS / 回显过滤 / 离线合并
//
// 依据：doc/🟠-decision/05-双灯无缝接续.md §11–§14
//
// 覆盖：D 双控基本（5） / C CAS 冲突（4） / E 回显（3） / O 离线合并（4） / B 禁止项（3）

'use strict';

const path = require('path');
const D = require(path.join(__dirname, '..', 'core', 'dual-control'));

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

const A = D.pointId('button', 'lamp-studio');   // 工作室灯的物理键
const B = D.pointId('button', 'lamp-study');    // 书房灯的物理键
const P = D.pointId('app', 'phone');            // 手机

// ── D. 双控基本：两个点操作同一负载，没有主从 ──────────────────────────
t('D1 任一控制点按开始，负载就进 running（不区分谁是主）', () => {
  let ld = D.createLoad({ sessionId: 's1' });
  const r1 = D.press(ld, { point: A, op: 'start' });
  eq(r1.disposition, D.DISP.APPLIED);
  eq(r1.load.state, D.STATE.RUNNING);
  eq(r1.load.lastPoint, A);
  // 换另一侧的键按暂停，一样生效
  const r2 = D.press(r1.load, { point: B, op: 'pause' });
  eq(r2.disposition, D.DISP.APPLIED);
  eq(r2.load.state, D.STATE.PAUSED);
  eq(r2.load.lastPoint, B);
});

t('D2 三个控制点（两盏灯的键 + 手机）都能改同一状态', () => {
  let ld = D.createLoad({ sessionId: 's1' });
  ld = D.press(ld, { point: A, op: 'start' }).load;
  ld = D.press(ld, { point: P, op: 'pause' }).load;
  eq(ld.state, D.STATE.PAUSED);
  ld = D.press(ld, { point: B, op: 'resume' }).load;
  eq(ld.state, D.STATE.RUNNING);
  eq(ld.seq, 3, '三次生效 = seq 三次前进');
});

t('D3 目标状态相同 → noop 合并，不报冲突、不推进 seq', () => {
  let ld = D.createLoad({ sessionId: 's1', state: 'running' });
  const r = D.press(ld, { point: B, op: 'pause' });
  eq(r.disposition, D.DISP.APPLIED);
  ld = r.load;
  const again = D.press(ld, { point: A, op: 'pause' });   // 另一侧也按了暂停
  eq(again.disposition, D.DISP.NOOP, '两个人同时按暂停是同一件事');
  eq(again.load.seq, ld.seq, 'seq 不前移');
  eq(again.load.lastPoint, B, '归属仍是先按的那个点');
});

t('D4 start 与 resume 是同一目标状态（两个词便于界面用）', () => {
  eq(D.OP_STATE.start, D.STATE.RUNNING);
  eq(D.OP_STATE.resume, D.STATE.RUNNING);
  let ld = D.createLoad({ state: 'paused' });
  eq(D.press(ld, { point: A, op: 'resume' }).load.state, D.STATE.RUNNING);
  let ld2 = D.createLoad({ state: 'idle' });
  eq(D.press(ld2, { point: A, op: 'start' }).load.state, D.STATE.RUNNING);
});

t('D5 finish 与 abort 都到 ended，但 lastOp 区分（记录里不能混）', () => {
  let ld = D.createLoad({ state: 'running' });
  const f = D.press(ld, { point: A, op: 'finish' });
  eq(f.load.state, D.STATE.ENDED); eq(f.load.lastOp, 'finish');
  const ab = D.press(D.createLoad({ state: 'running' }), { point: B, op: 'abort' });
  eq(ab.load.state, D.STATE.ENDED); eq(ab.load.lastOp, 'abort');
});

// ── C. CAS：期间被别人改过就拒绝，并回执真实状态 ──────────────────────
t('C1 expectedSeq 匹配 → 生效', () => {
  const ld = D.createLoad({ sessionId: 's1', seq: 4, state: 'running' });
  const r = D.press(ld, { point: B, op: 'pause', expectedSeq: 4 });
  eq(r.disposition, D.DISP.APPLIED);
  eq(r.load.seq, 5);
});

t('C2 expectedSeq 落后（另一侧先按了）→ conflict + 回执，不执行', () => {
  let ld = D.createLoad({ sessionId: 's1', seq: 4, state: 'running' });
  ld = D.press(ld, { point: A, op: 'pause', expectedSeq: 4 }).load;  // 工作室先按
  const r = D.press(ld, { point: B, op: 'finish', expectedSeq: 4 }); // 书房晚一步
  eq(r.disposition, D.DISP.CONFLICT);
  eq(r.reason, D.REASON.CONFLICT_LOST);
  eq(r.load.state, D.STATE.PAUSED, '状态不许被落后的那次改写');
  eq(r.echo.seq, 5, '必须回执真实 seq，界面才能重绘');
  eq(r.echo.lastPoint, A, '回执里要说清是谁改的');
});

t('C3 不给 expectedSeq 视为不过问版本（单点本地场景）', () => {
  const ld = D.createLoad({ seq: 9, state: 'running' });
  eq(D.press(ld, { point: A, op: 'pause' }).disposition, D.DISP.APPLIED);
});

t('C4 CAS 失败不推进 seq，也不改 lastPoint', () => {
  const ld = D.createLoad({ seq: 2, state: 'running', lastPoint: A });
  const r = D.press(ld, { point: B, op: 'pause', expectedSeq: 1 });
  eq(r.load.seq, 2);
  eq(r.load.lastPoint, A);
});

// ── E. 回显：屏幕只接受不比已知更旧的状态 ──────────────────────────────
t('E1 更新的回显接受，更旧的拒绝（防止界面来回跳）', () => {
  eq(D.acceptEcho(3, { seq: 5, state: 'paused' }).accept, true);
  const stale = D.acceptEcho(5, { seq: 3, state: 'running' });
  eq(stale.accept, false);
  eq(stale.reason, D.REASON.SEQ_STALE);
});

t('E2 同 seq 接受（自己那次写的回执要能显示）', () => {
  eq(D.acceptEcho(5, { seq: 5, state: 'paused' }).accept, true);
});

t('E3 缺 seq 的回显不许接受（来源不明）', () => {
  notOk(D.acceptEcho(1, { state: 'paused' }).accept);
  notOk(D.acceptEcho(1, null).accept);
});

// ── O. 离线合并：断网期两边各按一次 ───────────────────────────────────
t('O1 更严者胜：一边按结束、一边按暂停 → 结束，并且丢弃要留痕', () => {
  const a = { point: A, state: 'paused', seq: 5 };
  const b = { point: B, state: 'ended', seq: 6 };
  const m = D.mergeOffline(a, b);
  eq(m.state, 'ended');
  eq(m.winner, B);
  eq(m.dropped.length, 1);
  eq(m.dropped[0].point, A);
  eq(m.dropped[0].reason, 'stricter-wins');
});

t('O2 同状态合并成一条，不算冲突', () => {
  const m = D.mergeOffline({ point: A, state: 'paused', seq: 3 }, { point: B, state: 'paused', seq: 4 });
  eq(m.state, 'paused');
  eq(m.dropped.length, 0);
  eq(m.reason, 'same-state');
  eq(m.winner, B, '同状态时按 seq 大的一侧归属');
});

t('O3 运行 vs 暂停 → 暂停胜（更严），不是"后到者胜"', () => {
  const m = D.mergeOffline({ point: B, state: 'running', seq: 9 }, { point: A, state: 'paused', seq: 2 });
  eq(m.state, 'paused');
  ok(D.STRICTNESS.paused > D.STRICTNESS.running);
  ok(D.STRICTNESS.ended > D.STRICTNESS.paused);
});

t('O4 非法输入不崩，返回可判读结果', () => {
  const m = D.mergeOffline(null, { point: A, state: 'paused' });
  eq(m.state, null);
  ok(m.reason);
});

// ── B. 禁止项：toggle 与终态 ──────────────────────────────────────────
t('B1 toggle 明确拒绝（这是双控最典型的坑）', () => {
  const ld = D.createLoad({ state: 'running' });
  const r = D.press(ld, { point: A, op: 'toggle' });
  eq(r.disposition, D.DISP.FORBIDDEN);
  eq(r.reason, D.REASON.TOGGLE_FORBIDDEN);
  eq(r.load.state, 'running', '状态不动');
});

t('B2 ended 是终态：再按开始拒（要新会话，不许复活）', () => {
  const ld = D.createLoad({ state: 'ended', seq: 7 });
  const r = D.press(ld, { point: B, op: 'start' });
  eq(r.disposition, D.DISP.FORBIDDEN);
  eq(r.reason, D.REASON.ENDED_LOCKED);
  eq(r.load.seq, 7);
});

t('B3 未知 op / 缺 point 都拒，且区分原因', () => {
  const ld = D.createLoad({ state: 'running' });
  eq(D.press(ld, { point: A, op: 'reboot' }).reason, D.REASON.BAD_OP);
  eq(D.press(ld, { op: 'pause' }).reason, D.REASON.BAD_POINT);
});

t('B4 可逆动作判定：运行/暂停可断连续跑，结束不可逆', () => {
  ok(D.isReversible('start'));
  ok(D.isReversible('pause'));
  notOk(D.isReversible('finish'));
  notOk(D.isReversible('abort'));
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
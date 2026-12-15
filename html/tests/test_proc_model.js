// tests/test_proc_model.js — M8 S-A proc 契约层：注册表 / 封套归一化 / 派生 / 生命周期 / at 预约 / 双消费对拍
//
// 依据：doc/AICU-SS-番茄灯PC侧proc进程与双proc架构-2026-10-21.md §5/§6
// 定时器/时钟全部注入（假定时器手动 tick，无真实句柄，不会泄漏挂起）；末尾 process.exit。

'use strict';

const schema = require('../core/schema');
const {
  PROC_REGISTRY_VERSION, PROCS, TRUST, TRUST_STATES,
  isKnownProc, getProc, listProcs, procForSource,
  normalizeProcEvent, wrapEvent, createAtScheduler, createProc
} = require('../core/proc-model');

let pass = 0, fail = 0;
function ok(name) { pass++; console.log('ok - ' + name); }
function notOk(name, err) { fail++; console.log('not ok - ' + name + (err ? ' (' + err + ')' : '')); }
function throws(fn, name) {
  try { fn(); notOk(name, '未抛错'); } catch (e) { ok(name); }
}

// 假定时器（一次性语义，对齐真实 setTimeout：tick 触发后即出队；
// interval 型 fake 在 test_sensor_flow 另用——两者不可混用）
function makeFakeTimers() {
  let cbs = [];
  let id = 0;
  const setTimeout = (fn) => { const h = ++id; cbs.push({ h: h, fn: fn }); return h; };
  const clearTimeout = (h) => { cbs = cbs.filter(c => c.h !== h); };
  const tickAll = (n) => {
    for (let i = 0; i < n; i++) {
      const snapshot = cbs.slice();
      cbs = [];                       // 一次性：本轮触发后即出队（重注册的下轮才响应）
      snapshot.forEach(c => c.fn());
    }
  };
  return { setTimeout, clearTimeout, tickAll, pending: () => cbs.length };
}

// 假时钟
let clock = 1700000000000;
const now = () => clock;

// ===== A 注册表（版本化 + 冻结 + 白名单 + 反向映射） =====
(function testRegistry() {
  const ids = listProcs();
  if (ids.length === 5 && ids.indexOf('proc_pir') >= 0 && ids.indexOf('proc_led') >= 0) {
    ok('A1 注册表含 5 个 proc（四传感一执行）');
  } else {
    notOk('A1 注册表', ids.join(','));
  }
  if (PROC_REGISTRY_VERSION === 1 && Object.isFrozen(PROCS) && Object.isFrozen(PROCS.proc_pir) &&
      Object.isFrozen(PROCS.proc_pir.sources)) {
    ok('A2 注册表冻结 + 版本号 v1');
  } else {
    notOk('A2 冻结/版本');
  }
  if (isKnownProc('proc_mic') && !isKnownProc('pid_a') && !isKnownProc('proc_hack') && !isKnownProc(42)) {
    ok('A3 isKnownProc 白名单（旧 pid 标识符与非字符串均拒）');
  } else {
    notOk('A3 白名单');
  }
  throws(() => getProc('proc_hack'), 'A4 getProc 未知 id 抛错');
  if (procForSource(schema.BREAK_SOURCES.PIR_ENTER) === 'proc_pir' &&
      procForSource(schema.BREAK_SOURCES.PIR_LEAVE) === 'proc_pir' &&
      procForSource(schema.BREAK_SOURCES.MIC_VOICE) === 'proc_mic' &&
      procForSource(schema.BREAK_SOURCES.MIC_NOISE) === 'proc_mic' &&
      procForSource(schema.BREAK_SOURCES.TOUCH) === 'proc_touch' &&
      procForSource(schema.BREAK_SOURCES.BUTTON) === 'proc_button') {
    ok('A5 procForSource 反向映射（六源全归属）');
  } else {
    notOk('A5 反向映射');
  }
  if (procForSource('HACK') === null && procForSource(undefined) === null) {
    ok('A6 未收录 source 返回 null（防串台第一道闸）');
  } else {
    notOk('A6 防串台');
  }
  if (PROCS.proc_led.kind === 'actuator' && PROCS.proc_led.sources.length === 0 &&
      PROCS.proc_pir.kind === 'sensor') {
    ok('A7 proc_led 为写向执行端点（无传感来源）');
  } else {
    notOk('A7 proc_led');
  }
})();

// ===== B 封套归一化（完整通过 / 缺省默认 / 四类防御） =====
(function testNormalize() {
  const env = normalizeProcEvent({
    proc_id: 'proc_pir', seq: 7, source: schema.BREAK_SOURCES.PIR_ENTER,
    t: 1234, duration_s: 5, recover_s: 20, ts_device: 999, trust: TRUST.TRUSTED
  });
  if (env.proc_id === 'proc_pir' && env.seq === 7 && env.t === 1234 &&
      env.duration_s === 5 && env.recover_s === 20 && env.ts_device === 999 && env.trust === 'trusted') {
    ok('B1 完整封套八字段原样通过');
  } else {
    notOk('B1 完整封套', JSON.stringify(env));
  }
  const d = normalizeProcEvent({ proc_id: 'proc_button', source: schema.BREAK_SOURCES.BUTTON });
  if (d.seq === null && d.t === 0 && d.duration_s === 0 && d.recover_s === null &&
      d.ts_device === null && d.trust === TRUST.UNKNOWN) {
    ok('B2 缺省补默认（seq=null / t=0 / recover=null / trust=unknown）');
  } else {
    notOk('B2 缺省', JSON.stringify(d));
  }
  throws(() => normalizeProcEvent({ proc_id: 'pid_a', source: schema.BREAK_SOURCES.BUTTON }),
    'B3 旧 pid 标识符被拒（术语迁移后不兼容，逼升级）');
  throws(() => normalizeProcEvent({ proc_id: 'proc_led', source: schema.BREAK_SOURCES.PIR_ENTER }),
    'B4 proc_led 收传感事件即拒（防串台）');
  throws(() => normalizeProcEvent({ proc_id: 'proc_pir', source: 'HACK' }), 'B5 非法 source 抛错');
  throws(() => normalizeProcEvent({ proc_id: 'proc_pir', source: schema.BREAK_SOURCES.PIR_ENTER, seq: -1 }),
    'B6 seq 负数抛错');
  throws(() => normalizeProcEvent({ proc_id: 'proc_pir', source: schema.BREAK_SOURCES.PIR_ENTER, seq: 1.5 }),
    'B7 seq 非整数抛错');
  throws(() => normalizeProcEvent({ proc_id: 'proc_pir', source: schema.BREAK_SOURCES.PIR_ENTER, trust: 'maybe' }),
    'B8 非法 trust 抛错');
  if (TRUST_STATES.length === 3 && TRUST_STATES.indexOf('stale') >= 0) {
    ok('B9 TRUST 三态（trusted/stale/unknown）');
  } else {
    notOk('B9 TRUST 三态', TRUST_STATES.join(','));
  }
})();

// ===== C wrapEvent 派生（legacy → 封套，兼容旧 schema） =====
(function testWrap() {
  const env = wrapEvent(
    { source: schema.BREAK_SOURCES.BUTTON, t: 10, duration_s: 4, recover_s: 15 },
    { seq: 1, ts_device: clock }
  );
  if (env.proc_id === 'proc_button' && env.seq === 1 && env.ts_device === clock && env.t === 10) {
    ok('C1 legacy 事件派生 proc_id + 补 seq/ts_device');
  } else {
    notOk('C1 派生', JSON.stringify(env));
  }
  const env2 = wrapEvent({ source: schema.BREAK_SOURCES.MIC_VOICE, t: 0 });
  if (env2.proc_id === 'proc_mic' && env2.seq === null && env2.ts_device === null) {
    ok('C2 无序号源时 seq=null（不编造序号）');
  } else {
    notOk('C2 无 seq', JSON.stringify(env2));
  }
  throws(() => wrapEvent({ source: 'HACK' }), 'C3 不可派生 source 抛错');
  const env3 = wrapEvent({ proc_id: 'proc_touch', source: schema.BREAK_SOURCES.TOUCH });
  if (env3.proc_id === 'proc_touch') {
    ok('C4 显式 proc_id 优先于派生');
  } else {
    notOk('C4 显式优先', JSON.stringify(env3));
  }
})();

// ===== D createProc 生命周期（白名单 / 自动编号 / 自动盖章节 / 运行态） =====
(function testProc() {
  const got = [];
  const p = createProc({ id: 'proc_pir', now: now, emit: (e) => got.push(e) });
  if (p.id === 'proc_pir' && p.meta.kind === 'sensor' && p.isRunning() === false) {
    ok('D1 createProc 返回注册表 meta，初始停止态');
  } else {
    notOk('D1 meta');
  }
  const e1 = p.emit({ source: schema.BREAK_SOURCES.PIR_ENTER, t: 100, duration_s: 3, recover_s: 12 });
  const e2 = p.emit({ source: schema.BREAK_SOURCES.PIR_LEAVE, t: 200 });
  if (e1.seq === 1 && e2.seq === 2 && got.length === 2 && p.seq() === 2) {
    ok('D2 emit 自动编号（seq 1,2…）并送达出口');
  } else {
    notOk('D2 自动编号', JSON.stringify([e1.seq, e2.seq, got.length]));
  }
  if (e1.proc_id === 'proc_pir' && e1.ts_device === now() && e1.trust === TRUST.UNKNOWN) {
    ok('D3 emit 自动盖 ts_device / trust 章');
  } else {
    notOk('D3 自动章', JSON.stringify(e1));
  }
  throws(() => p.emit({ source: schema.BREAK_SOURCES.BUTTON }), 'D4 proc 实例拒发非本职 source（proc_pir 发 BUTTON 即拒）');
  if (p.start() === true && p.isRunning() === true && p.start() === false) {
    ok('D5 start 进入运行态且幂等（重复 start 返回 false）');
  } else {
    notOk('D5 start');
  }
  if (p.stop() === true && p.isRunning() === false && p.stop() === false) {
    ok('D6 stop 退出运行态且幂等（重复 stop 返回 false）');
  } else {
    notOk('D6 stop');
  }
  throws(() => createProc({ id: 'pid_a' }), 'D7 createProc 未知 id 抛错（白名单）');
  const p2 = createProc({ id: 'proc_mic', now: now, emit: () => {}, seqStart: 100 });
  if (p2.emit({ source: schema.BREAK_SOURCES.MIC_VOICE }).seq === 101) {
    ok('D8 seqStart 注入（多 proc 共享设备序号源场景）');
  } else {
    notOk('D8 seqStart');
  }
})();

// ===== E at 预约（预约期 / 补挂 / 一次性 / 取消 / 解武装 / 重启补挂） =====
(function testAt() {
  const fake = makeFakeTimers();
  const fired = [];
  const p = createProc({
    id: 'proc_led', now: now,
    setTimeout: fake.setTimeout, clearTimeout: fake.clearTimeout
  });
  p.at(5000, (ctx) => fired.push('j1:' + ctx.proc_id));
  if (p.pendingJobs().length === 1 && fake.pending() === 0) {
    ok('E1 停止态 at 仅入队（预约期，未挂定时器）');
  } else {
    notOk('E1 预约期', 'pending=' + fake.pending());
  }
  p.start();
  if (fake.pending() === 1) {
    ok('E2 start 补挂定时器');
  } else {
    notOk('E2 补挂', 'pending=' + fake.pending());
  }
  fake.tickAll(1);
  if (fired.length === 1 && fired[0] === 'j1:proc_led') {
    ok('E3 到点触发一次（回调带 proc_id 上下文）');
  } else {
    notOk('E3 触发', JSON.stringify(fired));
  }
  fake.tickAll(3);
  if (fired.length === 1 && p.pendingJobs().length === 0) {
    ok('E4 一次性语义 + 触发后出队');
  } else {
    notOk('E4 一次性', 'fired=' + fired.length);
  }
  p.at(1000, () => fired.push('j2'));
  if (fake.pending() === 1) {
    ok('E5 运行态 at 立即挂定时器');
  } else {
    notOk('E5 运行态预约', 'pending=' + fake.pending());
  }
  const j3 = p.at(9000, () => fired.push('j3'));
  if (p.cancelAt(j3) === true && p.cancelAt(j3) === false) {
    ok('E6 cancelAt 取消 + 重复取消返回 false');
  } else {
    notOk('E6 cancelAt');
  }
  fake.tickAll(1);
  fake.tickAll(5);
  if (fired.indexOf('j2') >= 0 && fired.indexOf('j3') < 0) {
    ok('E7 取消后不触发，其余照常');
  } else {
    notOk('E7 取消语义', JSON.stringify(fired));
  }
  p.at(3000, () => fired.push('j4'));
  p.stop();
  if (fake.pending() === 0) {
    ok('E8 stop 解武装全部定时器');
  } else {
    notOk('E8 解武装', 'pending=' + fake.pending());
  }
  fake.tickAll(5);
  if (fired.indexOf('j4') < 0) {
    ok('E9 停止态 tick 不触发');
  } else {
    notOk('E9 停止不触发', JSON.stringify(fired));
  }
  p.start();
  if (fake.pending() === 1) {
    ok('E10 restart 重新补挂未触发任务');
  } else {
    notOk('E10 补挂', 'pending=' + fake.pending());
  }
  fake.tickAll(1);
  if (fired.indexOf('j4') >= 0 && fake.pending() === 0) {
    ok('E11 补挂后触发 + 定时器零悬挂');
  } else {
    notOk('E11 零悬挂', JSON.stringify(fired));
  }
})();

// ===== F 双消费同源对拍（契约层证据：同一封套序列进两条独立流水线） =====
(function testDualConsume() {
  const lineA = [];
  const lineB = [];
  // 模拟「PC 侧 proc 消费」与「ESP32 侧记录」两条独立流水线接同一源
  const src = createProc({
    id: 'proc_pir', now: now,
    emit: (e) => { lineA.push(e); lineB.push(JSON.parse(JSON.stringify(e))); }
  });
  const N = 6;
  for (let i = 0; i < N; i++) {
    clock += 1000;
    src.emit({
      source: (i % 2 === 0 ? schema.BREAK_SOURCES.PIR_ENTER : schema.BREAK_SOURCES.PIR_LEAVE),
      t: i * 1000, duration_s: i, recover_s: i * 2
    });
  }
  const seqsA = lineA.map(e => e.seq);
  if (lineA.length === N && lineB.length === N && JSON.stringify(lineA) === JSON.stringify(lineB)) {
    ok('F1 双消费：两条流水线收到逐位一致的封套序列（同源对拍契约层证据）');
  } else {
    notOk('F1 双消费', JSON.stringify([lineA.length, lineB.length]));
  }
  if (seqsA.every((s, i) => s === i + 1)) {
    ok('F2 seq 单调递增（丢包/乱序可查）');
  } else {
    notOk('F2 seq 单调', JSON.stringify(seqsA));
  }
})();

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail > 0) console.log('# 有失败');
process.exit(fail > 0 ? 1 : 0);

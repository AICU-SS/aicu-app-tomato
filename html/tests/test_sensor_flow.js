// tests/test_sensor_flow.js — M7 传感器通讯层：三端（小程序 / PC web / ESP32）模拟流程
//
// 验证目标（模拟优先，无硬件）：
//   A 小程序路径：createManualSource（触摸 UI / 物理按钮注入）→ recordBreak → 打断入账
//   B PC web 路径：createMockSource（软件模拟）→ recordBreak → 同 schema 事件入账
//   C ESP32 路径：createEsp32HabitSource（原生 IO 模拟）→ Esp32HabitRecorder（仅本地习惯日志，
//      不接归因/效率/云）——证明 ESP32 裁剪流水线独立跑通
//   D 契约防御：source 不在 BREAK_SOURCES 时归一化抛错（防自由文本污染）
//
// 定时器/时钟全部注入（假定时器手动 tick，无真实句柄，不会泄漏挂起）；末尾 process.exit。

'use strict';

const schema = require('../core/schema');
const { SessionModel } = require('../core/session-model');
const { createManualSource, normalizeEvent } = require('../core/sensor-source');
const { createMockSource } = require('../core/mock-source');
const { createEsp32HabitSource, createEsp32HabitRecorder } = require('../core/esp32-habit');

let pass = 0, fail = 0;
function ok(name) { pass++; console.log('ok - ' + name); }
function notOk(name, err) { fail++; console.log('not ok - ' + name + (err ? ' (' + err + ')' : '')); }

// 假定时器：注册回调，手动 tick；无真实句柄（避免 execFileSync 拉起时事件循环不排空挂起）
function makeFakeTimers() {
  let cbs = [];
  let id = 0;
  const setInterval = (fn) => { const h = ++id; cbs.push({ h: h, fn: fn }); return h; };
  const clearInterval = (h) => { cbs = cbs.filter(c => c.h !== h); };
  const tickAll = (n) => { for (let i = 0; i < n; i++) cbs.slice().forEach(c => c.fn()); };
  return { setInterval, clearInterval, tickAll, pending: () => cbs.length };
}

// 假时钟
let clock = 1700000000000;
const now = () => clock;

// 接线层：源事件 → recordBreak（t 取当前绝对时钟减 session.start，忽略 ev.t，
// 与设计 doc 约定 "t 相对 session.start" 一致；与 web/app.js bleEmit 同款）
function wire(model, sessionStart) {
  return (ev) => model.recordBreak(ev.source, {
    t: now() - sessionStart,
    duration_s: ev.duration_s,
    recover_s: ev.recover_s
  });
}

// ===== A 小程序：手动注入源 =====
(function testManual() {
  const model = new SessionModel({ now: now });
  const sessionStart = clock;
  model.beginSession({ id: 'mp_1' });
  const src = createManualSource({ now: now, emit: wire(model, sessionStart) });
  src.start();
  src.push(schema.BREAK_SOURCES.TOUCH);
  src.push(schema.BREAK_SOURCES.BUTTON, { duration_s: 5, recover_s: 20 });
  src.stop();
  const b = model.session.breaks;
  if (b.length === 2 && b[0].source === schema.BREAK_SOURCES.TOUCH && b[1].source === schema.BREAK_SOURCES.BUTTON) {
    ok('A 小程序 manualSource → recordBreak 入账 2 条且来源正确');
  } else {
    notOk('A 小程序 manualSource', 'breaks=' + JSON.stringify(b.map(x => x.source)));
  }
})();

// ===== B PC web：软件模拟源（脚本固定剧本，6 事件） =====
(function testMock() {
  const fake = makeFakeTimers();
  const model = new SessionModel({ now: now });
  const sessionStart = clock;
  model.beginSession({ id: 'pc_1' });
  const src = createMockSource({
    now: now, setInterval: fake.setInterval, clearInterval: fake.clearInterval,
    emit: wire(model, sessionStart), mode: 'script'
  });
  src.start();
  // 推进 26 分钟（剧本最晚 21min），每步 tick 让剧本事件触发
  for (let i = 0; i < 26; i++) { clock += 60 * 1000; fake.tickAll(1); }
  src.stop();
  const b = model.session.breaks;
  if (b.length === 6) {
    ok('B PC web mockSource(脚本) → recordBreak 入账 6 条（剧本全触发）');
  } else {
    notOk('B PC web mockSource', 'breaks=' + b.length + ' (期望 6)');
  }
  if (fake.pending() === 0) ok('B PC web 停止后无悬挂定时器');
  else notOk('B PC web 定时器清理', 'pending=' + fake.pending());
})();

// ===== C ESP32：原生 IO 模拟 → 仅本地习惯记录（不接归因/效率/云） =====
(function testEsp32() {
  const fake = makeFakeTimers();
  const recorder = createEsp32HabitRecorder({ now: now });
  const src = createEsp32HabitSource({
    now: now, setInterval: fake.setInterval, clearInterval: fake.clearInterval,
    emit: recorder.onSensor, seed: 7
  });
  recorder.onFocusStart('esp32_s1');
  src.start();
  // 推进 ~100s，原生端口随机触发若干事件
  for (let i = 0; i < 20; i++) { clock += 5 * 1000; fake.tickAll(1); }
  src.stop();
  recorder.onSessionEnd({ rounds: 1, duration_s: 100 });
  const habits = recorder.getHabits();
  const hasFocus = habits.some(h => h.kind === 'focus_start');
  const sensors = habits.filter(h => h.kind === 'sensor');
  const hasSessionEnd = habits.some(h => h.kind === 'session_end');
  if (hasFocus && sensors.length >= 1 && hasSessionEnd) {
    ok('C ESP32 习惯记录：focus_start + ' + sensors.length + ' 条 sensor + session_end 落本地日志');
  } else {
    notOk('C ESP32 习惯记录', 'habits=' + JSON.stringify(habits.map(h => h.kind)));
  }
  // 裁剪验证：记录器不持有任何归因/效率对象（仅 kind 枚举）
  const kinds = new Set(habits.map(h => h.kind));
  const onlyExpected = [...kinds].every(k => ['focus_start', 'break_start', 'session_end', 'sensor'].includes(k));
  if (onlyExpected) ok('C ESP32 裁剪正确：日志仅含习惯条目，无归因/效率/云');
  else notOk('C ESP32 裁剪', '意外 kind=' + [...kinds].join(','));
  if (fake.pending() === 0) ok('C ESP32 停止后无悬挂定时器');
  else notOk('C ESP32 定时器清理', 'pending=' + fake.pending());
})();

// ===== D 契约防御：非法 source 归一化抛错 =====
(function testContract() {
  let threw = false;
  try { normalizeEvent({ source: 'NOT_A_SOURCE' }); } catch (e) { threw = true; }
  if (threw) ok('D 归一化拒绝非法 source（防自由文本污染）');
  else notOk('D 契约防御', '未抛错');

  const src = createManualSource({ now: now, emit: () => {} });
  let threw2 = false;
  try { src.push('HACK'); } catch (e) { threw2 = true; }
  if (threw2) ok('D 手动源 push 非法 source 抛错');
  else notOk('D 手动源防御', '未抛错');
})();

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail > 0) console.log('# 有失败');
process.exit(fail > 0 ? 1 : 0);

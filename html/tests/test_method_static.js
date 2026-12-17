// tests/test_method_static.js — 番茄工作法母体分层与中立性静态检查（零依赖，node 直接跑）
//
// 覆盖：
//   S1 母体八模块（状态机/端口/专注力/模拟子体/习惯记录/进度甘特/编排/宿主）到位并能 require
//   S2 中立性：母体 method-*.js 不碰 wx.* / DOM / 定时器 / 网络 / 文件系统；require 只走母体集合内
//   S3 分层：硬件/协议词只允许出现在 method-ports（禁用清单）与番茄灯边界外适配器 tomato-light-adapter
//   S4 母体不依赖具体适配器：八模块不 require light / tomato-light-adapter；toCommand 只在适配器
//   S5 登记纪律：web/build.js 审计表与 tests/run_all.js 套件表都登记了 method-* 与适配器
//   S6 可跳出闭包：把八模块原样复制到临时目录即可独立运行 + 持久化（零改动搬出）

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

const CORE = path.join(__dirname, '..', 'core');
const WEB = path.join(__dirname, '..', 'web');

// 可跳出的母体八模块（自包含，零外部 require）
const METHOD_FILES = [
  'method-state.js',
  'method-ports.js',
  'method-focus.js',
  'method-mock.js',
  'method-records.js',
  'method-progress.js',
  'method-coordinator.js',
  'method-host.js'
];

// 番茄灯侧边界外适配器（不属于母体八模块；可依赖 light.js 与 method-ports 契约）
const BOUNDARY_ADAPTER = 'tomato-light-adapter.js';

function readCore(f) { return fs.readFileSync(path.join(CORE, f), 'utf8'); }
function readWeb(f) { return fs.readFileSync(path.join(WEB, f), 'utf8'); }
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('S1 母体八模块 + 边界外适配器到位，导出面完整', () => {
  for (const f of METHOD_FILES) {
    ok(fs.existsSync(path.join(CORE, f)), '缺少 core/' + f);
    const src = readCore(f);
    ok(src.indexOf("'use strict'") >= 0, f + ' 缺 use strict');
    ok(/module\.exports\s*=/.test(src), f + ' 缺 module.exports');
  }
  ok(fs.existsSync(path.join(CORE, BOUNDARY_ADAPTER)), '缺少 core/' + BOUNDARY_ADAPTER);
  ok(!fs.existsSync(path.join(CORE, 'method-light-adapter.js')), '旧 method-light-adapter.js 应已移出母体集合');

  const state = require('../core/method-state');
  ok(state.STAGES && state.EVENTS && typeof state.createMethodState === 'function', 'state 导出');
  eq(Object.keys(state.EVENTS).length, 11, '11 个事件');
  eq(state.EVENT_TABLE.length, 11, '事件表 11 条');
  const sm = state.createMethodState();
  ok(typeof sm.exportState === 'function' && typeof sm.importState === 'function', 'state 支持持久化导出/恢复');
  const ports = require('../core/method-ports');
  eq(ports.PORT_KEYS.length, 6, '六端口');
  eq(Object.keys(ports.SCENE_DEFAULTS).length, 5, '五种场景');
  const focus = require('../core/method-focus');
  eq(focus.FOCUS_LEVELS.length, 3, '三个专注力档位');
  const records = require('../core/method-records');
  eq(records.SOURCE_LIST.length, 4, '四类记录来源');
  const rs = records.createRecordStore();
  ok(typeof rs.exportState === 'function' && typeof rs.importState === 'function', 'records 支持持久化导出/恢复');
  const progress = require('../core/method-progress');
  ok(typeof progress.createProgressStore === 'function' && typeof progress.buildGantt === 'function' && typeof progress.createProgressView === 'function', 'progress 导出');
  const ps = progress.createProgressStore();
  ok(typeof ps.exportState === 'function' && typeof ps.importState === 'function', 'progress 支持持久化导出/恢复');
  const mock = require('../core/method-mock');
  ok(typeof mock.createMockLightPort === 'function' && typeof mock.createMockSoundPort === 'function' &&
    typeof mock.createMockNotificationPort === 'function' && typeof mock.createMemoryDeviceRegistry === 'function', 'mock 导出');
  const host = require('../core/method-host');
  ok(typeof host.createClockDriver === 'function' && typeof host.createPersistence === 'function' &&
    typeof host.createMemoryStorage === 'function' && typeof host.serializeMother === 'function' &&
    typeof host.restoreMother === 'function', 'host 导出');
  const coord = require('../core/method-coordinator');
  ok(typeof coord.createMethodMother === 'function' && coord.ERROR_CODES && coord.DEFAULT_RETRY, 'coordinator 导出');
  const mother = coord.createMethodMother();
  ok(typeof mother.exportState === 'function' && typeof mother.importState === 'function', 'mother 支持持久化导出/恢复');
  const adapter = require('../core/tomato-light-adapter');
  ok(typeof adapter.sceneToLightSpec === 'function' && typeof adapter.sceneToCommand === 'function' &&
    typeof adapter.createAdapterLightPort === 'function', '边界适配器导出');
});

t('S2 中立性：不碰宿主/网络/文件系统，require 只走母体集合内', () => {
  const banned = [
    { name: 'wx.*', re: /\bwx\./ },
    { name: 'document', re: /\bdocument\./ },
    { name: 'window', re: /\bwindow\./ },
    { name: 'localStorage', re: /localStorage/ },
    { name: 'XMLHttpRequest', re: /XMLHttpRequest/ },
    { name: 'WebSocket', re: /WebSocket/ },
    { name: 'fetch(', re: /\bfetch\s*\(/ },
    { name: 'setTimeout', re: /\bsetTimeout\s*\(/ },
    { name: 'setInterval', re: /\bsetInterval\s*\(/ },
    { name: 'fs', re: /require\(\s*['"]fs['"]\s*\)/ },
    { name: 'http', re: /require\(\s*['"]http['"]\s*\)/ },
    { name: 'child_process', re: /require\(\s*['"]child_process['"]\s*\)/ }
  ];
  const motherSet = {};
  for (const f of METHOD_FILES) motherSet[f.replace(/\.js$/, '')] = true;
  for (const f of METHOD_FILES) {
    const src = stripComments(readCore(f));
    for (const b of banned) {
      ok(!b.re.test(src), f + ' 出现禁止项：' + b.name);
    }
    const reqs = src.match(/require\(\s*['"][^'"]+['"]\s*\)/g) || [];
    for (const r of reqs) {
      const p = r.match(/['"]([^'"]+)['"]/)[1];
      ok(p.startsWith('./'), f + ' require 必须走母体集合内相对路径: ' + p);
      const base = p.slice(2).replace(/\.js$/, '');
      ok(motherSet[base] === true, f + ' require 了母体集合之外的模块: ' + p);
    }
    ok(!/new Date\s*\(/.test(src), f + ' 不允许自取日期（时间经 now 注入）');
  }
});

t('S3 分层：硬件/协议词只许出现在 method-ports（禁用清单）与边界外适配器', () => {
  const hardwareRe = /\b(gpio|pwm|rgb|hex|duty|dutyCycle|freqHz|bits|pin|frame|bytes)\b/i;
  const allowed = ['method-ports.js', BOUNDARY_ADAPTER];
  for (const f of METHOD_FILES) {
    if (allowed.indexOf(f) >= 0) continue;
    const src = readCore(f);
    ok(!hardwareRe.test(src), f + ' 出现硬件/协议词，应下移到适配器');
  }
  for (const f of METHOD_FILES) {
    const src = readCore(f);
    ok(!/lightMod|perceptual|toCommand/.test(src), f + ' 不应接触光原语/协议');
  }
});

t('S4 母体不依赖具体适配器：八模块不 require light / adapter；toCommand 只在适配器', () => {
  for (const f of METHOD_FILES) {
    const src = readCore(f);
    ok(!/require\(\s*['"]\.\/light['"]\s*\)/.test(src), f + ' 不应 require ./light');
    ok(!/require\(\s*['"]\.\/tomato-light-adapter['"]\s*\)/.test(src), f + ' 不应 require 番茄灯适配器');
    ok(!/require\(\s*['"]\.\/method-light-adapter['"]\s*\)/.test(src), f + ' 不应 require 旧灯光适配器');
  }
  for (const f of METHOD_FILES) {
    ok(!/\.toCommand\s*\(/.test(readCore(f)), f + ' 不应调用 toCommand');
  }
  const adapter = readCore(BOUNDARY_ADAPTER);
  ok(/lightMod\.toCommand\s*\(/.test(adapter), 'toCommand 只在番茄灯适配器调用');
  // 场景对象只描述语义：SCENE_DEFAULTS 键集合不含硬件字段
  const ports = require('../core/method-ports');
  for (const kind of Object.keys(ports.SCENE_DEFAULTS)) {
    const keys = Object.keys(ports.SCENE_DEFAULTS[kind]);
    for (const k of keys) {
      ok(ports.SCENE_FORBIDDEN_KEYS.indexOf(k) < 0, 'SCENE_DEFAULTS.' + kind + ' 含硬件字段: ' + k);
    }
  }
});

t('S5 登记纪律：web/build.js 审计表与 run_all.js 套件表都登记了母体八模块与适配器', () => {
  const build = readWeb('build.js');
  for (const f of METHOD_FILES.concat([BOUNDARY_ADAPTER])) {
    const mod = f.replace(/\.js$/, '');
    ok(build.indexOf("'" + mod + "'") >= 0, 'web/build.js 缺少模块登记: ' + f);
  }
  ok(build.indexOf("'method-light-adapter'") < 0, 'web/build.js 仍登记旧 method-light-adapter');
  const runAll = fs.readFileSync(path.join(__dirname, 'run_all.js'), 'utf8');
  ok(runAll.indexOf("'test_method_core.js'") >= 0, 'run_all.js 未登记 test_method_core.js');
  ok(runAll.indexOf("'test_method_static.js'") >= 0, 'run_all.js 未登记 test_method_static.js');
  ok(runAll.indexOf("'test_method_host.js'") >= 0, 'run_all.js 未登记 test_method_host.js');
});

t('S6 可跳出闭包：八模块原样复制到临时目录即可独立运行 + 持久化', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-lift-'));
  try {
    for (const f of METHOD_FILES) {
      fs.copyFileSync(path.join(CORE, f), path.join(tmp, f));
    }
    const liftedCoord = require(path.join(tmp, 'method-coordinator.js'));
    const liftedHost = require(path.join(tmp, 'method-host.js'));
    const FAST = { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 2 };
    let now = 0;
    const m = liftedCoord.createMethodMother({ now: () => now, policy: FAST, plannedTomatoes: 1 });
    m.progressStore.addTask({ id: 'lift-task', title: '搬出后独立跑', plannedTomatoes: 1 });
    ok(m.prepare({ at: 0 }).ok, '搬出后 prepare');
    ok(m.start({ at: 0, taskId: 'lift-task' }).ok, '搬出后 start');
    now = 1000;
    ok(m.tick(now).ok, '搬出后 tick 到短休');
    now = 1200;
    ok(m.tick(now).ok, '搬出后 tick 到 done');
    eq(m.snapshot(now).stage, 'done', '搬出后状态机跑完计划');

    const storage = liftedHost.createMemoryStorage();
    const p1 = liftedHost.createPersistence({ mother: m, storage: storage, key: 'lift:v1' });
    eq(p1.save().ok, true, '搬出后持久化 save');
    const m2 = liftedCoord.createMethodMother({ now: () => now, policy: FAST, plannedTomatoes: 1 });
    const p2 = liftedHost.createPersistence({ mother: m2, storage: storage, key: 'lift:v1' });
    eq(p2.load().ok, true, '搬出后持久化 load');
    eq(m2.snapshot(now).stage, 'done', '恢复后阶段一致');
    eq(m2.snapshot(now).tomatoCount, 1, '恢复后番茄数一致');
    eq(m2.progressStore.listTasks().length, 1, '恢复后任务一致');
    eq(m2.ports.habitRecord.stats().valid, m.ports.habitRecord.stats().valid, '恢复后习惯记录一致');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 清理失败不影响断言 */ }
  }
});

// ===== 汇总 =====

let pass = 0;
let fail = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (e) {
    fail++;
    console.log(`not ok - ${name}`);
    console.log(`  ${e.message}`);
  }
}
console.log(`\n# pass ${pass} / ${pass + fail}`);
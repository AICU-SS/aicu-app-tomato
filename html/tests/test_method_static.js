// tests/test_method_static.js — 番茄工作法母体分层与中立性静态检查（零依赖，node 直接跑）
//
// 覆盖：
//   S1 母体八模块到位并能 require（导出面完整）
//   S2 中立性：method-*.js 不碰 wx.* / DOM / 定时器 / 网络 / 文件系统；require 只走相对路径
//   S3 分层：硬件/协议词只允许出现在 method-ports（禁用清单）与 method-light-adapter（适配器）
//   S4 母体不依赖具体适配器：method-coordinator 不 require light / method-light-adapter；toCommand 只在适配器
//   S5 登记纪律：web/build.js 的模块审计表与 tests/run_all.js 套件表都登记了 method-* 模块与新测试

'use strict';

const fs = require('fs');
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

const METHOD_FILES = [
  'method-state.js',
  'method-ports.js',
  'method-focus.js',
  'method-mock.js',
  'method-records.js',
  'method-progress.js',
  'method-coordinator.js',
  'method-light-adapter.js'
];

function readCore(f) { return fs.readFileSync(path.join(CORE, f), 'utf8'); }
function readWeb(f) { return fs.readFileSync(path.join(WEB, f), 'utf8'); }
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('S1 母体八模块到位且导出面完整', () => {
  for (const f of METHOD_FILES) {
    ok(fs.existsSync(path.join(CORE, f)), '缺少 core/' + f);
    const src = readCore(f);
    ok(src.indexOf("'use strict'") >= 0, f + ' 缺 use strict');
    ok(/module\.exports\s*=/.test(src), f + ' 缺 module.exports');
  }
  const state = require('../core/method-state');
  ok(state.STAGES && state.EVENTS && typeof state.createMethodState === 'function', 'state 导出');
  eq(Object.keys(state.EVENTS).length, 11, '11 个事件');
  eq(state.EVENT_TABLE.length, 11, '事件表 11 条');
  const ports = require('../core/method-ports');
  eq(ports.PORT_KEYS.length, 6, '六端口');
  eq(Object.keys(ports.SCENE_DEFAULTS).length, 5, '五种场景');
  const focus = require('../core/method-focus');
  eq(focus.FOCUS_LEVELS.length, 3, '三个专注力档位');
  const records = require('../core/method-records');
  eq(records.SOURCE_LIST.length, 4, '四类记录来源');
  const progress = require('../core/method-progress');
  ok(typeof progress.createProgressStore === 'function' && typeof progress.buildGantt === 'function' && typeof progress.createProgressView === 'function', 'progress 导出');
  const mock = require('../core/method-mock');
  ok(typeof mock.createMockLightPort === 'function' && typeof mock.createMockSoundPort === 'function' &&
    typeof mock.createMockNotificationPort === 'function' && typeof mock.createMemoryDeviceRegistry === 'function', 'mock 导出');
  const adapter = require('../core/method-light-adapter');
  ok(typeof adapter.sceneToLightSpec === 'function' && typeof adapter.sceneToCommand === 'function' &&
    typeof adapter.createAdapterLightPort === 'function', 'adapter 导出');
  const coord = require('../core/method-coordinator');
  ok(typeof coord.createMethodMother === 'function' && coord.ERROR_CODES && coord.DEFAULT_RETRY, 'coordinator 导出');
});

t('S2 中立性：不碰宿主/网络/文件系统，require 只走相对路径', () => {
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
  for (const f of METHOD_FILES) {
    const src = stripComments(readCore(f));
    for (const b of banned) {
      ok(!b.re.test(src), f + ' 出现禁止项：' + b.name);
    }
    const reqs = stripComments(readCore(f)).match(/require\(\s*['"][^'"]+['"]\s*\)/g) || [];
    for (const r of reqs) {
      const p = r.match(/['"]([^'"]+)['"]/)[1];
      ok(p.startsWith('./') || p.startsWith('../'), f + ' require 必须相对路径: ' + p);
    }
    ok(!/new Date\s*\(/.test(src), f + ' 不允许自取日期（时间经 now 注入）');
  }
});

t('S3 分层：硬件/协议词只许出现在 method-ports（禁用清单）与 method-light-adapter（适配器）', () => {
  const hardwareRe = /\b(gpio|pwm|rgb|hex|duty|dutyCycle|freqHz|bits|pin|frame|bytes)\b/i;
  const allowed = ['method-ports.js', 'method-light-adapter.js'];
  for (const f of METHOD_FILES) {
    if (allowed.indexOf(f) >= 0) continue;
    const src = readCore(f);
    ok(!hardwareRe.test(src), f + ' 出现硬件/协议词，应下移到适配器');
  }
  // 适配器以外，母体协调器不认识 light.js 原语
  for (const f of ['method-coordinator.js', 'method-state.js', 'method-progress.js', 'method-records.js', 'method-focus.js']) {
    const src = readCore(f);
    ok(!/lightMod|perceptual|toCommand/.test(src), f + ' 不应接触光原语/协议');
  }
});

t('S4 母体不依赖具体适配器：coordinator 不 require light / adapter；toCommand 只在适配器', () => {
  const coord = readCore('method-coordinator.js');
  ok(!/require\(\s*['"]\.\/light['"]\s*\)/.test(coord), 'coordinator 不应 require ./light');
  ok(!/require\(\s*['"]\.\/method-light-adapter['"]\s*\)/.test(coord), 'coordinator 不应 require adapter');
  for (const f of METHOD_FILES) {
    if (f === 'method-light-adapter.js') continue;
    ok(!/\.toCommand\s*\(/.test(readCore(f)), f + ' 不应调用 toCommand');
  }
  const adapter = readCore('method-light-adapter.js');
  ok(/lightMod\.toCommand\s*\(/.test(adapter), 'toCommand 只在适配器调用');
  // 场景对象只描述语义：SCENE_DEFAULTS 键集合不含硬件字段
  const ports = require('../core/method-ports');
  for (const kind of Object.keys(ports.SCENE_DEFAULTS)) {
    const keys = Object.keys(ports.SCENE_DEFAULTS[kind]);
    for (const k of keys) {
      ok(ports.SCENE_FORBIDDEN_KEYS.indexOf(k) < 0, 'SCENE_DEFAULTS.' + kind + ' 含硬件字段: ' + k);
    }
  }
});

t('S5 登记纪律：web/build.js 审计表与 run_all.js 套件表都登记了 method-*', () => {
  const build = readWeb('build.js');
  for (const f of METHOD_FILES) {
    const mod = f.replace(/\.js$/, '');
    ok(build.indexOf("'" + mod + "'") >= 0, 'web/build.js 缺少模块登记: ' + f);
  }
  const runAll = fs.readFileSync(path.join(__dirname, 'run_all.js'), 'utf8');
  ok(runAll.indexOf("'test_method_core.js'") >= 0, 'run_all.js 未登记 test_method_core.js');
  ok(runAll.indexOf("'test_method_static.js'") >= 0, 'run_all.js 未登记 test_method_static.js');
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
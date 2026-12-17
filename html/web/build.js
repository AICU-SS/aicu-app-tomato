// web/build.js — 把 core/ 中立内核打包为浏览器可用的 UMD bundle（零依赖）
//
// 用法：
//   node web/build.js            生成 web/core.bundle.js + Node 端最小闭环自检
//   node web/build.js --check     重生成到内存并与磁盘 bundle 比对；不一致打印差异并以非 0 退出
//
// 自检：打包后在 Node 端 require 该 bundle 跑一遍最小会话闭环，
//       保证「浏览器将加载的同一份产物」在逻辑层可用（不双轨的证据）。
//
// 清单审计：core/ 下每个 .js 必须显式归入「打包进 bundle」或「刻意不打包」，
//           新增 core 文件若两边都没登记，构建直接报错——避免新模块被静默漏打包。
//
// 为什么需要打包：core/ 是 CommonJS（小程序 require 直接用），
// 浏览器无 require——本脚本把 core/*.js 包进一个微型模块注册表，
// 出口同时支持 Node（module.exports）与浏览器（window.Core）。

'use strict';

const fs = require('fs');
const path = require('path');

const CORE_DIR = path.join(__dirname, '..', 'core');
const OUT = path.join(__dirname, 'core.bundle.js');

// 打包进浏览器 bundle 的模块（加载顺序：被依赖者先注册；require 惰性解析，顺序仅影响可读性）
const BUNDLE_MODULES = [
  'schema',
  'session-model',
  'session-runtime',
  'attribution',
  'mock-source',
  'output',
  'efficiency',
  'cloud',
  'ble-source',
  'cognition',
  'sensor-source',
  'proc-model',
  'esp32-habit',
  'witness-store',
  'write-arbiter',
  'light',
  'light-mixer',
  'app-presets',
  'sensor-record',
  'record-buffer',
  'consent-gate',
  'sample-arbiter',
  'palette',
  // App 层：校验器与宿主。必须在 palette 之后（两者都依赖 role → hex）
  'app-manifest',
  'app-host',
  // 错误通道（B38）：目录是数据、通道是搬运。两者都不依赖 DOM 与网络
  'err-catalog',
  'err-channel',
  // 覆盖层与配置留痕：纯 JS，无 node 内置依赖，可以进 bundle（改造台要在页面里算 diff）
  'config-layers',
  'config-snapshot',
  'idle-window',
  'daylight',
  // 旋钮档位表与绑定曲线：纯 JS，改造台要在页面里算"这一档多亮"，必须进 bundle
  'knob',
  'knob-binding',
  // 番茄工作法母体（H37）：可跳出的自包含八模块（零外部依赖）+ 番茄灯边界外适配器，进 bundle
  'method-state',
  'method-ports',
  'method-focus',
  'method-mock',
  'method-records',
  'method-progress',
  'method-coordinator',
  'method-host',
  'tomato-light-adapter'
];

// 刻意不进浏览器 bundle 的 core 模块 + 原因。
// 审计纪律：core/ 新增文件必须在此或 BUNDLE_MODULES 显式登记去向，否则构建报错。
const UNBUNDLED = {
  // 同步 node:crypto 验签，打包进浏览器会直接炸；更要紧的是**验签不能发生在被验的一方**。
  // 安装入口（Node 侧/设备侧）验完，只把 resolveTrust().effective 交给宿主，前端拿不到也不该拿到验签能力。
  'app-trust': '同步 node:crypto 验签；验签不能发生在被验一方，前端不持有验签能力',
  // 契约层已落、node 侧测试覆盖；浏览器面板尚未接线，暂不打包（面板落地后移入 BUNDLE_MODULES）。
  'broadcast': '契约层 + node 测试已覆盖，浏览器面板待接线',
  'dual-control': '契约层 + node 测试已覆盖，浏览器面板待接线',
  'handoff': '契约层 + node 测试已覆盖，浏览器面板待接线',
  'pairing': '契约层 + node 测试已覆盖，浏览器面板待接线',
  // 协议级 mock，依赖 node Buffer 构造哈希占位；仅 node 测试/调试直连，不进浏览器。
  'mock-bus': '协议级 mock，依赖 node Buffer；仅 node 测试/调试直连',
  // 番茄工作法母体平台层（P11/P12）：宿主侧执行，浏览器经 HTTP/SSE 契约调用，不直接打包。
  'method-integration': '宿主侧标准接入接口（HTTP/SSE 由 pc/method-daemon 承载），浏览器不直接 require',
  'method-authoring': '宿主侧扩展校验/规则编译；浏览器经 Authoring API 调用，不直接 require'
};

function discoverCoreModules() {
  return fs.readdirSync(CORE_DIR)
    .filter(f => f.endsWith('.js'))
    .map(f => f.slice(0, -3))
    .sort();
}

// 清单审计：BUNDLE_MODULES 指向的模块必须都在磁盘上；
// 磁盘上的每个模块必须显式归入打包或不打包，不许静默漏网。
function auditModuleSet() {
  const disk = discoverCoreModules();
  const missingOnDisk = BUNDLE_MODULES.filter(m => !disk.includes(m));
  if (missingOnDisk.length) {
    throw new Error('bundle 清单指向 core/ 不存在的模块: ' + missingOnDisk.join(', '));
  }
  const unlisted = disk.filter(m => !BUNDLE_MODULES.includes(m) && !UNBUNDLED[m]);
  if (unlisted.length) {
    throw new Error('core/ 新增模块未声明打包去向（加入 BUNDLE_MODULES 或 UNBUNDLED）: ' + unlisted.join(', '));
  }
  return disk;
}

// 依赖顺序即加载顺序（被依赖者先注册；require 惰性解析，顺序仅影响可读性）
function renderBundle(modules) {
  const parts = [];
  parts.push('// web/core.bundle.js — 由 web/build.js 自动生成，勿手改');
  parts.push('// 来源：core/（契约中立内核）；小程序与 Web 测试台共用同一份逻辑。');
  parts.push('(function (root, factory) {');
  parts.push('  const api = factory();');
  parts.push("  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }");
  parts.push('  else { root.Core = api; }');
  parts.push("})(typeof self !== 'undefined' ? self : this, function () {");
  parts.push('  const __mods = {};');
  parts.push('  const __cache = {};');
  parts.push('  function require(name) {');
  parts.push("    const key = name.replace(/^\\.\\//, '').replace(/\\.js$/, '');");
  parts.push('    if (__cache[key]) return __cache[key].exports;');
  parts.push('    const m = { exports: {} };');
  parts.push('    __cache[key] = m;');
  parts.push('    if (!__mods[key]) throw new Error("bundle 缺少模块: " + key);');
  parts.push('    __mods[key](m, m.exports, require);');
  parts.push('    return m.exports;');
  parts.push('  }');

  for (const name of modules) {
    const src = fs.readFileSync(path.join(CORE_DIR, name + '.js'), 'utf8');
    parts.push(`  __mods['${name}'] = function (module, exports, require) {`);
    parts.push(src);
    parts.push('  };');
  }

  parts.push('  return {');
  parts.push("    schema: require('./schema'),");
  parts.push("    SessionModel: require('./session-model').SessionModel,");
  parts.push("    runtime: require('./session-runtime').runtime,");
  parts.push("    createModel: require('./session-runtime').createModel,");
  parts.push("    attribution: require('./attribution'),");
  parts.push("    createMockSource: require('./mock-source').createMockSource,");
  parts.push("    output: require('./output'),");
  parts.push("    efficiency: require('./efficiency'),");
  parts.push("    createCloud: require('./cloud').createCloud,");
  parts.push("    createBleSource: require('./ble-source').createBleSource,");
  parts.push("    createChannelSwitch: require('./ble-source').createChannelSwitch,");
  parts.push("    CognitionMode: require('./cognition').CognitionMode,");
  parts.push("    createCognition: require('./cognition').createCognition,");
  parts.push("    createManualSource: require('./sensor-source').createManualSource,");
  parts.push("    normalizeEvent: require('./sensor-source').normalizeEvent,");
  parts.push("    createEsp32HabitSource: require('./esp32-habit').createEsp32HabitSource,");
  parts.push("    createEsp32HabitRecorder: require('./esp32-habit').createEsp32HabitRecorder,");
  parts.push("    PROCS: require('./proc-model').PROCS,");
  parts.push("    PROC_REGISTRY_VERSION: require('./proc-model').PROC_REGISTRY_VERSION,");
  parts.push("    TRUST: require('./proc-model').TRUST,");
  parts.push("    normalizeProcEvent: require('./proc-model').normalizeProcEvent,");
  parts.push("    wrapEvent: require('./proc-model').wrapEvent,");
  parts.push("    createProc: require('./proc-model').createProc,");
  parts.push("    isKnownProc: require('./proc-model').isKnownProc,");
  parts.push("    getProc: require('./proc-model').getProc,");
  parts.push("    listProcs: require('./proc-model').listProcs,");
  parts.push("    procForSource: require('./proc-model').procForSource,");
  parts.push("    createWitnessStore: require('./witness-store').createWitnessStore,");
  parts.push("    createWriteArbiter: require('./write-arbiter').createWriteArbiter,");
  parts.push("    WRITE_MODE: require('./write-arbiter').MODE,");
  parts.push("    WRITE_REASON: require('./write-arbiter').REASON,");
  parts.push("    validateApp: require('./app-manifest').validate,");
  parts.push("    APP_CAP: require('./app-manifest').CAP,");
  parts.push("    APP_ERR: require('./app-manifest').ERR,");
  parts.push("    APP_PRIO: require('./app-manifest').PRIO,");
  parts.push("    appSandboxAttr: require('./app-manifest').sandboxAttr,");
  parts.push("    createAppHost: require('./app-host').createAppHost,");
  parts.push("    APP_HOST_ABORT: require('./app-host').HOST_ABORT,");
  parts.push("    ERR_CODES: require('./err-catalog').CODES,");
  parts.push("    ERR_SEV: require('./err-catalog').SEV,");
  parts.push("    evaluateErrors: require('./err-catalog').evaluate,");
  parts.push("    createErrChannel: require('./err-channel').createErrChannel,");
  parts.push("    CONFIG_SEALED: require('./config-layers').SEALED,");
  parts.push("    configDiff: require('./config-layers').diffOf,");
  parts.push("    resolveConfig: require('./config-layers').resolveAll,");
  parts.push("    createConfigSnapshot: require('./config-snapshot').createConfigSnapshot,");
  parts.push("    verifyConfigChain: require('./config-snapshot').verifyChain,");
  parts.push("    createIdleWindow: require('./idle-window').createIdleWindow,");
  parts.push("    daylightEnvelopeAt: require('./daylight').envelopeAt,");
  parts.push("    sunTimes: require('./daylight').sunTimes,");
  parts.push("    createKnob: require('./knob').createKnob,");
  parts.push("    evenDetents: require('./knob').evenDetents,");
  parts.push("    validateKnobTable: require('./knob').validateTable,");
  parts.push("    knobResolve: require('./knob-binding').resolveOf,");
  parts.push("    // 番茄工作法母体（H37）：自包含八模块（状态机 / 端口 / 专注力 / 模拟子体 / 记录 / 进度甘特 / 编排 / 宿主接口）+ 番茄灯边界外适配器");
  parts.push("    methodState: require('./method-state'),");
  parts.push("    methodPorts: require('./method-ports'),");
  parts.push("    methodFocus: require('./method-focus'),");
  parts.push("    methodMock: require('./method-mock'),");
  parts.push("    methodRecords: require('./method-records'),");
  parts.push("    methodProgress: require('./method-progress'),");
  parts.push("    methodCoordinator: require('./method-coordinator'),");
  parts.push("    methodHost: require('./method-host'),");
  parts.push("    tomatoLightAdapter: require('./tomato-light-adapter')");
  parts.push('  };');
  parts.push('});');

  return parts.join('\n') + '\n';
}

// ===== 审计 + 生成 =====

auditModuleSet();
const bundleText = renderBundle(BUNDLE_MODULES);

// --check：重生成到内存，与磁盘 bundle 比对；不一致打印差异并非 0 退出
if (process.argv.includes('--check')) {
  if (!fs.existsSync(OUT)) {
    console.error('check: bundle 不存在: ' + OUT + '（先跑 node web/build.js 生成）');
    process.exit(1);
  }
  const disk = fs.readFileSync(OUT, 'utf8');
  if (disk === bundleText) {
    console.log('check: bundle 与 core/ 源码一致（' + BUNDLE_MODULES.length + ' modules）');
    process.exit(0);
  }
  const dl = disk.split('\n');
  const bl = bundleText.split('\n');
  console.error('check: bundle 与源码不一致（磁盘 ' + dl.length + ' 行 / 重生成 ' + bl.length + ' 行）');
  let shown = 0;
  for (let i = 0; i < Math.max(dl.length, bl.length) && shown < 10; i++) {
    if (dl[i] !== bl[i]) {
      console.error('  L' + (i + 1) + ' 磁盘: ' + JSON.stringify(dl[i]));
      console.error('  L' + (i + 1) + ' 生成: ' + JSON.stringify(bl[i]));
      shown++;
    }
  }
  if (shown === 10) console.error('  …（其余差异略）');
  console.error('修复：重跑 node web/build.js 重新生成 bundle。');
  process.exit(1);
}

fs.writeFileSync(OUT, bundleText, 'utf8');
console.log('built: ' + OUT + ' (' + BUNDLE_MODULES.length + ' modules)');

// ===== 自检：Node 端 require 同一 bundle，跑最小闭环 =====

const Core = require(OUT);
const { schema, SessionModel, runtime, efficiency, createCognition, CognitionMode } = Core;

let now = 1700000000000;
const m = new SessionModel({ now: () => now });
m.beginSession({ id: 'smoke' });
if (m.state !== 'focus') throw new Error('smoke: 会话未进入 focus');
now += 3 * 60 * 1000;
m.recordBreak(schema.BREAK_SOURCES.TOUCH);
now += schema.FOCUS_MS;
if (m.onTick() !== 'toBreak') throw new Error('smoke: tick 决策异常');
m.enterBreak();
now += schema.BREAK_MS;
const done = m.enterIdle();
runtime.finish(done);
runtime.markOutput(schema.createOutputMark({
  todo_items: [{ id: 't1', text: '整理错题', done: true }],
  knowledge: [{ subject: '数学', topic: '一元二次方程求根' }]
}));
const rows = efficiency.assessSessions(runtime.sessions());
if (rows.length !== 1 || rows[0].verdict.grade !== 'A') {
  throw new Error('smoke: ABC 裁定异常 ' + JSON.stringify(rows));
}
console.log('smoke: ok（focus → 打断 → break → idle → 产出 → ABC=' + rows[0].verdict.grade + '）');

// 认知接口统一 smoke：EDGE 模式零云依赖即可裁定（与 efficiency 同口径）
const cog = createCognition({ mode: CognitionMode.EDGE });
const cv = cog.verdict(runtime.sessions()[0]);
if (cv.grade !== 'A' || cv.cognition_mode !== CognitionMode.EDGE) {
  throw new Error('smoke: 认知 verdict 异常 ' + JSON.stringify(cv));
}
console.log('smoke-cog: ok（EDGE 认知 verdict=' + cv.grade + '，离线本我照常）');

// M7 传感器通讯层 smoke：手动注入源 + ESP32 习惯记录器闭环（保证 bundle 导出可用）
const { createManualSource, createEsp32HabitSource, createEsp32HabitRecorder } = Core;
const rec = createEsp32HabitRecorder({ now: () => now });
const eh = createEsp32HabitSource({
  now: () => now, emit: rec.onSensor, seed: 7,
  setInterval: () => 0, clearInterval: () => {}
});
rec.onFocusStart('smoke_esp32');
eh.start();
rec.onSensor({ source: schema.BREAK_SOURCES.BUTTON, t: 0, duration_s: 5, recover_s: 20 });
eh.stop();
const rh = rec.getHabits();
if (!rh.some(h => h.kind === 'focus_start') || !rh.some(h => h.kind === 'sensor')) {
  throw new Error('smoke-m7: ESP32 习惯记录异常 ' + JSON.stringify(rh));
}
const ms2 = createManualSource({ now: () => now, emit: () => {} });
ms2.start();
ms2.push(schema.BREAK_SOURCES.TOUCH);
ms2.stop();
console.log('smoke-m7: ok（manualSource 注入 + ESP32 习惯记录闭环）');

// S1 见证链落档 smoke：封印链 seal/all/verify/reset + runtime bootstrap 重载（跨「重启」持久化）
const { createWitnessStore } = Core;
function memBackend() {
  const map = {};
  return { getItem: (k) => (k in map ? map[k] : null), setItem: (k, v) => { map[k] = String(v); } };
}
const ws = createWitnessStore({ storage: memBackend() });
ws.seal({ id: 'a', n: 1 });
ws.seal({ id: 'b', n: 2 });
if (ws.all().length !== 2 || !ws.verify().ok) throw new Error('smoke-s1: 链式封印/校验异常');
ws.reset();
if (ws.all().length !== 0) throw new Error('smoke-s1: reset 未清空链');
// 运行时刻：finish 封印进链 → detach → 再 attach（模拟应用重启）→ bootstrap 重载
const backend = memBackend();
runtime.attachStorage(backend);
runtime.clearHistory();
const sm = new SessionModel({ now: () => now });
sm.beginSession({ id: 's1_persist' });
sm.recordBreak(schema.BREAK_SOURCES.TOUCH);
sm.enterBreak();                 // focus → break（enterIdle 前置）
const persisted = sm.enterIdle();
runtime.finish(persisted);
runtime.detachStorage();
runtime.attachStorage(backend);
if (runtime.sessions().length !== 1 || runtime.sessions()[0].id !== 's1_persist') {
  throw new Error('smoke-s1: 重启后 bootstrap 重载失败 ' + JSON.stringify(runtime.sessions()));
}
console.log('smoke-s1: ok（封印链 seal/all/verify/reset + runtime bootstrap 重载）');

// M8 S-A proc 契约层 smoke：注册表白名单 + 封套归一化 + createProc 自动编号 + wrapEvent 派生
const { PROCS, TRUST, createProc, wrapEvent } = Core;
if (Object.keys(PROCS).length !== 5) throw new Error('smoke-proc: 注册表应有 5 个 proc');
const procGot = [];
const pp = createProc({ id: 'proc_pir', now: () => now, emit: (e) => procGot.push(e) });
const penv = pp.emit({ source: schema.BREAK_SOURCES.PIR_ENTER, t: 1, duration_s: 2, recover_s: 3 });
if (penv.proc_id !== 'proc_pir' || penv.seq !== 1 || penv.trust !== TRUST.UNKNOWN || procGot.length !== 1) {
  throw new Error('smoke-proc: 封套异常 ' + JSON.stringify(penv));
}
const wenv = wrapEvent({ source: schema.BREAK_SOURCES.BUTTON });
if (wenv.proc_id !== 'proc_button') throw new Error('smoke-proc: wrapEvent 派生异常');
console.log('smoke-proc: ok（注册表 5 proc + 封套归一化 + createProc 自动编号 + wrapEvent 派生）');

// W 写权仲裁 smoke：两个前端只能有一个拿到写权；CAS 检测覆盖
const { createWriteArbiter } = Core;
const wa = createWriteArbiter({ now: () => now });
const wc1 = wa.claim('tab1');
const wc2 = wa.claim('tab2');
if (!wc1.ok || wc2.ok) throw new Error('smoke-write: 单写者未生效 ' + JSON.stringify([wc1, wc2]));
const wv = wa.write('tab1', wc1.token, { expectedSeq: 0 });
if (!wv.ok || wv.seq !== 1) throw new Error('smoke-write: CAS 写入异常 ' + JSON.stringify(wv));
console.log('smoke-write: ok（第二前端被拒 reason=' + wc2.reason + ' + CAS seq=' + wv.seq + '）');

// 番茄工作法母体 smoke（H37 P1–P9）：无硬件模拟子体跑完整一轮番茄
const { methodCoordinator } = Core;
let mNow = 1700000000000;
const mother = methodCoordinator.createMethodMother({
  now: () => mNow,
  policy: { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 4 },
  plannedTomatoes: 1
});
mother.progressStore.addTask({ id: 'smoke-task', title: '冒烟任务', plannedTomatoes: 1 });
mother.prepare();
mother.start({ taskId: 'smoke-task' });
mNow += 1000;
const mtr1 = mother.tick(mNow);
if (!mtr1.ok || mother.snapshot(mNow).stage !== 'shortBreak') throw new Error('smoke-method: 到点未进短休');
mNow += 200;
const mtr2 = mother.tick(mNow);
if (!mtr2.ok || mother.snapshot(mNow).stage !== 'done') throw new Error('smoke-method: 计划完成未进 done');
const mGantt = mother.ports.progressView.buildGantt();
if (mGantt.rows.length !== 1 || mGantt.rows[0].completedTomatoes !== 1) throw new Error('smoke-method: 甘特数据异常');
const mHabits = mother.ports.habitRecord.stats();
if (mHabits.valid < 3) throw new Error('smoke-method: 习惯记录异常 ' + JSON.stringify(mHabits));
console.log('smoke-method: ok（准备→专注→到点短休→到点 done，甘特 1 番茄，习惯有效 ' + mHabits.valid + ' 条）');

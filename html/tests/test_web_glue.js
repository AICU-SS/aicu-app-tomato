// tests/test_web_glue.js — Web 测试台 + 小程序外壳层回归（DOM 垫片，零依赖）
//
// 背景：2026-10-20 两轮修复暴露的盲区——tests/ 只覆盖 core/，web/app.js 与 pages/*
// 外壳层零自动化覆盖。致命 bug「createModel 未进 bundle 导出」正诞生于此，修完盲区仍在
// （TASKS §5 已自陈，原 DOM 垫片为临时排查件已删）。本套件把垫片沉淀为回归：
//   W1 静态：Core 导出键集 ⊇ web/app.js 解构键（bundle 失配 100% 拦截）
//   W2 行为：DOM 垫片加载 web/app.js，start→touch→recover→add→save→reset→再 start 零异常
//   W3 focus 页 onUnload 用 abort 归档 focus 中途会话（硬伤 A 回归，不留僵尸会话）
//   W4 静态：focus.js 只允许一处 onUnload 定义（重复键后者覆盖前者）
//   W5 行为：P4 面板（BLE 双通道切换 / 认知分级 EDGE/CLOUD / 云对比提交）DOM 回归
//   W6 行为：P5 ESP32 习惯面板（focus_start / 手动注入持续4s / 模拟传感器启停防泄漏）DOM 回归
//
// 用法：node tests/test_web_glue.js

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const node = process.execPath;

// ===== 迷你断言 =====

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

// ===== W1 静态：Core 导出键 ⊇ app.js 解构键 =====

t('W1 Core 导出键集 ⊇ web/app.js 解构键（防 bundle 失配）', () => {
  const buildSrc = fs.readFileSync(path.join(root, 'web', 'build.js'), 'utf8');
  const exported = new Set();
  const re = /parts\.push\(\s*"    ([A-Za-z_$][\w$]*)\s*:/g;
  let m;
  while ((m = re.exec(buildSrc)) !== null) exported.add(m[1]);
  ok(exported.size >= 6, `build.js 应导出 ≥6 键，实际 ${exported.size}`);

  const appSrc = fs.readFileSync(path.join(root, 'web', 'app.js'), 'utf8');
  const dm = appSrc.match(/const\s*\{([^}]+)\}\s*=\s*Core\s*;/);
  ok(dm, 'web/app.js 应有 const { ... } = Core; 解构');
  const required = dm[1].split(',').map(s => s.trim()).filter(Boolean);
  ok(required.length > 0, '解构键非空');

  const missing = required.filter(k => !exported.has(k));
  eq(missing.length, 0, `build.js 导出缺失 app.js 所需键: ${missing.join(', ')}`);
});

// ===== W4 静态：focus.js 只允许一处 onUnload =====
// ⚠️ 2026-12-14 降级为 HTML 本地调试：pages/focus/focus.js 已归档
// t('W4 focus.js 只允许一处 onUnload 定义（重复键后者覆盖前者）', () => {
//   const src = fs.readFileSync(path.join(root, 'pages', 'focus', 'focus.js'), 'utf8');
//   const defs = src.match(/^\s{2}onUnload\s*\(/gm) || [];
//   eq(defs.length, 1, `focus.js 应只有一处 onUnload 定义，实际 ${defs.length} 处`);
// });

// ===== DOM 垫片 =====

function makeEl() {
  const el = {
    value: '',
    dataset: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    _text: '',
    _html: '',
    _listeners: {},
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v); this._html = String(v); },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    },
    click(props) {
      const ev = Object.assign({ type: 'click', target: el }, props);
      (this._listeners.click || []).forEach(fn => fn(ev));
    }
  };
  return el;
}

function bootApp() {
  const els = {};
  const getEl = (id) => (els[id] = els[id] || makeEl());

  const saved = {
    setInterval: global.setInterval,
    clearInterval: global.clearInterval,
    window: global.window,
    document: global.document,
    alert: global.alert
  };
  const intervals = [];
  const live = new Set();

  global.setInterval = (fn, ms) => { const h = intervals.length + 1; intervals.push({ fn, ms, h }); live.add(h); return h; };
  global.clearInterval = (h) => { live.delete(h); };
  global.window = {};
  // S-C：允许注入假 daemon 客户端工厂（否则 app.js 退回空客户端 → 本地模拟模式）
  if (global.__daemonClientFactory) global.window.createDaemonClient = global.__daemonClientFactory;
  global.document = {
    getElementById: getEl,
    querySelector: (sel) => getEl(sel.replace(/^#/, ''))
  };
  const alerts = [];
  global.alert = (msg) => { alerts.push(String(msg)); };

  // 改 core/ 后必须重跑 build（TASKS §5）：本测试与浏览器共用同一份 bundle
  execFileSync(node, [path.join(root, 'web', 'build.js')], { stdio: 'pipe' });

  const bundlePath = path.join(root, 'web', 'core.bundle.js');
  const appPath = path.join(root, 'web', 'app.js');
  delete require.cache[require.resolve(bundlePath)];
  delete require.cache[require.resolve(appPath)];

  const Core = require(bundlePath);
  global.window.Core = Core;
  require(appPath);

  return {
    Core, els, getEl, alerts, intervals,
    liveCount: () => live.size,   // 活跃定时器数（P5 start/stop 防泄漏断言用）
    restore() {
      global.setInterval = saved.setInterval;
      global.clearInterval = saved.clearInterval;
      global.window = saved.window;
      global.document = saved.document;
      global.alert = saved.alert;
    }
  };
}

// ===== W2 行为：全流程点击 =====

t('W2 DOM 垫片全流程：start→touch→recover→add→save→reset→再 start 零异常', () => {
  const app = bootApp();
  try {
    const runtime = app.Core.runtime;

    app.els['btn-start'].click();
    ok(runtime.current() && runtime.current().session, 'start 后有进行中会话');
    const firstId = runtime.current().session.id;

    app.els['btn-start'].click();   // 重复 start：应被守卫挡住，不静默覆盖
    eq(runtime.current().session.id, firstId, '重复 start 未覆盖旧会话');

    app.els['btn-touch'].click();
    eq(runtime.current().disturbCount, 1, '触摸计入 1 次打断');

    app.els['btn-recover'].click();
    eq(runtime.current().currentBreak, null, 'recover 后无挂起打断');

    app.getEl('in-item').value = '测试产出项';
    app.els['btn-add-item'].click();
    ok(app.getEl('p2-items').innerHTML.indexOf('测试产出项') >= 0, '新增待办已渲染');

    app.els['btn-save'].click();
    ok(runtime.current().session.output_mark, '保存后 output_mark 落 live 会话');
    ok(app.alerts.length === 0, '有目标会话时不弹 alert');

    app.els['btn-reset'].click();
    eq(runtime.current(), null, 'reset 后无进行中会话');

    app.els['btn-start'].click();
    ok(runtime.current() && runtime.current().session, 'reset 后可重新 start（不被 model 守卫卡死）');
  } finally {
    app.restore();
  }
});

// ===== W3 行为：focus 页 onUnload 用 abort 归档（硬伤 A） =====
// ⚠️ 2026-12-14 降级为 HTML 本地调试：pages/focus/focus.js 已归档
// t('W3 focus 页 onUnload 用 abort 归档 focus 中途会话（硬伤 A 回归）', () => {
//   const savedPage = global.Page;
//   let pageCfg = null;
//   global.Page = (cfg) => { pageCfg = cfg; };
//   const focusPath = path.join(root, 'pages', 'focus', 'focus.js');
//   try {
//     delete require.cache[require.resolve(focusPath)];
//     require(focusPath);
//   } finally {
//     if (savedPage === undefined) delete global.Page;
//     else global.Page = savedPage;
//   }
//   ok(pageCfg, 'focus.js 应调用 Page({...})');
//   eq(typeof pageCfg.onUnload, 'function', 'onUnload 存在');
//
//   const { runtime, createModel } = require('../core/session-runtime');
//   runtime.reset();
//   const m = createModel(() => 1700000000000);
//   m.beginSession({ id: 'unload_focus' });
//   runtime.adopt(m);
//   eq(m.state, 'focus', '会话停在 focus 中途（正是 enterIdle 归档不到的场景）');
//
//   const page = Object.assign({}, pageCfg);
//   page.data = { timer: null };
//   page.setData = () => {};
//   page.model = m;
//   page.onUnload();
//
//   eq(runtime.current(), null, 'onUnload 后无进行中会话（不留僵尸）');
//   eq(runtime.sessions().length, 1, '中途会话已归档');
//   eq(runtime.sessions()[0].aborted, true, '归档记录带 aborted 标记');
//   eq(runtime.sessions()[0].rounds, 0, 'focus 中断不计 rounds');
//
//   runtime.reset();
// });

// ===== W5 P4 面板回归：BLE 双通道 + 认知分级 + 云对比（带一次已完成会话） =====

t('W5 P4 面板回归：BLE 双通道切换 + 认知分级(EDGE/CLOUD) + 云对比提交', () => {
  const app = bootApp();
  try {
    const Core = app.Core;
    const { runtime, SessionModel, schema } = Core;
    runtime.reset();
    // 垫片里时钟不自动推进 → 直接用 Core 走状态机造一次「已完成 + 带知识点」会话
    const fixed = () => 1700000000000;
    const m = new SessionModel({ now: fixed });
    m.beginSession({ id: 'p4_glue' });
    m.enterBreak();
    runtime.finish(m.enterIdle());
    runtime.markOutput(schema.createOutputMark({
      todo_items: [],
      knowledge: [{ subject: '数学', topic: '一元二次方程求根' }]
    }));

    // 认知分级：EDGE / CLOUD 切换 → p4-cog 渲染对应模式（证明按钮→cognition.setMode→renderP4Cog 接线）
    app.els['btn-cog-edge'].click();
    ok(app.getEl('p4-cog').innerHTML.indexOf(Core.CognitionMode.EDGE) >= 0, 'EDGE 模式应渲染到 p4-cog');
    app.els['btn-cog-cloud'].click();
    ok(app.getEl('p4-cog').innerHTML.indexOf(Core.CognitionMode.CLOUD) >= 0, 'CLOUD 模式应渲染到 p4-cog');

    // 云对比：提交本会话 → p4-cloud 出现锚点；注入种子 / 对账不抛错
    app.els['btn-cloud-submit'].click();
    ok(app.getEl('p4-cloud').innerHTML.indexOf('一元二次方程求根') >= 0, '云提交后 p4-cloud 应含锚点');
    app.els['btn-cloud-seed'].click();
    ok(app.getEl('p4-cloud').innerHTML.indexOf('一元二次方程求根') >= 0, '注入种子后 p4-cloud 仍含锚点');
    app.els['btn-cloud-reconcile'].click();

    // BLE 双通道：初始 mock → toggle → ble → toggle → mock；接管事件源 → mockRunning
    ok(app.getEl('p4-ble').innerHTML.indexOf('mock') >= 0, '初始通道应为 mock');
    app.els['btn-ble-toggle'].click();
    ok(app.getEl('p4-ble').innerHTML.indexOf('ble') >= 0, 'toggle 后应为 ble');
    app.els['btn-ble-toggle'].click();
    ok(app.getEl('p4-ble').innerHTML.indexOf('mock') >= 0, '再 toggle 回 mock');
    app.els['btn-ble-adopt'].click();
    eq(runtime.mockRunning, true, '接管事件源后 runtime.mockRunning 应为 true');

    runtime.reset();
  } finally {
    app.restore();
  }
});

// ===== W6 P5 ESP32 面板回归：专注开始 + 手动注入 + 模拟传感器启停 =====

t('W6 P5 ESP32 面板回归：focus_start + 手动注入(持续4s) + 模拟传感器启停(防泄漏)', () => {
  const app = bootApp();
  try {
    ok(app.getEl('p5-habits').innerHTML.indexOf('尚无习惯记录') >= 0, '初始应显示尚无习惯记录');
    // 记一次专注开始 → focus_start 入本地习惯日志并渲染
    app.els['btn-esp32-focus'].click();
    ok(app.getEl('p5-habits').innerHTML.indexOf('focus_start') >= 0, 'focus 后应渲染 focus_start');
    // 手动注入（模拟物理按钮）→ sensor 事件带「持续 4s」
    app.els['btn-esp32-manual'].click();
    ok(app.getEl('p5-habits').innerHTML.indexOf('持续 4s') >= 0, '手动注入后应渲染「持续 4s」');
    // 启动模拟传感器注册定时器，停止应清除（防定时器泄漏）
    const before = app.liveCount();
    app.els['btn-esp32-start'].click();
    ok(app.liveCount() > before, '启动 ESP32 模拟传感器应注册定时器');
    app.els['btn-esp32-stop'].click();
    eq(app.liveCount(), before, '停止后应清除定时器（无泄漏）');
  } finally {
    app.restore();
  }
});

// ===== W7 P5 面板（S-C）：注入假 daemon 客户端 → 连接后渲染每 proc 进程态 =====

let lastDaemonClient = null;
function fakeDaemonClientFactory() {
  const c = {
    _url: null, _connected: false, _status: null,
    _listeners: { status: [], event: [], conn: [] },
    get url() { return this._url; },
    isConnected() { return this._connected; },
    on(type, cb) { if (this._listeners[type]) this._listeners[type].push(cb); },
    connect(u) { this._url = u; this._connected = true; return true; },
    disconnect() { this._connected = false; },
    status() { return this._status; },
    _pushStatus(st) { this._status = st; this._listeners.status.forEach(cb => cb(st)); },
    _setConnected(f) { this._connected = f; this._listeners.conn.forEach(cb => cb(f)); }
  };
  lastDaemonClient = c;
  return c;
}

t('W7 P5 面板：注入假 daemon 客户端后连接 → 渲染每 proc 进程态(运行/事件/封印/os_pid)', () => {
  global.__daemonClientFactory = fakeDaemonClientFactory;
  const app = bootApp();
  try {
    ok(app.getEl('p5-conn').innerHTML.indexOf('未连接') >= 0, '初始应显示未连接·本地模拟');
    app.els['btn-daemon-connect'].click();
    ok(lastDaemonClient && lastDaemonClient.isConnected(), '点击连接后客户端处于 connected');
    ok(app.getEl('p5-conn').innerHTML.indexOf('已连接') >= 0, '连接后应显示已连接 daemon');
    // 推一份 status（与 daemon.stats() 同形）给 P5 表格
    lastDaemonClient._pushStatus([
      { procId: 'proc_pir', hasWorker: true, eventCount: 7, aLen: 7, osPid: 4242, pending: 0, cross: { ok: true } },
      { procId: 'proc_mic', hasWorker: true, eventCount: 2, aLen: 2, osPid: 4243, pending: 0, cross: { ok: true } },
      { procId: 'proc_led', hasWorker: true, eventCount: 0, aLen: 0, osPid: 4244, pending: 0, cross: { ok: true } }
    ]);
    const html = app.getEl('p5-procs').innerHTML;
    ok(html.indexOf('proc_pir@pc') >= 0, '应渲染 proc_pir@pc');
    ok(html.indexOf('事件 7') >= 0, '应渲染事件数=7');
    ok(html.indexOf('os_pid 4242') >= 0, '应渲染 os_pid=4242');
    ok(html.indexOf('verify ok') >= 0, '应渲染封印 verify ok');
    ok(html.indexOf('proc_led@pc') >= 0, '应渲染 proc_led@pc（执行端点也占进程）');
    // 断开 → 回落本地模拟
    app.els['btn-daemon-disconnect'].click();
    ok(app.getEl('p5-conn').innerHTML.indexOf('未连接') >= 0, '断开后应回落未连接·本地模拟');
  } finally {
    delete global.__daemonClientFactory;
    app.restore();
  }
});

// ===== W8 P5 面板（S-C）：无 daemon 客户端 → 回落本地 ESP32 习惯模拟（保持旧 P5 能力） =====

t('W8 P5 面板：无 daemon 客户端 → 回落本地 ESP32 习惯模拟（focus_start + 手动注入）', () => {
  delete global.__daemonClientFactory;   // 确保空客户端路径
  const app = bootApp();
  try {
    ok(app.getEl('p5-conn').innerHTML.indexOf('未连接') >= 0, '无客户端 → 显示未连接·本地模拟');
    ok(app.getEl('p5-habits').innerHTML.indexOf('尚无习惯记录') >= 0, '初始本地模拟应显示尚无习惯记录');
    app.els['btn-esp32-focus'].click();
    ok(app.getEl('p5-habits').innerHTML.indexOf('focus_start') >= 0, '回落路径下 focus 仍渲染');
    app.els['btn-esp32-manual'].click();
    ok(app.getEl('p5-habits').innerHTML.indexOf('持续 4s') >= 0, '回落路径下手动注入仍渲染「持续 4s」');
    // 连接按钮在无客户端时点击也不应抛错（空客户端 connect 返回 false）
    app.els['btn-daemon-connect'].click();
    ok(app.getEl('p5-conn').innerHTML.indexOf('未连接') >= 0, '空客户端点击连接仍保持未连接（不崩溃）');
  } finally {
    app.restore();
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
console.log('# 覆盖：Core导出键静态对拍/DOM垫片全流程/onUnload用abort归档/重复onUnload静态/P4面板(BLE+认知+云)/P5面板(ESP32习惯+proc进程面板连接与回落)');
process.exit(fail ? 1 : 0);

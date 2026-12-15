// core/session-runtime.js — AICU-SS 番茄灯小程序 · 跨页运行时（M0 骨架）
//
// 定位：小程序内跨页面共享层。微信页面间不共享 data，本单例（require 缓存同实例）
// 承载：当前会话模型、已完成会话归档、订阅通知、软件模拟事件源开关。
// P0(focus) / P1(attribution) / P2(output) / P3(efficiency) 四页由此读写同一状态。
//
// 中立性：本文件不引用 wx.*；页面自行把 wx 生命周期/导航接到本 runtime。
// MVP 数据通路：软件模拟 + 内存直连（不落档，设计文档 §9）。
// S1（2026-10-20）：归因事件先封印（append-only 见证链）→ 本地落档 → 前端只读。
//   通过 attachStorage(backend) 注入存储后端（页面/schema 不变）；finish 时封印进链，
//   启动 bootstrap 把已封印记录载入 _sessions 镜像。reset() 清工作态但保留历史链；
//   clearHistory() 显式清链（测试 / 用户清历史用）。

'use strict';

const { SessionModel } = require('./session-model');
const { createWitnessStore } = require('./witness-store');

const runtime = {
  _model: null,        // 当前 SessionModel（focus 页 adopt）
  _sessions: [],       // 已完成 session 归档（内存镜像；S1 起可由 witnessStore bootstrap 载入）
  _listeners: [],
  _store: null,        // S1 见证链落档；null = 未挂载存储（退化为纯内存，兼容旧行为）

  // ===== 会话生命周期 =====

  // focus 页开始新会话时接管（页面自建模型实例，测试天然隔离）
  adopt(model) {
    runtime._model = model;
    runtime._emit();
    return model;
  },

  current() {
    return runtime._model;
  },

  // 会话收尾归档（focus 页 idle 时调用）
  finish(session) {
    if (session) {
      if (runtime._store) runtime._store.seal(session); // S1：先封印进见证链
      runtime._sessions.push(session);
    }
    runtime._model = null;
    runtime._emit();
  },

  sessions() {
    return runtime._sessions;
  },

  lastSession() {
    return runtime._sessions.length > 0
      ? runtime._sessions[runtime._sessions.length - 1]
      : null;
  },

  // M2 产出标记：优先落 live 会话；无 live 则落最近归档会话
  // （现实流：focus 全屏沉浸，产出打勾多发生在会话结束后）
  markOutput(outputMark) {
    const m = runtime._model;
    if (m && m.session) {
      m.markOutput(outputMark);
      runtime._emit();
      return m.session;
    }
    const last = runtime.lastSession();
    if (last) {
      last.output_mark = outputMark;
      if (runtime._store) runtime._store.updateTail(last); // S1：已归档会话补打产出 → 重写链尾（链仍连续）
      runtime._emit();
      return last;
    }
    return null;
  },

  // 测试/调试：清空会话数据（单例跨用例残留防护）
  // 注意：不清 _listeners——订阅是页面/app.js 注册的长期回调；reset 语义是清会话数据，
  // 不是拆订阅。旧版清 _listeners 会导致 Web 测试台点「重置」后 finish/adopt/markOutput
  // 不再触发 renderAll，P1/P2/P3 静默卡死（按钮看似无反应）。
  reset() {
    runtime._model = null;
    runtime._sessions = [];
    if (runtime._mockStop) { runtime._mockStop(); runtime._mockStop = null; }
    runtime._mockStart = null;
    runtime.mockRunning = false;
    // 注意：reset 只清工作态（当前会话 + 内存镜像），**不**清见证链历史——
    // 历史由 store 保留，应用重启后 bootstrap 仍可见（设计文档 §9：前端只读已封印记录）。
    // 需要彻底清历史请用 clearHistory()。
  },

  // ===== S1 见证链落档（存储后端注入） =====

  // 注入存储后端（{ getItem, setItem }），创建见证链并 bootstrap 把已封印记录载入 _sessions 镜像。
  // 页面/测试在首次会话前调用一次。重复调用会替换后端（测试隔离用）。
  attachStorage(storage) {
    runtime._store = createWitnessStore({ storage });
    runtime._sessions = runtime._store.all();
    runtime._emit();
    return runtime._store;
  },

  // 卸载存储后端（退化为纯内存）。
  detachStorage() {
    runtime._store = null;
  },

  // 清空整条见证链 + 内存镜像（测试 / 用户显式「清历史」用）。
  clearHistory() {
    if (runtime._store) runtime._store.reset();
    runtime._sessions = [];
    runtime._emit();
  },

  // ===== 订阅（页面 onShow 拉取 + 变更刷新） =====

  subscribe(fn) {
    runtime._listeners.push(fn);
    return () => {
      runtime._listeners = runtime._listeners.filter(f => f !== fn);
    };
  },

  _emit() {
    for (const fn of runtime._listeners) {
      try { fn(); } catch (e) { /* 页面已卸载等：忽略 */ }
    }
  },

  // ===== 软件模拟事件源（M1：无 C6 硬件可全流程开发测试） =====

  // 由页面注入定时器能力；start 返回停止函数。实现见 core/mock-source.js，
  // 此处只做注册，避免本文件直接依赖定时器全局。
  setMockController(start, stop) {
    runtime._mockStart = start;
    runtime._mockStop = stop;
  },

  mockRunning: false,

  startMock() {
    if (!runtime._mockStart || runtime.mockRunning) return false;
    runtime._mockStart();
    runtime.mockRunning = true;
    return true;
  },

  stopMock() {
    if (runtime._mockStop) runtime._mockStop();
    runtime.mockRunning = false;
  },

  // 新会话开始时重对齐模拟源基线（剧本 at_ms 相对会话起点，避免演示源与会话错位）
  realignMock() {
    if (runtime.mockRunning && runtime._mockStart && runtime._mockStop) {
      runtime._mockStop();
      runtime._mockStart();
    }
  }
};

// 便捷工厂：页面/测试创建模型（默认 Date.now，测试注入虚拟时钟）
function createModel(now) {
  return new SessionModel({ now: now });
}

module.exports = { runtime, createModel };

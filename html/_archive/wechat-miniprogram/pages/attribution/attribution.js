// pages/attribution/attribution.js — P1 打断归因面板（M1 本地归因）
//
// 职责（改造计划 §6 / 归因前端设计 §6）：
//   打断档案（来源 × 次数 × 时刻）+ 恢复时长 + 同源复发率 + 时间线。
// 数据源：runtime 当前会话（live）+ 归档会话（history）；事件可来自触摸/按钮
// （真实自打断）或软件模拟源（无 C6 硬件时同 schema 驱动）——前端不感知差异。

const { runtime } = require('../../core/session-runtime');
const { buildArchive } = require('../../core/attribution');
const { createMockSource } = require('../../core/mock-source');
const schema = require('../../core/schema');

Page({
  data: {
    live: null,          // 当前会话档案（focus 进行中）
    history: [],         // 归档会话摘要
    selected: null,      // 当前展示的档案（live 优先，否则选中归档）
    selectedTitle: '',
    mockRunning: false,
    mockMode: 'script'
  },

  _unsub: null,
  _mock: null,

  onLoad() {
    // 模拟源：emit → runtime 当前会话（无 live 会话则丢弃，演示源不背档）
    this._mock = createMockSource({
      emit: (ev) => this._onMockEvent(ev)
    });
    runtime.setMockController(
      () => this._mock.start(),
      () => this._mock.stop()
    );
  },

  onShow() {
    this._unsub = runtime.subscribe(() => this._refresh());
    this._refresh();
  },

  onHide() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
  },

  // 行业规则：navigateTo + 返回会销毁页面（不止 onHide），必须清理全局注册与定时器，
  // 否则已销毁页面注册的模拟源控制器/定时器仍会向 runtime 注入事件，污染后续会话。
  onUnload() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (runtime.mockRunning) runtime.stopMock();
    runtime.setMockController(null, null);   // 解除本页注册的模拟源控制器
    this._mock = null;
  },

  _onMockEvent(ev) {
    const m = runtime.current();
    if (!m || !m.session) return;
    m.recordBreak(ev.source, {
      t: Date.now() - m.session.start,
      duration_s: ev.duration_s,
      recover_s: ev.recover_s
    });
    this._refresh();
  },

  _refresh() {
    const m = runtime.current();
    const live = (m && m.session) ? buildArchive(m.session) : null;

    const history = runtime.sessions().map((s, i) => ({
      index: i,
      id: s.id,
      startText: new Date(s.start).toLocaleTimeString(),
      rounds: s.rounds,
      total: s.breaks.length,
      duration_s: s.duration_s
    }));

    // 展示优先级：live > 手动选中的归档 > 最新归档
    let selected = live;
    let selectedTitle = live ? '当前会话（进行中）' : '';
    if (!selected) {
      const sessions = runtime.sessions();
      const idx = (this._selectedIndex === undefined) ? sessions.length - 1 : this._selectedIndex;
      if (idx >= 0 && idx < sessions.length) {
        selected = buildArchive(sessions[idx]);
        selectedTitle = `归档会话 ${sessions[idx].id}`;
      }
    }

    this.setData({
      live,
      history,
      selected,
      selectedTitle,
      mockRunning: runtime.mockRunning,
      mockMode: this._mock ? this._mock.mode : 'script'
    });
  },

  toggleMock() {
    if (runtime.mockRunning) {
      runtime.stopMock();
      wx.showToast({ title: '模拟源已关闭', icon: 'none', duration: 1500 });
    } else {
      const started = runtime.startMock();
      wx.showToast({
        title: started ? '模拟源已开启（脚本模式）' : '无 live 会话时仅待命',
        icon: 'none',
        duration: 1500
      });
    }
    this._refresh();
  },

  selectSession(e) {
    this._selectedIndex = e.currentTarget.dataset.index;
    this._refresh();
  }
});

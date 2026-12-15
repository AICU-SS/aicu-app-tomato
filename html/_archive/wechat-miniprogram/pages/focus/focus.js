// pages/focus/focus.js — P0 专注 session（M0 骨架：适配器化）
//
// 2026-10-20 构架改造（M0）：本页从「自带全部逻辑」重构为「core 中立内核适配器」——
// 会话生命周期、打断记录、冷却语义全部下沉 core/session-model.js（纯逻辑、时间注入、
// 无 wx.*），本文件只负责：定时器驱动、setData 渲染、wx 提示/导航、runtime 接线。
// 好处：同一内核可被未来 Web 归因前端与单测（虚拟时钟）复用，契约不双轨。
//
// P0 职责（改造计划 §6）：番茄骨架 + 勿扰灯状态 + 实时打断计数（含来源分布）。

const { runtime, createModel } = require('../../core/session-runtime');
const schema = require('../../core/schema');

Page({
  data: {
    currentState: 'idle',
    timerText: '25:00',
    statusText: '专注中',
    endTime: 0,
    timer: null,
    disturbCount: 0,
    showAlert: false,
    sourceBreakdown: []   // M0 新增：来源 × 次数（实时）
  },

  // 本页会话模型（onLoad 新建，adopt 给 runtime 供 P1/P2/P3 读取）
  model: null,

  onLoad() {
    this.startFocusSession()
  },

  startFocusSession() {
    // M0：模型自建（默认 Date.now；页面无时钟注入需求）
    this.model = createModel(() => Date.now())
    this.model.beginSession()
    runtime.adopt(this.model)
    runtime.realignMock()   // M1：模拟源基线对齐会话起点

    this.setData({
      currentState: this.model.state,
      endTime: this.model.endTime,
      statusText: this.model.statusText(),
      disturbCount: 0,
      timerText: '25:00',
      sourceBreakdown: []
    })

    this.startTimer()

    wx.showToast({
      title: '🍅 专注开始！请勿触摸屏幕',
      icon: 'none',
      duration: 2000
    })
  },

  startTimer() {
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }

    const timer = setInterval(() => {
      this.updateTimer()
    }, 1000)

    this.setData({ timer })
  },

  updateTimer() {
    if (!this.model) return

    this.setData({
      timerText: schema.fmtMMSS(this.model.remainingMs()),
      statusText: this.model.statusText()
    })

    const action = this.model.onTick()
    if (action === 'toBreak') {
      this.switchToBreak()
    } else if (action === 'toIdle') {
      this.switchToIdle()
    }
  },

  // 触摸计数唯一入口：冷却窗口内重复触摸/点击只计一次。
  // 2026-10-19 修复：wxml 原先同时绑 bindtouchstart + bindtap，
  // 微信下一次触摸会双触发（touchstart → tap），导致一次触摸计 2 次；
  // 且 handleTap 无冷却，可绕过 2s 窗口。现已统一冷却语义。
  // 2026-10-20 M0：冷却与计数语义下沉 core（registerTouch），本页只做渲染。
  registerTouch() {
    if (!this.model) return
    if (!this.model.registerTouch()) return
    this.handleDisturbance()
  },

  handleTouch() {
    this.registerTouch()
  },

  handleTap() {
    this.registerTouch()
  },

  handleDisturbance() {
    if (!this.model) return
    if (this.model.state !== 'focus') return

    const newCount = this.model.disturbCount
    this.setData({
      disturbCount: newCount,
      sourceBreakdown: this.sourceBreakdown(),
      showAlert: true
    })
    setTimeout(() => {
      this.setData({ showAlert: false })
    }, 1000)

    wx.showToast({
      title: `⚠️ 检测到干扰 (${newCount}次)`,
      icon: 'none',
      duration: 1500
    })
  },

  // M0 新增：来源 × 次数（P0 实时归因展示的粗粒度）
  sourceBreakdown() {
    if (!this.model) return []
    return Object.keys(this.model.bySource).map(source => ({
      source: source,
      label: schema.SOURCE_LABELS[source] || source,
      count: this.model.bySource[source]
    }))
  },

  switchToBreak() {
    if (!this.model) return
    this.model.enterBreak()

    this.setData({
      currentState: this.model.state,
      endTime: this.model.endTime,
      statusText: this.model.statusText(),
      timerText: '05:00'
    })

    wx.showToast({
      title: '🔄 切换到5分钟休息时间',
      icon: 'none',
      duration: 2000
    })
  },

  switchToIdle() {
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }

    const finished = this.model ? this.model.enterIdle() : null
    if (finished) runtime.finish(finished)   // M0：归档供 P1/P3 读取

    this.setData({
      currentState: 'idle',
      statusText: '番茄周期完成',
      timerText: '00:00',
      timer: null
    })

    wx.showToast({
      title: '⏹️ 番茄周期完成！',
      icon: 'none',
      duration: 2000
    })

    setTimeout(() => {
      wx.navigateBack()
    }, 2000)
  },

  // 2026-10-19 修复：原实现只有 onHide（清 timer）没有 onShow，
  // 小程序切后台再回前台后倒计时冻结（endTime 绝对时间设计本可自愈，
  // 但缺 timer 重启入口）。onShow 在会话未结束时重启 tick。
  onShow() {
    if (this.model && (this.model.state === 'focus' || this.model.state === 'break')) {
      if (this.model.endTime > Date.now() && !this.data.timer) {
        this.startTimer()
      }
    }
  },

  onHide() {
    if (this.data.timer) {
      clearInterval(this.data.timer)
      this.setData({ timer: null })
    }
  },

  // 行业规则：离开页面（返回）时若会话仍在进行（focus/break），必须归档，
  // 否则 runtime 单例残留一个「永远进行中」的僵尸会话，污染归因/效率面板。
  // 与 switchToIdle 的区别：此处不再 navigateBack（页面已在销毁），仅静默归档；
  // 用 abort() 而非 enterIdle()——enterIdle 只认 BREAK 态（focus 中途返回会返回 null
  // 不归档，正是硬伤 A 要修的场景）；abort() 收尾但不计 rounds，打 aborted 标记。
  onUnload() {
    if (this.data.timer) {
      clearInterval(this.data.timer)
      this.setData({ timer: null })
    }
    if (this.model && this.model.state !== 'idle') {
      const done = this.model.abort()
      if (done) runtime.finish(done)
    }
  }
})

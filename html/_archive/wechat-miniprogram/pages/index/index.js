// pages/index/index.js
Page({
  data: {
    showLicense: false
  },

  onLoad() {
    wx.showToast({
      title: '点击"开始专注"按钮进入沉浸式工作模式',
      icon: 'none',
      duration: 3000
    })
  },

  /**
   * 启动专注会话
   */
  startFocusSession() {
    wx.navigateTo({
      url: '/pages/focus/focus'
    })
  },

  /**
   * M1：打断归因面板（来源 × 次数 × 时刻 + 恢复 + 复发 + 时间线）
   */
  openAttribution() {
    wx.navigateTo({ url: '/pages/attribution/attribution' })
  },

  /**
   * M2：产出关联（打勾 todolist / 知识点，效率分子）
   */
  openOutput() {
    wx.navigateTo({ url: '/pages/output/output' })
  },

  /**
   * M3：效率面板（ABC 分档 + 薄弱点 + 休息提醒）
   */
  openEfficiency() {
    wx.navigateTo({ url: '/pages/efficiency/efficiency' })
  },

  /**
   * 打开许可证弹窗
   */
  openLicenseModal() {
    this.setData({ showLicense: true })
  },

  /**
   * 关闭许可证弹窗
   */
  closeLicenseModal() {
    this.setData({ showLicense: false })
  }
})
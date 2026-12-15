// pages/efficiency/efficiency.js — P3 效率面板（M3 本地 ABC）
//
// 职责（改造计划 §6 / 新工作法 §6/§7）：
//   ABC 分档 + 薄弱点 + 休息提醒。只给 A/B/C，不给百分比/分值/排名。
// 算法：core/efficiency.js assessSessions(sessions, band)；
//   本地默认带（M3），M4 云对比池就绪后同一 assess 接口换校准带（云兼容）。

const { runtime } = require('../../core/session-runtime');
const { assessSessions, DEFAULT_LOCAL_BAND } = require('../../core/efficiency');

Page({
  data: {
    rows: [],          // [{anchor, grade, grade_label, stats, verdict}]
    bandNote: '',
    empty: true
  },

  _unsub: null,

  onLoad() {
    this.setData({
      bandNote: `本地暂定带：平均每轮打断 ≤${DEFAULT_LOCAL_BAND.avg_breaks_per_round.a_max} 为 A，≤${DEFAULT_LOCAL_BAND.avg_breaks_per_round.b_max} 为 B（M4 起云校准同接口替换）`
    });
  },

  onShow() {
    this._unsub = runtime.subscribe(() => this._refresh());
    this._refresh();
  },

  onHide() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
  },

  onUnload() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
  },

  _refresh() {
    const rows = assessSessions(runtime.sessions()).map(r => ({
      anchor: r.anchor,
      grade: r.verdict.grade,
      grade_label: r.verdict.grade_label,
      rounds: r.stats.rounds,
      breaks: r.stats.breaks,
      output_done: r.stats.output_done,
      weak_points: r.verdict.weak_points,
      rest_reminder: r.verdict.rest_reminder
    }));
    this.setData({ rows, empty: rows.length === 0 });
  }
});

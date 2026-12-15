// core/attribution.js — AICU-SS 番茄灯小程序 · 打断归因聚合（M1 本地归因）
//
// 定位：P1 打断归因面板的中立数据层。输入 session.breaks（schema 定稿），输出：
//   来源 × 次数 × 时刻、恢复时长、同源复发、时间线。
// 设计依据（归因前端设计 §5/§6）：前端不感知事件来源差异（硬件/软件模拟同 schema），
// 本聚合函数对两者一视同仁——无 C6 硬件即可全流程开发测试。
//
// 隐私边界（新工作法 §12）：只聚合「来源/次数/时刻/恢复」行为痕迹，
// 不保存可辨识语音/图像内容；来源标签即粒度上限。

'use strict';

const schema = require('./schema');

// 单个来源的归因统计
//   count       次数
//   times       时刻列表（相对 session.start 的 ms）
//   avg_recover_s 平均恢复时长（秒；无标注时为 null）
//   recur       同源复发次数（= count - 1，首触不计复发）
//   recur_text  "复发/总数" 计数字样（不用百分号——归因档案只给原始计数）
function sourceStat(breaks, source) {
  const list = breaks.filter(b => b.source === source);
  const recovers = list.map(b => b.recover_s).filter(r => r !== null);
  const avg = recovers.length > 0
    ? Math.round(recovers.reduce((a, b) => a + b, 0) / recovers.length)
    : null;
  return {
    source: source,
    label: schema.SOURCE_LABELS[source] || source,
    count: list.length,
    times: list.map(b => b.t),
    times_text: list.map(b => schema.fmtClock(b.t)).join('、'),
    avg_recover_s: avg,
    recur: Math.max(0, list.length - 1),
    recur_text: Math.max(0, list.length - 1) + '/' + list.length
  };
}

// 时间线：按时刻排序的全部打断（展示层直接用）
function timeline(session) {
  return session.breaks
    .slice()
    .sort((a, b) => a.t - b.t)
    .map(b => ({
      source: b.source,
      label: schema.SOURCE_LABELS[b.source] || b.source,
      t: b.t,
      t_text: schema.fmtClock(b.t),
      duration_s: b.duration_s,
      recover_s: b.recover_s,
      recover_text: b.recover_s === null ? '—' : b.recover_s + 's',
      same_source_recur: b.same_source_recur
    }));
}

// 打断档案（P1 主视图）
function buildArchive(session) {
  const bySource = {};
  for (const key of Object.keys(schema.BREAK_SOURCES)) {
    const stat = sourceStat(session.breaks, schema.BREAK_SOURCES[key]);
    if (stat.count > 0) bySource[stat.source] = stat;
  }
  const stats = Object.keys(bySource).map(k => bySource[k])
    .sort((a, b) => b.count - a.count);
  const top = stats.length > 0 ? stats[0] : null;
  const recoverAll = session.breaks
    .map(b => b.recover_s).filter(r => r !== null);
  return {
    session_id: session.id,
    total: session.breaks.length,
    by_source: bySource,
    stats: stats,
    timeline: timeline(session),
    top_source: top,
    total_recover_s: recoverAll.reduce((a, b) => a + b, 0),
    avg_recover_s: recoverAll.length > 0
      ? Math.round(recoverAll.reduce((a, b) => a + b, 0) / recoverAll.length)
      : null
  };
}

// 当前会话（进行中）档案：focus 页实时刷新用；无会话返回 null
function currentArchive(runtime) {
  const m = runtime.current();
  if (!m || !m.session) return null;
  return buildArchive(m.session);
}

module.exports = { buildArchive, sourceStat, timeline, currentArchive };

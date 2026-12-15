// core/efficiency.js — AICU-SS 番茄灯小程序 · 效率评价与本地 ABC 分档（M3 本地 ABC）
//
// 定位：P3 效率面板的中立算法层。策略依据（新工作法 §6/§7）：
//   - 只给 A/B/C 粗档，不给百分比、分值、排名；
//   - 判定依据是效率类——轮数少、打断少即高效；
//   - A=高效（正面）/ B=正常 / C=薄弱 → 直白薄弱点 + 休息提醒（正向绩效压迫）。
// 分档带（band）经参数注入——本地暂定带先跑（DEFAULT_LOCAL_BAND），
// M4 云对比池就绪后用同一 assess() 接口换校准带（云兼容，不换页面/不换 schema）。

'use strict';

const output = require('./output');
const schema = require('./schema');

// 本地暂定带（2026-10-20 实现时确定，非宪法级拍板；M4 云校准后经同一接口替换）
//   口径：平均每轮打断次数（breaks / rounds）
const DEFAULT_LOCAL_BAND = Object.freeze({
  avg_breaks_per_round: Object.freeze({ a_max: 1.0, b_max: 3.0 })
});

// 学段标签（占位：P4 同锚点 + 同学段匿名池的前置；M3 本地不区分）
const GRADE_LABELS = Object.freeze({
  A: '高效',
  B: '正常',
  C: '薄弱'
});

// 时段三分（相对一轮专注：前 / 中 / 后）
const SEGMENTS = ['前段', '中段', '后段'];

function _sessionBreaksRecover(s) {
  return s.breaks
    .map(b => b.recover_s)
    .filter(r => r !== null)
    .reduce((a, b) => a + b, 0);
}

function _segmentOf(b, session) {
  const total = (session.duration_s || 0) * 1000;
  if (total <= 0) return -1;
  const r = b.t / total;
  if (r < 1 / 3) return 0;
  if (r < 2 / 3) return 1;
  return 2;
}

// 单锚点聚合：跨会话汇总投入侧（轮数/打断/恢复）与产出侧（打勾项数）
//   sessions：runtime.sessions()（归档会话数组）
//   anchorKey：格式化锚点串（"数学 · 一元二次方程求根"）
function anchorStats(sessions, anchorKey) {
  const hit = sessions.filter(s =>
    s.output_mark && (s.output_mark.knowledge || []).some(k => output.formatAnchor(k) === anchorKey));

  const bySource = {};
  const seg = [0, 0, 0];
  let breaks = 0;
  let recover = 0;
  for (const s of hit) {
    breaks += s.breaks.length;
    recover += _sessionBreaksRecover(s);
    for (const b of s.breaks) {
      bySource[b.source] = (bySource[b.source] || 0) + 1;
      const seg_i = _segmentOf(b, s);
      if (seg_i >= 0) seg[seg_i] += 1;
    }
  }

  const rounds = hit.reduce((a, s) => a + s.rounds, 0);
  const outputDone = hit.reduce((a, s) =>
    a + (s.output_mark.todo_items || []).filter(t => t.done).length, 0);

  const topSource = Object.keys(bySource).length > 0
    ? Object.keys(bySource).sort((x, y) => bySource[y] - bySource[x])[0]
    : null;
  const topSeg = seg.some(v => v > 0)
    ? seg.indexOf(Math.max.apply(null, seg))
    : -1;

  return {
    anchor: anchorKey,
    sessions_n: hit.length,
    rounds,
    breaks,
    recover_total_s: recover,
    output_done: outputDone,
    avg_breaks_per_round: rounds > 0 ? breaks / rounds : null,
    by_source: bySource,
    segments: seg,
    top_source: topSource,
    top_segment: topSeg
  };
}

// ABC 裁定（云兼容接口：band 注入，本地/云同签名）
//   返回 { grade, grade_label, reasons[], weak_points[], rest_reminder }
function assess(stats, band) {
  const b = band || DEFAULT_LOCAL_BAND;
  const cut = b.avg_breaks_per_round;

  if (!stats || stats.rounds === 0 || stats.avg_breaks_per_round === null) {
    return {
      grade: null,
      grade_label: '无数据',
      reasons: ['该锚点下还没有已完成的专注轮'],
      weak_points: [],
      rest_reminder: ''
    };
  }

  const v = stats.avg_breaks_per_round;
  let grade;
  if (v <= cut.a_max) grade = schema.GRADES.A;
  else if (v <= cut.b_max) grade = schema.GRADES.B;
  else grade = schema.GRADES.C;

  const reasons = [
    `${stats.rounds} 轮专注共被打断 ${stats.breaks} 次（平均每轮 ${v.toFixed(1)} 次）`,
    `产出打勾 ${stats.output_done} 项`
  ];

  const weakPoints = [];
  if (grade === schema.GRADES.C) {
    if (stats.top_source) {
      const label = schema.SOURCE_LABELS[stats.top_source] || stats.top_source;
      weakPoints.push(`主要打断来源：${label}（${stats.by_source[stats.top_source]} 次）`);
    }
    if (stats.top_segment >= 0) {
      weakPoints.push(`打断集中在${SEGMENTS[stats.top_segment]}（${stats.segments[stats.top_segment]} 次）`);
    }
    weakPoints.push(`锚点本身：「${stats.anchor}」需补短板`);
  }

  const restReminder = grade === schema.GRADES.C
    ? `「${stats.anchor}」这里薄弱：${stats.rounds} 轮里被打断 ${stats.breaks} 次。别硬刷，休息一下再来。`
    : '';

  return {
    grade,
    grade_label: GRADE_LABELS[grade],
    reasons,
    weak_points: weakPoints,
    rest_reminder: restReminder
  };
}

// 全部锚点裁定（P3 列表）：按锚点聚合 → 逐锚点 assess
function assessSessions(sessions, band) {
  const anchors = new Set();
  for (const s of sessions) {
    if (!s.output_mark) continue;
    for (const k of (s.output_mark.knowledge || [])) {
      anchors.add(output.formatAnchor(k));
    }
  }
  return Array.from(anchors).sort().map(key => {
    const stats = anchorStats(sessions, key);
    return { anchor: key, stats, verdict: assess(stats, band) };
  });
}

module.exports = {
  DEFAULT_LOCAL_BAND,
  GRADE_LABELS,
  anchorStats,
  assess,
  assessSessions
};

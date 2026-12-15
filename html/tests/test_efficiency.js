// tests/test_efficiency.js — M3 本地 ABC 单测（零依赖，node 直接跑）
//
// 覆盖：
//   E1 anchorStats：跨会话聚合（轮数/打断/恢复/产出/来源/时段）
//   E2 assess 分档边界：avg=1.0→A / 1.5→B / 3.0→B / 3.5→C（本地带取值）
//   E3 无轮次 → grade null（不硬裁）
//   E4 云兼容接口：自定义 band 注入，页面/签名不变
//   E5 薄弱点：C 档给来源+时段+锚点；A 档不给
//   E6 休息提醒：仅 C 档
//   E7 assessSessions：多锚点分组 + 无锚点会话排除

'use strict';

const schema = require('../core/schema');
const eff = require('../core/efficiency');

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

// 构造已归档 session（直建记录，绕开时钟——聚合逻辑与时钟无关）
function makeSession(o) {
  const s = schema.createSession({ id: o.id, start: 1700000000000 });
  s.rounds = o.rounds || 0;
  s.duration_s = 25 * 60 * (o.rounds || 0);
  s.end = s.start + (s.duration_s * 1000) + 5 * 60 * 1000;
  s.breaks = (o.breaks || []).map(b => schema.createBreak({
    source: b.source,
    t: b.at_s * 1000,
    duration_s: b.duration_s || 0,
    recover_s: (b.recover_s === undefined ? null : b.recover_s),
    same_source_recur: b.recur || 0
  }));
  s.output_mark = schema.createOutputMark({
    todo_items: o.todos || [],
    knowledge: o.knowledge || []
  });
  return s;
}

const K_MATH = { subject: '数学', topic: '一元二次方程求根' };
const K_MATH_KEY = '数学 · 一元二次方程求根';

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('E1a anchorStats：跨会话聚合', () => {
  const sessions = [
    makeSession({
      id: 's1', rounds: 1, knowledge: [K_MATH],
      todos: [{ id: 'a', text: '整理错题', done: true }, { id: 'b', text: '背单词', done: false }],
      breaks: [
        { source: 'TOUCH', at_s: 300, recover_s: 20 },
        { source: 'PIR_enter', at_s: 700, recover_s: 60 }
      ]
    }),
    makeSession({
      id: 's2', rounds: 1, knowledge: [K_MATH],
      todos: [{ id: 'c', text: '复盘实验', done: true }],
      breaks: [
        { source: 'TOUCH', at_s: 200, recover_s: 10 }
      ]
    })
  ];
  const st = eff.anchorStats(sessions, K_MATH_KEY);
  eq(st.sessions_n, 2, '命中两个会话');
  eq(st.rounds, 2, '轮数合计');
  eq(st.breaks, 3, '打断合计');
  eq(st.recover_total_s, 90, '恢复合计');
  eq(st.output_done, 2, '产出打勾合计');
  eq(st.avg_breaks_per_round, 1.5, '平均每轮打断');
  eq(st.by_source.TOUCH, 2, 'TOUCH 两次');
  eq(st.by_source.PIR_enter, 1, 'PIR 一次');
  eq(st.top_source, 'TOUCH', '主要来源');
});

t('E1b anchorStats：锚点未命中返回零值', () => {
  const sessions = [makeSession({ id: 's1', rounds: 1, knowledge: [K_MATH] })];
  const st = eff.anchorStats(sessions, '英语 · 定语从句');
  eq(st.sessions_n, 0, '未命中');
  eq(st.rounds, 0, '零轮');
  eq(st.avg_breaks_per_round, null, '均值 null');
});

t('E2 assess 分档边界（本地带：A≤1.0 < B≤3.0 < C）', () => {
  const band = eff.DEFAULT_LOCAL_BAND;
  const base = { anchor: 'x', rounds: 2, breaks: 2, output_done: 1, by_source: {}, segments: [0, 0, 0], top_source: null, top_segment: -1, recover_total_s: 0, sessions_n: 1 };
  eq(eff.assess(Object.assign({}, base, { avg_breaks_per_round: 1.0 }), band).grade, 'A', '恰 1.0 为 A');
  eq(eff.assess(Object.assign({}, base, { avg_breaks_per_round: 1.5 }), band).grade, 'B', '1.5 为 B');
  eq(eff.assess(Object.assign({}, base, { avg_breaks_per_round: 3.0 }), band).grade, 'B', '恰 3.0 为 B');
  eq(eff.assess(Object.assign({}, base, { avg_breaks_per_round: 3.5 }), band).grade, 'C', '3.5 为 C');
  eq(eff.assess(Object.assign({}, base, { avg_breaks_per_round: 0.5 }), band).grade, 'A', '0.5 为 A');
});

t('E3 无轮次 → grade null（不硬裁）', () => {
  const v = eff.assess({ rounds: 0, breaks: 5, avg_breaks_per_round: null, anchor: 'x', by_source: {}, segments: [0, 0, 0], top_source: null, top_segment: -1, recover_total_s: 0, output_done: 0, sessions_n: 1 });
  eq(v.grade, null, '无数据档');
  eq(v.rest_reminder, '', '无休息提醒');
  eq(v.weak_points.length, 0, '无薄弱点');
});

t('E4 云兼容接口：自定义 band 注入（M4 校准带同签名替换）', () => {
  const stats = { anchor: 'x', rounds: 4, breaks: 6, avg_breaks_per_round: 1.5, output_done: 2, by_source: {}, segments: [0, 0, 0], top_source: null, top_segment: -1, recover_total_s: 0, sessions_n: 2 };
  // 同一 stats：本地带判 B；注入更严的「云校准带」判 C——接口/页面不变，只换带
  eq(eff.assess(stats).grade, 'B', '本地带 B');
  const cloudBand = { avg_breaks_per_round: { a_max: 0.5, b_max: 1.0 } };
  const v = eff.assess(stats, cloudBand);
  eq(v.grade, 'C', '校准带 C');
  ok(v.rest_reminder.length > 0, 'C 档有休息提醒');
});

t('E5 薄弱点：C 档给来源+时段+锚点；A 档不给', () => {
  const cStats = {
    anchor: '数学 · 一元二次方程求根', rounds: 2, breaks: 8,
    avg_breaks_per_round: 4.0, output_done: 1,
    by_source: { TOUCH: 5, MIC_noise: 3 }, segments: [6, 2, 0],
    top_source: 'TOUCH', top_segment: 0, recover_total_s: 100, sessions_n: 2
  };
  const c = eff.assess(cStats);
  eq(c.grade, 'C', 'C 档');
  eq(c.weak_points.length, 3, '三条薄弱点');
  ok(c.weak_points[0].includes('触摸屏幕') && c.weak_points[0].includes('5 次'), '来源薄弱点');
  ok(c.weak_points[1].includes('前段'), '时段薄弱点');
  ok(c.weak_points[2].includes('一元二次方程求根'), '锚点薄弱点');

  const aStats = Object.assign({}, cStats, { avg_breaks_per_round: 0.5 });
  const a = eff.assess(aStats);
  eq(a.grade, 'A', 'A 档');
  eq(a.weak_points.length, 0, 'A 档无薄弱点');
  eq(a.rest_reminder, '', 'A 档无休息提醒');
  ok(a.reasons[0].includes('2 轮') && a.reasons[0].includes('8 次'), '理由含原始计数');
});

t('E6 休息提醒文案：仅 C，且直白不含百分比/分值/排名', () => {
  const c = eff.assess({
    anchor: '英语 · 定语从句', rounds: 3, breaks: 12,
    avg_breaks_per_round: 4.0, output_done: 0,
    by_source: { TOUCH: 12 }, segments: [4, 4, 4],
    top_source: 'TOUCH', top_segment: 0, recover_total_s: 0, sessions_n: 3
  });
  ok(c.rest_reminder.includes('定语从句'), '提醒点名锚点');
  ok(c.rest_reminder.includes('休息'), '提醒休息');
  ok(!/[%％]/.test(JSON.stringify(c)), '不出现百分号');
  ok(!/排名|排第|分值|分数/.test(JSON.stringify(c)), '不出现排名/分值措辞');
});

t('E7 assessSessions：多锚点分组 + 无锚点会话排除', () => {
  const sessions = [
    makeSession({ id: 's1', rounds: 1, knowledge: [K_MATH], breaks: [{ source: 'TOUCH', at_s: 300 }] }),
    makeSession({ id: 's2', rounds: 1, knowledge: [{ subject: '英语', topic: '定语从句' }],
      breaks: [{ source: 'MIC_noise', at_s: 300 }, { source: 'MIC_noise', at_s: 600 }, { source: 'MIC_noise', at_s: 900 }, { source: 'MIC_noise', at_s: 1200 }] }),
    makeSession({ id: 's3', rounds: 1, knowledge: [], breaks: [{ source: 'TOUCH', at_s: 300 }] }) // 无锚点
  ];
  const rows = eff.assessSessions(sessions);
  eq(rows.length, 2, '两个锚点');
  const math = rows.find(r => r.anchor === K_MATH_KEY);
  const eng = rows.find(r => r.anchor === '英语 · 定语从句');
  ok(math && eng, '两锚点均在');
  eq(math.verdict.grade, 'A', '数学 1 轮 1 断 → A');
  eq(eng.verdict.grade, 'C', '英语 1 轮 4 断 → C');
  ok(eng.verdict.rest_reminder.length > 0, '英语有休息提醒');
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
console.log('# 覆盖：聚合/边界/null/云兼容注入/薄弱点/休息提醒/多锚点');
process.exit(fail ? 1 : 0);

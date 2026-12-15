// tests/test_attribution.js — M1 本地归因单测（零依赖，node 直接跑）
//
// 覆盖：
//   A1 buildArchive：来源×次数×时刻 / 恢复均值 / 同源复发 / top_source / 总计
//   A2 timeline：排序与 recover_text（null → 「—」）
//   A3 模拟源脚本模式：按剧本时刻触发、emit 载荷形状
//   A4 模拟源随机模式：LCG 种子确定性（同种子同序列）
//   A5 端到端：模拟源 → recordBreak → buildArchive（无硬件全链路）
//   A6 currentArchive：runtime live 会话读取

'use strict';

const schema = require('../core/schema');
const { SessionModel } = require('../core/session-model');
const { runtime } = require('../core/session-runtime');
const { buildArchive, sourceStat, timeline, currentArchive } = require('../core/attribution');
const { createMockSource, createLcg, DEFAULT_PLAN } = require('../core/mock-source');

// ===== 可控时钟 + 定时器驱动 =====

let NOW = 1700000000000;
function nowFn() { return NOW; }

// 手动驱动的定时器：记录回调，由测试推进
function makeTimers() {
  let handle = null;
  return {
    setInterval: (fn, ms) => { handle = { fn, ms }; return 1; },
    clearInterval: () => { handle = null; },
    get handle() { return handle; }
  };
}

// ===== 断言 =====

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

// ===== 构造带打断的 session =====

function sessionWithBreaks() {
  NOW = 1700000000000;
  const m = new SessionModel({ now: nowFn });
  m.beginSession({ id: 'sess_A' });
  NOW += 3 * 60 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.PIR_ENTER);                      // t=180s，未恢复
  NOW += 4 * 60 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.MIC_NOISE, { duration_s: 20, recover_s: 40 }); // t=420s
  NOW += 30 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.PIR_ENTER);                      // t=450s（同源复发）
  NOW += 60 * 1000;
  m.recover();                                                        // 恢复第三条
  return m.session;
}

// ===== 用例 =====

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('A1a buildArchive：来源 × 次数 × 时刻', () => {
  const s = sessionWithBreaks();
  const a = buildArchive(s);
  eq(a.total, 3, '总打断');
  eq(a.by_source.PIR_enter.count, 2, 'PIR 两次');
  eq(a.by_source.MIC_noise.count, 1, 'MIC 一次');
  eq(a.by_source.PIR_enter.times_text, '03:00、07:30', '时刻文本');
  eq(a.by_source.PIR_enter.recur_text, '1/2', '同源复发字样的');
  eq(a.by_source.MIC_noise.avg_recover_s, 40, 'MIC 来源自带恢复');
  eq(a.top_source.source, 'PIR_enter', '主要来源');
  eq(a.stats[0].count >= a.stats[1].count, true, '按次数降序');
});

t('A1b buildArchive：恢复统计与无标注处理', () => {
  const s = sessionWithBreaks();
  const a = buildArchive(s);
  // PIR_enter：b0 被 b2 自动闭合（t=450-180=270s? 不——b0 未 recover，被 MIC 到达时闭合：420-180=240s）；
  // b2 手动 recover（t=510-450=60s）⇒ PIR 恢复样本 [240, 60]，均值 150
  eq(a.by_source.PIR_enter.avg_recover_s, 150, 'PIR 恢复均值（含自动闭合样本）');
  eq(a.total_recover_s, 240 + 40 + 60, '恢复总计');
  eq(a.avg_recover_s, Math.round(340 / 3), '全局恢复均值');
});

t('A1c 空 session：档案为零值不炸', () => {
  NOW = 1700000000000;
  const m = new SessionModel({ now: nowFn });
  m.beginSession({ id: 'empty' });
  const a = buildArchive(m.session);
  eq(a.total, 0, '零打断');
  eq(a.top_source, null, '无主要来源');
  eq(a.avg_recover_s, null, '无恢复样本');
  eq(a.timeline.length, 0, '空时间线');
});

t('A2 timeline：排序 + recover_text + 复发序号', () => {
  NOW = 1700000000000;
  const m = new SessionModel({ now: nowFn });
  m.beginSession({ id: 'tl' });
  NOW += 60 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.TOUCH);                              // 未恢复
  NOW += 60 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.MIC_NOISE, { recover_s: 15 });       // 来源自带恢复
  NOW += 60 * 1000;
  m.recordBreak(schema.BREAK_SOURCES.TOUCH);                              // 同源复发，仍未恢复
  const tl = timeline(m.session);
  eq(tl.length, 3, '三条');
  ok(tl[0].t <= tl[1].t && tl[1].t <= tl[2].t, '按时刻升序');
  eq(tl[0].t_text, '01:00', '首条时刻');
  eq(tl[0].recover_text, '60s', '未标注恢复的旧打断被新打断自动闭合');
  eq(tl[1].recover_text, '15s', '来源自带恢复');
  eq(tl[2].same_source_recur, 1, 'TOUCH 第二次复发序号 1');
  eq(tl[2].recover_text, '—', '末条未恢复仍为 —');
});

t('A3 模拟源脚本模式：按剧本触发 + 载荷形状', () => {
  NOW = 1700000000000;
  const timers = makeTimers();
  const events = [];
  const mock = createMockSource({
    now: nowFn,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    emit: (ev) => events.push(ev)
  });
  eq(mock.start(), true, '启动');
  ok(timers.handle, '定时器已注册');
  // 剧本前 3 分钟无事件
  NOW += 2 * 60 * 1000;
  timers.handle.fn();
  eq(events.length, 0, '2 分钟无事件');
  NOW += 90 * 1000; // 累计 3:30
  timers.handle.fn();
  eq(events.length, 1, '3 分钟剧本触发');
  eq(events[0].source, schema.BREAK_SOURCES.PIR_ENTER, '首个剧本事件来源');
  eq(events[0].duration_s, 45, '自带持续');
  eq(events[0].recover_s, 90, '自带恢复');
  ok(events[0].t >= 3 * 60 * 1000, 't 为相对 ms');
  // 连续推进越过 7:00 与 7:30 两个麦克事件
  NOW += 4 * 60 * 1000 + 30000; // 累计 7:30+
  timers.handle.fn();
  eq(events.length, 3, '两个麦克事件同轮触发');
  eq(events[1].source, schema.BREAK_SOURCES.MIC_NOISE, '噪声');
  eq(events[2].source, schema.BREAK_SOURCES.MIC_VOICE, '语音');
  eq(mock.stop(), true, '停止');
  eq(timers.handle, null, '定时器已清');
});

t('A4 模拟源随机模式：LCG 种子确定（同种子同序列）', () => {
  function runOnce() {
    NOW = 1700000000000;
    const timers = makeTimers();
    const events = [];
    const mock = createMockSource({
      mode: 'random',
      now: nowFn,
      setInterval: timers.setInterval,
      clearInterval: timers.clearInterval,
      emit: (ev) => events.push(ev)
    });
    mock.start();
    for (let i = 0; i < 40; i++) {
      NOW += 60 * 1000;
      timers.handle.fn();
    }
    mock.stop();
    return events;
  }
  const a = runOnce();
  const b = runOnce();
  eq(a.length, b.length, '同种子同事件数');
  ok(a.length > 0, '40 分钟内应有事件');
  for (let i = 0; i < a.length; i++) {
    eq(a[i].source, b[i].source, `第 ${i} 条来源一致`);
    eq(a[i].t, b[i].t, `第 ${i} 条时刻一致`);
  }
  // 不同种子应产生不同序列
  NOW = 1700000000000;
  const timers = makeTimers();
  const events = [];
  const mock = createMockSource({
    mode: 'random', seed: 7,
    now: nowFn, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
    emit: (ev) => events.push(ev)
  });
  mock.start();
  for (let i = 0; i < 40; i++) { NOW += 60 * 1000; timers.handle.fn(); }
  ok(events.length !== a.length || events.some((e, i) => e.t !== a[i].t), '异种子序列不同');
});

t('A5 端到端：模拟源 → recordBreak → buildArchive（无硬件全链路）', () => {
  runtime.reset();
  NOW = 1700000000000;
  const m = new SessionModel({ now: nowFn });
  m.beginSession({ id: 'e2e' });
  runtime.adopt(m);

  const timers = makeTimers();
  const mock = createMockSource({
    now: nowFn,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    // 页面同款接线：emit → 当前会话 recordBreak（t 相对会话起点）
    emit: (ev) => {
      const cur = runtime.current();
      if (cur && cur.session) {
        cur.recordBreak(ev.source, {
          t: nowFn() - cur.session.start,
          duration_s: ev.duration_s,
          recover_s: ev.recover_s
        });
      }
    }
  });
  mock.start();
  // 推进 8 分钟：覆盖剧本 3:00 / 7:00 / 7:30
  for (let i = 0; i < 8; i++) {
    NOW += 60 * 1000;
    timers.handle.fn();
  }
  mock.stop();
  eq(m.disturbCount, 3, '三条模拟事件入账');
  eq(m.bySource.PIR_enter, 1, 'PIR 一条');
  eq(m.bySource.MIC_noise, 1, '噪声一条');
  eq(m.bySource.MIC_voice, 1, '语音一条');
  const a = buildArchive(m.session);
  eq(a.total, 3, '档案三条');
  eq(a.by_source.MIC_voice.avg_recover_s, 120, '来源自带恢复进档案');
  runtime.reset();
});

t('A6 currentArchive：runtime live 读取与无会话 null', () => {
  runtime.reset();
  eq(currentArchive(runtime), null, '无会话为 null');
  NOW = 1700000000000;
  const m = new SessionModel({ now: nowFn });
  m.beginSession({ id: 'live' });
  runtime.adopt(m);
  m.recordBreak(schema.BREAK_SOURCES.TOUCH);
  const a = currentArchive(runtime);
  ok(a !== null, 'live 档案非空');
  eq(a.total, 1, '一条打断');
  eq(a.by_source.TOUCH.label, '触摸屏幕', '标签映射');
  runtime.reset();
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
console.log('# 覆盖：档案聚合/恢复统计/零值/时间线/剧本模式/随机确定性/');
console.log('#   端到端链路/live读取');
process.exit(fail ? 1 : 0);

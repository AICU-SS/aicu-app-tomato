// tests/test_schema.js — M0 骨架单测（零依赖，node 直接跑）
//
// 覆盖：
//   S1 schema 常量与工厂（含 createBreak 来源枚举防御）
//   S2 fmtMMSS / fmtClock 格式化
//   S3 SessionModel 生命周期：beginSession → tick → enterBreak → enterIdle（rounds/duration_s）
//   S4 触摸冷却 + 非 focus 免疫 + 双触发（与 test_focus T5/T6/T7 同语义，模型层直证）
//   S5 recordBreak：bySource / same_source_recur / 未恢复打断自动闭合 / recover 标注
//   S6 markOutput 产出写入
//   S7 runtime 单例：adopt/current/finish/sessions/reset/subscribe
//   S8 中立性静态检查：core/ 不得出现 wx.* 调用（契约中立、可移植 Web）
//   S7b reset 不清订阅（Web 测试台点「重置」后 renderAll 不断链）
//   S9 abort 中途放弃：focus/break 中断归档 + 不计 rounds + aborted 标记（硬伤 A 回归）

'use strict';

const fs = require('fs');
const path = require('path');

const schema = require('../core/schema');
const { SessionModel } = require('../core/session-model');
const { runtime, createModel } = require('../core/session-runtime');

// ===== 可控时钟 =====

let NOW = 1700000000000;
function nowFn() { return NOW; }
function advance(ms) { NOW += ms; }
function freshModel() {
  NOW = 1700000000000;
  return new SessionModel({ now: nowFn });
}

// ===== 迷你断言 =====

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

function throws(fn, msg) {
  try { fn(); } catch (e) { return; }
  throw new Error(msg || '断言失败: 期望抛错');
}

// ===== 用例 =====

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('S1a 常量与拍板骨架一致（25/5、2s 冷却、六来源）', () => {
  eq(schema.FOCUS_MS, 25 * 60 * 1000, '专注时长');
  eq(schema.BREAK_MS, 5 * 60 * 1000, '休整时长');
  eq(schema.TOUCH_COOLDOWN_MS, 2000, '冷却窗口');
  eq(Object.keys(schema.BREAK_SOURCES).length, 6, '来源枚举六项');
  eq(schema.SOURCE_LABELS[schema.BREAK_SOURCES.PIR_ENTER], '有人进入', '来源标签');
  eq(schema.STATES.FOCUS, 'focus', 'focus 状态');
});

t('S1b createBreak 拒绝枚举外来源（防自由文本污染归因统计）', () => {
  throws(() => schema.createBreak({ source: 'WATCH' }), '未知来源应抛错');
  const b = schema.createBreak({ source: 'TOUCH', t: 1000 });
  eq(b.source, 'TOUCH', '来源');
  eq(b.t, 1000, '时刻');
  eq(b.duration_s, 0, '默认瞬时');
  eq(b.recover_s, null, '默认未标注恢复');
  eq(b.same_source_recur, 0, '默认无复发');
});

t('S1c createSession / createOutputMark 出厂形状', () => {
  const s = schema.createSession({ id: 'x', start: 42 });
  eq(s.id, 'x', 'id'); eq(s.start, 42, 'start'); eq(s.end, null, 'end');
  eq(s.duration_s, 0, 'duration_s'); eq(s.rounds, 0, 'rounds');
  eq(s.breaks.length, 0, 'breaks'); eq(s.output_mark, null, 'output_mark');
  const om = schema.createOutputMark({ todo_items: [{ id: 1, text: 'a', done: true }] });
  eq(om.todo_items.length, 1, 'todo_items'); eq(om.knowledge.length, 0, 'knowledge');
});

t('S2 fmtMMSS / fmtClock', () => {
  eq(schema.fmtMMSS(25 * 60 * 1000), '25:00', '25 分');
  eq(schema.fmtMMSS(59 * 1000 + 999), '00:59', '59 秒（向下取整）');
  eq(schema.fmtMMSS(0), '00:00', '零');
  eq(schema.fmtMMSS(-5000), '00:00', '负值钳零');
  eq(schema.fmtClock(65 * 1000), '01:05', '时刻线格式');
});

t('S3a beginSession：focus 态 / 25 分钟 / 记录就建', () => {
  const m = freshModel();
  const s = m.beginSession({ id: 's1' });
  eq(m.state, 'focus', '状态');
  eq(m.endTime - NOW, schema.FOCUS_MS, '结束时刻');
  eq(s.id, 's1', 'session id');
  eq(s.start, NOW, 'start 记录当前时刻');
  eq(m.disturbCount, 0, '打断计数归零');
});

t('S3b statusText 三阶段文本', () => {
  const m = freshModel();
  m.beginSession();
  eq(m.statusText(), '专注中', '初始');
  advance(20 * 60 * 1000 + 2000); // remaining 4:58
  eq(m.statusText(), '专注中 (最后5分钟)', '5 分钟阶段');
  advance(4 * 60 * 1000);         // remaining 58s
  eq(m.statusText(), '专注中 (最后1分钟)', '1 分钟阶段');
  m.enterBreak();
  eq(m.statusText(), '休息时间', '休息');
  m.enterIdle();
  eq(m.statusText(), '番茄周期完成', '完成');
});

t('S3c onTick 决策：到点 toBreak / toIdle，未到 null', () => {
  const m = freshModel();
  m.beginSession();
  eq(m.onTick(), null, '未到点');
  advance(schema.FOCUS_MS);
  eq(m.onTick(), 'toBreak', '专注到点');
  m.enterBreak();
  eq(m.onTick(), null, '休息未到点');
  advance(schema.BREAK_MS);
  eq(m.onTick(), 'toIdle', '休息到点');
  m.enterIdle();
  eq(m.onTick(), null, 'idle 后无决策');
});

t('S3d enterBreak/enterIdle：rounds 累计 + duration_s 回填', () => {
  const m = freshModel();
  m.beginSession();
  advance(schema.FOCUS_MS);
  m.enterBreak();
  eq(m.session.rounds, 1, '一轮完成');
  advance(schema.BREAK_MS);
  const done = m.enterIdle();
  ok(done !== null, '返回归档记录');
  eq(done.rounds, 1, 'rounds');
  eq(done.duration_s, 30 * 60, '总时长 30 分钟');
  ok(done.end !== null, 'end 回填');
});

t('S4a registerTouch：冷却窗口内外计数', () => {
  const m = freshModel();
  m.beginSession();
  eq(m.registerTouch(NOW), true, '首次计入');
  eq(m.disturbCount, 1, '计数 1');
  advance(1999);
  eq(m.registerTouch(NOW), false, '冷却内不计');
  advance(1);
  eq(m.registerTouch(NOW), true, '冷却后计');
  eq(m.disturbCount, 2, '计数 2');
});

t('S4b registerTouch：非 focus 免疫', () => {
  const m = freshModel();
  eq(m.registerTouch(NOW), false, 'idle 不计');
  m.beginSession();
  advance(schema.FOCUS_MS);
  m.enterBreak();
  eq(m.registerTouch(NOW), false, 'break 态不计');
});

t('S5a recordBreak：bySource 与 same_source_recur', () => {
  const m = freshModel();
  m.beginSession();
  advance(60000); // t=60s
  m.recordBreak(schema.BREAK_SOURCES.PIR_ENTER);
  advance(60000);
  m.recordBreak(schema.BREAK_SOURCES.MIC_VOICE, { duration_s: 3, recover_s: 12 });
  advance(60000);
  m.recordBreak(schema.BREAK_SOURCES.PIR_ENTER);
  eq(m.disturbCount, 3, '总打断');
  eq(m.bySource.PIR_enter, 2, 'PIR 两次');
  eq(m.bySource.MIC_voice, 1, 'MIC 一次');
  const [b0, b1, b2] = m.session.breaks;
  eq(b0.t, 60000, '时刻相对 start');
  eq(b1.duration_s, 3, '来源自带 duration');
  eq(b1.recover_s, 12, '来源自带 recover');
  eq(b0.same_source_recur, 0, '首次 PIR 复发序号 0');
  eq(b2.same_source_recur, 1, '二次 PIR 复发序号 1');
});

t('S5b 未恢复打断被新打断自动闭合（不悬挂 null）', () => {
  const m = freshModel();
  m.beginSession();
  advance(30000);
  m.recordBreak(schema.BREAK_SOURCES.TOUCH);          // t=30s，未 recover
  advance(20000);
  m.recordBreak(schema.BREAK_SOURCES.BUTTON);         // t=50s
  eq(m.session.breaks[0].recover_s, 20, '旧打断按间隔闭合');
  eq(m.session.breaks[1].recover_s, null, '新打断待恢复');
  advance(10000);
  m.recover();                                        // t=60s
  eq(m.session.breaks[1].recover_s, 10, 'recover 标注');
});

t('S6 markOutput 写入 session.output_mark', () => {
  const m = freshModel();
  m.beginSession();
  const om = schema.createOutputMark({
    todo_items: [{ id: 1, text: '整理笔记', done: true }],
    knowledge: [{ subject: '数学', topic: '一元二次方程求根' }]
  });
  m.markOutput(om);
  eq(m.session.output_mark.todo_items.length, 1, 'todo 写入');
  eq(m.session.output_mark.knowledge[0].topic, '一元二次方程求根', '知识点写入');
});

t('S7 runtime 单例：adopt/current/finish/sessions/reset/subscribe', () => {
  runtime.reset();
  let events = 0;
  const unsub = runtime.subscribe(() => { events++; });
  const m = createModel(nowFn);
  m.beginSession();
  runtime.adopt(m);
  eq(runtime.current(), m, 'current 为 adopted 模型');
  eq(events, 1, 'adopt 通知');
  advance(schema.FOCUS_MS);
  m.enterBreak();
  advance(schema.BREAK_MS);
  const done = m.enterIdle();
  ok(done !== null, 'enterIdle 应返回归档记录');
  runtime.finish(done);
  eq(runtime.sessions().length, 1, '归档 1 条');
  eq(runtime.current(), null, '结束后无当前会话');
  eq(events, 2, 'finish 通知');
  unsub();
  runtime.adopt(createModel(nowFn));
  eq(events, 2, '退订后不再通知');
  runtime.reset();
  eq(runtime.sessions().length, 0, 'reset 清档');
});

t('S8 中立性静态检查：core/ 无 wx.* 调用', () => {
  const coreDir = path.join(__dirname, '..', 'core');
  const files = fs.readdirSync(coreDir).filter(f => f.endsWith('.js'));
  ok(files.length >= 3, `core 模块数（M0 基线 3，M1–M3 增至 7）: ${files.length}`);
  for (const f of files) {
    const src = fs.readFileSync(path.join(coreDir, f), 'utf8');
    ok(!/\bwx\s*\.\s*\w+\s*\(/.test(src), `${f} 不得调用 wx.*（契约中立）`);
  }
});

t('S7b reset 不清订阅（Web 测试台点「重置」后 renderAll 不断链）', () => {
  runtime.reset();
  let fired = 0;
  runtime.subscribe(() => { fired++; });
  runtime.adopt(freshModel());
  ok(fired >= 1, 'adopt 后订阅触发');
  const before = fired;
  runtime.reset();                 // 语义变更：reset 清会话数据，不清订阅
  runtime.adopt(freshModel());
  ok(fired > before, 'reset 后订阅仍存活，adopt 再触发（旧版清 _listeners 会静默卡死）');
});

t('S9a abort：focus 中途返回能归档（硬伤 A 回归）', () => {
  const m = freshModel();
  m.beginSession({ id: 'abort_focus' });
  eq(m.state, 'focus', '起始 focus');
  advance(3 * 60 * 1000);
  const done = m.abort();
  ok(!!done, 'focus 中途 abort 必须返回归档记录（enterIdle 在此返回 null）');
  eq(done.rounds, 0, '未跑完一轮不计 rounds');
  eq(done.aborted, true, '打 aborted 标记');
  eq(m.state, 'idle', 'abort 后归 idle');
  ok(done.end !== null, 'end 已回填');
  ok(done.duration_s > 0, 'duration_s 已回填');
});

t('S9b abort：break 中途返回能归档（rounds 不重复计）', () => {
  const m = freshModel();
  m.beginSession({ id: 'abort_break' });
  advance(schema.FOCUS_MS);
  eq(m.onTick(), 'toBreak', '到点应进 break');
  m.enterBreak();
  eq(m.state, 'break', '已在 break');
  eq(m.session.rounds, 1, 'enterBreak 已计 1 轮');
  advance(2 * 60 * 1000);
  const done = m.abort();
  ok(!!done, 'break 中途 abort 返回归档记录');
  eq(done.rounds, 1, 'rounds 不重复计（仍是 1，那一轮确实完成了）');
  eq(done.aborted, true, '打 aborted 标记');
});

t('S9c abort：idle 态调用返回 null，不重复归档', () => {
  const m = freshModel();
  m.beginSession({ id: 'abort_idle' });
  advance(schema.FOCUS_MS);
  m.enterBreak();
  const normal = m.enterIdle();
  ok(!!normal, '正常收尾');
  eq(normal.aborted, false, '正常收尾不打 aborted 标记');
  const again = m.abort();
  eq(again, null, 'idle 后 abort 返回 null');
});

t('S9d runtime.finish(abort 会话) 归档可见，不留僵尸会话', () => {
  runtime.reset();
  const m = freshModel();
  m.beginSession({ id: 'abort_rt' });
  runtime.adopt(m);
  ok(runtime.current() === m, 'adopt 后当前会话可见');
  advance(60 * 1000);
  const done = m.abort();
  runtime.finish(done);
  eq(runtime.current(), null, 'finish 后无进行中会话（不留僵尸）');
  eq(runtime.sessions().length, 1, '归档 1 条');
  eq(runtime.sessions()[0].aborted, true, '归档记录带 aborted 标记');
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
console.log('# 覆盖：schema常量/工厂防御/格式化/生命周期/tick决策/冷却/免疫/');
console.log('#   recordBreak归因/自动闭合/recover/产出/runtime单例/中立性');
process.exit(fail ? 1 : 0);

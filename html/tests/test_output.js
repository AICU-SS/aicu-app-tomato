// tests/test_output.js — M2 产出关联单测（零依赖，node 直接跑）
//
// 覆盖：
//   O1 锚点格式化 / 反解析（含容错）
//   O2 todolist：空文本拒绝 / 勾选 / 删除 / doneCount
//   O3 知识点锚点：空拒绝 / 去重 / 删除
//   O4 toOutputMark → fromOutputMark 往返（schema 定稿形状）
//   O5 runtime.markOutput：live 优先 / 归档兜底 / 无目标 null

'use strict';

const schema = require('../core/schema');
const { SessionModel } = require('../core/session-model');
const { runtime } = require('../core/session-runtime');
const output = require('../core/output');

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('O1a formatAnchor：学科 · 知识点', () => {
  eq(output.formatAnchor({ subject: '数学', topic: '一元二次方程求根' }), '数学 · 一元二次方程求根', '完整锚点');
  eq(output.formatAnchor({ subject: '', topic: '错题复盘' }), '错题复盘', '仅知识点');
  eq(output.formatAnchor({ subject: '英语', topic: '' }), '英语', '仅学科');
  eq(output.formatAnchor(null), '', '空锚点');
});

t('O1b parseAnchor：往返与容错', () => {
  const a = output.parseAnchor('数学 · 一元二次方程求根');
  eq(a.subject, '数学', '学科'); eq(a.topic, '一元二次方程求根', '知识点');
  eq(output.formatAnchor(output.parseAnchor('数学 · 一元二次方程求根')), '数学 · 一元二次方程求根', '往返一致');
  const b = output.parseAnchor('错题复盘');
  eq(b.subject, '', '无分隔符学科为空'); eq(b.topic, '错题复盘', '整体为知识点');
  eq(output.parseAnchor('   '), null, '空白返回 null');
});

t('O2 todolist：空文本拒绝 / 勾选 / 删除 / 计数', () => {
  const list = output.createOutputList({ resetSeq: true });
  eq(output.addItem(list, ''), null, '空文本拒绝');
  eq(output.addItem(list, '   '), null, '纯空白拒绝');
  const i1 = output.addItem(list, '整理错题');
  const i2 = output.addItem(list, '背 20 个单词');
  ok(i1 && i2, '两项入列');
  eq(list.items.length, 2, '两项');
  eq(output.doneCount(list), 0, '初始零完成');
  output.toggleItem(list, i1.id);
  eq(output.doneCount(list), 1, '勾一项');
  eq(output.toggleItem(list, i1.id).done, false, '再点取消');
  output.toggleItem(list, i1.id);
  output.removeItem(list, i2.id);
  eq(list.items.length, 1, '删除后一项');
  eq(output.doneCount(list), 1, '删除不影响完成计数');
});

t('O3 知识点锚点：空拒绝 / 去重 / 删除', () => {
  const list = output.createOutputList();
  eq(output.addKnowledge(list, { subject: '', topic: '' }), null, '全空拒绝');
  const k1 = output.addKnowledge(list, { subject: '数学', topic: '一元二次方程求根' });
  ok(k1, '首个锚点入列');
  eq(output.addKnowledge(list, { subject: '数学', topic: '一元二次方程求根' }), null, '重复拒绝');
  output.addKnowledge(list, { subject: '英语', topic: '定语从句' });
  eq(list.knowledge.length, 2, '两个锚点');
  output.removeKnowledge(list, '数学 · 一元二次方程求根');
  eq(list.knowledge.length, 1, '删除一个');
  eq(output.formatAnchor(list.knowledge[0]), '英语 · 定语从句', '剩余锚点');
});

t('O4 toOutputMark → fromOutputMark 往返', () => {
  const list = output.createOutputList({ resetSeq: true });
  output.addItem(list, '整理错题');
  output.addItem(list, '背 20 个单词');
  output.toggleItem(list, list.items[0].id);
  output.addKnowledge(list, { subject: '数学', topic: '一元二次方程求根' });

  const mark = output.toOutputMark(list);
  // schema 定稿形状校验
  ok(Array.isArray(mark.todo_items) && Array.isArray(mark.knowledge), '两数组');
  eq(mark.todo_items[0].done, true, '勾选状态导出');
  eq(mark.todo_items[1].done, false, '未勾导出');
  ok(mark.todo_items.every(x => 'id' in x && 'text' in x && 'done' in x), '项字段齐全');
  eq(output.formatAnchor(mark.knowledge[0]), '数学 · 一元二次方程求根', '锚点导出');

  const back = output.fromOutputMark(mark);
  eq(back.items.length, 2, '往返项数');
  eq(output.doneCount(back), 1, '往返完成数');
  eq(output.formatAnchor(back.knowledge[0]), '数学 · 一元二次方程求根', '往返锚点');
  eq(output.fromOutputMark(null).items.length, 0, 'null 容错');
});

t('O5a runtime.markOutput：live 会话优先', () => {
  runtime.reset();
  const m = new SessionModel({ now: () => 1700000000000 });
  m.beginSession({ id: 'live_o' });
  runtime.adopt(m);
  const list = output.createOutputList();
  output.addItem(list, '整理错题');
  const target = runtime.markOutput(output.toOutputMark(list));
  eq(target, m.session, '落 live 会话');
  eq(m.session.output_mark.todo_items.length, 1, '写入模型');
  runtime.reset();
});

t('O5b runtime.markOutput：无 live 落最近归档', () => {
  runtime.reset();
  const m = new SessionModel({ now: () => 1700000000000 });
  m.beginSession({ id: 'arch_o' });
  // 走完 focus+break 归档
  const now0 = m._now();
  m.endTime = now0; m.enterBreak();
  m.endTime = m._now(); m.enterIdle();
  runtime.finish(m.session);
  eq(runtime.current(), null, '无 live');
  const list = output.createOutputList();
  output.addItem(list, '复盘实验');
  output.addKnowledge(list, { subject: '物理', topic: '楞次定律' });
  const target = runtime.markOutput(output.toOutputMark(list));
  eq(target, m.session, '落最近归档');
  eq(target.output_mark.knowledge.length, 1, '锚点写入归档');
  runtime.reset();
});

t('O5c runtime.markOutput：无任何会话返回 null', () => {
  runtime.reset();
  eq(runtime.markOutput(schema.createOutputMark()), null, '无目标 null');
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
console.log('# 覆盖：锚点格式/往返/todolist/去重/markOutput三目标');
process.exit(fail ? 1 : 0);

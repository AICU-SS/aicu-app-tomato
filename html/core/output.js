// core/output.js — AICU-SS 番茄灯小程序 · 产出关联（M2 产出关联）
//
// 定位：效率的分子侧（新工作法 §4/§10：产出由用户显式打勾，系统不替用户判产出；
// 投入侧由传感器+计时自动产生，两边各干各的、互不污染）。
//   todolist 项：用户增删 + 勾选（done 即产出）
//   知识点锚点：{subject, topic}（ABC 按锚点独立展示，对齐「一节数学课几个知识点」）
// 中立性：纯逻辑，无 wx.*——与 core/ 其余模块同规则（Web 版可复用）。

'use strict';

const schema = require('./schema');

// ===== 知识点锚点 =====

// "数学 · 一元二次方程求根"（策略文档 §11 锚点编码示例）
function formatAnchor(anchor) {
  if (!anchor) return '';
  const subject = (anchor.subject || '').trim();
  const topic = (anchor.topic || '').trim();
  if (subject && topic) return subject + ' · ' + topic;
  return subject || topic || '';
}

// 反解析（云对比池锚点对齐用；容忍缺分隔符）
function parseAnchor(text) {
  const s = (text || '').trim();
  if (!s) return null;
  const idx = s.indexOf('·');
  if (idx < 0) return { subject: '', topic: s };
  return {
    subject: s.slice(0, idx).trim(),
    topic: s.slice(idx + 1).trim()
  };
}

// ===== todolist =====

let _seq = 0;

// 新建产出清单（页面级状态；序列号可注入以保证测试确定性）
function createOutputList(opts) {
  const o = opts || {};
  if (o.resetSeq) _seq = 0;
  return { items: [], knowledge: [] };
}

// 新增待办（空文本拒绝；返回新项）
function addItem(list, text) {
  const t = (text || '').trim();
  if (!t) return null;
  _seq += 1;
  const item = { id: 'todo_' + _seq, text: t, done: false };
  list.items.push(item);
  return item;
}

function removeItem(list, id) {
  list.items = list.items.filter(it => it.id !== id);
}

// 勾选切换（done 项即产出分子）
function toggleItem(list, id) {
  const it = list.items.find(x => x.id === id);
  if (!it) return null;
  it.done = !it.done;
  return it;
}

// 新增知识点锚点（subject+topic 均空拒绝；返回锚点）
function addKnowledge(list, anchor) {
  const a = { subject: (anchor.subject || '').trim(), topic: (anchor.topic || '').trim() };
  if (!a.subject && !a.topic) return null;
  if (list.knowledge.some(k => formatAnchor(k) === formatAnchor(a))) return null; // 去重
  list.knowledge.push(a);
  return a;
}

function removeKnowledge(list, anchorText) {
  list.knowledge = list.knowledge.filter(k => formatAnchor(k) !== anchorText);
}

// ===== 统计与导出 =====

function doneCount(list) {
  return list.items.filter(it => it.done).length;
}

// 导出为 session.output_mark（schema 定稿形状）
function toOutputMark(list) {
  return schema.createOutputMark({
    todo_items: list.items.map(it => ({ id: it.id, text: it.text, done: it.done })),
    knowledge: list.knowledge.map(k => ({ subject: k.subject, topic: k.topic }))
  });
}

// 从已归档 output_mark 还原展示用清单（P2 回显）
function fromOutputMark(mark) {
  const list = createOutputList();
  if (!mark) return list;
  for (const it of (mark.todo_items || [])) {
    list.items.push({ id: it.id, text: it.text, done: !!it.done });
  }
  for (const k of (mark.knowledge || [])) {
    list.knowledge.push({ subject: k.subject || '', topic: k.topic || '' });
  }
  return list;
}

module.exports = {
  formatAnchor,
  parseAnchor,
  createOutputList,
  addItem,
  removeItem,
  toggleItem,
  addKnowledge,
  removeKnowledge,
  doneCount,
  toOutputMark,
  fromOutputMark
};

// pages/output/output.js — P2 产出关联（M2）
//
// 职责（改造计划 §6）：session 打勾到 todolist / 知识点 K——效率的分子。
// 目标会话：live 优先；无 live 落最近归档（focus 全屏沉浸，打勾多发生在会话结束后）。
// 语义铁律（新工作法 §10）：产出由用户显式打勾，系统只记录、不替用户判产出。

const { runtime } = require('../../core/session-runtime');
const output = require('../../core/output');

Page({
  data: {
    items: [],            // [{id, text, done}]
    knowledge: [],        // [{subject, topic, text}]
    newItemText: '',
    newSubject: '',
    newTopic: '',
    doneCount: 0,
    targetTitle: '',
    savedText: ''         // 已保存的产出摘要
  },

  _list: null,
  _unsub: null,
  _targetId: null,   // 当前已加载的目标会话 id（仅当切换时才从 output_mark 重载，避免丢失未保存编辑）

  onLoad() {
    this._list = output.createOutputList();
    this._targetId = null;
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

  // 目标会话：live > 最近归档；其既有 output_mark 回显为可继续编辑的清单。
  // 行业规则：进行中的编辑需跨 onHide/onShow 保留——仅当目标会话切换时才从
  // output_mark 重载，否则沿用内存中的 this._list（未保存的勾选不丢失）。
  _refresh() {
    const m = runtime.current();
    let target = null;
    let targetTitle = '';
    if (m && m.session) {
      target = m.session;
      targetTitle = '当前会话（进行中）';
    } else {
      const last = runtime.lastSession();
      if (last) {
        target = last;
        targetTitle = `最近归档会话 ${last.id}`;
      }
    }

    if (target) {
      if (this._targetId !== target.id) {
        this._targetId = target.id;
        this._list = target.output_mark
          ? output.fromOutputMark(target.output_mark)
          : output.createOutputList();
      }
    } else {
      this._targetId = null;
      // 无目标会话时保留内存清单（仅暂存，不写入）；不重置以免误清。
    }

    this.setData({
      items: this._list.items.slice(),
      knowledge: this._list.knowledge.map(k => ({
        subject: k.subject, topic: k.topic, text: output.formatAnchor(k)
      })),
      doneCount: output.doneCount(this._list),
      targetTitle,
      savedText: this._savedText(target)
    });
  },

  _savedText(target) {
    if (!target || !target.output_mark) return '';
    const done = (target.output_mark.todo_items || []).filter(t => t.done).length;
    const ks = (target.output_mark.knowledge || []).map(k => output.formatAnchor(k));
    return `已保存：${done} 项产出` + (ks.length ? ` · 锚点 ${ks.join('、')}` : '');
  },

  // ===== todolist =====

  onItemInput(e) {
    this.setData({ newItemText: e.detail.value });
  },

  addItemAction() {
    const item = output.addItem(this._list, this.data.newItemText);
    if (!item) {
      wx.showToast({ title: '待办内容不能为空', icon: 'none', duration: 1200 });
      return;
    }
    this.setData({ newItemText: '', items: this._list.items.slice() });
  },

  toggleItemAction(e) {
    output.toggleItem(this._list, e.currentTarget.dataset.id);
    this.setData({
      items: this._list.items.slice(),
      doneCount: output.doneCount(this._list)
    });
  },

  removeItemAction(e) {
    output.removeItem(this._list, e.currentTarget.dataset.id);
    this.setData({
      items: this._list.items.slice(),
      doneCount: output.doneCount(this._list)
    });
  },

  // ===== 知识点锚点 =====

  onSubjectInput(e) {
    this.setData({ newSubject: e.detail.value });
  },

  onTopicInput(e) {
    this.setData({ newTopic: e.detail.value });
  },

  addKnowledgeAction() {
    const a = output.addKnowledge(this._list, {
      subject: this.data.newSubject,
      topic: this.data.newTopic
    });
    if (!a) {
      wx.showToast({ title: '锚点为空或已存在', icon: 'none', duration: 1200 });
      return;
    }
    this.setData({
      newSubject: '', newTopic: '',
      knowledge: this._list.knowledge.map(k => ({
        subject: k.subject, topic: k.topic, text: output.formatAnchor(k)
      }))
    });
  },

  removeKnowledgeAction(e) {
    output.removeKnowledge(this._list, e.currentTarget.dataset.text);
    this.setData({
      knowledge: this._list.knowledge.map(k => ({
        subject: k.subject, topic: k.topic, text: output.formatAnchor(k)
      }))
    });
  },

  // ===== 保存为会话产出 =====

  saveOutput() {
    const target = runtime.markOutput(output.toOutputMark(this._list));
    if (!target) {
      wx.showToast({ title: '无目标会话：请先完成一次专注', icon: 'none', duration: 1500 });
      return;
    }
    wx.showToast({ title: '✅ 产出已关联到会话', icon: 'none', duration: 1500 });
    this._refresh();
  }
});

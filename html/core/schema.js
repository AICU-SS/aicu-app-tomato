// core/schema.js — AICU-SS 番茄灯小程序 · 中立数据 schema 与常量（M0 骨架）
//
// 定位：契约中立层。本文件不引用任何 wx.* / 浏览器 / node 专有 API，
// 页面（小程序）、未来 Web 归因前端、测试三者共用同一套 schema 与常量——
// 对应设计文档「前端表单与 API 契约中立（同归因前端 Web 版），不双轨」。
// 认知接口同样保持中立：本地 ABC 与后续云校准走同一 assess(stats, band) 签名（见 core/efficiency.js）。
//
// schema 出处（设计定稿，2026-10-20）：
//   doc/AICU-SS-番茄灯归因前端与ESP32任务模型设计-2026-10-20.md §5
//   doc/AICU-SS-新工作法-效率评价与ABC分档-2026-10-20.md §10
//
//   session { id, start, end, duration_s, rounds, breaks[], output_mark, aborted }
//   break   { source: PIR_enter | PIR_leave | MIC_voice | MIC_noise | TOUCH | BUTTON,
//             t, duration_s, recover_s, same_source_recur }
//   output_mark → 关联 todolist 完成项 / 知识点K（用户打勾，效率分子）
//
// 运行：无（纯定义 + 工厂函数）；被 core/session-model.js 等引用。

'use strict';

// ===== 常量（拍板骨架：25/5；触摸冷却 2s 不应期） =====

const FOCUS_MS = 25 * 60 * 1000;          // 专注时长
const BREAK_MS = 5 * 60 * 1000;           // 休整时长
const TOUCH_COOLDOWN_MS = 2000;           // 触摸冷却窗口（refractory_period，对齐新工作法 §9）

// 番茄钟状态机（idle → focus → break → idle，对齐宪法三机制 A/B/C + T5d 单启动种子）
const STATES = Object.freeze({
  IDLE: 'idle',
  FOCUS: 'focus',
  BREAK: 'break'
});

// 打断来源枚举（schema 定稿六源；硬件就绪前由软件模拟通道产出同 schema 事件）
const BREAK_SOURCES = Object.freeze({
  PIR_ENTER: 'PIR_enter',    // PIR：有人进入
  PIR_LEAVE: 'PIR_leave',    // PIR：离座
  MIC_VOICE: 'MIC_voice',    // 麦克：语音
  MIC_NOISE: 'MIC_noise',    // 麦克：噪声
  TOUCH: 'TOUCH',            // 触摸屏（自打断）
  BUTTON: 'BUTTON'           // 物理按钮（自打断）
});

const SOURCE_LABELS = Object.freeze({
  PIR_enter: '有人进入',
  PIR_leave: '离座',
  MIC_voice: '语音',
  MIC_noise: '噪声',
  TOUCH: '触摸屏幕',
  BUTTON: '按钮'
});

// ABC 分档（只给粗档，不给百分比/分值/排名——新工作法 §6 输出规范）
const GRADES = Object.freeze({ A: 'A', B: 'B', C: 'C' });

// source 渠道分区（aicu_bus_protocol.h — 2026-12-15 扩）
// 同量纲异源：物理量可同时来自硬件渠道（0x01-0x1F）和通信渠道（0x20-0x2F）
// 判决层按渠道加权（硬件 1.0 / 通信 0.7），app 不做 switch-case。
// 番茄灯当前主要用硬件渠道，通信渠道预留给未来 DHT22 + Open-Meteo 双源融合。
const SOURCE = Object.freeze({
  // 硬件·基本
  TOUCH: 0x01, MIC: 0x02, PIR: 0x03, BUTTON: 0x04,
  // 硬件·扩展
  GPIO_N: 0x10, DHT: 0x11, HRS: 0x12, PLX: 0x13,
  // 通信渠道
  WIFI_API: 0x20, BLE_PROXY: 0x21, CLOUD_PUSH: 0x22, CALIBRATION: 0x23,
});

const SOURCE_NAME = Object.freeze({
  0x01: 'TOUCH', 0x02: 'MIC', 0x03: 'PIR', 0x04: 'BUTTON',
  0x10: 'GPIO_N', 0x11: 'DHT', 0x12: 'HRS', 0x13: 'PLX',
  0x20: 'WIFI_API', 0x21: 'BLE_PROXY', 0x22: 'CLOUD_PUSH', 0x23: 'CALIBRATION',
});

// ===== schema 工厂 =====

// session：一次工作单元记录（可含多轮 focus→break）。
//   rounds = 已完成的专注轮数（效率判定「轮数少」的投入侧口径）
function createSession(opts) {
  const o = opts || {};
  return {
    id: o.id || ('sess_' + (o.start || 0)),
    start: o.start || 0,                 // ms 时间戳
    end: null,                           // 结束时回填
    duration_s: 0,                       // 结束总时长（秒）
    rounds: 0,                           // 已完成专注轮数
    breaks: [],                          // break[]（见 createBreak）
    output_mark: null,                   // createOutputMark() 产出后回填
    aborted: false                       // 中途放弃标记（SessionModel.abort() 置 true）
  };
}

// break：单条打断记录。
//   t                打断时刻（相对 session.start 的 ms，便于跨端对齐）
//   duration_s       打扰持续时长（秒；瞬时事件为 0）
//   recover_s        恢复时长（秒；来源未提供/用户未标注时为 null，展示为「—」）
//   same_source_recur 同源复发序号（本会话内第几次同来源打断，0 起）
function createBreak(opts) {
  const o = opts || {};
  const source = o.source;
  if (!Object.prototype.hasOwnProperty.call(BREAK_SOURCES, source) &&
      !Object.values(BREAK_SOURCES).includes(source)) {
    // 防御：来源必须落在枚举内，杜绝自由文本污染归因统计
    throw new Error('createBreak: source 必须属于 BREAK_SOURCES，收到: ' + source);
  }
  return {
    source: source,
    t: o.t || 0,
    duration_s: o.duration_s || 0,
    recover_s: (o.recover_s === undefined ? null : o.recover_s),
    same_source_recur: o.same_source_recur || 0
  };
}

// output_mark：产出标记（效率分子，用户显式打勾；系统不替用户判产出）
//   todo_items   todolist 项（done 标记完成）
//   knowledge    关联知识点锚点 [{subject, topic}]（ABC 按锚点独立展示）
function createOutputMark(opts) {
  const o = opts || {};
  return {
    todo_items: o.todo_items || [],
    knowledge: o.knowledge || []
  };
}

// ===== 展示辅助 =====

// ms → mm:ss（倒计时显示；对齐 focus 页既有格式）
function fmtMMSS(ms) {
  const safe = Math.max(0, ms);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  return minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
}

// 相对 ms → mm:ss（打断时刻线展示）
function fmtClock(ms) {
  return fmtMMSS(ms);
}

module.exports = {
  FOCUS_MS,
  BREAK_MS,
  TOUCH_COOLDOWN_MS,
  STATES,
  BREAK_SOURCES,
  SOURCE_LABELS,
  GRADES,
  SOURCE,
  SOURCE_NAME,
  createSession,
  createBreak,
  createOutputMark,
  fmtMMSS,
  fmtClock
};

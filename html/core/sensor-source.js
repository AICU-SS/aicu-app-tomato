// core/sensor-source.js — AICU-SS 番茄灯 · 统一传感器源契约 + 手动注入源（M7 传感器通讯层）
//
// 定位：把"传感器如何进入系统"抽象为唯一契约 SensorSource，解除三端（小程序 / PC web / ESP32）
// 与 core 的耦合（对齐设计文档 §4 双输入通道 + §8.1 四角色）。所有源——无论软件模拟、
// 蓝牙帧、还是原生 IO→proc——都产出**同 schema** 事件 { source, t, duration_s, recover_s }，
// 经 SessionModel.recordBreak 唯一入口进入，前端/内核不感知来源差异。
//
// 约定架构（doc/AICU-SS-番茄灯归因前端与ESP32任务模型设计-2026-10-20.md）：
//   - 小程序 / PC（中间层）：传感器事件来自 ESP32（Web API / 蓝牙）或本机软件模拟；
//     本机触摸 UI / 物理按钮属"手动注入"，与 ESP32 原生按钮同源共用本契约。
//   - ESP32（边缘采集）：原生 IO→proc（PIR / 麦克 / 按钮 / 触摸）经 GPIO / I2C / BLE 读传感，产出事件。
//   - PC 铁律（§8.5）：只读不写、不直连传感线；裸数据走见证链封印，前端只读已封印记录。
//
// 本文件提供：
//   - SensorSource 契约形态（下方注释，文档性）
//   - normalizeEvent(ev)：事件归一化（防御：source 必须落在 BREAK_SOURCES，杜绝自由文本污染）
//   - createManualSource(opts)：手动 / UI / 物理按钮触发注入（无定时器，push 即发）
//
// 铁律：零 wx.* / 零浏览器 / 零网络；定时器与时钟全部注入，测试传虚拟时钟。

'use strict';

const schema = require('./schema');

// ===== SensorSource 契约（所有实现共用） =====
//   start()     启动源（开始监听 GPIO / 蓝牙 / 定时器）；返回 true / false
//   stop()      停止源；返回 true / false
//   isRunning() => bool
//   emit(event) 由外部注入的出口：event = { source: BREAK_SOURCES, t, duration_s?, recover_s? }
//   （start 通常接收 emit 回调，或构造时传入；见 createManualSource / mock-source / ble-source）
// 事件 shape（与设计 doc §5 schema 对齐）：
//   { source: PIR_enter|PIR_leave|MIC_voice|MIC_noise|TOUCH|BUTTON,
//     t, duration_s, recover_s }

// 事件归一化：确保 source 合法（与 schema.createBreak 双重防御），补默认值。
function normalizeEvent(ev) {
  if (!ev || !ev.source) throw new Error('SensorSource event 必须有 source');
  if (!Object.values(schema.BREAK_SOURCES).includes(ev.source)) {
    throw new Error('SensorSource event.source 必须属于 BREAK_SOURCES，收到: ' + ev.source);
  }
  return {
    source: ev.source,
    t: (ev.t === undefined ? 0 : ev.t),
    duration_s: (ev.duration_s || 0),
    recover_s: (ev.recover_s === undefined ? null : ev.recover_s)
  };
}

/**
 * createManualSource(opts) — 手动 / UI / 物理按钮注入源（无后台定时器，push 即发）
 *   opts.emit (event) => void   事件出口（同 schema）
 *   opts.now  () => ms（默认 Date.now；测试注入虚拟时钟）
 * 返回 { push, start, stop, isRunning }
 *   push(source, extra)  source: BREAK_SOURCES；extra: { t?, duration_s?, recover_s? }
 *                        t 缺省取 now()（绝对时刻），由接线层减 session.start 转相对时刻
 *                        返回归一化后的事件（便于断言）
 *   start() / stop()     手动源无需后台驱动，仅为契约一致（start 标记 running，stop 复位）
 *
 * 适用：小程序触摸 UI、PC web DOM 点击、ESP32 物理按钮——任何"人/UI 触发"的打断，
 *       与定时器驱动的 mock / 原生 IO 源同契约、同出口，前端不感知来源差异。
 */
function createManualSource(opts) {
  const o = opts || {};
  const emit = o.emit || (() => {});
  const now = o.now || (() => Date.now());
  let running = false;

  function push(source, extra) {
    const base = Object.assign({ source: source }, extra || {});
    if (base.t === undefined) base.t = now(); // 默认绝对时刻；接线层减 session.start
    const e = normalizeEvent(base);
    emit(e);
    return e;
  }

  return {
    push: push,
    start() { running = true; return true; },
    stop() { running = false; return true; },
    isRunning: () => running
  };
}

module.exports = {
  SensorSource: { start: 'fn', stop: 'fn', isRunning: 'fn', emit: 'fn' }, // 契约形态（文档性）
  normalizeEvent: normalizeEvent,
  createManualSource: createManualSource
};

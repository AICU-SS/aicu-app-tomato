// core/esp32-habit.js — AICU-SS 番茄灯 · ESP32 独立设备「仅本地习惯记录」裁剪流水线（M7）
//
// 定位：按用户本轮约束，ESP32 独立设备**只记录用户自己的习惯**，不跑打断归因（P1）、
// 不做效率对比（P3）、不连云对比（P4）（设计文档 §8.1 四角色：ESP32 = 边缘采集，
// 确定性执行在中间层 PC / 手机）。因此 ESP32 侧只做：
//   传感器事件 + 专注 / 休整边界  →  本地习惯日志（append-only，供用户查看自己）
//
// 与全流水线区别（同一 recordBreak 入口，只是不接下游认知）：
//   小程序 / PC（中间层） → recordBreak → 归因 → 产出 → 效率 → 云（全 P0–P4）
//   ESP32（边缘）        → recordBreak / 会话边界 → Esp32HabitRecorder（仅日志，无认知）
//
// 模拟优先：createEsp32HabitSource 是原生 IO→proc 的**模拟占位**（定时器吐 GPIO 形态事件）。
// 真硬件就绪时整函数替换为 Arduino / ESP-IDF 的 GPIO / I2C / BLE 读取驱动，emit 同 schema
// 事件即可，上层接线不变（双通道回落 mock 同理，见 core/ble-source.js）。
//
// M8 S-A 封套化（2026-10-21）：模拟源产出的即为 proc 封套——proc_id 由 source 经
// core/proc-model.js 注册表派生、seq 本源自增、ts_device 取注入时钟；PC 与 ESP32
// 双方认可同一封套（设计文档 §6.2）。记录器同步落 proc_id（legacy 直调为 null），
// 双封印同源对拍有共同键。

'use strict';

const schema = require('./schema');
const { wrapEvent } = require('./proc-model');

// ===== 模拟原生传感器源（IO→proc） =====
// 真 ESP32：此函数体替换为读 GPIO / I2C / BLE（PIR→proc_pir、MIC→proc_mic、按钮→proc_button…），
// 每读到一个沿 / 事件就 emit 同 schema 事件。此处用 LCG + 定时器模拟几个 GPIO 端口
// 的随机触发，验证"原生传感 → 习惯日志"全流程无需硬件。
function createEsp32HabitSource(opts) {
  const o = opts || {};
  const setIntervalFn = o.setInterval || ((fn, ms) => setInterval(fn, ms));
  const clearIntervalFn = o.clearInterval || ((id) => clearInterval(id));
  const now = o.now || (() => Date.now());
  const emit = o.emit || (() => {});
  const seed = (o.seed === undefined ? 7 : o.seed) >>> 0;

  let s = seed;
  function lcg() { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }

  // 边缘采集侧原生端口（IO→proc）：按钮 / 触摸 / PIR 进出（麦克风可后续加）
  const PORTS = [
    schema.BREAK_SOURCES.BUTTON,     // proc_button 物理按钮
    schema.BREAK_SOURCES.TOUCH,      // 触摸（自打断）
    schema.BREAK_SOURCES.PIR_LEAVE,  // proc_pir 离座
    schema.BREAK_SOURCES.PIR_ENTER   // proc_pir 进入
  ];

  const intervalMs = o.intervalMs || 4000;   // 轮询间隔
  const meanGapMs = o.meanGapMs || 30000;    // 平均触发间隔（±50%）
  let handle = null;
  let running = false;
  let startTime = 0;
  let nextAt = 0;

  let seqCounter = 0;
  function nextSeq() { seqCounter += 1; return seqCounter; }

  function tick() {
    const elapsed = now() - startTime;
    while (elapsed >= nextAt) {
      const src = PORTS[Math.floor(lcg() * PORTS.length)];
      // M8 S-A：产出即 proc 封套（proc_id 经注册表派生，seq 本源自增）
      emit(wrapEvent({
        source: src,
        t: elapsed,
        duration_s: Math.floor(lcg() * 30),
        recover_s: Math.floor(lcg() * 60)
      }, { seq: nextSeq(), ts_device: now() }));
      nextAt += Math.floor(meanGapMs * (0.5 + lcg()));
    }
  }

  function start() {
    if (running) return false;
    running = true;
    startTime = now();
    nextAt = Math.floor(meanGapMs * (0.5 + lcg()));
    handle = setIntervalFn(tick, intervalMs);
    return true;
  }

  function stop() {
    if (!running) return false;
    running = false;
    if (handle !== null) { clearIntervalFn(handle); handle = null; }
    return true;
  }

  return { start: start, stop: stop, isRunning: () => running };
}

// ===== ESP32 习惯记录器（仅本地日志，无归因 / 效率 / 云） =====
// 消费一个 SensorSource（事件出口接 onSensor）+ 会话边界（由 ESP32 本地状态机驱动，
// API 对齐 SessionModel 生命周期）。所有条目 append-only 落本地，供用户查看自己习惯。
function createEsp32HabitRecorder(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const habits = [];   // 本地习惯条目（append-only）

  function log(kind, detail) {
    habits.push(Object.assign({ ts: now(), kind: kind }, detail || {}));
  }

  return {
    // 会话边界（ESP32 本地状态机驱动；此处仅记录，不做认知）
    onFocusStart(id) { log('focus_start', { id: id }); },
    onBreakStart() { log('break_start', {}); },
    onSessionEnd(summary) { log('session_end', summary || {}); },

    // 传感器事件（来自 createEsp32HabitSource 或真实 IO→proc 驱动；同 schema）
    // M8：proc_id 随封套落账（legacy 直调无封套时为 null）——双封印对拍的共同键
    onSensor(event) {
      log('sensor', {
        proc_id: (event && event.proc_id) || null,
        source: event.source,
        t: (event.t === undefined ? 0 : event.t),
        duration_s: (event.duration_s || 0),
        recover_s: (event.recover_s === undefined ? null : event.recover_s)
      });
    },

    getHabits() { return habits.slice(); },
    toJson() { return JSON.stringify(habits, null, 2); },
    clear() { habits.length = 0; }
  };
}

module.exports = { createEsp32HabitSource, createEsp32HabitRecorder };

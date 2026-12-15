// core/mock-source.js — AICU-SS 番茄灯小程序 · 软件模拟事件源（M1 本地归因）
//
// 定位：无 C6 硬件时的「软件模拟通道」——产出与硬件通道**同 schema** 的打断事件
// （设计文档 §4 双输入通道：前端不感知来源差异）。硬件就绪后（M5）蓝牙事件
// 走同一 recordBreak 入口，本模块退场为演示/自检工具。
//
// 双模式：
//   script  脚本模式：DEFAULT_PLAN 固定剧本（演示可复现）
//   random  随机模式：LCG 种子随机（可复现的随机，非 Math.random）
// 定时器/随机源/时钟全部注入——页面传真实全局，测试传虚拟时钟。

'use strict';

const schema = require('./schema');

// 演示剧本（相对模拟源启动时刻的 ms；duration/recover 由「来源」自带——
// 对应真实硬件传感器「事件自带持续与恢复估计」的形态）
const DEFAULT_PLAN = Object.freeze([
  { at_ms: 3 * 60 * 1000,      source: schema.BREAK_SOURCES.PIR_ENTER, duration_s: 45, recover_s: 90 },
  { at_ms: 7 * 60 * 1000,      source: schema.BREAK_SOURCES.MIC_NOISE, duration_s: 20, recover_s: 40 },
  { at_ms: 7 * 60 * 1000 + 30000, source: schema.BREAK_SOURCES.MIC_VOICE, duration_s: 60, recover_s: 120 },
  { at_ms: 12 * 60 * 1000,     source: schema.BREAK_SOURCES.TOUCH,     duration_s: 5,  recover_s: 30 },
  { at_ms: 18 * 60 * 1000,     source: schema.BREAK_SOURCES.PIR_LEAVE, duration_s: 30, recover_s: 60 },
  { at_ms: 21 * 60 * 1000,     source: schema.BREAK_SOURCES.BUTTON,    duration_s: 10, recover_s: 45 }
]);

// 经典 LCG（线性同余）：种子确定 ⇒ 序列确定，测试可复现
function createLcg(seed) {
  let s = (seed === undefined ? 42 : seed) >>> 0;
  return function next() {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

// 随机模式的来源权重表（自打断略高于环境——演示「来源 × 次数」有区分度）
const RANDOM_SOURCES = [
  { source: schema.BREAK_SOURCES.PIR_ENTER, weight: 3 },
  { source: schema.BREAK_SOURCES.MIC_NOISE, weight: 3 },
  { source: schema.BREAK_SOURCES.MIC_VOICE, weight: 2 },
  { source: schema.BREAK_SOURCES.TOUCH,     weight: 3 },
  { source: schema.BREAK_SOURCES.BUTTON,    weight: 1 }
];

function pickSource(rnd) {
  const total = RANDOM_SOURCES.reduce((a, x) => a + x.weight, 0);
  let r = rnd() * total;
  for (const item of RANDOM_SOURCES) {
    r -= item.weight;
    if (r <= 0) return item.source;
  }
  return RANDOM_SOURCES[0].source;
}

/**
 * createMockSource(opts)
 *   opts.setInterval / opts.clearInterval  定时器（默认全局）
 *   opts.now         () => ms（默认 Date.now）
 *   opts.random      () => [0,1)（默认 LCG(42)）
 *   opts.emit       (event) => void  事件出口（event: {source, t, duration_s, recover_s}）
 *   opts.plan        剧本（默认 DEFAULT_PLAN）
 *   opts.mode       'script' | 'random'（默认 script）
 *   opts.intervalMs 轮询间隔（默认 1000）
 *   opts.meanGapMs  随机模式平均间隔（默认 150000，±50%）
 * 返回 { start, stop, isRunning, mode, plan }
 */
function createMockSource(opts) {
  const o = opts || {};
  const setIntervalFn = o.setInterval || ((fn, ms) => setInterval(fn, ms));
  const clearIntervalFn = o.clearInterval || ((id) => clearInterval(id));
  const now = o.now || (() => Date.now());
  const rnd = o.random || createLcg(o.seed);
  const emit = o.emit || (() => {});
  const plan = o.plan || DEFAULT_PLAN;
  const mode = o.mode || 'script';
  const intervalMs = o.intervalMs || 1000;
  const meanGapMs = o.meanGapMs || 150000;

  let handle = null;
  let startTime = 0;
  let fired = {};          // 剧本下标 → 已触发
  let nextRandomAt = 0;    // 随机模式下一事件时刻（相对 startTime）
  let running = false;

  function fire(ev, elapsed) {
    emit({
      source: ev.source,
      t: elapsed,
      duration_s: ev.duration_s || 0,
      recover_s: (ev.recover_s === undefined ? null : ev.recover_s)
    });
  }

  function tick() {
    const elapsed = now() - startTime;
    if (mode === 'script') {
      for (let i = 0; i < plan.length; i++) {
        if (!fired[i] && elapsed >= plan[i].at_ms) {
          fired[i] = true;
          fire(plan[i], elapsed);
        }
      }
    } else {
      while (elapsed >= nextRandomAt) {
        fire({
          source: pickSource(rnd),
          duration_s: Math.floor(rnd() * 60),
          recover_s: Math.floor(rnd() * 120)
        }, elapsed);
        // 下一间隔：均值 ±50%（确定性来自 rnd）
        nextRandomAt += Math.floor(meanGapMs * (0.5 + rnd()));
      }
    }
  }

  function start() {
    if (running) return false;
    running = true;
    startTime = now();
    fired = {};
    nextRandomAt = Math.floor(meanGapMs * (0.5 + rnd()));
    handle = setIntervalFn(tick, intervalMs);
    return true;
  }

  function stop() {
    if (!running) return false;
    running = false;
    if (handle !== null) { clearIntervalFn(handle); handle = null; }
    return true;
  }

  return { start, stop, isRunning: () => running, mode, plan };
}

module.exports = { createMockSource, createLcg, DEFAULT_PLAN };

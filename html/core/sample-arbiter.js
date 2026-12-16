// core/sample-arbiter.js — 采样窗口与调光窗口的统一分配
//
// 定位：灯自己是房间里最强的光源，PPG 的交流分量会被直流环境光压扁。
//   所以"什么时候采"不能由传感器自己说，必须与"什么时候灯灭"一起分配。
//
// 依据：
//   apps/RECORD-SPEC.md §5
//   aicu-ss/knowledge/B-电子工程/B11-方波与占空比.md §3.4（采样窗口插进 PWM 关断窗口）
//   aicu-ss/knowledge/H-架构与组织/H25-...md §2.5（灯做监护的结构性障碍）
//
// 铁律：灯效与采样由同一个 arbiter 分配，禁止各自为政。

'use strict';

function num(v, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

// 单个 PWM 周期内的"灭灯窗口"
//   freqHz  载波频率（C6 默认 1000）
//   duty    当前占空比 [0,100]
//   windowMs 本次采样需要的暗窗口长度
function planWindows(opts) {
  const o = opts || {};
  const freqHz = num(o.freqHz, 1000);
  const duty = clamp(num(o.duty, 0), 0, 100);
  const needMs = Math.max(0, num(o.windowMs, 0));

  if (!(freqHz > 0)) throw new Error('sample-arbiter: freqHz 必须 > 0');

  const periodMs = 1000 / freqHz;
  const darkMs = periodMs * (1 - duty / 100);

  if (needMs === 0) {
    return { feasible: true, periodMs, darkMs, windows: [], cyclesNeeded: 0, deficitMs: 0 };
  }
  if (darkMs <= 0) {
    // duty = 100：一个暗窗口都没有。必须降占空比，或接受一次"插空"。
    return { feasible: false, periodMs, darkMs: 0, windows: [], cyclesNeeded: Infinity, deficitMs: needMs };
  }
  if (needMs <= darkMs) {
    // 灭灯段从 duty 结束处开始
    return {
      feasible: true, periodMs, darkMs,
      windows: [{ startMs: periodMs - darkMs, lenMs: needMs }],
      cyclesNeeded: 1, deficitMs: 0
    };
  }

  // 一个周期放不下：跨周期累积（灯灭期间一直采，亮灯期间停）
  const cycles = Math.ceil(needMs / darkMs);
  return {
    feasible: true, periodMs, darkMs,
    windows: [{ startMs: periodMs - darkMs, lenMs: darkMs, cycles: cycles }],
    cyclesNeeded: cycles,
    deficitMs: 0
  };
}

// 让路：采样需要一段暗窗口 → 把占空比钳到上限。
//   requiredDarkRatio 需要留出的暗比例（0..1）
//   返回 clamped 表示"灯被压暗了"，调用方必须把这件事外化出去（H22：一状态多渲染）
function superpose(duty, requiredDarkRatio) {
  const d = clamp(num(duty, 0), 0, 100);
  const r = clamp(num(requiredDarkRatio, 0), 0, 1);
  const cap = 100 * (1 - r);
  if (d <= cap + 1e-9) return { duty: d, clamped: false, cap: cap };
  return { duty: cap, clamped: true, cap: cap };
}

// 在整秒尺度上排一个采样计划：给出每秒可用的总暗时长，判断够不够
function budget(opts) {
  const o = opts || {};
  const freqHz = num(o.freqHz, 1000);
  const duty = clamp(num(o.duty, 0), 0, 100);
  const periodMs = 1000 / freqHz;
  const darkMs = periodMs * (1 - duty / 100);
  const cycles = Math.floor(1000 / periodMs);
  const darkPerSecond = darkMs * cycles;
  const need = num(o.needMsPerSecond, 0);
  return {
    periodMs, darkMs, cycles,
    darkPerSecondMs: darkPerSecond,
    needMsPerSecond: need,
    feasible: darkPerSecond >= need,
    utilization: darkPerSecond > 0 ? need / darkPerSecond : Infinity
  };
}

module.exports = { planWindows, superpose, budget };
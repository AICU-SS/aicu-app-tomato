// core/knob-binding.js — 绑定层：档位是"相对级别"，绝对语义这里给
//
// 分工（见 doc/🟠-decision/10 §1）：
//   驱动：转了多少、在哪    → 不懂语义
//   抽象：吸附、滞回、档号  → 唯一知道"档"的地方（core/knob.js）
//   绑定：把档变成亮度/色温/音量 → 唯一知道"转了干什么"的地方（本文件）
//
// 一条统一规则，三种量都从一个 `level` 派生：
//
//   level = 离散档 → index / (count-1)      （0..1，档号归一化）
//         = 连续档 → t                       （0..1，物理位置）
//
// 于是"无极还是分段"对绑定层**完全透明**：绑定层只看 level，不管这个 0.37 是
// 拖出来的还是第 3 段吸出来的。这也是为什么无极可以后加——它不改变曲线。
//
// 亮度曲线与 `pairing.brightnessOf` 完全一致（平方、下限 0.06），因为旋钮本质上
// 还是同一个东西：8 段是它的一种档位表，不是另一套硬件。

'use strict';

const MIN_BRIGHTNESS = 0.06;   // 与 pairing.js 对齐：低于此值人眼已分辨不出
const MIN_VOLUME = 0.02;       // 静音由独立开关负责，旋钮最低不归零
const WARM_MIN_K = 2700;       // 暖白
const WARM_MAX_K = 6500;       // 冷白

function clamp01(v) {
  const n = Number(v);
  if (!isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

// 档位 → 相对级别。离散用档号归一化，连续用位置。
function levelOf(st) {
  if (!st) return 0;
  const count = st.count || 0;
  if (count > 1 && typeof st.index === 'number' && st.index >= 0) {
    return clamp01(st.index / (count - 1));
  }
  return clamp01(st.t);
}

function brightnessOf(st) {
  const l = levelOf(st);
  return MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * l * l;
}

function warmthOf(st) {
  return WARM_MIN_K + (WARM_MAX_K - WARM_MIN_K) * levelOf(st);
}

function volumeOf(st) {
  const l = levelOf(st);
  return MIN_VOLUME + (1 - MIN_VOLUME) * l * l;
}

// 一次算全：宿主/前端要的是"这一档等于多少"，不是三个函数各调一遍
function resolveOf(st) {
  const level = levelOf(st);
  return {
    level,
    brightness: MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * level * level,
    warmth: WARM_MIN_K + (WARM_MAX_K - WARM_MIN_K) * level,
    volume: MIN_VOLUME + (1 - MIN_VOLUME) * level * level
  };
}

module.exports = {
  levelOf,
  brightnessOf,
  warmthOf,
  volumeOf,
  resolveOf,
  MIN_BRIGHTNESS,
  MIN_VOLUME,
  WARM_MIN_K,
  WARM_MAX_K
};
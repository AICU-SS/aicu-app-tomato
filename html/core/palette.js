// core/palette.js — 色板层：用户改的是"语义角色长什么样"，不是"某个 App 的第 7 个颜色"
//
// 定位：把预设里硬编码的 hex 抽成 role → hex 的映射，让"个人化配色"只需要换一块色板，
//   而不是逐个 App 改值。换色板不改变行为，只改变呈现。
//
// 依据：apps/CUSTOM-SPEC.md §3（色盲改造不是换颜色，是换区分维度）
//
// 纪律：
//   1. role → 行为的绑定不可由用户改（§3.4）；未定义的 role / mode 一律抛错，不静默降级。
//   2. 色觉色板只覆盖"读错会出事"的关键角色；其余角色回落默认色板（回落是显式的，见 coverage()）。

'use strict';

// 语义角色。取自 app-presets.js 里真实出现过的 20 个取值，一一登记，不留野生色。
const ROLE = {
  FOCUS: 'focus',         // 专注进行中
  BREAK: 'break',         // 短休
  REST: 'rest',           // 长休 / 深度休息
  ABORT: 'abort',         // 中断（不可改成柔和、不可静音）
  ALARM: 'alarm',         // 强提醒 / 最后时刻
  NOTICE: 'notice',       // 一般提示
  WARN: 'warn',           // 温和告警（久坐到时）
  STEADY: 'steady',       // 稳定进行中（倒计时类）
  SPEAK: 'speak',         // 发声 / 演示中
  WORK: 'work',           // 任务进行（陪伴类）
  CALM: 'calm',           // 呼吸引导
  DAWN: 'dawn',           // 日出唤醒
  DUSK: 'dusk',           // 日落入睡
  BOIL: 'boil',           // 外部事件（门铃 / 水壶）
  PULSE: 'pulse',         // 生命体征脉冲
  SYNC: 'sync',           // 多端同步
  BUSY: 'busy',           // 有人占用（门牌：专注中）
  AVAILABLE: 'available', // 空闲可用（门牌：可以打扰）
  AMBIENT: 'ambient',     // 背景
  NEUTRAL: 'neutral'      // 无语义占用
};

const ROLES = Object.keys(ROLE).map((k) => ROLE[k]);

// 关键角色：读错会直接导致行为误判（把专注当结束、把中断当进行中、把有人当没人）
const CRITICAL = ['focus', 'break', 'rest', 'abort', 'alarm', 'notice', 'busy', 'available'];

// 时间域通道：与色相正交，红绿不分也能数闪几下。null 表示不依赖闪烁。
const FLASH = {
  abort: 'fast',
  alarm: 'fast',
  notice: 'slow',
  warn: 'slow'
};

// 默认色板：与 app-presets.js 现有取值逐字一致，改这里等于改全站默认观感
const DEFAULT_HEX = {
  focus: '#ff6b3d',
  break: '#4cc9f0',
  rest: '#4361ee',
  abort: '#ff2d2d',
  alarm: '#f94144',
  notice: '#ffd166',
  warn: '#e9c46a',
  steady: '#2a9d8f',
  speak: '#43aa8b',
  work: '#8ecae6',
  calm: '#9b5de5',
  dawn: '#ffb703',
  dusk: '#ff8fab',
  boil: '#ffd60a',
  pulse: '#f72585',
  sync: '#48cae4',
  busy: '#e63946',
  available: '#2ec4b6',
  ambient: '#f8f9fa',
  neutral: '#ffffff'
};

// 色觉色板：只写关键角色；缺失的角色回落到默认色板（由 coverage() 显式报出）
const OVERRIDES = {
  // 红绿坍缩：红与橙的色相差异消失 → 改用明度阶梯 69 / 12 / 100
  deuteranopia: {
    focus: '#ffd54f',     // L≈69
    break: '#1565c0',     // L≈12
    rest: '#0d47a1',
    abort: '#ffffff',     // L=100，独占白，靠闪读
    alarm: '#ffffff',
    notice: '#ff8f00',
    busy: '#ffab00',      // 占用＝暖色高亮
    available: '#0d47a1'
  },
  // 红绿坍缩（protanopia）：红端整体变暗，白仍留给中断
  protanopia: {
    focus: '#ffca28',     // L≈64：红端变暗，需比 deuteranopia 再压一档才能拉开与白闪的距离
    break: '#1976d2',
    rest: '#0b3d91',
    abort: '#ffffff',
    alarm: '#ffffff',
    notice: '#ef6c00',
    busy: '#ff8f00',
    available: '#0b3d91'
  },
  // 蓝黄坍缩：蓝青轴失效，红绿轴可用
  tritanopia: {
    focus: '#ff8a65',
    break: '#2e7d32',
    rest: '#1b5e20',
    abort: '#ffffff',
    alarm: '#ffffff',
    notice: '#c62828',
    busy: '#8d6e63',
    available: '#2e7d32'
  },
  // 全色盲：只剩明度一条轴，靠阶梯 + 闪烁
  monochrome: {
    focus: '#e0e0e0',
    break: '#9e9e9e',
    rest: '#424242',
    abort: '#ffffff',
    alarm: '#ffffff',
    notice: '#757575',
    busy: '#616161',
    available: '#bdbdbd'
  }
};

const MODES = ['normal'].concat(Object.keys(OVERRIDES));

// 反查表：默认色板 hex → role。让现有预设不改一行也能进入语义层。
const HEX_TO_ROLE = {};
for (const r of ROLES) {
  const hex = DEFAULT_HEX[r].toLowerCase();
  if (!(hex in HEX_TO_ROLE)) HEX_TO_ROLE[hex] = r;
}

function norm(x) {
  return String(x == null ? '' : x).trim().toLowerCase();
}

// 相对亮度（WCAG 口径，0..100）。色板设计靠它验证"明度可分"。
function luminance(hex) {
  const h = norm(hex).replace('#', '');
  if (!/^[0-9a-f]{6}$/.test(h)) throw new Error('palette: 颜色必须是 6 位 hex，收到 ' + String(hex));
  const ch = (i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return Math.round((0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4)) * 1000) / 10;
}

// 对比度（WCAG 比值，1..21）
function contrast(a, b) {
  const la = luminance(a) / 100;
  const lb = luminance(b) / 100;
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

// hex → role。未登记的颜色抛错：宁可炸，也不要一个"看起来像语义色"的野生值。
function roleOf(x) {
  const h = norm(x);
  if (h in HEX_TO_ROLE) return HEX_TO_ROLE[h];
  throw new Error('palette: 未知颜色 ' + String(x) + '，请先在默认色板登记 role');
}

function isRole(x) {
  return ROLES.indexOf(norm(x)) >= 0;
}

function checkMode(mode) {
  const m = mode == null ? 'normal' : norm(mode);
  if (MODES.indexOf(m) < 0) throw new Error('palette: 未知色板 ' + String(mode) + '，可用 ' + MODES.join('/'));
  return m;
}

function normRole(x) {
  const role = isRole(x) ? norm(x) : roleOf(x);
  if (!(role in DEFAULT_HEX)) throw new Error('palette: 默认色板缺 role ' + role);
  return role;
}

// 该色板是否自己覆盖了这个角色（false = 回落到默认色板）
function isOverridden(role, mode) {
  const m = checkMode(mode);
  if (m === 'normal') return true;
  return normRole(role) in OVERRIDES[m];
}

function resolve(x, mode) {
  const m = checkMode(mode);
  const role = normRole(x);
  if (m === 'normal') return DEFAULT_HEX[role];
  const ov = OVERRIDES[m];
  return (role in ov) ? ov[role] : DEFAULT_HEX[role];
}

// 时间域提示：红绿坍缩时这是唯一的备用通道
function flashOf(x) {
  const role = normRole(x);
  return (role in FLASH) ? FLASH[role] : null;
}

function byRole(mode) {
  const m = checkMode(mode);
  const out = {};
  for (const r of ROLES) out[r] = resolve(r, m);
  return out;
}

function coverage(mode) {
  const m = checkMode(mode);
  if (m === 'normal') return { mode: m, covered: ROLES.slice(), fallback: [] };
  const covered = ROLES.filter((r) => r in OVERRIDES[m]);
  return { mode: m, covered, fallback: ROLES.filter((r) => !(r in OVERRIDES[m])) };
}

// 明度下限：只抬"进行中"的态，不抬终止态。
//   terminal=true 时原样返回（0 必须能到 0，否则"灯灭了 = 结束了"这个信号消失）。
function lift(p, floor, terminal) {
  const v = Number(p);
  if (!Number.isFinite(v)) throw new Error('palette: lift 需要有限数值，收到 ' + String(p));
  const f = Math.min(Math.max(Number(floor) || 0, 0), 100);
  if (terminal || f === 0) return Math.min(Math.max(v, 0), 100);
  return Math.min(Math.max(f + (v * (100 - f)) / 100, 0), 100);
}

function describe(mode) {
  const m = checkMode(mode);
  return {
    mode: m,
    roles: ROLES.length,
    // 该色板下"必须靠明度可分"的三元组；测试与文档都引用它
    keyLadder: ['focus', 'break', 'abort'].map((r) => ({ role: r, hex: resolve(r, m), l: luminance(resolve(r, m)) })),
    flashRoles: Object.keys(FLASH),
    coverage: coverage(m)
  };
}

module.exports = {
  ROLE,
  ROLES,
  CRITICAL,
  FLASH,
  DEFAULT_HEX,
  MODES,
  HEX_TO_ROLE,
  luminance,
  contrast,
  roleOf,
  isRole,
  isOverridden,
  resolve,
  flashOf,
  byRole,
  coverage,
  lift,
  describe
};
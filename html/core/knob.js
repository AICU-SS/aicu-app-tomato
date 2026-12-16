// core/knob.js — 无极调档的 APP 级入口：值从哪来，档在哪定
//
// 问题（用户原话）：无极调档能不能在固件里做成一个单独的抽象模块，并给用户一个
// 自行调整的开关。随后收窄范围：**先不考虑硬件旋钮调无极，先在软件上给它一个可能性，
// 属于 APP 级，固件上留一个接入口。**
//
// 所以本模块只做三件事，且都不碰硬件：
//  1. **值源无关**。谁给的都行（APP 下发 / 日光包络 / 将来的旋钮），统一从 `set` 进。
//     硬件旋钮以后接进来，只是多一个 source，不改这里一行。
//  2. **档位表决定无极还是分段**。表空 = 连续；表满 = 吸附。不做两个模块——
//     两边的滞回、容差、掉电默认值各写一遍，永远对不齐。
//  3. **离散语义拒收连续值**。档位/级别这类要复现的东西，必须吸附到可枚举点；
//     否则双控对不齐、快照被噪声淹没、事后说不清"那晚开的是第几档"。
//
// 三条硬约束：
//  1. **无极值必须带租期**。APP 随手拖一次，不能变成永久覆盖自动策略。
//     APP 有天然的"结束"（松手/关页），硬件旋钮没有——这正是先做 APP 级的理由。
//  2. **离散消费者 + 空档位表 = 配置冲突，必须报错**，不能静默降级成连续。
//  3. **`hardwareDetent` 是器件事实，不是配置项**。未接硬件时是 `null`，不是 `false`：
//     填 false 会在将来接上真旋钮时被误判成"顺滑无段落"。

'use strict';

const EPS = 1e-9;
const DEFAULT_HYSTERESIS = 0.2;    // 相对**段距**的比例；8 段时段距 0.125 → 死区 0.025（约占段距 1/5）

function clamp01(x) {
  const n = Number(x);
  if (!isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function fail(code, msg) {
  const e = new Error(msg);
  e.code = code;
  return e;
}

// 档位表校验：递增、都在 0..1、非空时至少两点
function validateTable(detents) {
  if (!Array.isArray(detents)) return { ok: false, reason: 'not-array' };
  if (detents.length === 0) return { ok: true, reason: 'continuous' };
  if (detents.length === 1) return { ok: false, reason: 'single-point' };
  for (let i = 0; i < detents.length; i++) {
    const v = detents[i];
    if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > 1) {
      return { ok: false, reason: 'out-of-range@' + i };
    }
    if (i > 0 && v <= detents[i - 1] + EPS) return { ok: false, reason: 'not-increasing@' + i };
  }
  return { ok: true, reason: 'detented' };
}

function nearestIndex(t, detents) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < detents.length; i++) {
    const d = Math.abs(detents[i] - t);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// 吸附 + 滞回：只有越过"中点 + 死区"才换档，避免手停在边界来回跳
// （和电路里施密特触发器同一件事：单阈值在噪声附近反复翻转，双阈值才稳）
function snapIndex(t, detents, hysteresis, curIndex) {
  const best = nearestIndex(t, detents);
  if (curIndex < 0 || curIndex >= detents.length || best === curIndex) return best;
  // 死区以"段距的比例"定义：越靠近边界越该保持，越过后才换
  const gap = Math.abs(detents[best] - detents[curIndex]);
  const boundary = (detents[curIndex] + detents[best]) / 2;
  if (Math.abs(t - boundary) < hysteresis * gap) return curIndex;
  return best;
}

function createKnob(spec) {
  spec = spec || {};
  const detents = (spec.detents || []).slice();
  const v = validateTable(detents);
  if (!v.ok) throw fail('E_KNOB_BAD_TABLE', '档位表非法：' + v.reason);

  const hysteresis = typeof spec.hysteresis === 'number' ? spec.hysteresis : DEFAULT_HYSTERESIS;
  const defaultT = clamp01(spec.defaultT || 0);
  const ambientT = spec.ambientT === undefined ? null : clamp01(spec.ambientT);
  const clock = typeof spec.now === 'function' ? spec.now : () => Date.now();

  const mode = detents.length === 0 ? 'continuous' : 'detented';
  // 未接硬件时为 null（不是 false）——false 会被误读成"顺滑无段落"
  const hardwareDetent = spec.hardwareDetent === undefined ? null : spec.hardwareDetent;

  let kind = 'continuous';                 // 消费者语义：continuous | discrete
  let rawT = defaultT;
  // index = -1 表示"还没有被定位过"。第一次 set 必须直接吸附，不能被滞回拦住——
  // 否则 defaultT=0 会被当成"你已经在第 0 档"，第一次转动要越过一整个死区才动。
  let index = -1;
  let source = { go: 'default', id: null };
  let expiresAt = null;

  function fallbackT() {
    return ambientT === null ? defaultT : ambientT;
  }

  function apply(raw, opts) {
    opts = opts || {};
    const t = clamp01(raw);
    rawT = t;
    if (detents.length) {
      index = snapIndex(t, detents, hysteresis, index);
      return detents[index];
    }
    index = -1;
    return t;
  }

  const knob = {
    // 消费者声明自己吃哪种量。discrete 必须有档位表，否则报错——不能静默降级。
    bind(k) {
      if (k !== 'continuous' && k !== 'discrete') throw fail('E_KNOB_BAD_KIND', '未知消费者类型：' + k);
      if (k === 'discrete' && detents.length === 0) {
        throw fail('E_KNOB_DISCRETE_NEEDS_DETENTS', '离散语义必须有档位表，空表会退化成无极');
      }
      kind = k;
      return knob;
    },

    // 值源入口。硬件旋钮将来也从这里进，只是 source.go 变成 'hardware'。
    set(opts) {
      opts = opts || {};
      const t = apply(opts.t);
      source = { go: opts.source || 'app', id: opts.id || null };
      // 租期：null = 不过期（仅限 ambient/default 这类系统源）
      expiresAt = typeof opts.ttl === 'number' && opts.ttl >= 0 ? clock() + opts.ttl : null;
      return t;
    },

    nudge(opts) {
      opts = opts || {};
      const base = knob.valueAt(clock()).t;
      return knob.set({ t: base + (Number(opts.delta) || 0), ttl: opts.ttl, source: opts.source || 'app', id: opts.id });
    },

    // 松手 / 关页面：结束租期，回落到 ambient 或默认
    release() {
      rawT = fallbackT();
      index = -1;
      source = { go: 'default', id: null };
      expiresAt = null;
      return knob.state();
    },

    valueAt(nowMs) {
      const now = typeof nowMs === 'number' ? nowMs : clock();
      const expired = expiresAt !== null && now > expiresAt;
      const t = expired ? fallbackT() : rawT;
      const idx = detents.length ? (expired || index < 0 ? nearestIndex(t, detents) : index) : -1;
      return { t: detents.length ? detents[idx] : t, index: idx, expired };
    },

    state() {
      const now = clock();
      const val = knob.valueAt(now);
      return {
        mode,
        kind,
        count: detents.length,
        hardwareDetent,
        t: val.t,
        rawT,                                  // 吸附前的原始值：离散消费者不该读它
        index: val.index,
        source,
        expiresAt,
        remaining: expiresAt === null ? null : Math.max(0, expiresAt - now),
        expired: val.expired
      };
    },

    // 只读快照，便于上层做诊断
    table() {
      return detents.slice();
    }
  };

  return knob;
}

// 8 段：与 07 的 pairing.quantize 同一套划分（第 i 段覆盖 [i/n,(i+1)/n)）。
// **吸附点取段中心而不是段边界**——边界是两段的公共点，拿它当代表值会让第 0 段
// 的代表位置变成 0、第 1 段变成 1/n，落码时和 pairing 的段号对不上（见 CHANGELOG）。
function evenDetents(n) {
  if (!Number.isInteger(n) || n < 2) throw fail('E_KNOB_BAD_TABLE', '段数至少为 2：' + n);
  const out = [];
  for (let i = 0; i < n; i++) out.push(Number(((i + 0.5) / n).toFixed(6)));
  return out;
}

module.exports = {
  createKnob,
  evenDetents,
  validateTable,
  snapIndex,
  nearestIndex,
  clamp01,
  DEFAULT_HYSTERESIS
};
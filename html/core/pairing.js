// core/pairing.js — 设备标签与加入：霍尔贴一下 + 8 段亮度 + 户内扁平
//
// 定位：`doc/🟠-decision/07-设备标签与一灯一会话.md`、`doc/🔵-physical/05-接收通道增补.md`。
//
// 三条判断（用户 2026-12-16 拍板）：
//
//   1. **控制面走 B：户内扁平**。加入这一户即可控制，不再区分"同账号 control / 跨账号 request"。
//      但"未加入"仍是 request——门锁还在，只是户内没有等级。
//   2. **配对凭证用霍尔贴一下**，不用旋钮。理由：贴一下即完成，不用拧、不用看闪码、不用容差带；
//      而且它天然证明"有人站在这盏灯前"（物理在场），这是临时码唯一要证明的事。
//   3. **旋钮保留 8 段，但只做手动亮度**。配对不走它，所以它不在配对模式时读值不产生任何事件——
//      孩子转一下不会打断任何人的会话（这正是放弃"固定档位"换来的）。
//
// 铁律：零 wx.* / 零浏览器 / 零网络 / 零定时器；时钟与随机盐由调用方注入。

'use strict';

// 亮度段数（用户拍板：8 段）
const SEGMENTS = 8;
// 段边界不稳带：落在边界 ±6% 内不猜最近段，报 unstable（宁可不认，不乱认）
const RIM = 0.06;
// 贴一下的凭证时效：5 分钟，一次一用
const TAP_TTL = 5 * 60 * 1000;
// 最多尝试次数（失败即作废，重贴）
const MAX_TRIES = 3;
// 亮度下限：0 段也不许全灭（灯是给人看的，灭了等于坏了）
const MIN_BRIGHTNESS = 0.06;

const SURFACE = Object.freeze({ CONTROL: 'control', REQUEST: 'request', DENY: 'deny' });

const TAP_REASON = Object.freeze({
  EXPIRED: 'tap-expired',
  USED: 'tap-used',
  MISMATCH: 'tap-mismatch',
  EXHAUSTED: 'tap-exhausted',
  BAD: 'tap-bad'
});

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function isStr(v) { return typeof v === 'string' && v.length > 0; }
function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

// ── 8 段：旋钮读数 → 段号 ──────────────────────────────────────────────
// 人拧不准，所以每段占 1/8 圈，且段边界留不稳带：落在带上返回 stable=false，
// 调用方应保持原档不动，而不是"猜最近的一段"（猜错会让人以为旋钮坏了）。
function quantize(raw, segments) {
  const n = isNum(segments) && segments > 1 ? Math.floor(segments) : SEGMENTS;
  if (!isNum(raw)) return null;
  const v = clamp01(raw);
  const pos = v * n;                 // 落在 [0, n)
  const seg = Math.min(n - 1, Math.floor(pos));
  const frac = pos - seg;            // 段内相对位置 0..1
  const edge = Math.min(frac, 1 - frac) < RIM;  // 太靠近任一边界
  // 第 0 段的下边界（pos≈0）与最后一段的上边界（pos≈n）也是边界
  const atOuter = (seg === 0 && frac < RIM) || (seg === n - 1 && frac > 1 - RIM);
  return { seg: seg, frac: frac, stable: !(edge || atOuter) };
}

// 段号 → 亮度（0..1）。感知均匀用平方曲线：低档拉开差距，高档不致于刺眼。
function brightnessOf(seg, segments) {
  const n = isNum(segments) && segments > 1 ? Math.floor(segments) : SEGMENTS;
  const s = isNum(seg) ? Math.max(0, Math.min(n - 1, Math.floor(seg))) : 0;
  const t = s / (n - 1);             // 0..1
  return MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * t * t;
}

// 段号循环推进：按键也能调档（零引脚方案），环绕到头回到另一端，永远转不出去
function nextLevel(cur, dir, segments) {
  const n = isNum(segments) && segments > 1 ? Math.floor(segments) : SEGMENTS;
  const s = isNum(cur) ? Math.floor(cur) : 0;
  const d = dir === -1 ? -1 : 1;
  return ((s + d) % n + n) % n;
}

// ── 霍尔"贴一下"：一次性在场凭证 ──────────────────────────────────────
// 灯进入配对窗口时生成一张凭证；人把磁贴贴上 → 设备把 code 报给 App → App 用它加入户。
// 码不进任何持久存储：用完即废，过期即废，错 3 次即废。
function createTap(p) {
  const o = isObj(p) ? p : {};
  const now = isNum(o.now) ? o.now : 0;
  if (!isStr(o.deviceId) || !isStr(o.nonce)) {
    return { ok: false, reason: TAP_REASON.BAD, tap: null };
  }
  const code = String(o.nonce).slice(0, 6).toUpperCase();
  return {
    ok: true,
    reason: null,
    tap: {
      deviceId: o.deviceId,
      code: code,
      issuedAt: now,
      expiresAt: now + (isNum(o.ttlMs) ? o.ttlMs : TAP_TTL),
      used: false,
      tries: 0
    }
  };
}

function verifyTap(tap, probe, opts) {
  const o = opts || {};
  const now = isNum(o.now) ? o.now : 0;
  if (!isObj(tap) || !isStr(tap.code)) return { ok: false, reason: TAP_REASON.BAD };
  if (tap.used === true) return { ok: false, reason: TAP_REASON.USED };
  if (isNum(tap.expiresAt) && now > tap.expiresAt) return { ok: false, reason: TAP_REASON.EXPIRED };
  if (isNum(tap.tries) && tap.tries >= MAX_TRIES) return { ok: false, reason: TAP_REASON.EXHAUSTED };
  const p = isObj(probe) ? probe : {};
  if (isStr(p.deviceId) && p.deviceId !== tap.deviceId) return { ok: false, reason: TAP_REASON.MISMATCH };
  if (!isStr(p.code) || String(p.code).toUpperCase() !== tap.code) {
    return { ok: false, reason: TAP_REASON.MISMATCH, tries: (tap.tries || 0) + 1 };
  }
  return { ok: true, reason: null, deviceId: tap.deviceId };
}

// 用掉这张凭证：一次一用，不许复用（否则昨天贴的那张就是永久后门）
function consumeTap(tap, opts) {
  const o = opts || {};
  const v = verifyTap(tap, o.probe, o);
  if (!v.ok) return { ok: false, reason: v.reason, tap: v.tries ? Object.assign({}, tap, { tries: v.tries }) : tap };
  return { ok: true, reason: null, tap: Object.assign({}, tap, { used: true }) };
}

// ── 控制面（B：户内扁平）────────────────────────────────────────────
// 门锁还在（未加入户 = 只能申请），但户内没有等级：同一户的手机与物理键一样能改。
function canControlPoint(point, ctx) {
  const c = isObj(ctx) ? ctx : {};
  if (!isObj(point) || !isStr(point.id)) return { ok: false, surface: SURFACE.DENY, reason: 'bad-point' };
  if (point.kind === 'button') {
    return { ok: true, surface: SURFACE.CONTROL, reason: null };   // 能按到就在现场
  }
  if (point.kind !== 'app') {
    return { ok: false, surface: SURFACE.DENY, reason: 'unknown-point-kind' };  // 不猜
  }
  if (!isStr(point.householdId)) {
    return { ok: false, surface: SURFACE.REQUEST, reason: 'not-joined' };
  }
  if (!isStr(c.householdId) || point.householdId !== c.householdId) {
    return { ok: false, surface: SURFACE.REQUEST, reason: 'cross-household' };
  }
  return { ok: true, surface: SURFACE.CONTROL, reason: null };
}

module.exports = {
  SEGMENTS,
  RIM,
  TAP_TTL,
  MAX_TRIES,
  MIN_BRIGHTNESS,
  SURFACE,
  TAP_REASON,
  quantize,
  brightnessOf,
  nextLevel,
  createTap,
  verifyTap,
  consumeTap,
  canControlPoint
};
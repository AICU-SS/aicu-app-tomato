// core/idle-window.js — 主 App 长占用期间，副 App 什么时候能挤进来
//
// 问题（用户原话）：番茄灯要工作 25 分钟，这期间别的 App 想提醒一句，只能被拒（`slot-busy`）。
// 但 25 分钟里有一段时间灯本来就在暗下去——那段时间插一句提示，不会打断任何人的专注。
//
// 所以不是"能不能抢"，而是"什么时候插不疼"。判据只有一个：**灯此刻本来就不亮**。
// 亮度低于阈值 → 主 App 自己也不指望这束光 → 副 App 借用这几秒，用户感知不到中断。
//
// 三条硬约束：
//  1. **不推迟主 App 的结束时间**。插入是"借位"，不是"插队"。25 分钟必须还是 25 分钟。
//  2. **不改主 App 的曲线**。插入只叠加（modifier），主 App 的 anchor 不动、不重锚。
//  3. **借不到就不借**。窗口不够长时给 `after`（主 App 结束后多久），而不是硬塞进半截窗口。

'use strict';

const lightLib = require('./light');

const DEFAULT_THRESHOLD = 8;      // 感知亮度低于此值算"静默"（0–100 标度，8 已接近熄灭）
const DEFAULT_MIN_WINDOW = 60000; // 短于 1 分钟的窗口不值得借：插进去也读不完整
const ALARM_PRIO = 100;           // 与 app-manifest PRIO.ALARM 对齐

// 采样步长：静默段边界的精度。25 分钟用 1 秒步长 = 1500 次求值，一次性算不算负担。
const STEP_MS = 1000;

function createIdleWindow(spec) {
  const s = spec || {};
  const curve = s.curve || {};
  const duration = s.duration;
  if (typeof duration !== 'number' || duration <= 0) {
    throw new Error('idle-window 需要正的 duration');
  }
  const threshold = typeof s.threshold === 'number' ? s.threshold : DEFAULT_THRESHOLD;
  const minWindowMs = typeof s.minWindowMs === 'number' ? s.minWindowMs : DEFAULT_MIN_WINDOW;
  const step = typeof s.stepMs === 'number' && s.stepMs > 0 ? s.stepMs : STEP_MS;

  // 借 light 的求值，不自己再写一遍线性插值——
  // steps 曲线（分段跳变）自己算会算错，而那是预设里真实存在的形状。
  const light = lightLib.createLight({
    id: 'idle-probe',
    curve: curve,
    duration: duration,
    startedAt: 0
  });

  function perceptualAt(t) {
    return lightLib.evaluateAt(light, t);
  }

  // 静默段：亮度连续低于阈值的区间。左闭右开，[start, end)。
  function segments() {
    const out = [];
    let open = -1;
    for (let t = 0; t <= duration; t += step) {
      const silent = perceptualAt(Math.min(t, duration)) < threshold;
      if (silent && open < 0) open = t;
      if (!silent && open >= 0) { out.push({ start: open, end: t }); open = -1; }
    }
    // 扫到结尾还在静默 → 收尾。这一步不能省：ramp 收到 0 的曲线，静默段一直延续到 duration。
    if (open >= 0) out.push({ start: open, end: duration });
    return out.filter((w) => w.end > w.start);
  }

  // 当前时刻处在静默段的哪一段里
  function at(t) {
    const p = perceptualAt(t);
    const seg = segments().find((w) => t >= w.start && t < w.end) || null;
    return { perceptual: p, silent: p < threshold, segment: seg };
  }

  // 借位计划。
  //  needMs：副 App 需要多长（提示音/闪一次的总时长）
  //  at：打算从什么时候开始（默认"现在"由调用方给）
  //  priority：副 App 的优先级，ALARM 级不受窗口约束（那是"出事要立刻让人知道"）
  function plan(opts) {
    const o = opts || {};
    const needMs = o.needMs;
    const at0 = typeof o.at === 'number' ? o.at : 0;
    const prio = typeof o.priority === 'number' ? o.priority : 0;

    if (typeof needMs !== 'number' || needMs <= 0) {
      return { ok: false, mode: 'none', reason: 'bad-need', needMs: needMs };
    }

    // 宿主中断级：不协商。它本来就有权盖掉一切，窗口讨论对它不成立。
    if (prio >= ALARM_PRIO) {
      return { ok: true, mode: 'preempt', start: at0, end: at0 + needMs, reason: 'alarm' };
    }

    const segs = segments();
    if (segs.length === 0) {
      // 全程都亮着：不是"挤不进去"，是"这段时间挤进去会疼"。等主 App 结束。
      return {
        ok: false, mode: 'after', start: duration, end: duration + needMs,
        reason: 'no-silent-window', waitedMs: duration - at0
      };
    }

    // 从 at0 起找第一个放得下的窗口
    for (const w of segs) {
      const start = Math.max(w.start, at0);
      const room = w.end - start;
      if (room >= Math.max(needMs, minWindowMs)) {
        return {
          ok: true, mode: 'borrow', start: start, end: start + needMs,
          window: { start: w.start, end: w.end }, roomMs: room, reason: 'silent-window'
        };
      }
    }

    // 有静默段但都放不下 → 等结束，别硬塞半截
    return {
      ok: false, mode: 'after', start: duration, end: duration + needMs,
      reason: 'window-too-short', waitedMs: duration - at0
    };
  }

  return {
    duration: duration,
    threshold: threshold,
    minWindowMs: minWindowMs,
    segments: segments,
    at: at,
    plan: plan,
    // 借位期间主 App 的剩余时间不变——这是可断言的不变量，不是描述
    endsAt: duration
  };
}

module.exports = {
  createIdleWindow,
  DEFAULT_THRESHOLD,
  DEFAULT_MIN_WINDOW,
  ALARM_PRIO
};
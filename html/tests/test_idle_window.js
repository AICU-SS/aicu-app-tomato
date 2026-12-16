// tests/test_idle_window.js — 长占用期间副 App 的空闲窗口
//
// 一句话：不是"能不能抢"，是"什么时候插不疼"。
// 判据只有一条——灯此刻本来就不亮。所以测试也围着这一条：
// 亮着的时候一律不许借，暗下去之后借多少都不能动主 App 的结束时间。
//
// 覆盖：S 静默段识别（4） / P 借位计划（5） / I 不变量（2）

'use strict';

const path = require('path');
const I = require(path.join(__dirname, '..', 'core', 'idle-window'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

const MIN = 60000;
const RAMP_DOWN = { type: 'ramp', from: 40, to: 0 };   // 25 分钟从 40 缓降到 0
const STEADY = { type: 'hold', from: 50, to: 50 };     // 全程常亮
const DARK = { type: 'hold', from: 0, to: 0 };         // 全程不亮

// ── S. 静默段识别 ─────────────────────────────────────────────────────

t('S1 ramp 40→0：静默段落在末段，约最后 20%（亮度从 40 降到 8 之前的都在亮）', () => {
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN });
  const segs = w.segments();
  eq(segs.length, 1);
  // 40→0 线性，亮度 8 出现在进度 1 - 8/40 = 0.8 → 第 20 分钟
  const startMin = segs[0].start / MIN;
  ok(startMin > 19.5 && startMin < 20.5, '静默段起点应约在第 20 分钟，实际 ' + startMin.toFixed(2));
  eq(segs[0].end, 25 * MIN, '要一直静默到结束');
});

t('S2 常亮 50：没有静默段（不是"挤不进去"，是"挤进去会疼"）', () => {
  const w = I.createIdleWindow({ curve: STEADY, duration: 25 * MIN });
  eq(w.segments().length, 0);
});

t('S3 全程为 0：整段都是窗口', () => {
  const w = I.createIdleWindow({ curve: DARK, duration: 25 * MIN });
  const segs = w.segments();
  eq(segs.length, 1);
  eq(segs[0].start, 0);
  eq(segs[0].end, 25 * MIN);
});

t('S4 steps 分段曲线：几段暗就报几个窗口（复用 light 的求值，不自己插值）', () => {
  // 5 分钟暗 → 5 分钟亮 → 5 分钟暗。
  // 注意 steps 的字段名：`at` 是**生命周期比例**（0–1），`value` 是感知亮度——不是 {at: 毫秒, perceptual}。
  // 第一版按毫秒写，`at: 300000` 永远是「已过」，整条曲线被判成一律取最后一段，于是全程算暗。
  const steps = { type: 'step', steps: [
    { at: 0, value: 0 },
    { at: 0.3333, value: 60 },
    { at: 0.6667, value: 0 }
  ] };
  const w = I.createIdleWindow({ curve: steps, duration: 15 * MIN });
  const segs = w.segments();
  eq(segs.length, 2, JSON.stringify(segs));
  ok(segs[0].start === 0);
  ok(segs[1].end === 15 * MIN);
});

// ── P. 借位计划 ───────────────────────────────────────────────────────

t('P1 正常借位：落在静默段里，起止都在窗口内', () => {
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN });
  const r = w.plan({ needMs: 8000, at: 21 * MIN, priority: 20 });
  eq(r.ok, true);
  eq(r.mode, 'borrow');
  ok(r.start >= 20 * MIN, '不能早于静默段');
  ok(r.end <= 25 * MIN, '不能越界');
  eq(r.end - r.start, 8000);
});

t('P2 常亮期间要插：给 after，而不是硬塞（并说明要等多久）', () => {
  const w = I.createIdleWindow({ curve: STEADY, duration: 25 * MIN });
  const r = w.plan({ needMs: 8000, at: 5 * MIN, priority: 20 });
  eq(r.ok, false);
  eq(r.mode, 'after');
  eq(r.start, 25 * MIN, '主 App 结束后');
  eq(r.waitedMs, 20 * MIN);
});

t('P3 ALARM 级不协商：不看窗口，直接盖（它是"出事要立刻让人知道"）', () => {
  const w = I.createIdleWindow({ curve: STEADY, duration: 25 * MIN });
  const r = w.plan({ needMs: 3000, at: 5 * MIN, priority: I.ALARM_PRIO });
  eq(r.ok, true);
  eq(r.mode, 'preempt');
  eq(r.start, 5 * MIN);
});

t('P4 窗口有但太短：不硬塞半截，等结束', () => {
  // 最后 2 分钟才暗下去；提醒要 3 分钟 → 放不下
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN, minWindowMs: 60000 });
  const r = w.plan({ needMs: 3 * MIN, at: 23 * MIN, priority: 20 });
  eq(r.ok, false);
  eq(r.mode, 'after');
  eq(r.reason, 'window-too-short');
});

t('P5 从很早就要插：自动挪到最近的静默段，不因为"现在不行"就放弃', () => {
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN });
  const r = w.plan({ needMs: 5000, at: 2 * MIN, priority: 20 });
  eq(r.ok, true);
  eq(r.mode, 'borrow');
  ok(r.start > 19 * MIN, '应被挪到末段，实际 ' + (r.start / MIN).toFixed(1) + ' 分');
});

// ── I. 不变量 ─────────────────────────────────────────────────────────

t('I1 借位不推迟主 App 结束：不管借几次、借多长，endsAt 永远是 duration', () => {
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN });
  eq(w.endsAt, 25 * MIN);
  for (const need of [1000, 30000, 4 * MIN]) {
    w.plan({ needMs: need, at: 21 * MIN, priority: 20 });
    eq(w.endsAt, 25 * MIN, '借 ' + need + 'ms 之后仍然 25 分钟');
  }
});

t('I2 计划是纯函数：同一输入反复算结果一致（不累积状态）', () => {
  const w = I.createIdleWindow({ curve: RAMP_DOWN, duration: 25 * MIN });
  const a = JSON.stringify(w.plan({ needMs: 8000, at: 21 * MIN, priority: 20 }));
  const b = JSON.stringify(w.plan({ needMs: 8000, at: 21 * MIN, priority: 20 }));
  eq(a, b);
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
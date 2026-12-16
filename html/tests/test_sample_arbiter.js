// tests/test_sample_arbiter.js — 采样窗口与调光窗口的统一分配
//
// 依据：apps/RECORD-SPEC.md §5；aicu-ss/knowledge/B-电子工程/B11 §3.4
//
// 覆盖：A 窗口可行性（单周期 / 跨周期 / 不可行） / B 让路与预算

'use strict';

const path = require('path');
const A = require(path.join(__dirname, '..', 'core', 'sample-arbiter'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function near(a, b, tol, msg) {
  if (Math.abs(a - b) > (tol === undefined ? 1e-6 : tol)) {
    throw new Error((msg || '') + ' 期望≈' + b + ' 实际=' + a);
  }
}

// ===== A. 窗口 =====
t('A1 duty=0：整周期都是暗的，任何窗口塞得下', () => {
  const p = A.planWindows({ freqHz: 1000, duty: 0, windowMs: 0.3 });
  eq(p.feasible, true);
  near(p.periodMs, 1);
  near(p.darkMs, 1);
  eq(p.cyclesNeeded, 1);
});

t('A2 duty=50 / 1kHz：暗 0.5ms，要 0.3ms → 单周期可行，窗口从灭灯处开始', () => {
  const p = A.planWindows({ freqHz: 1000, duty: 50, windowMs: 0.3 });
  eq(p.feasible, true);
  eq(p.cyclesNeeded, 1);
  near(p.windows[0].startMs, 0.5);
  near(p.windows[0].lenMs, 0.3);
});

t('A3 单周期放不下 → 跨周期累积，cyclesNeeded 给够', () => {
  const p = A.planWindows({ freqHz: 1000, duty: 50, windowMs: 1.2 });
  eq(p.feasible, true);
  eq(p.cyclesNeeded, 3);
});

t('A4 duty=100：一个暗窗口都没有 → 不可行（必须让路或插空）', () => {
  const p = A.planWindows({ freqHz: 1000, duty: 100, windowMs: 0.2 });
  eq(p.feasible, false);
  eq(p.darkMs, 0);
  eq(p.cyclesNeeded, Infinity);
});

t('A5 不需要窗口时不产出窗口', () => {
  const p = A.planWindows({ freqHz: 1000, duty: 80, windowMs: 0 });
  eq(p.feasible, true);
  eq(p.windows.length, 0);
});

// ===== B. 让路与预算 =====
t('B1 补偿光要留 30% 暗 → duty 80 被钳到 70，且标记 clamped', () => {
  const s = A.superpose(80, 0.3);
  eq(s.clamped, true);
  near(s.duty, 70);
});

t('B2 本来就够暗时不钳', () => {
  const s = A.superpose(40, 0.3);
  eq(s.clamped, false);
  near(s.duty, 40);
});

t('B3 每秒暗时长预算：1kHz / duty50 → 500ms/s 可用', () => {
  const b = A.budget({ freqHz: 1000, duty: 50, needMsPerSecond: 200 });
  near(b.darkPerSecondMs, 500);
  eq(b.feasible, true);
});

t('B4 需求超过预算 → 不可行（要降 duty 或提频）', () => {
  const b = A.budget({ freqHz: 1000, duty: 50, needMsPerSecond: 600 });
  eq(b.feasible, false);
  ok(b.utilization > 1, '利用率应 > 1');
});

console.log(`# pass ${pass} / ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
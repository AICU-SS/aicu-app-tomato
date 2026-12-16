// tests/test_light.js — 光原语与 App 预设回归
//
// 依据：apps/README.md §4（两个数值口径）· §5（曲线类型）· §7（App 清单）
//       aicu-ss/knowledge/B-电子工程/B11-方波与占空比.md §3.1
//
// 覆盖：A 数值口径（感知↔占空比↔电平）/ B 六类曲线求值 / C 生命周期
//       D 下发指令 / E App 预设（换皮成立性）
//
// 铁律：零真实定时器，全部用显式 t。

'use strict';

const path = require('path');
const L = require(path.join(__dirname, '..', 'core', 'light'));
const P = require(path.join(__dirname, '..', 'core', 'app-presets'));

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
  if (Math.abs(a - b) > (tol === undefined ? 0.1 : tol)) {
    throw new Error((msg || '') + ' 期望≈' + b + ' 实际=' + a + ' 容差=' + tol);
  }
}

// ===== A 数值口径 =====
t('A1 感知 0 → 占空比 0', () => eq(L.perceptualToDuty(0), 0));
t('A2 感知 100 → 占空比 100', () => eq(L.perceptualToDuty(100), 100));
t('A3 感知 50 → 占空比 ≈21.8%（"看起来一半"只要两成）', () => near(L.perceptualToDuty(50), 21.76, 0.1));
t('A4 占空比 50 → 感知 ≈73%（"调一半"看着有七成）', () => near(L.dutyToPerceptual(50), 72.98, 0.3));
t('A5 感知→占空比→感知 可逆', () => {
  for (const p of [0, 10, 25, 50, 75, 100]) near(L.dutyToPerceptual(L.perceptualToDuty(p)), p, 1e-6);
});
t('A6 占空比 21.76% → 10 bit 第 223 级', () => eq(L.dutyToLevel(21.76), 223));
t('A7 不足半级归 0（死区）', () => {
  eq(L.dutyToLevel(0), 0);
  eq(L.dutyToLevel(0.02), 0);   // 0.02% → 0.20 级 → 四舍五入到 0
});
t('A8 感知 50 一步到电平 = 223', () => eq(L.perceptualToLevel(50), 223));
t('A9 电平 1023 → 占空比 100', () => eq(L.levelToDuty(1023), 100));
t('A10 越界输入被钳住', () => {
  eq(L.perceptualToDuty(-20), 0);
  eq(L.perceptualToDuty(300), 100);
  eq(L.dutyToLevel(-5), 0);
});

// ===== B 六类曲线 =====
t('B1 hold 恒定', () => {
  const l = L.createLight({ curve: { type: L.CURVE.HOLD, from: 40 }, duration: 0 });
  eq(L.evaluateAt(l, 0), 40);
  eq(L.evaluateAt(l, 9e6), 40);
});
t('B2 ramp 起点/中点/终点', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 100, to: 0 }, duration: 1000 });
  eq(L.evaluateAt(l, 0), 100);
  eq(L.evaluateAt(l, 500), 50);
  eq(L.evaluateAt(l, 1000), 0);
});
t('B3 ramp 超时后钳在终点', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 100, to: 0 }, duration: 1000 });
  near(L.evaluateAt(l, 5000), 0, 1e-9);
});
t('B4 sine 从中间起，四分之一周期到顶', () => {
  const l = L.createLight({ curve: { type: L.CURVE.SINE, from: 0, to: 100, period: 4000 }, duration: 0 });
  near(L.evaluateAt(l, 0), 50, 1e-9);
  near(L.evaluateAt(l, 1000), 100, 1e-9);
  near(L.evaluateAt(l, 2000), 50, 1e-9);
  near(L.evaluateAt(l, 3000), 0, 1e-9);
});
t('B5 breathe 与 sine 同口径但更缓（四分之一处是 50 而非 100）', () => {
  const l = L.createLight({ curve: { type: L.CURVE.BREATHE, from: 0, to: 100, period: 4000 }, duration: 0 });
  near(L.evaluateAt(l, 0), 0, 1e-9);
  near(L.evaluateAt(l, 1000), 50, 1e-9);
  near(L.evaluateAt(l, 2000), 100, 1e-9);
});
t('B6 blink 前半亮后半灭', () => {
  const l = L.createLight({ curve: { type: L.CURVE.BLINK, from: 0, to: 100, period: 1000, onRatio: 0.5 }, duration: 0 });
  eq(L.evaluateAt(l, 0), 100);
  eq(L.evaluateAt(l, 499), 100);
  eq(L.evaluateAt(l, 500), 0);
  eq(L.evaluateAt(l, 999), 0);
  eq(L.evaluateAt(l, 1000), 100);
});
t('B7 step 取当前段（按生命周期比例）', () => {
  const l = L.createLight({
    curve: { type: L.CURVE.STEP, from: 10, steps: [{ at: 0, value: 10 }, { at: 0.5, value: 90 }] },
    duration: 1000
  });
  eq(L.evaluateAt(l, 100), 10);
  eq(L.evaluateAt(l, 500), 90);
  eq(L.evaluateAt(l, 900), 90);
});
t('B8 未知曲线类型回落 from（不抛错）', () => {
  const l = L.createLight({ curve: { type: 'nonsense', from: 33 }, duration: 0 });
  eq(L.evaluateAt(l, 0), 33);
});

// ===== C 生命周期 =====
t('C1 有限时长会过期', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 100, to: 0 }, duration: 1000 });
  eq(L.isExpired(l, 999), false);
  eq(L.isExpired(l, 1000), true);
});
t('C2 duration=0 永不过期', () => {
  const l = L.createLight({ curve: { type: L.CURVE.HOLD, from: 50 }, duration: 0 });
  eq(L.isExpired(l, 1e12), false);
});
t('C3 progressAt 钳在 [0,1]', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 0, to: 100 }, duration: 1000, startedAt: 5000 });
  eq(L.progressAt(l, 0), 0);
  eq(L.progressAt(l, 5500), 0.5);
  eq(L.progressAt(l, 99999), 1);
});

// ===== D 下发指令 =====
t('D1 指令里的曲线用占空比口径，不是感知亮度', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 50, to: 100 }, duration: 1000 });
  const c = L.toCommand(l, 0);
  near(c.curve.from, 21.76, 0.05, '曲线起点必须已被换算成占空比');
  eq(c.curve.to, 100);
});
t('D2 指令带 PWM 口径与本帧快照', () => {
  const l = L.createLight({ curve: { type: L.CURVE.RAMP, from: 50, to: 100 }, duration: 1000 });
  const c = L.toCommand(l, 0);
  eq(c.cmd, 'light');
  eq(c.freqHz, 1000);
  eq(c.bits, 10);
  near(c.now.perceptual, 50, 1e-9);
  eq(c.now.level, 223);
});

// ===== E App 预设 =====
t('E1 预设表 12 个 App', () => eq(P.list().length, 12));
t('E2 零硬件可跑的 App 含番茄/呼吸/久坐/儿童', () => {
  const n = P.noHardware();
  ok(n.indexOf('pomodoro') >= 0, 'pomodoro');
  ok(n.indexOf('breathe') >= 0, 'breathe');
  ok(n.indexOf('sedentary') >= 0, 'sedentary');
  ok(n.indexOf('kids') >= 0, 'kids');
});
t('E3 番茄专注相：起点 100、结束 0', () => {
  const l = P.build('pomodoro', 'focus', { startedAt: 0 });
  eq(L.evaluateAt(l, 0), 100);
  eq(L.evaluateAt(l, 25 * 60 * 1000), 0);
});
t('E4 番茄中断相是红闪，不是柔和淡出', () => {
  const l = P.build('pomodoro', 'aborted', { startedAt: 0 });
  eq(l.curve.type, L.CURVE.BLINK);
  eq(l.color, '#ff2d2d');
  eq(L.evaluateAt(l, 0), 90);
  eq(L.evaluateAt(l, 200), 0);
});
t('E5 心率灯 bpm → 周期换算', () => {
  const p = P.get('heartRate');
  eq(p.modulate(60).period, 1000);
  eq(p.modulate(120).period, 500);
  eq(p.modulate(20).period, 2000);   // 越界钳到 30 bpm
  eq(p.modulate(0).period, 1000);    // 非法/缺失回落 60 bpm
});
t('E6 打卡灯 7 天封顶', () => {
  const p = P.get('checkin');
  eq(p.modulate(0).perceptual, 0);
  eq(p.modulate(7).perceptual, 100);
  eq(p.modulate(30).perceptual, 100);
});
t('E7 硬件门槛可反查（BLE → 心率灯）', () => {
  ok(P.byRequirement('BLE').indexOf('heartRate') >= 0);
  eq(P.byRequirement('GPS').length, 0);
});
t('E8 未知预设抛错而非静默', () => {
  let threw = false;
  try { P.build('no-such-app', 'run'); } catch (e) { threw = true; }
  eq(threw, true);
});

console.log(`# pass ${pass} / ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
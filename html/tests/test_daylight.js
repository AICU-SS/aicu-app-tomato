// tests/test_daylight.js — 环境光包络
//
// 用户拍板：判据 = 时间表 + 天气；作用 = 上限 + 色温一起调（夜里偏暖）。
//
// 这个模块最怕的不是算错，是**算错了看不出来**——一盏灯该亮 90 的时候亮 60，
// 用户只会觉得"今天灯有点闷"。所以断言要钉在两处：日出日落必须对得上真实天象，
// 降级必须显式说出来。
//
// 覆盖：T 日出日落（4） / E 环境光（3） / V 包络（3） / D 降级（3） / M 接线（2）

'use strict';

const path = require('path');
const D = require(path.join(__dirname, '..', 'core', 'daylight'));
const MIX = require(path.join(__dirname, '..', 'core', 'light-mixer'));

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
  if (Math.abs(a - b) > tol) throw new Error((msg || '') + ' 期望≈' + b + '±' + tol + ' 实际=' + a);
}

const BJ = { lat: 39.9, lon: 116.4, tzOffsetMin: 480 };   // 北京
const MIN = 1;

// ── T. 日出日落 ───────────────────────────────────────────────────────

t('T1 北京夏至：日出约 4:46、日落约 19:46（对得上真实天象，误差 < 10 分钟）', () => {
  const s = D.sunTimes(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)) }, BJ));
  eq(s.polar, null);
  near(s.sunriseMin, 4 * 60 + 46, 10, '日出');
  near(s.sunsetMin, 19 * 60 + 46, 10, '日落');
});

t('T2 北京冬至：日出约 7:33、日落约 16:53', () => {
  const s = D.sunTimes(Object.assign({ date: new Date(Date.UTC(2026, 11, 21)) }, BJ));
  near(s.sunriseMin, 7 * 60 + 33, 10, '日出');
  near(s.sunsetMin, 16 * 60 + 53, 10, '日落');
});

t('T3 极夜与极昼：不是异常，是真实存在的纬度——必须返回 polar 而不是 NaN', () => {
  const polarNight = D.sunTimes({ lat: 78.2, lon: 15.6, tzOffsetMin: 60, date: new Date(Date.UTC(2026, 11, 21)) });
  eq(polarNight.polar, 'night');
  eq(polarNight.sunriseMin, null);
  const polarDay = D.sunTimes({ lat: 78.2, lon: 15.6, tzOffsetMin: 60, date: new Date(Date.UTC(2026, 5, 21)) });
  eq(polarDay.polar, 'day');
});

t('T4 南半球不翻车：悉尼冬至（6 月）白天最短', () => {
  const jun = D.sunTimes({ lat: -33.9, lon: 151.2, tzOffsetMin: 600, date: new Date(Date.UTC(2026, 5, 21)) });
  const dec = D.sunTimes({ lat: -33.9, lon: 151.2, tzOffsetMin: 600, date: new Date(Date.UTC(2026, 11, 21)) });
  ok((jun.sunsetMin - jun.sunriseMin) < (dec.sunsetMin - dec.sunriseMin),
    '6 月的白天该比 12 月短：' + Math.round(jun.sunsetMin - jun.sunriseMin) + ' vs ' + Math.round(dec.sunsetMin - dec.sunriseMin));
});

// ── E. 环境光 ─────────────────────────────────────────────────────────

t('E1 正午最亮，夜里为 0', () => {
  const noon = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 12 * 60, weather: { kind: 'clear' } }, BJ));
  const night = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 23 * 60, weather: { kind: 'clear' } }, BJ));
  ok(noon.envLight > 90, '正午应 > 90，实际 ' + noon.envLight);
  eq(night.envLight, 0);
});

t('E2 日出日落时刻环境光连续为 0：不该有台阶（正弦拱起的意义）', () => {
  const s = D.sunTimes(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)) }, BJ));
  const f = D.WEATHER_FACTOR.clear;
  const before = D.envLightOf({ sun: s, weatherFactor: f, atMin: s.sunriseMin - 1 });
  const at = D.envLightOf({ sun: s, weatherFactor: f, atMin: s.sunriseMin });
  const after = D.envLightOf({ sun: s, weatherFactor: f, atMin: s.sunriseMin + 1 });
  eq(before, 0);
  eq(at, 0);
  ok(after < 1, '日出后 1 分钟应该还几乎为 0，实际 ' + after);
});

t('E3 同一个时刻，阴天比晴天暗', () => {
  const clear = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 10 * 60, weather: { kind: 'clear' } }, BJ));
  const cloudy = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 10 * 60, weather: { kind: 'cloudy' } }, BJ));
  ok(cloudy.envLight < clear.envLight, clear.envLight + ' → ' + cloudy.envLight);
});

// ── V. 包络 ───────────────────────────────────────────────────────────

t('V1 越暗：上限越低、色温越暖', () => {
  const bright = D.envelopeOf(100);
  const dim = D.envelopeOf(50);
  const dark = D.envelopeOf(0);
  ok(bright.ceil > dim.ceil && dim.ceil > dark.ceil, 'ceil 应递增：' + [bright.ceil, dim.ceil, dark.ceil].join(','));
  // warm 在 e<30 就封顶 0.7——再暖会发橙，红绿色盲下也会糊。所以取 100/50/0 三点验递增，
  // 拿 20 和 0 比会并列（都是 0.7），那不是 bug 是封顶。
  ok(bright.warm < dim.warm && dim.warm < dark.warm, 'warm 应递增：' + [bright.warm, dim.warm, dark.warm].join(','));
  eq(bright.warm, 0, '全亮时不该偏暖');
  eq(dark.warm, 0.7, '最暗封顶 0.7');
});

t('V2 再暗也留下限 25：看不见也是伤害', () => {
  eq(D.envelopeOf(0).ceil, 25);
});

t('V3 mul 只在很暗时收，白天不动', () => {
  eq(D.envelopeOf(100).mul, 1);
  eq(D.envelopeOf(50).mul, 1, 'e=50 还不该收');
  ok(D.envelopeOf(10).mul < 1, '很暗才收');
  ok(D.envelopeOf(0).mul >= 0.5, '别收到看不见');
});

// ── D. 降级 ───────────────────────────────────────────────────────────

t('D1 拿不到天气：degraded=true，且用保守系数（不是假设晴天）', () => {
  const r = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 12 * 60 }, BJ));
  eq(r.degraded, true);
  eq(r.weatherFactor, D.WEATHER_FACTOR.degraded);
  ok(r.degraded, '必须说出来，否则事后没人知道那天为什么灯没暗');
  ok(r.why.indexOf('no-weather') >= 0, r.why);
});

t('D2 给了云量：degraded=false，云越多越暗', () => {
  const c0 = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 12 * 60, weather: { cloud: 0 } }, BJ));
  const c90 = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 12 * 60, weather: { cloud: 90 } }, BJ));
  eq(c0.degraded, false);
  ok(c90.envLight < c0.envLight);
});

t('D3 天气字段乱给也不能崩，退回降级', () => {
  const r = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 12 * 60, weather: { cloud: 'lots' } }, BJ));
  eq(r.degraded, true);
});

// ── M. 接线 ───────────────────────────────────────────────────────────

t('M1 输出三条 modifier，类型对齐 RECORD-SPEC §6（+ 新增 warm）', () => {
  const r = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 21 * 60, weather: { kind: 'clear' } }, BJ));
  eq(r.modifiers.length, 3);
  const byId = {};
  r.modifiers.forEach((m) => { byId[m.id] = m; });
  eq(byId['amb-mul'].type, 'mul');
  eq(byId['night-ceil'].type, 'ceil');
  eq(byId['night-warm'].type, 'warm');
});

t('M2 mixer 收下三条：ceil 压上限生效，warm 不压亮度', () => {
  const r = D.envelopeAt(Object.assign({ date: new Date(Date.UTC(2026, 5, 21)), atMin: 23 * 60, weather: { kind: 'clear' } }, BJ));
  const mixer = MIX.createMixer({ now: () => 0 });
  for (const m of r.modifiers) mixer.setModifier(m.id, m, 0);

  const out = mixer.evaluate(0);
  ok(out.perceptual <= 25.01, '夜里上限 25，实际 ' + out.perceptual);
  // warm 是颜色，不是亮度：它必须还在列表里，但不能参与钳值
  const warm = (out.modifiers || []).find((m) => m.id === 'night-warm');
  ok(warm, 'warm 必须在下发列表里（灯端才知道要偏暖）');
  eq(warm.type, 'warm');
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
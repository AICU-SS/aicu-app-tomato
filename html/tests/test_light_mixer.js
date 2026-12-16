// tests/test_light_mixer.js — 合流层回归：N 路诉求 → 1 路光
//
// 依据：apps/README.md §2（灯是可合成信道）· §5（合流规则）
//       aicu-ss/knowledge/H-架构与组织/H21-N请求1执行器的合流与仲裁.md
//
// 覆盖：A 待机与单路 / B 优先级与同级取 max / C 交叉淡入 / D 过期与清除 / E 可追溯
//
// 铁律：虚拟时钟注入，零真实定时器。

'use strict';

const path = require('path');
const L = require(path.join(__dirname, '..', 'core', 'light'));
const { createMixer } = require(path.join(__dirname, '..', 'core', 'light-mixer'));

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
    throw new Error((msg || '') + ' 期望≈' + b + ' 实际=' + a);
  }
}

function mk(opts) {
  let clock = 0;
  const m = createMixer(Object.assign({ now: () => clock }, opts || {}));
  return { m, at: (t) => { clock = t; return t; } };
}

function holdLight(id, priority, perceptual, duration) {
  return L.createLight({ id, priority, curve: { type: L.CURVE.HOLD, from: perceptual }, duration: duration || 0, color: '#111111' });
}

// ===== A 待机与单路 =====
t('A1 无诉求回落待机呼吸（不是黑着）', () => {
  const { m } = mk();
  const r = m.evaluate(0);
  eq(r.sourceId, '__idle');
  eq(r.perceptual, 0);
  const r2 = m.evaluate(2000);   // 待机 breathe 半周期到顶
  near(r2.perceptual, 8, 0.2);
  ok(r2.duty > 0, '待机占空比必须 > 0');
});
t('A2 单路诉求直接成为输出', () => {
  const { m } = mk();
  m.set(holdLight('a', 10, 60), 0);
  const r = m.evaluate(0);
  eq(r.sourceId, 'a');
  eq(r.perceptual, 60);
  eq(r.level, L.perceptualToLevel(60));
});
t('A3 同 id 再 set 即替换，不叠加', () => {
  const { m } = mk();
  m.set(holdLight('a', 10, 30), 0);
  m.set(holdLight('a', 10, 70), 100);
  eq(m.ids().length, 1);
  eq(m.evaluate(100).perceptual, 70);
});

// ===== B 优先级与同级 =====
t('B1 高优先级覆盖低优先级', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('low', 10, 30), 0);
  m.set(holdLight('high', 50, 80), 0);
  const r = m.evaluate(0);
  eq(r.sourceId, 'high');
  eq(r.perceptual, 80);
});
t('B2 同优先级取最亮，不相加（60+90 不等于 100）', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('a', 20, 60), 0);
  m.set(holdLight('b', 20, 90), 0);
  eq(m.evaluate(0).perceptual, 90);
});
t('B3 高优先级退场后回到次高', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('low', 10, 30), 0);
  m.set(holdLight('high', 50, 80), 0);
  eq(m.evaluate(0).sourceId, 'high');
  m.clear('high');
  const r = m.evaluate(0);
  eq(r.sourceId, 'low');
  eq(r.perceptual, 30);
});

// ===== C 交叉淡入 =====
t('C1 换手瞬间仍停在上一个值（不硬跳）', () => {
  const { m } = mk({ crossfadeMs: 300 });
  m.set(holdLight('a', 10, 20), 0);
  eq(m.evaluate(1000).perceptual, 20);
  m.set(holdLight('b', 50, 80), 1000);
  const r = m.evaluate(1000);
  eq(r.blended, true);
  near(r.perceptual, 20, 0.001, 'k=0 必须还是 20');
});
t('C2 淡入半程在中点', () => {
  const { m } = mk({ crossfadeMs: 300 });
  m.set(holdLight('a', 10, 20), 0);
  m.evaluate(1000);
  m.set(holdLight('b', 50, 80), 1000);
  m.evaluate(1000);
  near(m.evaluate(1150).perceptual, 50, 0.001);
});
t('C3 淡入结束等于目标且不再标记 blended', () => {
  const { m } = mk({ crossfadeMs: 300 });
  m.set(holdLight('a', 10, 20), 0);
  m.evaluate(1000);
  m.set(holdLight('b', 50, 80), 1000);
  m.evaluate(1000);
  m.evaluate(1150);
  const r = m.evaluate(1300);
  near(r.perceptual, 80, 0.001);
  eq(r.blended, false);
});
t('C4 crossfadeMs=0 时立即切换', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('a', 10, 20), 0);
  m.evaluate(1000);
  m.set(holdLight('b', 50, 80), 1000);
  const r = m.evaluate(1000);
  eq(r.perceptual, 80);
  eq(r.blended, false);
});

// ===== D 过期与清除 =====
t('D1 过期诉求被剔除，输出回落次高', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('temp', 50, 90, 1000), 0);
  m.set(holdLight('base', 10, 25), 0);
  eq(m.evaluate(500).sourceId, 'temp');
  const r = m.evaluate(1000);
  eq(r.sourceId, 'base');
  eq(r.perceptual, 25);
});
t('D2 clear 后回待机', () => {
  const { m } = mk();
  m.set(holdLight('a', 10, 60), 0);
  eq(m.evaluate(0).sourceId, 'a');
  m.clear('a');
  eq(m.evaluate(0).sourceId, '__idle');
});
t('D3 clearAll 清空全部', () => {
  const { m } = mk();
  m.set(holdLight('a', 10, 60), 0);
  m.set(holdLight('b', 20, 70), 0);
  m.clearAll();
  eq(m.ids().length, 0);
  eq(m.evaluate(0).sourceId, '__idle');
});

// ===== E 可追溯 =====
t('E1 trace 标出当前赢家', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('a', 10, 30), 0);
  m.set(holdLight('b', 50, 80), 0);
  const tr = m.trace(0);
  const b = tr.find(x => x.id === 'b');
  const a = tr.find(x => x.id === 'a');
  eq(b.winning, true);
  eq(a.winning, false);
});
t('E2 被压制者仍能读出自己的诉求（不许静默丢失）', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('a', 10, 30), 0);
  m.set(holdLight('b', 50, 80), 0);
  const a = m.trace(0).find(x => x.id === 'a');
  eq(a.raw, 30);
  eq(a.tier, 'lower');
});
t('E3 过期者在 trace 里标记 expired', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('temp', 50, 90, 1000), 0);
  const tr = m.trace(1000);
  const x = tr.find(t => t.id === 'temp');
  ok(x, '过期项必须还能被查一次');
  eq(x.expired, true);
  eq(x.winning, false);
});
t('E4 trace 与 evaluate 的赢家一致', () => {
  const { m } = mk({ crossfadeMs: 0 });
  m.set(holdLight('a', 10, 30), 0);
  m.set(holdLight('b', 50, 80), 0);
  const winId = m.trace(0).filter(x => x.winning).map(x => x.id);
  eq(winId.length, 1);
  eq(winId[0], m.evaluate(0).sourceId);
});

console.log(`# pass ${pass} / ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
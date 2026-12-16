// tests/test_knob.js — 无极调档的 APP 级入口
//
// 一句话：值从哪来不重要，档在哪定才重要。
// 所以测试围着三件事：表空就是连续、表满就吸附且不抖、离散语义不许被连续值污染。
//
// 覆盖：T 档位表（4） / S 吸附与滞回（4） / D 离散语义（3） / L 租期（4） / E 错误（3）

'use strict';

const path = require('path');
const K = require(path.join(__dirname, '..', 'core', 'knob'));

let pass = 0, fail_ = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail_) + ' - ' + name); }
  catch (e) { fail_++; console.log('not ok ' + (pass + fail_) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function close(a, b, tol, msg) {
  if (Math.abs(a - b) > (tol || 1e-6)) throw new Error((msg || '') + ' 期望≈' + b + ' 实际=' + a);
}
function throwsCode(fn, code, msg) {
  try { fn(); } catch (e) { return eq(e.code, code, msg); }
  throw new Error((msg || '') + ' 期望抛出 ' + code);
}

// ── T. 档位表 ─────────────────────────────────────────────────────────
t('T1 空表 = 连续模式', () => {
  const k = K.createKnob({});
  eq(k.state().mode, 'continuous');
  eq(k.state().kind, 'continuous');
});

t('T2 八段表 = 分段模式，含 0 不含 1', () => {
  const d = K.evenDetents(8);
  eq(d.length, 8);
  close(d[0], 0); close(d[7], 0.875);
});

t('T3 表非法：非递增被拒', () => {
  const v = K.validateTable([0, 0.5, 0.4]);
  eq(v.ok, false); eq(v.reason, 'not-increasing@2');
});

t('T4 表非法：越界被拒', () => {
  eq(K.validateTable([0, 1.2]).ok, false);
  eq(K.validateTable([0]).ok, false);
});

// ── S. 吸附与滞回 ─────────────────────────────────────────────────────
t('S1 落在段内任意位置都算命中（容差宽）', () => {
  const k = K.createKnob({ detents: K.evenDetents(8) });
  eq(k.set({ t: 0.13 }), 0.125);
  eq(k.set({ t: 0.30 }), 0.25);
});

t('S2 边界不抖动：死区内来回不换档', () => {
  const k = K.createKnob({ detents: K.evenDetents(8) });
  k.set({ t: 0.19 });                       // 吸到 0.25
  eq(k.state().index, 2);
  k.set({ t: 0.18 });                       // 已越中点 0.1875，但离边界只有 0.0075 < 死区 0.025
  eq(k.state().index, 2, '死区内应维持原档');
  k.set({ t: 0.16 });                       // 离边界 0.0275 > 死区，才换档
  eq(k.state().index, 1);
});

t('S3 连续模式不吸附，原值透传', () => {
  const k = K.createKnob({});
  close(k.set({ t: 0.37 }), 0.37);
  close(k.state().t, 0.37);
});

t('S4 越界值被夹到 0..1', () => {
  const k = K.createKnob({});
  close(k.set({ t: 1.7 }), 1);
  close(k.set({ t: -3 }), 0);
});

// ── D. 离散语义 ───────────────────────────────────────────────────────
t('D1 离散消费者必须有档位表', () => {
  throwsCode(() => K.createKnob({}).bind('discrete'), 'E_KNOB_DISCRETE_NEEDS_DETENTS');
});

t('D2 离散模式下 t 只返回吸附值，原始值另存', () => {
  const k = K.createKnob({ detents: K.evenDetents(8) }).bind('discrete');
  k.set({ t: 0.37 });
  eq(k.state().t, 0.375, '对外应是吸附值');
  close(k.state().rawT, 0.37, 1e-9, '原始值仍在 rawT，但不该被离散消费者读');
});

t('D3 未知消费者类型被拒', () => {
  throwsCode(() => K.createKnob({}).bind('stepless'), 'E_KNOB_BAD_KIND');
});

// ── L. 租期 ───────────────────────────────────────────────────────────
t('L1 APP 下发的值带租期，过期回落 ambient', () => {
  let now = 1000;
  const k = K.createKnob({ detents: K.evenDetents(8), ambientT: 0.5, now: () => now });
  k.set({ t: 0.875, ttl: 3000, source: 'app' });
  eq(k.valueAt(2000).t, 0.875, '租期内用 APP 值');
  eq(k.valueAt(6000).t, 0.5, '过期回落 ambient');
  eq(k.valueAt(6000).expired, true);
});

t('L2 不传 ttl 的源不过期（系统源）', () => {
  const k = K.createKnob({ ambientT: 0.25 });
  k.set({ t: 0.5, source: 'ambient' });
  eq(k.state().expiresAt, null);
  eq(k.valueAt(Date.now() + 86400000).t, 0.5);
});

t('L3 release 立即回落默认，不等过期', () => {
  const k = K.createKnob({ detents: K.evenDetents(8), ambientT: 0.5 });
  k.set({ t: 0.875, ttl: 600000 });
  eq(k.state().source.go, 'app');
  const s = k.release();
  eq(s.source.go, 'default');
  eq(s.t, 0.5);
});

t('L4 nudge 在过期后会从回落值起算，不叠加在旧值上', () => {
  let now = 0;
  const k = K.createKnob({ detents: K.evenDetents(8), ambientT: 0.5, now: () => now });
  k.set({ t: 0.875, ttl: 1000 });
  now = 5000;
  const v = k.nudge({ delta: 0.125 });        // 0.5 + 0.125 = 0.625
  eq(v, 0.625);
});

// ── E. 错误与器件事实 ─────────────────────────────────────────────────
t('E1 非法档位表：构造即拒', () => {
  throwsCode(() => K.createKnob({ detents: [0, 1, 0.5] }), 'E_KNOB_BAD_TABLE');
});

t('E2 段数不足 2 被拒', () => {
  throwsCode(() => K.evenDetents(1), 'E_KNOB_BAD_TABLE');
});

t('E3 hardwareDetent 未接硬件时是 null，不是 false', () => {
  const k = K.createKnob({ detents: K.evenDetents(8) });
  eq(k.state().hardwareDetent, null, 'null = 未接；false 会被误读成顺滑无段落');
});

console.log('# pass ' + pass + ' / ' + (pass + fail_));
if (fail_ > 0) process.exitCode = 1;
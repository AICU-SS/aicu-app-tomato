// tests/test_pairing.js — 设备标签：8 段量化 / 亮度曲线 / 霍尔一次性凭证 / 户内扁平控制
//
// 依据：doc/🟠-decision/07-设备标签与一灯一会话.md、doc/🔵-physical/05-接收通道增补.md
//
// 覆盖：Q 量化（6） / L 亮度（4） / C 循环（3） / T 贴一下（7） / F 户内扁平（5）

'use strict';

const path = require('path');
const P = require(path.join(__dirname, '..', 'core', 'pairing'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function notOk(v, msg) { if (v) throw new Error(msg || '断言失败（应为假）'); }

const NOW = 1000000;

// ── Q. 8 段量化 ──────────────────────────────────────────────────────
t('Q1 段数就是 8（用户拍板）', () => {
  eq(P.SEGMENTS, 8);
});

t('Q2 段中点读数稳定（0.0625 是第 0 段中心）', () => {
  const r = P.quantize(0.0625);
  eq(r.seg, 0); eq(r.stable, true);
});

t('Q3 满量程落最后一段', () => {
  eq(P.quantize(0.99).seg, 7);
  eq(P.quantize(1).seg, 7);
});

t('Q4 落在段边界上不许猜最近段（stable=false）', () => {
  eq(P.quantize(0.125).stable, false);   // 0 段与 1 段的分界
  eq(P.quantize(0.5).stable, false);     // 4 段与 5 段的分界
});

t('Q5 非数字输入返回 null，不编造一段', () => {
  eq(P.quantize(undefined), null);
  eq(P.quantize(NaN), null);
});

t('Q6 越界读数被夹紧到 0..1（旋钮打滑不会读出负数段）', () => {
  eq(P.quantize(-5).seg, 0);
  eq(P.quantize(9).seg, 7);
});

// ── L. 亮度曲线 ─────────────────────────────────────────────────────
t('L1 0 段也不许全灭（灯灭了等于坏了）', () => {
  ok(P.brightnessOf(0) >= P.MIN_BRIGHTNESS);
  ok(P.brightnessOf(0) > 0);
});

t('L2 7 段是满亮度', () => {
  eq(P.brightnessOf(7), 1);
});

t('L3 单调不减（调高档不会反而变暗）', () => {
  let prev = -1;
  for (let i = 0; i < 8; i++) {
    const b = P.brightnessOf(i);
    ok(b >= prev, '第 ' + i + ' 段比上一段更暗');
    prev = b;
  }
});

t('L4 8 档各不相同（不会有两档亮度一样，人看不出变化）', () => {
  const set = new Set();
  for (let i = 0; i < 8; i++) set.add(P.brightnessOf(i).toFixed(4));
  eq(set.size, 8);
});

// ── C. 循环调档 ─────────────────────────────────────────────────────
t('C1 到头回绕：7 段再往上回 0', () => {
  eq(P.nextLevel(7, 1), 0);
});

t('C2 0 段往下回 7（旋钮永远是循环的，转不出去）', () => {
  eq(P.nextLevel(0, -1), 7);
});

t('C3 按键调档与旋钮读档是同一套段号（零引脚方案可替换载体）', () => {
  let s = 0;
  s = P.nextLevel(s, 1); s = P.nextLevel(s, 1);
  eq(s, P.quantize(P.brightnessOf(2) >= 0 ? 2 / 8 + 0.001 : 0).seg);
});

// ── T. 霍尔贴一下：一次性在场凭证 ────────────────────────────────────
t('T1 生成凭证：有 6 位码与失效时刻', () => {
  const r = P.createTap({ deviceId: 'lamp-1', nonce: 'a1b2c3d4', now: NOW });
  eq(r.ok, true);
  eq(r.tap.code, 'A1B2C3');
  eq(r.tap.expiresAt, NOW + P.TAP_TTL);
  eq(r.tap.used, false);
});

t('T2 贴对了即通过，且能报出是哪盏灯', () => {
  const r = P.createTap({ deviceId: 'lamp-1', nonce: 'aa11bb', now: NOW });
  const v = P.verifyTap(r.tap, { deviceId: 'lamp-1', code: 'aa11bb' }, { now: NOW + 1000 });
  eq(v.ok, true);
  eq(v.deviceId, 'lamp-1');
});

t('T3 过期即废（5 分钟后贴也没用）', () => {
  const r = P.createTap({ deviceId: 'lamp-1', nonce: 'aa11bb', now: NOW });
  eq(P.verifyTap(r.tap, { code: 'AA11BB' }, { now: NOW + P.TAP_TTL + 1 }).reason, P.TAP_REASON.EXPIRED);
});

t('T4 一次一用：用过的凭证不能再用', () => {
  const r = P.createTap({ deviceId: 'lamp-1', nonce: 'aa11bb', now: NOW });
  const c = P.consumeTap(r.tap, { now: NOW + 1000, probe: { code: 'AA11BB' } });
  eq(c.ok, true);
  eq(c.tap.used, true);
  eq(P.verifyTap(c.tap, { code: 'AA11BB' }, { now: NOW + 2000 }).reason, P.TAP_REASON.USED);
});

t('T5 贴错灯不算（deviceId 必须对上）', () => {
  const r = P.createTap({ deviceId: 'lamp-1', nonce: 'aa11bb', now: NOW });
  eq(P.verifyTap(r.tap, { deviceId: 'lamp-2', code: 'AA11BB' }, { now: NOW }).reason, P.TAP_REASON.MISMATCH);
});

t('T6 错 3 次作废（防暴力猜码）', () => {
  let tap = P.createTap({ deviceId: 'lamp-1', nonce: 'aa11bb', now: NOW }).tap;
  for (let i = 0; i < 3; i++) {
    const v = P.verifyTap(tap, { code: 'ZZZZZZ' }, { now: NOW });
    eq(v.ok, false);
    tap = Object.assign({}, tap, { tries: v.tries });
  }
  eq(P.verifyTap(tap, { code: 'AA11BB' }, { now: NOW }).reason, P.TAP_REASON.EXHAUSTED);
});

t('T7 缺 nonce / deviceId 不给凭证（宁可不发，不发明文空码）', () => {
  eq(P.createTap({ deviceId: 'lamp-1' }).ok, false);
  eq(P.createTap({ nonce: 'aa' }).ok, false);
});

// ── F. 户内扁平控制（用户选 B）───────────────────────────────────────
t('F1 物理键天然有权限', () => {
  const r = P.canControlPoint({ kind: 'button', id: 'button@lamp-1' }, { householdId: 'h1' });
  eq(r.ok, true); eq(r.surface, P.SURFACE.CONTROL);
});

t('F2 同一户的手机直接控制，不分账号', () => {
  const r = P.canControlPoint({ kind: 'app', id: 'app@kids-phone', householdId: 'h1' }, { householdId: 'h1' });
  eq(r.ok, true); eq(r.surface, P.SURFACE.CONTROL);
});

t('F3 没加入户的手机只能申请', () => {
  const r = P.canControlPoint({ kind: 'app', id: 'app@stranger' }, { householdId: 'h1' });
  eq(r.ok, false); eq(r.surface, P.SURFACE.REQUEST); eq(r.reason, 'not-joined');
});

t('F4 别的户只能申请（门锁还在，只是户内没等级）', () => {
  const r = P.canControlPoint({ kind: 'app', id: 'app@n', householdId: 'h2' }, { householdId: 'h1' });
  eq(r.ok, false); eq(r.surface, P.SURFACE.REQUEST); eq(r.reason, 'cross-household');
});

t('F5 未知来源直接拒（不猜）', () => {
  eq(P.canControlPoint({ kind: 'cloud', id: 'x' }, { householdId: 'h1' }).surface, P.SURFACE.DENY);
  eq(P.canControlPoint(null, {}).ok, false);
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
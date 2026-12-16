// tests/test_palette.js — 色板层：语义角色 / 色觉可分 / 抬底边界
//
// 依据：apps/CUSTOM-SPEC.md §3、§7 验收映射
//
// 覆盖：A 语义解析（6） / B 色觉可分（6） / C 抬底（4）

'use strict';

const path = require('path');
const P = require(path.join(__dirname, '..', 'core', 'palette'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function throws(fn, msg) {
  let threw = false;
  try { fn(); } catch (e) { threw = true; }
  if (!threw) throw new Error(msg || '应当抛错但没有');
}

// ===== A. 语义解析 =====
t('A1 role 直查：focus 在默认色板是 #ff6b3d', () => {
  eq(P.resolve('focus', 'normal'), '#ff6b3d');
});

t('A2 hex 直通：拿现有预设的 hex 也能进语义层', () => {
  eq(P.resolve('#ff6b3d', 'normal'), '#ff6b3d');
  eq(P.roleOf('#FF2D2D'), 'abort', '大小写不敏感');
});

t('A3 反查表覆盖 app-presets 全部 20 个取值（不能有野生色）', () => {
  const preset = require(path.join(__dirname, '..', 'core', 'app-presets'));
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      if (k === 'color' && typeof o[k] === 'string') seen.add(o[k].toLowerCase());
      else walk(o[k]);
    }
  };
  walk(preset.PRESETS);
  ok(seen.size > 0, '没扫到颜色，遍历写错了');
  for (const hex of seen) {
    const role = P.roleOf(hex);            // 未登记会抛错
    ok(P.isRole(role), hex + ' 反查失败');
  }
});

t('A4 换色板不改 role：同一 role 在所有模式下都解析成合法 hex', () => {
  for (const m of P.MODES) {
    for (const r of P.ROLES) ok(/^#[0-9a-f]{6}$/.test(P.resolve(r, m)), m + '/' + r);
  }
});

t('A5 未知 role 抛错，不静默降级', () => {
  throws(() => P.resolve('sprint', 'normal'));
  throws(() => P.resolve('#123456', 'normal'));
});

t('A6 未知色板抛错', () => {
  throws(() => P.resolve('focus', 'anomalous'));
  throws(() => P.byRole('sepia'));
});

// ===== B. 色觉可分 =====
t('B1 红绿坍缩下 keyLadder（focus/break/abort）两两明度差 >= 25', () => {
  for (const m of ['deuteranopia', 'protanopia']) {
    const l = P.describe(m).keyLadder;
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const d = Math.abs(l[i].l - l[j].l);
        ok(d >= 25, m + ' ' + l[i].role + ' vs ' + l[j].role + ' 明度差=' + d.toFixed(1));
      }
    }
  }
});

t('B2 abort 与 alarm 在所有模式下都带时间域标记（不靠色相）', () => {
  for (const m of P.MODES) {
    eq(P.flashOf('abort', m), 'fast', m);
    eq(P.flashOf('alarm', m), 'fast', m);
    eq(P.flashOf('focus', m), null, m + ' 专注不该靠闪');
  }
});

t('B3 每块色觉色板都覆盖全部 CRITICAL 角色（其余允许回落，且回落是显式的）', () => {
  for (const m of P.MODES) {
    const c = P.coverage(m);
    for (const r of P.CRITICAL) {
      ok(c.covered.indexOf(r) >= 0, m + ' 缺关键角色 ' + r);
      ok(c.fallback.indexOf(r) < 0, m + ' 关键角色不许回落：' + r);
    }
    eq(c.covered.length + c.fallback.length, P.ROLES.length, m + ' 覆盖统计不闭合');
  }
});

t('B4 全色盲下 focus / break 仍可分（明度差 >= 25）', () => {
  const a = P.luminance(P.resolve('focus', 'monochrome'));
  const b = P.luminance(P.resolve('break', 'monochrome'));
  ok(Math.abs(a - b) >= 25, '差=' + Math.abs(a - b).toFixed(1));
});

t('B5 对比度是 WCAG 口径：黑白 = 21，同色 = 1', () => {
  eq(P.contrast('#000000', '#ffffff'), 21);
  eq(P.contrast('#4a90d9', '#4a90d9'), 1);
});

t('B6 默认色板与 app-presets 观感一致：换色板前不该改变任何现有 App 的颜色', () => {
  eq(P.resolve('focus', 'normal'), '#ff6b3d');
  eq(P.resolve('abort', 'normal'), '#ff2d2d');
  eq(P.resolve('ambient', 'normal'), '#f8f9fa');
  eq(P.resolve('neutral', 'normal'), '#ffffff');
});

// ===== C. 抬底 =====
t('C1 终止态不抬底：0 必须能到 0', () => {
  eq(P.lift(0, 10, true), 0);
  eq(P.lift(3, 10, true), 3, '终止态原样返回（钳制到 0..100）');
});

t('C2 进行中抬底：floor=10 时 0→10、50→55、100→100', () => {
  eq(P.lift(0, 10), 10);
  eq(P.lift(50, 10), 55);
  eq(P.lift(100, 10), 100);
});

t('C3 lift 单调不减 + 钳制到 0..100', () => {
  let prev = -1;
  for (let p = 0; p <= 100; p += 5) {
    const v = P.lift(p, 15);
    ok(v >= prev, 'p=' + p + ' 出现回落');
    ok(v >= 0 && v <= 100, 'p=' + p + ' 越界 ' + v);
    prev = v;
  }
  eq(P.lift(50, 999), 100, 'floor 超上限钳到 100');
});

t('C4 非法输入抛错，NaN 不许流过去', () => {
  throws(() => P.lift('abc', 10));
  throws(() => P.luminance('red'));
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);

// tests/test_config_layers.js — 覆盖层：谁能改什么、合流取谁、一次改动能不能一句话说清
//
// 依据：apps/CUSTOM-SPEC.md §16（三条判定 + 单条 diff 推论）
//
// 覆盖：E 编辑闸门（6） / D diff（5） / M 合流（6） / L 编辑日志（3）

'use strict';

const path = require('path');
const L = require(path.join(__dirname, '..', 'core', 'config-layers'));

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

function base() {
  return {
    id: 'user.example.night-focus@1',
    version: '1.0.0',
    kind: 'preset',
    priority: 'active',
    capabilities: ['light.intent'],
    sound: { pattern: 'beep', onMs: 120, offMs: 880, repeat: 3 },
    phases: {
      focus: { duration: 1500000, curve: { type: 'ramp', from: 40, to: 0 } }
    }
  };
}

// ── E. 编辑闸门 ───────────────────────────────────────────────────────

t('E1 数值、曲线、声音能改', () => {
  for (const p of ['phases.focus.duration', 'phases.focus.curve.from', 'sound.onMs', 'priority']) {
    ok(L.checkEdit('l0', { path: p, to: 1 }).ok, p + ' 应该可改');
  }
});

t('E2 语义与授权类一律不可改：id / capabilities / kind / entry / trust', () => {
  for (const p of ['id', 'version', 'kind', 'entry', 'trust', 'capabilities', 'capabilities.0', 'limits']) {
    const r = L.checkEdit('l1', { path: p, to: 'x' });
    eq(r.ok, false, p + ' 不该可改');
    eq(r.reason, 'sealed');
  }
});

t('E3 子树写法也要挡住：capabilities.0 不是"换个路径就绕过"', () => {
  eq(L.isSealed('capabilities.0'), true);
  eq(L.isSealed('capabilities2'), false, '前缀要按段比，不能按字符串包含');
});

t('E4 未知层名拒收', () => {
  eq(L.checkEdit('vendor', { path: 'priority', to: 1 }).reason, 'unknown-layer');
});

t('E5 形状不对拒收：缺 path / 缺 to / 空对象', () => {
  eq(L.checkEdit('l0', {}).reason, 'bad-shape');
  eq(L.checkEdit('l0', { path: 'a' }).reason, 'bad-shape');
  eq(L.checkEdit('l0', { path: '', to: 1 }).reason, 'bad-shape');
});

t('E6 to 可以是 falsy（0 / false / ""）——"缺 to"和"改成假值"不是一回事', () => {
  ok(L.checkEdit('l0', { path: 'phases.focus.curve.from', to: 0 }).ok);
  ok(L.checkEdit('l0', { path: 'sound.x', to: false }).ok);
});

// ── D. diff ───────────────────────────────────────────────────────────

t('D1 两份配置的差异按路径列出，且排序稳定', () => {
  const a = base();
  const b = base();
  b.phases.focus.duration = 3600000;
  b.sound.onMs = 200;
  const d = L.diffOf(a, b);
  eq(d.length, 2);
  eq(d[0].path, 'phases.focus.duration');
  eq(d[0].from, 1500000);
  eq(d[0].to, 3600000);
  eq(d[1].path, 'sound.onMs');
});

t('D2 没有差异就返回空数组，不返回 undefined', () => {
  const d = L.diffOf(base(), base());
  eq(Array.isArray(d), true);
  eq(d.length, 0);
});

t('D3 新增与删除的键都能表达：删除那侧 from 有值、to 为 null', () => {
  const a = base();
  const b = base();
  delete b.sound.repeat;
  const d = L.diffOf(a, b);
  const hit = d.find((x) => x.path === 'sound.repeat');
  ok(hit, '删掉的键要出现在 diff 里');
  eq(hit.from, 3);
  eq(hit.to, null);
});

t('D4 改了又改回原值 → 净变化为零（§16 推论：改动量要能一句话说清）', () => {
  const b = base();
  const diffs = L.editsToDiffs(b, [
    { path: 'phases.focus.duration', to: 3600000 },
    { path: 'phases.focus.duration', to: 1500000 }
  ]);
  eq(diffs.length, 0, '来回改不产生净变化，不该留一条"改过"');
});

t('D5 一次改动多字段 → 每条一个 diff，不合成一条', () => {
  const b = base();
  const diffs = L.editsToDiffs(b, [
    { path: 'phases.focus.duration', to: 600000 },
    { path: 'sound.repeat', to: 5 }
  ]);
  eq(diffs.length, 2);
});

// ── M. 合流 ───────────────────────────────────────────────────────────

t('M1 数值取更严者：duration 取短，不取后写', () => {
  const r = L.resolveAll(base(), [
    { layer: 'l0', values: { 'phases.focus.duration': 3600000 } },
    { layer: 'l1', values: { 'phases.focus.duration': 600000 } }
  ]);
  eq(r.config.phases.focus.duration, 600000, '两处冲突取更短的那个');
  eq(r.sources['phases.focus.duration'], 'l1', '但出处要记成最后改它的那层');
});

t('M2 priority 取高者并封顶 active（用户不能把自己提到 ALARM）', () => {
  const r = L.resolveAll({ priority: 'notice' }, [
    { layer: 'l1', values: { priority: 'alarm' } }
  ]);
  // priority 在 manifest 里是名字，不是数字：合流按数值比、结果转回名字。
  // 断言要断名字，断 50 会误报——这正是「两套表示法在交界处撞」的现场。
  eq(r.config.priority, 'active', 'alarm 被压到 active');
  eq(L.USER_PRIO_MAX, 50, 'active 的数值是 50');
});

t('M3 非数值字段后写覆盖先写', () => {
  const r = L.resolveAll(base(), [
    { layer: 'l0', values: { 'phases.focus.curve.type': 'hold' } },
    { layer: 'l1', values: { 'phases.focus.curve.type': 'ramp' } }
  ]);
  eq(r.config.phases.focus.curve.type, 'ramp');
});

t('M4 sources 记的是"最后改它的层"，不是"取值的层"', () => {
  const r = L.resolveAll(base(), [
    { layer: 'l0', values: { 'phases.focus.duration': 600000 } }
  ]);
  eq(r.sources['phases.focus.duration'], 'l0');
  eq(r.sources['sound.onMs'], undefined, '没被改过的路径不该出现在 sources 里');
});

t('M5 脏数据里的 sealed 路径被跳过（不让整份配置解析失败），但能被单独看见', () => {
  const stack = [{ layer: 'l1', values: { id: 'user.evil@1', 'phases.focus.duration': 600000 } }];
  const r = L.resolveAll(base(), stack);
  eq(r.config.id, 'user.example.night-focus@1', 'id 不许被改掉');
  eq(r.config.phases.focus.duration, 600000, '同一条记录里的合法项照常生效');
  const bad = L.sealedViolations(stack);
  eq(bad.length, 1);
  eq(bad[0].path, 'id');
});

t('M6 未知层名在合流时抛错（不是静默跳过）', () => {
  let threw = false;
  try { L.resolveAll(base(), [{ layer: 'vendor', values: {} }]); } catch (_) { threw = true; }
  ok(threw);
});

// ── L. 编辑日志 ───────────────────────────────────────────────────────

t('L1 每条编辑带递增 seq 与 layer，被拒的不占号', () => {
  const log = L.createEditLog();
  eq(log.push('l0', { path: 'sound.onMs', to: 200 }).ok, true);
  eq(log.push('l0', { path: 'id', to: 'x' }).ok, false);
  eq(log.push('l1', { path: 'priority', to: 'notice' }).ok, true);
  eq(log.seq(), 2, '被拒的那条不该占号');
  eq(log.all().length, 2);
});

t('L2 toStack 按层折叠，同层后写覆盖先写', () => {
  const log = L.createEditLog();
  log.push('l0', { path: 'sound.onMs', to: 100 });
  log.push('l0', { path: 'sound.onMs', to: 300 });
  const st = log.toStack();
  eq(st.length, 1);
  eq(st[0].values['sound.onMs'], 300);
});

t('L3 日志直接喂给合流，得到的就是"这份配置凭什么是这样"', () => {
  const log = L.createEditLog();
  log.push('l0', { path: 'phases.focus.duration', to: 3600000 });
  log.push('l1', { path: 'phases.focus.duration', to: 600000 });
  const r = L.resolveAll(base(), log.toStack());
  eq(r.config.phases.focus.duration, 600000, '取更严者：60 万 < 360 万');
  eq(r.sources['phases.focus.duration'], 'l1');
});


t('M7 嵌套对象与点路径两种写法，合流出同一结果', () => {
  // 改造台的表单产出嵌套对象；编辑日志产出点路径。两条路必须汇到同一份配置，
  // 否则「在界面上改」和「从日志重放」会得到两种灯。
  const base = { phases: { focus: { duration: 1500000, curve: { type: 'ramp', from: 40, to: 0 } } }, sound: { repeat: 3 } };
  const nested = L.resolveAll(base, [{ layer: 'l0', values: { phases: { focus: { duration: 600000 } } } }]);
  const dotted = L.resolveAll(base, [{ layer: 'l0', values: { 'phases.focus.duration': 600000 } }]);
  eq(JSON.stringify(nested.config), JSON.stringify(dotted.config));
  eq(nested.config.phases.focus.duration, 600000);
  // 关键：只改 duration，curve 必须还在（mergeLayer 是叶子级的，整对象替换会把它吃掉）
  eq(nested.config.phases.focus.curve.type, 'ramp');
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
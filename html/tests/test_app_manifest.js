// tests/test_app_manifest.js — 用户自制 App 的声明闸门：manifest 校验 / capability / 页面协议 / 覆盖层
//
// 依据：apps/CUSTOM-SPEC.md §13（字段表）§14（capability）§15（协议）§16（覆盖层）§19（断言表）
//
// 覆盖：M 声明（16，含生理数据红档） / P 协议（4） / O 覆盖层（3）

'use strict';

const path = require('path');
const A = require(path.join(__dirname, '..', 'core', 'app-manifest'));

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

// 取一份合法样例的副本，逐条踩坑
function clone(m) { return JSON.parse(JSON.stringify(m)); }
function hasCode(res, code) { return res.errors.some((e) => e.code === code); }
function pathOf(res, code) { const h = res.errors.find((e) => e.code === code); return h ? h.path : null; }

// ── M. 声明校验 ───────────────────────────────────────────────────────
t('M0 内置样例必须自身合法（否则后面全部断言无意义）', () => {
  const res = A.validate(A.sample());
  ok(res.ok, '样例不合法：' + JSON.stringify(res.errors));
  eq(res.errors.length, 0);
});

t('M1 必填字段缺失 → 指出字段路径', () => {
  const m = clone(A.sample());
  delete m.name;
  const res = A.validate(m);
  notOk(res.ok);
  eq(pathOf(res, A.MERR.REQUIRED), 'name');
});

t('M2 schemaVersion 不等于 1 → E_ABI，且不静默兼容', () => {
  const m = clone(A.sample());
  m.schemaVersion = 2;
  const res = A.validate(m);
  notOk(res.ok);
  ok(hasCode(res, A.MERR.ABI));
  eq(pathOf(res, A.MERR.ABI), 'schemaVersion');
});

t('M3 id 缺 user. 命名空间 → E_ID', () => {
  const m = clone(A.sample());
  m.id = 'night-focus@1';
  ok(hasCode(A.validate(m), A.MERR.ID));
});

t('M3b id 的 @major 与 version 主版本不一致 → E_ID', () => {
  const m = clone(A.sample());
  m.id = 'user.example.night-focus@2';
  m.version = '1.0.0';
  const res = A.validate(m);
  ok(hasCode(res, A.MERR.ID));
  eq(pathOf(res, A.MERR.ID), 'version');
});

t('M3c 合法 user id 三种写法都通过', () => {
  ['user.a.b@1', 'user.lin.night-focus@1', 'user.x2.y9-z@3'].forEach((id) => {
    const m = clone(A.sample());
    m.id = id;
    m.version = id.split('@')[1] + '.0.0';
    const res = A.validate(m);
    ok(res.ok, id + ' 应合法：' + JSON.stringify(res.errors));
  });
});

t('M4 L3 字段（gpio / pwm / freq）出现在任何层级 → E_L3，递归命中', () => {
  ['gpio', 'pwm', 'freq'].forEach((k) => {
    const m = clone(A.sample());
    m.phases.focus[k] = 17;
    const res = A.validate(m);
    ok(hasCode(res, A.MERR.L3), k + ' 应被拒');
    eq(pathOf(res, A.MERR.L3), 'phases.focus.' + k);
  });
  // 深层嵌套也要能扫到
  const deep = clone(A.sample());
  deep.phases.abort.curve.pin = 4;
  ok(hasCode(A.validate(deep), A.MERR.L3));
});

t('M5 自造 phase 名 → E_PHASE（phase 键必须是 20 个 role 之一）', () => {
  const m = clone(A.sample());
  m.phases.myFocus2 = { curve: { type: 'hold', from: 50 }, duration: 60000 };
  const res = A.validate(m);
  ok(hasCode(res, A.MERR.PHASE));
  eq(pathOf(res, A.MERR.PHASE), 'phases.myFocus2');
});

t('M6 用户 App 声明告警档 alarm(100) → E_PRIO', () => {
  const m = clone(A.sample());
  m.priority = 100;
  const res = A.validate(m);
  ok(hasCode(res, A.MERR.PRIO));
  // 字符串写法同样要拦
  const m2 = clone(A.sample());
  m2.priority = 'alarm';
  ok(hasCode(A.validate(m2), A.MERR.PRIO));
});

t('M6b priority 三档合法值均通过', () => {
  [10, 20, 50].forEach((p) => {
    const m = clone(A.sample());
    m.priority = p;
    ok(A.validate(m).ok, String(p) + ' 应合法');
  });
});

t('M7 abort 用 ramp（柔和淡出）→ E_ABORT', () => {
  const m = clone(A.sample());
  m.phases.abort.curve = { type: 'ramp', from: 90, to: 0 };
  const res = A.validate(m);
  ok(hasCode(res, A.MERR.ABORT));
});

t('M7b abort 的 blink 周期 > 500ms → E_ABORT（那不是闪，是渐变）', () => {
  const m = clone(A.sample());
  m.phases.abort.curve.period = 1200;
  const res = A.validate(m);
  ok(hasCode(res, A.MERR.ABORT));
  eq(pathOf(res, A.MERR.ABORT), 'phases.abort.curve.period');
});

t('M8 abort 区段静音 → E_SOUND', () => {
  const m = clone(A.sample());
  m.sound.abort = { pattern: 'silence', repeat: 3 };
  ok(hasCode(A.validate(m), A.MERR.SOUND));
  // 全局 silence 但存在 abort 段，同样拒
  const m2 = clone(A.sample());
  m2.sound.pattern = 'silence';
  ok(hasCode(A.validate(m2), A.MERR.SOUND));
  // repeat = 0 也拒
  const m3 = clone(A.sample());
  m3.sound.abort = { pattern: 'beep', repeat: 0 };
  ok(hasCode(A.validate(m3), A.MERR.SOUND));
});

t('M8b gain 用 dB 口径（>1）→ E_SOUND；0..1 通过', () => {
  const bad = clone(A.sample());
  bad.sound.gain = 65;
  ok(hasCode(A.validate(bad), A.MERR.SOUND));
  const good = clone(A.sample());
  good.sound.gain = 0.2;
  ok(A.validate(good).ok);
});

t('M9 capability 不在白名单 → E_CAP', () => {
  const m = clone(A.sample());
  m.capabilities = ['light.intent', 'sensor.everything'];
  ok(hasCode(A.validate(m), A.MERR.CAP));
});

t('M10 record.write / gpio.1 是"格式上不存在"→ E_FORBIDDEN，不是 E_CAP', () => {
  ['record.write', 'gpio.set', 'firmware.flash'].forEach((c) => {
    const m = clone(A.sample());
    m.capabilities = [c];
    const res = A.validate(m);
    ok(hasCode(res, A.MERR.FORBIDDEN), c + ' 应是 E_FORBIDDEN');
    notOk(hasCode(res, A.MERR.CAP), c + ' 不该是普通 E_CAP');
  });
});

t('M11 sensor.declare 不蕴含 sensor.read；sensor.read 声明即得非红档全部类型', () => {
  const caps = ['sensor.declare'];
  ok(A.opAllowed(caps, 'sensor.list'), 'declare 能 list');
  notOk(A.opAllowed(caps, 'sensor.subscribe'), 'declare 不能 subscribe');
  notOk(A.canRead(caps, 'pir'), '只 declare 读不到数值');
  // 2026-12-16 定：默认给，声明一条即可，不再逐类申请
  ok(A.canRead(['sensor.read'], 'pir'), '声明 sensor.read 就能读非红档');
  ok(A.canRead(['sensor.read.pir'], 'pir'), '精确声明仍然有效（便于审计）');
  notOk(A.canRead(['sensor.read.pir'], 'light'), '精确声明不顺带别的类型');
  ok(A.opAllowed(['sensor.read'], 'sensor.subscribe'));
});

t('M12 生理数据红档：基名不覆盖，只有签名 App 能读', () => {
  ok(A.VITAL_TYPES.length >= 4, '红档清单不该为空');
  for (const ty of A.VITAL_TYPES) {
    notOk(A.canRead(['sensor.read'], ty), ty + ' 不许被基名带出去');
    notOk(A.canRead(['sensor.read.' + ty], ty), ty + ' 逐类声明同样不够');
    ok(A.canRead(['sensor.read'], ty, A.TRUST.SIGNED), ty + ' 签名后可读');
  }
});

t('M13 非签名 App 点名要红档 → 整份拒收，且码必须真是 E_CAP（不能是 undefined）', () => {
  const m = clone(A.sample());
  m.capabilities = ['sensor.read.spo2'];
  const res = A.validate(m);
  notOk(res.ok, '红档必须装不进去');
  ok(res.errors.some((e) => e.code === A.MERR.CAP && e.path === 'capabilities'),
    '必须是 E_CAP 且指向 capabilities，实际：' + JSON.stringify(res.errors));
});

t('M14 trust 只认 user / signed，自封别的值拒收', () => {
  const m = clone(A.sample());
  m.trust = 'admin';
  const res = A.validate(m);
  notOk(res.ok);
  ok(hasCode(res, A.MERR.ARG));
  eq(pathOf(res, A.MERR.ARG), 'trust');
});

t('M15 trust=signed 的 App 才能声明红档（正例：不该误伤）', () => {
  const m = clone(A.sample());
  m.trust = A.TRUST.SIGNED;
  m.capabilities = ['sensor.read', 'sensor.read.hr'];
  m.requires = ['hr'];
  const res = A.validate(m);
  ok(res.ok, '签名 App 声明红档应通过：' + JSON.stringify(res.errors));
});

t('M16 码表完整性：MERR / ERR 的每个值都是非空字符串（防 undefined 恒等假绿）', () => {
  for (const k of Object.keys(A.MERR)) ok(typeof A.MERR[k] === 'string' && A.MERR[k].length > 0, 'MERR.' + k + ' 不是有效码');
  for (const k of Object.keys(A.ERR)) ok(typeof A.ERR[k] === 'string' && A.ERR[k].length > 0, 'ERR.' + k + ' 不是有效码');
});

// ── P. 页面协议 ───────────────────────────────────────────────────────
t('P1 消息形状固定：成功带 data、失败带 error{code,msg}、v 恒为 ABI', () => {
  const a = A.okMsg(7, { duty: 30 });
  eq(a.v, A.ABI); eq(a.id, 7); eq(a.ok, true); eq(a.data.duty, 30);
  const b = A.errMsg(7, A.ERR.RATE, '超频');
  eq(b.ok, false); eq(b.error.code, 'E_RATE'); eq(b.error.msg, '超频');
  eq(A.okMsg(1).data && typeof A.okMsg(1).data, 'object', '无 data 时给空对象不给 undefined');
});

t('P2 错误码共 6 个且互不相同；未知码不许构造', () => {
  const codes = Object.keys(A.ERR).map((k) => A.ERR[k]);
  eq(codes.length, 6);
  eq(new Set(codes).size, 6, '错误码不许重复');
  let threw = false;
  try { A.errMsg(1, 'E_WHATEVER'); } catch (e) { threw = true; }
  ok(threw, '未知错误码应抛错，不许构造');
});

t('P3 限流：超限丢弃不排队；用户 limits 只能更严不能更宽', () => {
  eq(A.rateCheck('intent', 0).allowed, true);
  const over = A.rateCheck('intent', 1);
  eq(over.allowed, false); eq(over.dropped, true);
  // 想放宽到 5 条/秒，实际仍按默认 1 条/秒封顶
  eq(A.rateCheck('intent', 2, { maxIntentPerSec: 5 }).cap, A.RATE.maxIntentPerSec);
  // 想收紧到 0.5 条/秒（半条=2 秒一条），运行期按严格值
  eq(A.rateCheck('intent', 1, { maxIntentPerSec: 0.5 }).allowed, false);
  // 订阅默认 2 条/秒
  eq(A.rateCheck('subscribe', 1).allowed, true);
  eq(A.rateCheck('subscribe', 2).allowed, false);
});

t('P4 iframe 沙箱不含 allow-same-origin / allow-top-navigation', () => {
  const s = A.sandboxAttr();
  ok(s.indexOf('allow-scripts') >= 0, '必须允许脚本');
  notOk(s.indexOf('allow-same-origin') >= 0, '不许给 same-origin（否则能摸 localStorage/cookie）');
  notOk(s.indexOf('allow-top-navigation') >= 0);
  notOk(s.indexOf('allow-popups') >= 0);
});

// ── O. 覆盖层 ─────────────────────────────────────────────────────────
t('O1 层序固定：工厂 → 色板 → L0 → L1 → 会话临时', () => {
  eq(A.LAYERS.join('>'), 'factory>palette>l0>l1>session');
  let threw = false;
  try { A.resolveLayers('phases.focus.duration', [{ layer: 'vendor', values: {} }]); } catch (e) { threw = true; }
  ok(threw, '未知层名应抛错');
});

t('O2 数值取更严者：duration 取短、priority 取高但封顶 active', () => {
  const r = A.resolveLayers('phases.focus.duration', [
    { layer: 'factory', values: { 'phases.focus.duration': 1500000 } },
    { layer: 'l0', values: { 'phases.focus.duration': 5400000 } }
  ]);
  eq(r.value, 1500000, '用户改长不生效（取短）');
  eq(r.source, 'l0', '来源要如实回报');
  // priority 取高但封顶
  eq(A.mergeLayer('priority', 10, 100), A.USER_PRIO_MAX);
  eq(A.mergeLayer('priority', 50, 20), 50, '不能被改低到 notice？——取高者，故 50');
  // 非数值路径后写覆盖
  eq(A.mergeLayer('phases.focus.curve.type', 'ramp', 'hold'), 'hold');
});

t('O3 覆盖层来源可追溯：没被覆盖时 source 指回工厂层', () => {
  const r = A.resolveLayers('phases.focus.duration', [
    { layer: 'factory', values: { 'phases.focus.duration': 1500000 } },
    { layer: 'l1', values: { 'phases.abort.duration': 1200 } }
  ]);
  eq(r.source, 'factory');
  eq(r.value, 1500000);
  const none = A.resolveLayers('nope', [{ layer: 'factory', values: {} }]);
  eq(none.value, undefined); eq(none.source, null);
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
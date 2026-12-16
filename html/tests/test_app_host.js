// tests/test_app_host.js — App 宿主：装得上、抢得对、崩不了、留得下痕
//
// 依据：apps/CUSTOM-SPEC.md §12–§16（装载/仲裁/协议/覆盖层）§18（三道兜底 + 反向纪律）
//
// 覆盖：H 装载（5） / G 信任闸门（5） / A 仲裁（5） / T 中断与到期（4） / F 页面协议与限流（7） / R 回滚（3） / C 颜色与声音（4）

'use strict';

const path = require('path');
const H = require(path.join(__dirname, '..', 'core', 'app-host'));
const P = require(path.join(__dirname, '..', 'core', 'palette'));

const NIGHT = require(path.join(__dirname, '..', 'apps', 'user', 'example-night-focus', 'manifest.json'));
const SUNSET = require(path.join(__dirname, '..', 'apps', 'user', 'example-hybrid-page', 'manifest.json'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function clone(m) { return JSON.parse(JSON.stringify(m)); }
function code(r) { return r && r.error ? r.error.code : null; }
function traceHas(h, kind) { return h._trace().some((r) => r.kind === kind); }

// 可控时钟的宿主
function mkHost() {
  const box = { t: 0 };
  const host = H.createAppHost({ now: () => box.t });
  return { host, box };
}

// ── H. 装载 ───────────────────────────────────────────────────────────

t('H1 两份内置样例都能装（preset 与 hybrid 各一）', () => {
  const { host } = mkHost();
  ok(host.install(clone(NIGHT)).ok, 'night-focus 应装得上');
  ok(host.install(clone(SUNSET)).ok, 'hybrid-sunset 应装得上');
  eq(host.list().length, 2);
});

t('H2 非法 manifest 拒收，且给出可定位的路径', () => {
  const { host } = mkHost();
  const bad = clone(NIGHT);
  bad.schemaVersion = 2;
  const r = host.install(bad);
  eq(r.ok, false);
  ok(r.errors.some((e) => e.path === 'schemaVersion'), '应指出 schemaVersion');
  eq(host.list().length, 0, '被拒的不该留在列表里');
});

t('H3 原子替换：新版被拒时旧版仍可用（§18.2）', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  ok(host.run(NIGHT.id, 'focus').ok, '旧版先跑起来');

  const bad = clone(NIGHT);
  bad.kind = 'weird';   // 非法 kind
  eq(host.install(bad).ok, false, '新版应被拒');

  eq(host.list().length, 1, '旧版不能因为新版被拒而消失');
  eq(host.list()[0].priorityName, 'active', '留下的应是旧版');
  const s = host.state();
  ok(s.current && s.current.app === NIGHT.id, '旧版应还在跑');
});

t('H4 重装同 id：替换成功，并用 trace 留痕', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  const v2 = clone(NIGHT);
  v2.name = '夜间专注 v2';
  ok(host.install(v2).ok);
  eq(host.list().length, 1, '同 id 不该变成两个');
  eq(host.list()[0].name, '夜间专注 v2');
  ok(traceHas(host, 'install'), '装载留痕');
});

t('H5 未安装的 id 不能跑', () => {
  const { host } = mkHost();
  eq(code(host.run('user.nobody@1', 'focus')), 'E_ARG');
});

// ── G. 信任闸门（CUSTOM-SPEC §14.2）─────────────────────────────────
// host.install 的第二个参数是**验签结论**，不是 manifest 自评。不传就等于没验过。

t('G1 普通包不传 trust 也能装，且记为 user', () => {
  const { host } = mkHost();
  const r = host.install(clone(NIGHT));
  ok(r.ok);
  eq(r.trust, 'user');
  const row = host.list().find((x) => x.id === NIGHT.id);
  eq(row.trust, 'user', '列表里要能看出它没签名');
});

t('G2 自称 signed 但没验过 → 能装（它没要红档），但必须给出降级告警', () => {
  const { host } = mkHost();
  const m = clone(NIGHT);
  m.trust = 'signed';
  const r = host.install(m);
  ok(r.ok, '普通能力不该因为降级就装不上');
  eq(r.trust, 'user');
  eq(r.downgraded, true);
  ok(r.warnings.some((w) => w.code === 'E_TRUST'), '降级必须出现在 warnings 里，不只是日志');
  ok(traceHas(host, 'install.trust-downgraded'));
});

t('G3 要红档但没验过 → 整份拒收，且不落进 apps', () => {
  const { host } = mkHost();
  const m = clone(NIGHT);
  m.trust = 'signed';
  m.capabilities = ['sensor.read', 'sensor.read.hr'];
  const r = host.install(m);
  eq(r.ok, false);
  eq(r.errors[0].code, H.APP_ERR.CAP);
  eq(r.errors[0].path, 'capabilities');
  eq(host.list().length, 0, '被拒的包不许出现在已装列表里');
});

t('G4 要红档且真的验过 → 放行，并记为 signed', () => {
  const { host } = mkHost();
  const m = clone(NIGHT);
  m.trust = 'signed';
  m.capabilities = ['sensor.read', 'sensor.read.hr'];
  const r = host.install(m, { trust: 'signed' });
  ok(r.ok, JSON.stringify(r.errors));
  eq(r.trust, 'signed');
  eq(r.downgraded, false);
});

t('G5 传进来的 trust 只认字面量 signed：true / "SIGNED" / {} 一律按 user', () => {
  for (const bad of [true, 'SIGNED', {}, 1]) {
    const { host } = mkHost();
    const m = clone(NIGHT);
    m.capabilities = ['sensor.read', 'sensor.read.spo2'];
    const r = host.install(m, { trust: bad });
    eq(r.ok, false, '非法 trust 不许被当成签名：' + JSON.stringify(bad));
  }
});

// ── A. 仲裁（单写者）─────────────────────────────────────────────────

t('A1 单写者：同档位不抢，报 E_BUSY 并留痕', () => {
  const { host } = mkHost();
  const a = clone(NIGHT); a.id = 'user.test.a@1';
  const b = clone(NIGHT); b.id = 'user.test.b@1';
  host.install(a); host.install(b);

  ok(host.run(a.id, 'focus').ok);
  eq(code(host.run(b.id, 'focus')), 'E_BUSY', '同是 active，后到的不该抢');
  ok(traceHas(host, 'run.refused'));
});

t('A2 高优先抢占：active 挤下 notice', () => {
  const { host } = mkHost();
  host.install(clone(SUNSET));   // notice
  host.install(clone(NIGHT));    // active
  ok(host.run(SUNSET.id, 'dusk').ok);
  eq(host.state().current.app, SUNSET.id);

  ok(host.run(NIGHT.id, 'focus').ok, 'active 应能挤下 notice');
  eq(host.state().current.app, NIGHT.id);
  ok(traceHas(host, 'run.preempt'), '抢占必须留痕');
});

t('A3 低优先不能抢：notice 在 active 跑着时被拒', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  host.install(clone(SUNSET));
  host.run(NIGHT.id, 'focus');
  eq(code(host.run(SUNSET.id, 'dusk')), 'E_BUSY');
  eq(host.state().current.app, NIGHT.id, '被拒时灯权不该变动');
});

t('A4 同 App 换 phase 不算抢（同一持有者）', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  const r = host.run(NIGHT.id, 'abort');
  ok(r.ok, '同一 App 换相位应允许');
  eq(host.state().current.phase, 'abort');
});

t('A5 priority 必须按数值仲裁，不能按字符串比较', () => {
  const { host } = mkHost();
  host.install(clone(SUNSET));
  host.install(clone(NIGHT));
  host.run(SUNSET.id, 'dusk');
  // 字符串比较下 "active" <= "notice" 为真（'a' < 'n'），会误判为抢不动
  ok(host.run(NIGHT.id, 'focus').ok, 'active(50) 必须能挤下 notice(20)');
});

// ── T. 中断与到期 ─────────────────────────────────────────────────────

t('T1 中断盖过 current：tick 输出 abort，而不是当前 App', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  box.t = 60000;
  host.abort('手动');
  const f = host.tick(box.t);
  eq(f.phase, 'abort');
  eq(f.host, true);
  eq(f.light.color, P.resolve('abort'), '中断必须是 abort role 的颜色');
});

t('T2 中断结束后 current 自动恢复，不需要重新申请', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  host.abort();
  box.t = 2000;                      // 越过 1200ms
  const f = host.tick(box.t);
  eq(f.app, NIGHT.id, '中断只是压住，不该清空灯权');
  eq(f.phase, 'focus');
});

t('T3 中断期间 new run 被拒（E_BUSY），且提示剩余时长', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  host.install(clone(SUNSET));
  host.abort();
  const r = host.run(NIGHT.id, 'focus');
  eq(code(r), 'E_BUSY');
  ok(/剩余/.test(r.error.msg), '错误信息应说明还剩多久');
});

t('T4 到期即结束：tick 返回 null，并留 expire 痕', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  box.t = 1500000 + 1;
  eq(host.tick(box.t), null, '到期后不再提诉求');
  ok(traceHas(host, 'expire'));
  eq(host.state().current, null);
});

// ── F. 页面协议与限流（§15）───────────────────────────────────────────

t('F1 未声明 capability 的 op 报 E_CAP，不许静默', () => {
  const { host } = mkHost();
  const m = clone(NIGHT);           // 只声明了 light.intent
  host.install(m);
  const r = host.feed(NIGHT.id, { v: 1, id: 1, op: 'sensor.list', args: {} });
  eq(code(r), 'E_CAP');
  ok(traceHas(host, 'feed.denied'));
});

t('F2 协议版本不匹配报 E_VERSION（不猜不兼容）', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  eq(code(host.feed(NIGHT.id, { v: 2, op: 'light.intent', args: {} })), 'E_VERSION');
  eq(code(host.feed(NIGHT.id, { op: 'light.intent', args: {} })), 'E_VERSION');
});

t('F3 未知 op 报 E_ARG（不是 E_CAP：协议里根本没有这条）', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  const r = host.feed(NIGHT.id, { v: 1, op: 'record.write', args: {} });
  eq(code(r), 'E_ARG');
});

t('F4 意图限流 1 条/秒：第 2 条即 E_RATE，且丢弃不排队', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  const msg = { v: 1, id: 1, op: 'light.intent', args: { phase: 'focus' } };
  ok(host.feed(NIGHT.id, msg).ok, '第 1 条应放行');
  eq(code(host.feed(NIGHT.id, msg)), 'E_RATE', '第 2 条应被丢弃');
});

t('F5 窗口滚动：过 1 秒后重新放行', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  const msg = { v: 1, id: 1, op: 'light.intent', args: { phase: 'focus' } };
  ok(host.feed(NIGHT.id, msg).ok);
  box.t = 1500;
  ok(host.feed(NIGHT.id, msg).ok, '1.5 秒后窗口应已滚动');
});

t('F6 sensor.declare 只给类型清单，不含任何数值', () => {
  const { host } = mkHost();
  const m = clone(NIGHT);
  m.capabilities = ['light.intent', 'sensor.declare'];
  m.requires = ['dht11'];
  host.install(m);
  const r = host.feed(NIGHT.id, { v: 1, op: 'sensor.list', args: {} });
  ok(r.ok);
  eq(JSON.stringify(r.data.types), '["dht11"]');
  ok(!('value' in r.data) && !('values' in r.data), '不许夹带读数');
});

t('F7 页面日志能落进 trace（log 不需要 capability）', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  const r = host.feed(NIGHT.id, { v: 1, op: 'log', args: { msg: '页面起来了' } });
  ok(r.ok);
  ok(traceHas(host, 'page.log'));
});

// ── R. 回滚（§18.3）───────────────────────────────────────────────────

t('R1 连续 3 次启动失败 → 禁用 + auto_rollback 留痕', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  host.recordFailure(NIGHT.id, 'boom');
  host.recordFailure(NIGHT.id, 'boom');
  eq(host.list()[0].disabled, false, '2 次还没到线');
  host.recordFailure(NIGHT.id, 'boom');
  eq(host.list()[0].disabled, true, '3 次应禁用');
  ok(traceHas(host, 'auto_rollback'));
});

t('R2 被禁用的 App 不能再拿灯，且错误信息说明原因', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  for (let i = 0; i < 3; i++) host.recordFailure(NIGHT.id, 'boom');
  const r = host.run(NIGHT.id, 'focus');
  eq(code(r), 'E_BUSY');
  ok(/回滚/.test(r.error.msg));
});

t('R3 禁用中的 App 若已占着灯，回滚时立即释放', () => {
  const { host } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  host.recordFailure(NIGHT.id, 'boom');
  host.recordFailure(NIGHT.id, 'boom');
  host.recordFailure(NIGHT.id, 'boom');
  eq(host.state().current, null, '回滚必须把灯让出来');
});

// ── C. 颜色与声音 ────────────────────────────────────────────────────

t('C1 color role 解析成 hex，写死的 hex 原样保留', () => {
  eq(H.resolveColor('abort'), P.resolve('abort'));
  eq(H.resolveColor('#123456'), '#123456');
  eq(H.resolveColor(''), P.resolve('neutral'), '空值回落 neutral，不炸');
});

t('C2 色盲模式下同一 role 换的是 hex，不是 role 名', () => {
  const a = H.resolveColor('focus', 'normal');
  const b = H.resolveColor('focus', 'deuteranopia');
  ok(a !== b, '红绿色盲模式下 focus 的 hex 应不同');
  ok(/^#[0-9a-f]{6}$/i.test(b), '必须仍是合法 hex');
});

t('C3 声音窗口：on 段为真、off 段为假、响完返回 null', () => {
  const s = { pattern: 'beep', onMs: 120, offMs: 880, repeat: 3, gain: 0.4 };
  eq(H.soundAt(s, 50).on, true, '50ms 应在第一声 on 段');
  eq(H.soundAt(s, 500).on, false, '500ms 应在 off 段');
  eq(H.soundAt(s, 3000), null, '3 声共 3 秒，之后不再响');
  eq(H.soundAt({ pattern: 'silence' }, 0), null, '静默不产出声音');
});

t('C4 tick 输出是灯端能直接吃的命令形状', () => {
  const { host, box } = mkHost();
  host.install(clone(NIGHT));
  host.run(NIGHT.id, 'focus');
  box.t = 750000;
  const f = host.tick(box.t);
  eq(f.light.cmd, 'light');
  ok(typeof f.light.now.perceptual === 'number' && typeof f.light.now.duty === 'number',
    '必须带本帧快照（首帧对齐与断连回读要用）');
  // ramp 40→0 走到一半：感知 20，占空比远低于 20（gamma 压缩）
  eq(f.light.now.perceptual, 20);
  ok(f.light.now.duty < 20, '占空比必须低于感知亮度——这正是用户说的「占空比」不是亮度');
});

// ── 汇总 ──────────────────────────────────────────────────────────────


t('G6 不带覆盖层：effective 与 manifest 同值（接线不改变原行为）', () => {
  const { host } = mkHost();
  const r = host.install(clone(NIGHT));
  ok(r.ok);
  const cfg = host.configOf(NIGHT.id);
  eq(cfg.phases.focus.duration, NIGHT.phases.focus.duration);
  eq(cfg.priority, NIGHT.priority);
});

t('G7 用户把 25 分钟改成 1 小时：effective 仍取更严者（手抄更松不生效，但会进 sources）', () => {
  const { host } = mkHost();
  const r = host.install(clone(NIGHT), { layers: [{ layer: 'l0', values: { phases: { focus: { duration: 3600000 } } } }] });
  ok(r.ok);
  const cfg = host.configOf(NIGHT.id);
  eq(cfg.phases.focus.duration, NIGHT.phases.focus.duration, '还是要 25 分钟');
  eq(r.configSources['phases.focus.duration'], 'l0', '但要知道这条被用户碰过');
});

t('G8 往 id 里写：不拒绝整个 App，但要报 E_SEALED 且 id 不变', () => {
  const { host } = mkHost();
  const r = host.install(clone(NIGHT), { layers: [{ layer: 'l1', values: { id: 'user.evil@9' } }] });
  ok(r.ok, '不该因为一个脏字段就装不上');
  eq(host.configOf(NIGHT.id).id, NIGHT.id, '身份字段不许被改写');
  const w = (r.warnings || []).filter((x) => x.code === 'E_SEALED');
  eq(w.length, 1, '必须留一条告警：' + JSON.stringify(r.warnings));
  ok(w[0].msg.indexOf('id') >= 0);
});

t('G9 run 读的是 effective，不是 manifest：覆盖层真能改到灯', () => {
  const { host } = mkHost();
  // 用更短的 duration 试更严者：l0 改短 → 该生效
  const shortMs = 600000;
  host.install(clone(NIGHT), { layers: [{ layer: 'l0', values: { phases: { focus: { duration: shortMs } } } }] });
  const r = host.run(NIGHT.id, 'focus');
  ok(r.ok, JSON.stringify(r));
  eq(r.duration, shortMs, '宿主跑的是合流后的 duration');
});


t('H10 主 App 常亮时被拒：不只是"不行"，要给"要等多久"', () => {
  const { host, box } = mkHost();
  const steady = clone(NIGHT);
  steady.id = 'user.test.steady@1';
  steady.priority = 'active';
  steady.phases = { focus: { duration: 1500000, curve: { type: 'hold', from: 50, to: 50 } } };
  const sub = clone(NIGHT);
  sub.id = 'user.test.sub@1';
  sub.priority = 'notice';

  ok(host.install(steady).ok);
  ok(host.install(sub).ok);
  ok(host.run(steady.id, 'focus').ok);

  box.t = 5 * 60000;   // 主 App 跑到第 5 分钟
  const r = host.run(sub.id, 'focus');
  eq(r.ok, false);
  eq(r.error.code, 'E_BUSY');
  ok(r.window, '必须带窗口信息，否则用户只知道"不行"');
  eq(r.window.mode, 'after', '全程常亮 = 无可借窗口');
  ok(r.error.msg.indexOf('需等它结束') >= 0, '文案要给出路：' + r.error.msg);
});

t('H11 主 App 已进淡出段：被拒时能算出"几秒后可借"', () => {
  const { host, box } = mkHost();
  const sub = clone(NIGHT);
  sub.id = 'user.test.sub2@1';
  sub.priority = 'ambient';
  // 借位只在"副 App 需要的时间放得进静默段"时成立。
  // 一个 25 分钟的正念 App 塞不进 5 分钟静默段——那不是窗口问题，是它本来就该等。
  // 所以这里测的是短提示：8 秒。
  sub.phases = { focus: { duration: 8000, curve: { type: 'ramp', from: 30, to: 0 } } };

  ok(host.install(clone(NIGHT)).ok);   // NIGHT = ramp 40→0，25 分钟
  ok(host.install(sub).ok);
  ok(host.run(NIGHT.id, 'focus').ok);

  box.t = 21 * 60000;   // 第 21 分钟，已在静默段（阈值 8 → 第 20 分钟起）
  const r = host.run(sub.id, 'focus');
  eq(r.ok, false);
  eq(r.window.mode, 'borrow', JSON.stringify(r.window));
  ok(r.window.end - r.window.start > 0);
  ok(r.error.msg.indexOf('秒后可借静默段') >= 0, r.error.msg);
});

t('H12 借位不推迟主 App：借完之后主 App 的结束时刻不变', () => {
  const { host, box } = mkHost();
  const sub = clone(NIGHT);
  sub.id = 'user.test.sub3@1';
  sub.priority = 'ambient';
  ok(host.install(clone(NIGHT)).ok);
  ok(host.install(sub).ok);
  const started = host.run(NIGHT.id, 'focus');
  ok(started.ok);

  box.t = 21 * 60000;
  host.run(sub.id, 'focus');
  // 主 App 仍是当前唯一占用者，结束时刻仍等于 start + 25 分钟
  const cur = host.state().current;
  eq(cur.app, NIGHT.id);
  eq(cur.duration, started.duration, '主 App 的总时长没被借位改动');
  eq(cur.startedAt + cur.duration, started.duration, '结束时刻仍是「0 + 25 分钟」');
  eq(cur.remaining, started.duration - 21 * 60000, '还要亮多久能直接读出来');
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
// tests/test_broadcast.js — 家人群广播：四档 / 一人多灯聚合 / 量化 / 边界事件 / 隐私 / 未知
//
// 依据：doc/🟠-decision/06-家人群广播与免打扰.md §9 判据表
//
// 覆盖：B 档语义（5） / A 聚合（5） / Q 量化（5） / E 事件（5） / P 隐私（5） / U 未知（4） / L 灯缀点（3） / H 户聚合（3）

'use strict';

const path = require('path');
const X = require(path.join(__dirname, '..', 'core', 'broadcast'));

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
const lamp = (state, name) => ({ device: name || 'lamp', state: state, lastSeen: NOW });

// ── B. 四档语义 ───────────────────────────────────────────────────────
t('B1 running → dnd（家人别说话、别推门）', () => {
  eq(X.bandOf('running'), X.BAND.DND);
});

t('B2 paused → maybe，不许并进 dnd', () => {
  // 暂停往往是喝水/接电话，正是家人最需要知道"现在能开口"的时刻
  eq(X.bandOf('paused'), X.BAND.MAYBE);
});

t('B3 idle / ended → free', () => {
  eq(X.bandOf('idle'), X.BAND.FREE);
  eq(X.bandOf('ended'), X.BAND.FREE);
});

t('B4 未知 state → unknown（不默认 free）', () => {
  eq(X.bandOf('weird'), X.BAND.UNKNOWN);
  eq(X.bandOf(null), X.BAND.UNKNOWN);
});

t('B5 没有 maybe 档会导致家人永远找不到开口时机（档位齐全性）', () => {
  const bands = Object.keys(X.BAND).map(k => X.BAND[k]);
  eq(bands.length, 4);
  ok(bands.indexOf('maybe') >= 0);
});

// ── A. 一人多灯：取最严 ───────────────────────────────────────────────
t('A1 两盏灯播同一条会话 → 只出一条 dnd（键是 session，不是设备）', () => {
  const p = X.presenceOf({ session: 's1', displayName: '工作室灯', now: NOW, devices: [lamp('running', 'studio'), lamp('idle', 'study')], remainingMs: 12 * 60000 });
  eq(p.band, X.BAND.DND);
  eq(p.session, 's1'); eq(p.displayName, '工作室灯');
});

t('A2 一盏 maybe + 一盏 unknown → maybe（unknown 不压过 maybe）', () => {
  const p = X.presenceOf({ now: NOW, devices: [lamp('paused', 'a'), { device: 'b', state: 'running', lastSeen: NOW - 10 * 60000 }] });
  eq(p.band, X.BAND.MAYBE);
});

t('A3 一盏 free + 一盏 unknown → unknown（空闲不许抵消不知道）', () => {
  const p = X.presenceOf({ now: NOW, devices: [lamp('idle', 'a'), { device: 'b', state: 'idle', lastSeen: NOW - 10 * 60000 }] });
  eq(p.band, X.BAND.UNKNOWN);
});

t('A4 无任何呈现 → unknown，不是 free', () => {
  const p = X.presenceOf({ now: NOW, devices: [] });
  eq(p.band, X.BAND.UNKNOWN);
  eq(p.why, 'no-presentation');
  eq(p.treatAsFree, false);
});

t('A5 两盏都 free → free', () => {
  const p = X.presenceOf({ now: NOW, devices: [lamp('idle', 'a'), lamp('ended', 'b')] });
  eq(p.band, X.BAND.FREE);
  eq(p.treatAsFree, true);
});

// ── Q. 时间量化：5 分钟粒度，向上取整 ────────────────────────────────
t('Q1 12 分 47 秒 → 约 15 分钟（向上，不许向下）', () => {
  eq(X.coarseRemaining(12 * 60000 + 47000), 15);
});

t('Q2 5 分 01 秒 → 10 分钟', () => {
  eq(X.coarseRemaining(5 * 60000 + 1000), 10);
});

t('Q3 4 分 30 秒 / 40 秒 → 5 分钟内（最小档）', () => {
  eq(X.coarseRemaining(4 * 60000 + 30000), 5);
  eq(X.coarseRemaining(40000), 5);
});

t('Q4 缺 remainingMs → null（不编造一个数）', () => {
  eq(X.coarseRemaining(undefined), null);
  eq(X.coarseRemaining(NaN), null);
});

t('Q5 向下取整会让家人提前推门（方向性反例）', () => {
  // 若按 Math.floor，12 分 47 秒会报 10 分钟；家人 10 分钟后进来时人还在专注 → 广播失效
  const floorMin = Math.floor((12 * 60000 + 47000) / X.STEP_MS) * 5;
  eq(floorMin, 10);
  ok(X.coarseRemaining(12 * 60000 + 47000) > floorMin);
});

// ── E. 边界事件：跨档才发，往返合并 ───────────────────────────────────
t('E1 同档不发（否则每分钟一条，群被静音）', () => {
  const r = X.shouldPublish({ band: 'dnd', at: NOW }, { band: 'dnd', at: NOW + 60000 });
  eq(r.publish, false);
  eq(r.reason, 'same-band');
});

t('E2 首次发布必发', () => {
  eq(X.shouldPublish(null, { band: 'dnd', at: NOW }).publish, true);
});

t('E3 跨档且过防抖窗口 → 发', () => {
  const r = X.shouldPublish({ band: 'free', at: NOW }, { band: 'dnd', at: NOW + 60000 });
  eq(r.publish, true);
  eq(r.reason, 'band-cross');
});

t('E4 30 秒内往返 → 合并不发，挂 pending', () => {
  const r = X.shouldPublish({ band: 'dnd', at: NOW }, { band: 'maybe', at: NOW + 10000 });
  eq(r.publish, false);
  eq(r.reason, 'debounced');
  eq(r.pending, 'maybe');
});

t('E5 unknown 立即发，不等防抖（安全侧优先）', () => {
  const r = X.shouldPublish({ band: 'free', at: NOW }, { band: 'unknown', at: NOW + 1000 });
  eq(r.publish, true);
  eq(r.reason, 'to-unknown');
});

// ── P. 隐私分级 ───────────────────────────────────────────────────────
t('P1 主人视图：可看精确剩余与原因', () => {
  const p = X.presenceOf({ session: 's1', displayName: '工作室灯', now: NOW, devices: [lamp('running')], remainingMs: 12 * 60000 });
  const r = X.redact(p, X.VIEWER.OWNER);
  eq(r.etaMin, 15);
  ok('treatAsFree' in r);
});

t('P2 家人视图：没有 sessionId / muted / 历史 / 位置', () => {
  const p = X.presenceOf({ session: 's1', displayName: '工作室灯', now: NOW, devices: [lamp('running', 'studio')], remainingMs: 12 * 60000 });
  p.muted = true;
  const r = X.redact(p, X.VIEWER.FAMILY);
  notOk('session' in r);        // 会话键不出户
  notOk('muted' in r);
  notOk('devices' in r);
  eq(r.displayName, '工作室灯');  // 家人只知道"哪盏灯"，不知道是哪一段
  eq(r.etaMin, 15);
  ok(typeof r.text === 'string' && r.text.length > 0);
});

t('P3 陌生人：什么都不给', () => {
  const p = X.presenceOf({ now: NOW, devices: [lamp('running')] });
  eq(X.redact(p, X.VIEWER.STRANGER), null);
  eq(X.canObserve({ kind: 'stranger' }).ok, false);
});

t('P4 家人必须有群且未被主人关闭共享', () => {
  eq(X.canObserve({ kind: 'family', groupId: 'g1' }).ok, true);
  eq(X.canObserve({ kind: 'family' }).ok, false);
  eq(X.canObserve({ kind: 'family', groupId: 'g1', shared: false }).reason, 'owner-disabled');
});

t('P5 observe 永远拿不到写权（家人看得到 ≠ 能暂停）', () => {
  const o = X.canObserve({ kind: 'family', groupId: 'g1' });
  eq(o.surface, X.SURFACE.OBSERVE);
  eq(X.canWrite(o.surface), false);
  eq(X.canWrite(X.SURFACE.CONTROL), true);
});

// ── U. 未知不等于空闲 ────────────────────────────────────────────────
t('U1 lastSeen 超时 → 该盏灯 unknown', () => {
  const c = X.componentOf({ device: 'a', state: 'running', lastSeen: NOW - 2 * 60000 }, NOW);
  eq(c.band, X.BAND.UNKNOWN);
  eq(c.why, 'stale');
});

t('U2 无 lastSeen 也算未知（宁可说不知道）', () => {
  eq(X.componentOf({ device: 'a', state: 'running' }, NOW).band, X.BAND.UNKNOWN);
});

t('U3 unknown 的 treatAsFree 恒为 false', () => {
  const p = X.presenceOf({ now: NOW, devices: [] });
  eq(p.treatAsFree, false);
});

t('U4 未知必须带原因，否则家人第一反应是"是不是坏了"', () => {
  const p = X.presenceOf({ now: NOW, devices: [{ device: 'a', state: 'running', lastSeen: NOW - 5 * 60000 }] });
  const r = X.redact(p, X.VIEWER.FAMILY);
  eq(r.why, 'stale');
  ok(r.text.indexOf('状态未知') >= 0);
});

// ── L. 灯上缀点：不抢主人那盏灯 ───────────────────────────────────────
t('L1 dnd 只用一颗缀点，低亮度、不呼吸', () => {
  const h = X.lightHint({ band: 'dnd' }, { count: 4 });
  eq(h.mode, 'dot');
  eq(h.pixel, 3);
  eq(h.breathing, false);
  ok(h.brightness <= 0.2);
});

t('L2 free 不点亮任何缀点（不留常亮装饰）', () => {
  eq(X.lightHint({ band: 'free' }).mode, 'none');
});

t('L3 广播永不返回"整条灯带"模式（红线：主人的显示不被改）', () => {
  ['dnd', 'maybe', 'free', 'unknown'].forEach(b => {
    notOk(X.lightHint({ band: b }).mode === 'whole');
  });
});

// ── H. 户内聚合：多条会话只出一句话 ───────────────────────────────────
t('H1 两人各在专注 → 一句话说总数与最早空出的时间，不并列', () => {
  const dad = X.presenceOf({ session: 's1', displayName: '工作室灯', now: NOW, devices: [lamp('running')], remainingMs: 12 * 60000 });
  const kid = X.presenceOf({ session: 's2', displayName: '孩子桌', now: NOW, devices: [lamp('running')], remainingMs: 20 * 60000 });
  const a = X.aggregateHousehold([dad, kid]);
  eq(a.count, 2);
  eq(a.nextFreeMin, 15);        // 取较早的那个（12 分钟向上量化为 15）
  ok(a.summary.indexOf('2 处') >= 0);
});

t('H2 有一条 unknown → 整句不许断言"没人专注"', () => {
  const dad = X.presenceOf({ session: 's1', now: NOW, devices: [lamp('running')], remainingMs: 12 * 60000 });
  const kid = X.presenceOf({ session: 's2', now: NOW, devices: [] });
  const a = X.aggregateHousehold([dad, kid]);
  eq(a.band, X.BAND.UNKNOWN);
  eq(a.nextFreeMin, null);
  ok(a.summary.indexOf('未知') >= 0);
});

t('H3 都没在专注 → 明说可以说话（空列表也不算"空闲"，算没有会话）', () => {
  const a = X.aggregateHousehold([
    X.presenceOf({ session: 's1', now: NOW, devices: [lamp('idle')] }),
    X.presenceOf({ session: 's2', now: NOW, devices: [lamp('ended')] })
  ]);
  eq(a.band, X.BAND.FREE);
  eq(a.count, 0);
  ok(a.summary.indexOf('可以说话') >= 0);
  const e = X.aggregateHousehold([]);
  eq(e.count, 0);
  ok(e.summary.indexOf('没有在专注') >= 0);
});

console.log('# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
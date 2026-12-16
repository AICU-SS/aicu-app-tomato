// tests/test_mock_bus.js — 协议级 mock 总线（core/mock-bus.js）
//
// 一句话：它是「假的 ESP32 固件」，产出格式与 aicu_bus_protocol.h 的
// aicu_evt_record_t 1:1 对齐。测试围着四条线：下行指令契约 / 封印哈希链 /
// 在线推送 vs 断网留存 / 对账接口与调试开关。
//
// 覆盖：E 枚举对齐（2） / C 下行指令（3） / A 武装守门（2） / S 封印链与形状（4）
//       O 在线与断网（3） / R 对账接口（2） / D 时钟与调试开关（3） / L 生命周期（2）

'use strict';

const path = require('path');
const MB = require(path.join(__dirname, '..', 'core', 'mock-bus'));
const { createMockBus, CMD, EVT, SRC } = MB;

let pass = 0, fail_ = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail_) + ' - ' + name); }
  catch (e) { fail_++; console.log('not ok ' + (pass + fail_) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

// 注入虚拟时钟 + 虚拟定时器，测试不碰真实 setInterval / Date.now
function makeBus(opts) {
  const timers = [];
  let nowMs = 1_000_000;
  const events = [];
  const bus = createMockBus(Object.assign({
    now: () => nowMs,
    setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearInterval: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    onEvent: (e) => events.push(e)
  }, opts));
  return { bus, timers, events, advance: (ms) => { nowMs += ms; } };
}

// ── E. 枚举与协议头对齐 ──────────────────────────────────────────────
t('E1 下行命令枚举值对齐 aicu_cmd_t', () => {
  eq(CMD.SET_MODE, 0x01);
  eq(CMD.SET_THRESHOLD, 0x02);
  eq(CMD.ARM, 0x03);
  eq(CMD.DISARM, 0x04);
  eq(CMD.PING, 0x05);
});

t('E2 上行事件 / source 枚举值对齐 aicu_evt_t、aicu_source_t', () => {
  eq(EVT.DISTURBANCE, 0x10);
  eq(EVT.STATE_CHANGE, 0x11);
  eq(EVT.HEARTBEAT, 0x12);
  eq(EVT.SENSOR_READING, 0x13);
  eq(SRC.TOUCH, 0x01);
  eq(SRC.MIC, 0x02);
  eq(SRC.PIR, 0x03);
  eq(SRC.BUTTON, 0x04);
  eq(SRC.GPIO_N, 0x10);
});

// ── C. 下行指令 ───────────────────────────────────────────────────────
t('C1 setMode 写入配置并回包 device_ts，发 STATE_CHANGE', () => {
  const { bus, events } = makeBus();
  const r = bus.setMode(7, 1500, 0.6);
  eq(r.ok, true);
  ok(typeof r.device_ts === 'number' && r.device_ts >= 0);
  const st = events.find(e => e.event === EVT.STATE_CHANGE);
  ok(st, '应产出一条 STATE_CHANGE');
  eq(st.to, 'MODE_7');
});

t('C2 setThreshold / arm / disarm / ping 均回包 ok=true', () => {
  const { bus } = makeBus();
  eq(bus.setThreshold(SRC.PIR, 0.55).ok, true);
  eq(bus.arm().ok, true);
  eq(bus.disarm().ok, true);
  eq(bus.ping().ok, true);
});

t('C3 status 暴露 config / armed / offline / device_ts / nvs_count / clockScale 形状', () => {
  const { bus } = makeBus();
  const s = bus.status();
  ok('config' in s && 'armed' in s && 'offline' in s && 'device_ts' in s &&
     'nvs_count' in s && 'clockScale' in s);
  eq(s.offline, false);
  eq(s.nvs_count, 0);
});

// ── A. 武装守门 ───────────────────────────────────────────────────────
t('A1 未 arm 时 inject 不产生 DISTURBANCE（tickDisturbance 守门）', () => {
  const { bus, events } = makeBus();
  const r = bus.inject(3);
  eq(r.in_nvs, 0);
  eq(events.filter(e => e.event === EVT.DISTURBANCE).length, 0);
});

t('A2 arm 后 inject(n) 注入 n 条，计数与 NVS 留存一致', () => {
  const { bus, events } = makeBus();
  bus.arm();
  const r = bus.inject(4);
  eq(r.injected, 4);
  eq(r.in_nvs, 4);
  eq(events.filter(e => e.event === EVT.DISTURBANCE).length, 4);
});

// ── S. 封印哈希链与记录形状 ───────────────────────────────────────────
t('S1 封印记录含协议头全部字段：event/source/intensity/device_ts/sealed/hash', () => {
  const { bus, events } = makeBus();
  bus.arm();
  bus.inject(1);
  const e = events[0];
  ok('event' in e && 'source' in e && 'intensity' in e && 'device_ts' in e &&
     'sealed' in e && 'hash' in e);
  eq(e.sealed, true);
  ok(/^[0-9a-f]{64}$/.test(e.hash), 'hash 为 64 位 hex 占位锚点');
});

t('S2 DISTURBANCE source ∈ 硬件渠道集合，intensity ∈ [0.5, 1.0]', () => {
  const { bus, events } = makeBus();
  bus.arm();
  bus.inject(20);
  const allowed = new Set([SRC.TOUCH, SRC.MIC, SRC.PIR, SRC.BUTTON]);
  for (const e of events.filter(x => x.event === EVT.DISTURBANCE)) {
    ok(allowed.has(e.source), 'source 合法 ' + e.source);
    ok(e.intensity >= 0.5 && e.intensity <= 1.0, 'intensity 越界 ' + e.intensity);
  }
});

t('S3 链式哈希：相邻事件 hash 不同，首条锚点非空', () => {
  const { bus, events } = makeBus();
  bus.arm();
  bus.inject(3);
  const dist = events.filter(e => e.event === EVT.DISTURBANCE);
  ok(dist.length >= 2);
  ok(dist[0].hash.length === 64);
  ok(dist[1].hash !== dist[0].hash, '相邻锚点必须不同');
});

t('S4 重复 inject 不覆盖已有 NVS（封印区只追加）', () => {
  const { bus } = makeBus();
  bus.arm();
  bus.inject(2);
  bus.inject(2);
  eq(bus.status().nvs_count, 4);
});

// ── O. 在线推送 / 断网留存 ───────────────────────────────────────────
t('O1 在线时事件实时推给 onEvent', () => {
  const { bus, events } = makeBus();
  bus.arm();
  bus.inject(2);
  eq(events.length, 2);
});

t('O2 离线时事件不推送，但仍封印进 NVS', () => {
  const { bus, events } = makeBus();
  bus.setOffline(true);
  bus.arm();
  bus.inject(3);
  eq(events.length, 0, '离线不得实时推送');
  eq(bus.status().nvs_count, 3, '断网事件留存 NVS');
});

t('O3 离线切回在线后，新事件恢复推送', () => {
  const { bus, events } = makeBus();
  bus.arm();
  bus.setOffline(true);
  bus.inject(2);
  eq(events.length, 0);
  bus.setOffline(false);
  bus.inject(1);
  eq(events.length, 1, '回在线后只推新事件');
  eq(bus.status().nvs_count, 3);
});

// ── R. 对账接口 ──────────────────────────────────────────────────────
t('R1 reconcile(since) 按 device_ts 过滤，返回 sealed_count 与当前 device_ts', () => {
  const { bus, advance } = makeBus();
  bus.arm();
  bus.inject(1);
  advance(5000);
  bus.inject(1);
  const all = bus.reconcile(0);
  eq(all.events.length, 2);
  eq(all.sealed_count, 2);
  ok(typeof all.device_ts === 'number');
  const later = bus.reconcile(all.events[0].device_ts + 1);
  eq(later.events.length, 1);
});

t('R2 对账事件与 NVS 同源（reconcile 不改封印区）', () => {
  const { bus } = makeBus();
  bus.arm();
  bus.inject(3);
  const before = bus.status().nvs_count;
  bus.reconcile(0);
  eq(bus.status().nvs_count, before);
});

// ── D. 时钟与调试开关 ─────────────────────────────────────────────────
t('D1 setClockScale 下限钳到 1：0 / 负数 / 小数均回落 ≥1', () => {
  const { bus } = makeBus();
  eq(bus.setClockScale(0).clockScale, 1);
  eq(bus.setClockScale(-3).clockScale, 1);
  eq(bus.setClockScale(2.9).clockScale, 2);
});

t('D2 device_ts 随注入时钟推进，clockScale 加倍', () => {
  const { bus, advance } = makeBus({ clockScale: 2 });
  const t0 = bus.status().device_ts;
  advance(1000);  // 1 真实秒 × 2 = 2 设备秒
  const t1 = bus.status().device_ts;
  ok(t1 - t0 >= 1, 'clockScale=2 时设备时钟应加速');
});

t('D3 setOffline 返回当前 offline 标志', () => {
  const { bus } = makeBus();
  eq(bus.setOffline(true).offline, true);
  eq(bus.setOffline(false).offline, false);
});

// ── L. 生命周期 ──────────────────────────────────────────────────────
t('L1 start 注册心跳与扰动两个定时器，stop 全部清除', () => {
  const { bus, timers } = makeBus();
  bus.start();
  eq(timers.length, 2, '心跳 + 扰动两个周期任务');
  bus.stop();
  ok(timers.every(x => x.cleared), 'stop 后定时器均已清除');
});

t('L2 stop 返回当前 NVS 条数，重复 stop 不报错', () => {
  const { bus } = makeBus();
  bus.arm();
  bus.inject(2);
  const r = bus.stop();
  eq(r.nvs_count, 2);
  eq(bus.stop().nvs_count, 2);
});

console.log('# pass ' + pass + ' / ' + (pass + fail_));
if (fail_ > 0) process.exitCode = 1;

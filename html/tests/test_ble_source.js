// tests/test_ble_source.js — M5 接 C6：蓝牙事件源 + 双通道切换骨架（7 项）
//
// 零依赖 node；继承 test_* 范式：自执行打印 `# pass X / Y`，run_all.js 汇总。
// 解除 M5 阻塞（依赖 thetomatolight 固件蓝牙链路，本地无仓/需硬件 bench）：
//   把"真蓝牙读取"抽象为 decode 契约 + reader 占位；BLE 不可用时双通道回落 mock，
//   硬件就绪只需替换 reader（契约不变）。本套件用注入的 provisioned reader 模拟"已布置硬件"。

'use strict';

const assert = require('assert');
const schema = require('../core/schema');
const { BleChannel, defaultDecodeFrame, createPendingReader, createBleSource, createChannelSwitch }
  = require('../core/ble-source');

let pass = 0;
let fail = 0;
const fails = [];

function test(name, fn) {
  try {
    fn();
    pass++;
    console.log('ok - ' + name);
  } catch (e) {
    fail++;
    fails.push(name);
    console.log('not ok - ' + name + ' :: ' + e.message);
  }
}

// 测试用"已布置硬件"reader：start 时立即吐一帧（PIR 进入），ready=true
function provisionedReader(frame) {
  const f = frame || { sensor: 'PIR', event: 'enter', duration_s: 45, recover_s: 90 };
  return {
    start(onFrame) { onFrame(f); return { ready: true }; },
    stop() {}
  };
}

// 无副作用定时器桩：mock 源 start 不会注册真实全局 setInterval（避免事件循环不排空 → 子进程挂起）
const noopTimer = { setInterval: () => 0, clearInterval: () => {} };

// ===== 解码契约 =====

test('B1 decode 映射 sensor+event → BREAK_SOURCES', () => {
  assert.strictEqual(defaultDecodeFrame({ sensor: 'PIR', event: 'enter' }).source, schema.BREAK_SOURCES.PIR_ENTER);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'PIR', event: 'leave' }).source, schema.BREAK_SOURCES.PIR_LEAVE);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'MIC', event: 'voice' }).source, schema.BREAK_SOURCES.MIC_VOICE);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'MIC', event: 'noise' }).source, schema.BREAK_SOURCES.MIC_NOISE);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'TOUCH', event: 'tap' }).source, schema.BREAK_SOURCES.TOUCH);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'BUTTON', event: 'tap' }).source, schema.BREAK_SOURCES.BUTTON);
});

test('B2 decode 未知帧 → null（丢弃，不污染归因）', () => {
  assert.strictEqual(defaultDecodeFrame({ sensor: 'LIDAR', event: 'blink' }), null);
  assert.strictEqual(defaultDecodeFrame({ sensor: 'PIR', event: 'wobble' }), null);
  assert.strictEqual(defaultDecodeFrame(null), null);
});

test('B3 BLE 源 feedFrame 发同 schema 事件（t 透传，来源自带恢复）', () => {
  const events = [];
  const ble = createBleSource({ emit: (e) => events.push(e) });
  const ev = ble.feedFrame({ sensor: 'PIR', event: 'enter', duration_s: 45, recover_s: 90 }, 180000);
  assert.strictEqual(ev.source, schema.BREAK_SOURCES.PIR_ENTER);
  assert.strictEqual(events.length, 1);
  assert.strictEqual(events[0].source, schema.BREAK_SOURCES.PIR_ENTER);
  assert.strictEqual(events[0].t, 180000);
  assert.strictEqual(events[0].duration_s, 45);
  assert.strictEqual(events[0].recover_s, 90);
});

// ===== reader 占位（硬件未布置） =====

test('B4 BLE 源 + 占位 reader → start 报未布置，未进入运行态', () => {
  const events = [];
  const ble = createBleSource({ emit: (e) => events.push(e) }); // 默认 createPendingReader
  const r = ble.start();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'hardware_not_provisioned');
  assert.strictEqual(ble.isRunning(), false);
  assert.strictEqual(events.length, 0);
});

test('B5 BLE 源 + 已布置 reader → start 就绪，帧经 decode 流出', () => {
  const events = [];
  const ble = createBleSource({
    emit: (e) => events.push(e),
    reader: provisionedReader({ sensor: 'MIC', event: 'voice', duration_s: 60, recover_s: 120 })
  });
  const r = ble.start();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(ble.isRunning(), true);
  assert.strictEqual(events.length, 1);
  assert.strictEqual(events[0].source, schema.BREAK_SOURCES.MIC_VOICE);
  assert.strictEqual(events[0].recover_s, 120);
  assert.strictEqual(ble.stop(), true);
});

// ===== 双通道切换（互斥 + 回落） =====

test('B6 切换默认 start → MOCK 运行；start(BLE) 无硬件 → 回落 MOCK（互斥只一路）', () => {
  let mockRuns = 0, mockStops = 0;
  const mockFactory = (e) => {
    const src = require('../core/mock-source').createMockSource(
      Object.assign({ emit: e }, noopTimer)); // 注入桩定时器，避免真实 setInterval 泄漏
    const origStart = src.start.bind(src);
    return Object.assign({}, src, {
      start() { mockRuns++; return origStart(); },
      stop() { mockStops++; return src.stop(); }
    });
  };
  const sw = createChannelSwitch({ mockFactory: mockFactory });
  const m = sw.start(); // 默认 mock
  assert.strictEqual(m.channel, BleChannel.MOCK);
  assert.strictEqual(m.fellBack, false);
  assert.strictEqual(sw.isRunning(), true);

  const b = sw.start(BleChannel.BLE); // 无硬件 → 回落
  assert.strictEqual(b.requested, BleChannel.BLE);
  assert.strictEqual(b.fellBack, true);
  assert.strictEqual(b.channel, BleChannel.MOCK);
  assert.strictEqual(b.reason, 'hardware_not_provisioned');
  assert.strictEqual(sw.bleState(), 'unavailable');
  // 互斥：切到 BLE 回落时旧 mock 被停、新 mock 起一次（共 2 次 start / 1 次 stop）
  assert.strictEqual(mockRuns, 2);
  assert.strictEqual(mockStops, 1);
  assert.strictEqual(sw.isRunning(), true);
  sw.stop();
});

test('B7 切换 start(BLE) 已布置硬件 → BLE 运行，帧解码流出；再切 MOCK 停旧源', () => {
  let mockRuns = 0;
  const mockFactory = (e) => {
    const src = require('../core/mock-source').createMockSource(
      Object.assign({ emit: e }, noopTimer)); // 注入桩定时器，避免真实 setInterval 泄漏
    return Object.assign({}, src, { start() { mockRuns++; return src.start(); } });
  };
  const bleFactory = (e) => createBleSource({
    emit: e, reader: provisionedReader({ sensor: 'BUTTON', event: 'tap' })
  });
  const events = [];
  const sw = createChannelSwitch({ emit: (ev) => events.push(ev), mockFactory: mockFactory, bleFactory: bleFactory });
  const b = sw.start(BleChannel.BLE);
  assert.strictEqual(b.channel, BleChannel.BLE);
  assert.strictEqual(b.fellBack, false);
  assert.strictEqual(sw.bleState(), 'ready');
  assert.strictEqual(sw.isRunning(), true);
  assert.strictEqual(events.length, 1); // reader.start 立即吐帧
  assert.strictEqual(events[0].source, schema.BREAK_SOURCES.BUTTON);

  // 切回 mock：停 BLE、起 mock（互斥）
  const m = sw.start(BleChannel.MOCK);
  assert.strictEqual(m.channel, BleChannel.MOCK);
  assert.strictEqual(sw.isRunning(), true);
  assert.strictEqual(mockRuns, 1);
  sw.stop();
});

console.log(`# pass ${pass} / ${pass + fail}`);
if (fail > 0) {
  console.log('# 失败: ' + fails.join(', '));
}
process.exit(fail ? 1 : 0);

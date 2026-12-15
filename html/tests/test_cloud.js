// tests/test_cloud.js — M4 联网对比：对比池契约 / 离线 mock / 断网缓存 / 联网对账（7 项）
//
// 零依赖 node；继承 test_* 范式：自执行打印 `# pass X / Y`，run_all.js 汇总。
// 解除 M4 阻塞（云侧对比池未部署）：离线用本地匿名聚合顶替群体（文档 §8.3 模拟云），
// 真云池部署后只需替换 createCloud 的 baseline 来源（fetchCompare 契约不变）。

'use strict';

const assert = require('assert');
const { createCloud, CloudMode } = require('../core/cloud');
const efficiency = require('../core/efficiency');
const schema = require('../core/schema');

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

// 构造 anchorStats 输出形状的统计对象（cloud 只读取 avg_breaks_per_round / rounds）
function mkStats(avg, rounds, breaks) {
  return {
    anchor: '数学 · 一元二次方程',
    rounds: rounds,
    breaks: breaks,
    avg_breaks_per_round: avg,
    output_done: 1,
    by_source: {},
    segments: [0, 0, 0],
    top_source: null,
    top_segment: -1,
    sessions_n: 1
  };
}

test('C1 离线 submitLocal 入 pending 缓存', () => {
  const c = createCloud({ mode: CloudMode.OFFLINE });
  const r = c.submitLocal('数学 · 一元二次方程', mkStats(2.0, 3, 6));
  assert.strictEqual(r.synced, false);
  assert.strictEqual(r.queued, 1);
  assert.strictEqual(c.pendingCount(), 1);
});

test('C2 在线 submitLocal 并入 baseline（peer_n=1）', () => {
  const c = createCloud({ mode: CloudMode.ONLINE });
  c.submitLocal('数学 · 一元二次方程', mkStats(2.0, 3, 6));
  const cmp = c.fetchCompare('数学 · 一元二次方程');
  assert.strictEqual(cmp.available, true);
  assert.strictEqual(cmp.peer_n, 1);
  assert.ok(Math.abs(cmp.peer_avg_breaks_per_round - 2.0) < 1e-9);
});

test('C3 fetchCompare 无基准 → available=false', () => {
  const c = createCloud({});
  const cmp = c.fetchCompare('不存在的锚点');
  assert.strictEqual(cmp.available, false);
  assert.strictEqual(cmp.compared, false);
  assert.strictEqual(cmp.band, null);
});

test('C4 fetchCompare 有基准返回校准带（a_max<b_max）', () => {
  const c = createCloud({
    baseline: { '数学 · 一元二次方程': { peer_avg_breaks_per_round: 1.0, peer_n: 5 } }
  });
  const cmp = c.fetchCompare('数学 · 一元二次方程');
  assert.strictEqual(cmp.available, true);
  assert.strictEqual(cmp.peer_n, 5);
  assert.ok(cmp.band && cmp.band.avg_breaks_per_round.a_max > 0);
  assert.ok(cmp.band.avg_breaks_per_round.b_max > cmp.band.avg_breaks_per_round.a_max);
});

test('C5 reconcile 冲刷 pending 并增长 peer_n', () => {
  const c = createCloud({
    mode: CloudMode.OFFLINE,
    baseline: { '数学 · 一元二次方程': { peer_avg_breaks_per_round: 1.0, peer_n: 5 } }
  });
  c.submitLocal('数学 · 一元二次方程', mkStats(2.0, 3, 6)); // 离线入缓存
  assert.strictEqual(c.pendingCount(), 1);
  const r = c.reconcile();
  assert.strictEqual(r.flushed, 1);
  assert.strictEqual(c.pendingCount(), 0);
  assert.strictEqual(c.isReconciled(), true);
  assert.strictEqual(c.fetchCompare('数学 · 一元二次方程').peer_n, 6);
});

test('C6 云校准带替换本地带 → assess 口径变化', () => {
  const stats = mkStats(2.5, 4, 10); // 平均每轮 2.5 次打断
  const local = efficiency.assess(stats, efficiency.DEFAULT_LOCAL_BAND);
  const c = createCloud({
    baseline: { '数学 · 一元二次方程': { peer_avg_breaks_per_round: 1.0, peer_n: 50 } }
  });
  const cmp = c.fetchCompare('数学 · 一元二次方程');
  const cloud = efficiency.assess(stats, cmp.band);
  // 本地带 a_max=1.0/b_max=3.0 → 2.5 判 B；群体均值低(1.0)→校准带更严(a_max=0.8/b_max=1.5)→ 2.5 判 C
  assert.strictEqual(local.grade, schema.GRADES.B);
  assert.strictEqual(cloud.grade, schema.GRADES.C);
  assert.notStrictEqual(local.grade, cloud.grade); // 证明云校准真生效、接口同签名
});

test('C7 setMode 非法模式抛错', () => {
  const c = createCloud({});
  assert.throws(() => c.setMode('cloudy'), /非法模式/);
});

console.log(`# pass ${pass} / ${pass + fail}`);
if (fail > 0) {
  console.log('# 失败: ' + fails.join(', '));
  process.exit(1);
}

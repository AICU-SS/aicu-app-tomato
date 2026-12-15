// tests/test_cognition.js — M6 认知分级落地：端侧 vs 云升级接口统一（7 项）
//
// 零依赖 node；继承 test_* 范式：自执行打印 `# pass X / Y`，run_all.js 汇总。
// 验证"先过中间 + 离线模拟云"：EDGE 零云依赖即可裁定；CLOUD 经 M4 对比池换带（同 assess 签名），
// 无基准/未注入云时回落本地带（云端降级为接线点，认知不中断）。

'use strict';

const assert = require('assert');
const schema = require('../core/schema');
const efficiency = require('../core/efficiency');
const { createCognition, CognitionMode, createCloud, CloudMode } = require('../core/cognition');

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

// 构造带某锚点 + 某 avg_breaks_per_round 的 session（直接捏 stats 来源的 session 形状）
function mkSession(anchorText, rounds, breaks) {
  const s = schema.createSession({ id: 's_' + anchorText, start: 1700000000000 });
  s.rounds = rounds;
  s.breaks = [];
  for (let i = 0; i < breaks; i++) {
    s.breaks.push(schema.createBreak({ source: schema.BREAK_SOURCES.TOUCH, t: i * 1000 }));
  }
  const [subject, topic] = anchorText.split(' · ');
  s.output_mark = schema.createOutputMark({ knowledge: [{ subject: subject, topic: topic }] });
  return s;
}

test('N1 EDGE 模式零云依赖即可裁定（离线本我照常）', () => {
  const cog = createCognition({ mode: CognitionMode.EDGE }); // 未注入 cloud
  const s = mkSession('数学 · 一元二次方程', 4, 2); // avg=0.5 ≤ a_max 1.0 → A
  const v = cog.verdict(s);
  assert.strictEqual(v.grade, schema.GRADES.A);
  assert.strictEqual(v.cognition_mode, CognitionMode.EDGE);
  assert.strictEqual(v.cloud_upgraded, false);
  assert.strictEqual(v.cloud_degraded, false);
});

test('N2 EDGE 与 efficiency.assess 本地带口径一致', () => {
  const s = mkSession('物理 · 牛顿定律', 4, 10); // avg=2.5 → B（本地带 a_max1 b_max3）
  const cog = createCognition({ mode: CognitionMode.EDGE });
  const local = efficiency.assess(efficiency.anchorStats([s], '物理 · 牛顿定律'), efficiency.DEFAULT_LOCAL_BAND);
  const v = cog.verdict(s);
  assert.strictEqual(v.grade, local.grade);
  assert.strictEqual(v.grade, schema.GRADES.B);
});

test('N3 CLOUD 模式取对比池校准带 → 同接口改判档（B→C）', () => {
  const s = mkSession('数学 · 一元二次方程', 4, 10); // avg=2.5
  const cloud = createCloud({
    baseline: { '数学 · 一元二次方程': { peer_avg_breaks_per_round: 1.0, peer_n: 50 } } // 群体严 → 带更紧
  });
  const cog = createCognition({ mode: CognitionMode.CLOUD, cloud: cloud });
  const v = cog.verdict(s);
  assert.strictEqual(v.cloud_upgraded, true);
  assert.strictEqual(v.cognition_mode, CognitionMode.CLOUD);
  // 本地带判 B（2.5≤3.0）；云带 a_max0.8/b_max1.5 → 2.5 判 C
  assert.strictEqual(v.grade, schema.GRADES.C);
  assert.notStrictEqual(v.grade, schema.GRADES.B);
});

test('N4 CLOUD 模式但未注入云池 → 降级回落本地带（verdict == EDGE）', () => {
  const s = mkSession('化学 · 氧化还原', 4, 10); // avg=2.5
  const cog = createCognition({ mode: CognitionMode.CLOUD }); // 无 cloud
  const v = cog.verdict(s);
  assert.strictEqual(v.cloud_degraded, true);
  // 回落本地带 → 判 B（与 N2 同口径）
  const local = efficiency.assess(efficiency.anchorStats([s], '化学 · 氧化还原'), efficiency.DEFAULT_LOCAL_BAND);
  assert.strictEqual(v.grade, local.grade);
  assert.strictEqual(v.grade, schema.GRADES.B);
});

test('N5 CLOUD 模式有云池但该锚点无基准 → 降级回落本地带', () => {
  const s = mkSession('生物 · 光合作用', 4, 10); // avg=2.5
  const cloud = createCloud({ baseline: {} }); // 空池
  const cog = createCognition({ mode: CognitionMode.CLOUD, cloud: cloud });
  const v = cog.verdict(s);
  assert.strictEqual(v.cloud_degraded, true);
  assert.strictEqual(v.cloud_upgraded, false);
  const local = efficiency.assess(efficiency.anchorStats([s], '生物 · 光合作用'), efficiency.DEFAULT_LOCAL_BAND);
  assert.strictEqual(v.grade, local.grade);
});

test('N6 setMode 非法模式抛错', () => {
  const cog = createCognition({});
  assert.throws(() => cog.setMode('foggy'), /非法模式/);
});

test('N7 先过中间：EDGE 全程无 cloud 实例也不报错（离线优先验证）', () => {
  const cog = createCognition({}); // 默认 EDGE，无 cloud
  const s = mkSession('英语 · 时态', 5, 12); // avg=2.4 → B
  const v = cog.verdict(s);
  assert.strictEqual(v.cognition_mode, CognitionMode.EDGE);
  assert.strictEqual(v.grade, schema.GRADES.B);
  // 切到 CLOUD 但无云仍降级（认知不中断），验证"先过中间"韧性
  cog.setMode(CognitionMode.CLOUD);
  const v2 = cog.verdict(s);
  assert.strictEqual(v2.cloud_degraded, true);
  assert.strictEqual(v2.grade, schema.GRADES.B);
});

console.log(`# pass ${pass} / ${pass + fail}`);
if (fail > 0) {
  console.log('# 失败: ' + fails.join(', '));
  process.exit(1);
}

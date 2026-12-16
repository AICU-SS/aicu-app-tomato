// tests/test_sensor_record.js — 原始记录回归：三态 / 编解码 / 缓冲两域 / 同意门
//
// 依据：apps/RECORD-SPEC.md §1–§4
//       aicu-ss/knowledge/H/H24（满载留痕）· H25（三主体与"测不到"）· H23（排序用 seq）
//
// 覆盖：A 三态校验 / B 编解码与 crc / C 缓冲两域与丢弃留痕 / D 同意门
//
// 铁律：非法组合必须抛错，不得返回降级对象。

'use strict';

const path = require('path');
const SR = require(path.join(__dirname, '..', 'core', 'sensor-record'));
const { createBuffer, MODE } = require(path.join(__dirname, '..', 'core', 'record-buffer'));
const { createConsent, CONSENT } = require(path.join(__dirname, '..', 'core', 'consent-gate'));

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
  if (!threw) throw new Error(msg || '应当抛错但没抛');
}

function rec(over) {
  return SR.makeRecord(Object.assign({
    seq: 1, tsUptime: 1000, type: SR.TYPE.HR, state: SR.STATE.VALID, value: 72
  }, over || {}));
}

// ===== A. 三态校验 =====
t('A1 VALID 正常：带 value、reason=0', () => {
  const r = rec();
  eq(r.state, SR.STATE.VALID);
  eq(r.value, 72);
  eq(r.reason, SR.REASON.NONE);
  eq(SR.hasValue(r), true);
});

t('A2 VALID 带 reason 抛错（质量用 flags 表达，不占 reason）', () => {
  throws(() => rec({ reason: SR.REASON.LOW_PERFUSION }));
});

t('A3 VALID 无 value 抛错（不许拿 0 顶替"没测到"）', () => {
  throws(() => rec({ value: undefined }));
});

t('A4 INVALID 带 value 抛错（无效值不许占位）', () => {
  throws(() => rec({ state: SR.STATE.INVALID, reason: SR.REASON.LOW_PERFUSION, value: 88 }));
});

t('A5 INVALID 无 reason 抛错', () => {
  throws(() => rec({ state: SR.STATE.INVALID, value: 0 }));
});

t('A6 NOT_MEASURED 正常：value 强制为 0', () => {
  const r = rec({ state: SR.STATE.NOT_MEASURED, reason: SR.REASON.NO_CONSENT, value: 0 });
  eq(r.value, 0);
  eq(r.reason, SR.REASON.NO_CONSENT);
  eq(SR.hasValue(r), false);
});

t('A7 非法 state 抛错', () => { throws(() => rec({ state: 9 })); });
t('A8 非法 type 抛错', () => { throws(() => rec({ type: 99 })); });
t('A9 seq 非整数抛错', () => { throws(() => rec({ seq: 1.5 })); });

// ===== B. 编解码 =====
t('B1 encode 产出 16 字节', () => {
  eq(SR.encode(rec()).length, SR.BYTES);
});

t('B2 编解码往返一致', () => {
  const r = rec({ seq: 70000, tsUptime: 123456789, type: SR.TYPE.SPO2, value: 972, flags: SR.FLAG.CLOCK_STALE });
  const d = SR.decode(SR.encode(r));
  eq(d.ok, true);
  eq(d.record.seq, 70000);
  eq(d.record.tsUptime, 123456789);
  eq(d.record.type, SR.TYPE.SPO2);
  eq(d.record.value, 972);
  eq(d.record.flags, SR.FLAG.CLOCK_STALE);
});

t('B3 改一个字节 → crc 检出（返回 ok:false，不抛错）', () => {
  const b = SR.encode(rec());
  b[12] = 0xFF;
  const d = SR.decode(b);
  eq(d.ok, false);
  eq(d.reason, 'crc');
});

t('B4 长度不足 → ok:false short', () => {
  const d = SR.decode(new Uint8Array(8));
  eq(d.ok, false);
  eq(d.reason, 'short');
});

t('B5 crc16 空输入 = 初值 0xFFFF（CCITT-FALSE 自洽）', () => {
  eq(SR.crc16(new Uint8Array(0)), 0xFFFF);
});

t('B6 hasValue 对无效记录恒 false', () => {
  const bad = rec({ state: SR.STATE.INVALID, reason: SR.REASON.MOTION, value: 0 });
  eq(SR.hasValue(bad), false);
});

// ===== C. 缓冲：两域两策略 + 丢弃留痕 =====
t('C1 未满时正常追加', () => {
  const b = createBuffer({ capacity: 3 });
  eq(b.append(rec({ seq: 1 })).accepted, true);
  eq(b.report().count, 1);
  eq(b.report().droppedCount, 0);
});

t('C2 cache 满后覆盖最旧，返回被丢弃的 seq', () => {
  const b = createBuffer({ capacity: 2 });
  b.append(rec({ seq: 1 })); b.append(rec({ seq: 2 }));
  const r = b.append(rec({ seq: 3 }));
  eq(r.accepted, true);
  eq(r.dropped.length, 1);
  eq(r.dropped[0], 1);
  eq(b.report().count, 2);
  eq(b.report().newestSeq, 3);
});

t('C3 连续丢弃合并成一个 gapRange，droppedCount 累计', () => {
  const b = createBuffer({ capacity: 2 });
  for (let s = 1; s <= 5; s++) b.append(rec({ seq: s }));
  const rp = b.report();
  eq(rp.droppedCount, 3);
  eq(rp.gapRanges.length, 1);
  eq(rp.gapRanges[0].fromSeq, 1);
  eq(rp.gapRanges[0].toSeq, 3);
});

t('C4 缺口之后的第一条自动带 gapBefore 标记', () => {
  const b = createBuffer({ capacity: 2 });
  b.append(rec({ seq: 1 })); b.append(rec({ seq: 2 }));
  const r = rec({ seq: 3 });
  b.append(r);
  ok((r.flags & SR.FLAG.GAP_BEFORE) !== 0, 'gapBefore 应置位');
  const old = b.all()[0];
  eq((old.flags & SR.FLAG.GAP_BEFORE), 0);
});

t('C5 evidence 域满后拒收并告警，不丢任何已有记录', () => {
  const b = createBuffer({ capacity: 2, mode: MODE.EVIDENCE });
  b.append(rec({ seq: 1 })); b.append(rec({ seq: 2 }));
  const r = b.append(rec({ seq: 3 }));
  eq(r.accepted, false);
  eq(r.alarm, true);
  eq(b.report().count, 2);
  eq(b.report().droppedCount, 0);
  eq(b.report().alarm, true);
});

t('C6 report 给出 oldestTs / newestTs，供判断"空档 vs 静默"', () => {
  const b = createBuffer({ capacity: 4 });
  b.append(rec({ seq: 1, tsUptime: 500 }));
  b.append(rec({ seq: 2, tsUptime: 900 }));
  eq(b.report().oldestTs, 500);
  eq(b.report().newestTs, 900);
});

t('C7 reset 归零（仅供已归档后使用）', () => {
  const b = createBuffer({ capacity: 2 });
  b.append(rec({ seq: 1 })); b.append(rec({ seq: 2 })); b.append(rec({ seq: 3 }));
  b.reset();
  eq(b.report().count, 0);
  eq(b.report().droppedCount, 0);
  eq(b.report().gapRanges.length, 0);
});

// ===== D. 同意门 =====
t('D1 未授权 → 不许采，给出 NOT_MEASURED + NO_CONSENT', () => {
  const c = createConsent();
  eq(c.state, CONSENT.NONE);
  const g = c.gate(0);
  eq(g.allowed, false);
  eq(g.reason, SR.REASON.NO_CONSENT);
  // 记录由缓冲层给定 seq 后才落，不许拿 -1 占位
  const r = c.noConsentRecord(7, 0);
  eq(r.state, SR.STATE.NOT_MEASURED);
  eq(r.reason, SR.REASON.NO_CONSENT);
  eq(r.seq, 7);
});

t('D2 grant 必须显式指定数据主体（拒绝代签）', () => {
  const c = createConsent();
  throws(() => c.grant());
});

t('D3 授权后允许采样', () => {
  const c = createConsent();
  c.grant('elder-001', 100);
  eq(c.gate(200).allowed, true);
  eq(c.subjectId, 'elder-001');
});

t('D4 物理撤回立即生效', () => {
  const c = createConsent();
  c.grant('elder-001', 100);
  c.revokeByPhysical(500);
  eq(c.state, CONSENT.REVOKED);
  eq(c.gate(600).allowed, false);
  eq(c.noConsentRecord(8, 600).reason, SR.REASON.NO_CONSENT);
});

t('D5 同意变更必须留档，且区分 physical / remote', () => {
  const c = createConsent();
  c.grant('elder-001', 100);
  c.revokeByPhysical(500);
  c.grant('elder-001', 700);
  c.revokeRemote(900, 'app');
  const log = c.log;
  eq(log.length, 4);
  eq(log[1].by, 'physical');
  eq(log[3].by, 'app');
});

t('D6 撤回事件可写成一条可举证记录（type=CONSENT, value=0）', () => {
  const c = createConsent();
  c.grant('elder-001', 100);
  c.revokeByPhysical(500);
  const ev = c.revokeEvent(42, 500);
  eq(ev.type, SR.TYPE.CONSENT);
  eq(ev.state, SR.STATE.VALID);
  eq(ev.value, 0);
  eq(ev.seq, 42);
});

console.log(`# pass ${pass} / ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
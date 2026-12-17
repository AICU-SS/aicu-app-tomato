// core/method-records.js — 番茄工作法母体 · 习惯记录（P5，H37 §5④）
//
// 定位：习惯记录的落档与确认。四条来源（H37 §5④）：
//   manual        手动记录
//   state_machine 状态机自动记录（阶段迁移触发）
//   device        设备事件（只形成候选记录，是否计入有效由母体规则确认）
//   external      外部导入（同样先候选）
//
// 「习惯确认规则」是 H37 §11 未决项之一：本模块不写死规则，用 opts.rules 注入；
// 默认 confirmSources = [manual, state_machine]（手动与状态机自动确认；设备/外部先候选）。

'use strict';

const SOURCES = Object.freeze({
  MANUAL: 'manual',
  STATE_MACHINE: 'state_machine',
  DEVICE: 'device',
  EXTERNAL: 'external'
});

const SOURCE_LIST = Object.freeze(Object.keys(SOURCES).map(k => SOURCES[k]));

const STATUS = Object.freeze({
  CANDIDATE: 'candidate',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected'
});

// 草案默认规则（可被 opts.rules 覆盖）
const DEFAULT_RULES = Object.freeze({
  confirmSources: Object.freeze([SOURCES.MANUAL, SOURCES.STATE_MACHINE])
});

function normalizeRules(input) {
  const r = Object.assign({}, DEFAULT_RULES, input || {});
  const cs = Array.isArray(r.confirmSources) ? r.confirmSources.slice() : DEFAULT_RULES.confirmSources.slice();
  for (const s of cs) {
    if (SOURCE_LIST.indexOf(s) < 0) throw new Error('method-records: confirmSources 含未知来源: ' + s);
  }
  return { confirmSources: cs };
}

function createRecordStore(opts) {
  const o = opts || {};
  const nowFn = o.now || (() => Date.now());
  const rules = normalizeRules(o.rules);
  const records = [];
  let seq = 0;

  function find(id) { return records.find(r => r.id === id) || null; }

  // add(rec) — rec: { id?, kind, at?, source, taskId?, sessionId?, deviceId?, eventId?, note?, confirmed?, reason? }
  function add(rec) {
    if (!rec || typeof rec !== 'object') throw new Error('method-records: add 需要 record 对象');
    if (typeof rec.kind !== 'string' || !rec.kind) throw new Error('method-records: kind 必填');
    if (SOURCE_LIST.indexOf(rec.source) < 0) {
      throw new Error('method-records: source 必须属于 SOURCES，收到: ' + rec.source);
    }
    const at = rec.at === undefined ? nowFn() : rec.at;
    const auto = rules.confirmSources.indexOf(rec.source) >= 0;
    const confirmed = rec.confirmed === undefined ? auto : !!rec.confirmed;
    seq += 1;
    const r = {
      id: rec.id || ('rec-' + seq),
      kind: rec.kind,
      at: at,
      source: rec.source,
      taskId: rec.taskId || null,
      sessionId: rec.sessionId || null,
      deviceId: rec.deviceId || null,
      eventId: rec.eventId || null,
      note: rec.note || '',
      status: confirmed ? STATUS.CONFIRMED : STATUS.CANDIDATE,
      confirmed: confirmed,
      confirmedAt: confirmed ? at : null,
      confirmedBy: confirmed ? (rec.confirmedBy || 'rule') : null,
      reason: rec.reason || null
    };
    records.push(r);
    return r;
  }

  function confirm(id, by, reason) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    if (r.status === STATUS.REJECTED) return { ok: false, error: 'REJECTED' };
    if (r.confirmed) return { ok: true, already: true, record: r };
    r.status = STATUS.CONFIRMED;
    r.confirmed = true;
    r.confirmedAt = nowFn();
    r.confirmedBy = by || 'user';
    r.reason = reason || r.reason;
    return { ok: true, record: r };
  }

  function reject(id, by, reason) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    r.status = STATUS.REJECTED;
    r.confirmed = false;
    r.rejectedAt = nowFn();
    r.rejectedBy = by || 'user';
    r.reason = reason || r.reason;
    return { ok: true, record: r };
  }

  function match(r, f) {
    if (f.from !== undefined && r.at < f.from) return false;
    if (f.to !== undefined && r.at > f.to) return false;
    if (f.kind !== undefined && r.kind !== f.kind) return false;
    if (f.source !== undefined && r.source !== f.source) return false;
    if (f.taskId !== undefined && r.taskId !== f.taskId) return false;
    if (f.sessionId !== undefined && r.sessionId !== f.sessionId) return false;
    if (f.status !== undefined && r.status !== f.status) return false;
    if (f.deviceId !== undefined && r.deviceId !== f.deviceId) return false;
    return true;
  }

  // query(filter) — 只读查询：按 at 升序（同刻按入档顺序）
  function query(filter) {
    const f = filter || {};
    return records
      .filter(r => match(r, f))
      .sort((a, b) => (a.at - b.at) || (records.indexOf(a) - records.indexOf(b)))
      .map(r => Object.assign({}, r));
  }

  // stats(filter) — 统计：valid 只算 confirmed（候选与拒绝不计入有效）
  function stats(filter) {
    const rows = query(filter);
    const out = {
      total: rows.length,
      valid: 0,
      confirmed: 0,
      candidate: 0,
      rejected: 0,
      byKind: {},
      bySource: {}
    };
    for (const r of rows) {
      if (r.status === STATUS.CONFIRMED) {
        out.confirmed += 1;
        out.valid += 1;
        out.byKind[r.kind] = (out.byKind[r.kind] || 0) + 1;
        out.bySource[r.source] = (out.bySource[r.source] || 0) + 1;
      } else if (r.status === STATUS.CANDIDATE) {
        out.candidate += 1;
      } else if (r.status === STATUS.REJECTED) {
        out.rejected += 1;
      }
    }
    return out;
  }

  function get(id) {
    const r = find(id);
    return r ? Object.assign({}, r) : null;
  }

  function all() { return records.map(r => Object.assign({}, r)); }

  // 宿主持久化：导出 / 恢复记录与序号（纯数据）
  function exportState() {
    return {
      version: 1,
      seq: seq,
      records: records.map(r => Object.assign({}, r))
    };
  }

  function importState(snap) {
    if (!snap || typeof snap !== 'object') return { ok: false, error: 'BAD_STATE' };
    if (!Array.isArray(snap.records)) return { ok: false, error: 'BAD_RECORDS' };
    const nextRecords = [];
    for (const r of snap.records) {
      if (!r || typeof r !== 'object') return { ok: false, error: 'BAD_RECORD' };
      if (SOURCE_LIST.indexOf(r.source) < 0) return { ok: false, error: 'BAD_SOURCE' };
      nextRecords.push(Object.assign({}, r));
    }
    records.length = 0;
    for (const r of nextRecords) records.push(r);
    seq = Number.isFinite(Number(snap.seq)) ? Number(snap.seq) : records.length;
    return { ok: true };
  }

  return {
    add: add,
    query: query,
    confirm: confirm,
    reject: reject,
    stats: stats,
    get: get,
    all: all,
    exportState: exportState,
    importState: importState,
    rules: () => ({ confirmSources: rules.confirmSources.slice() })
  };
}

module.exports = {
  SOURCES,
  SOURCE_LIST,
  STATUS,
  DEFAULT_RULES,
  normalizeRules,
  createRecordStore
};
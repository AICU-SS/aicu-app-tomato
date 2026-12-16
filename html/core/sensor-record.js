// core/sensor-record.js — 传感器原始记录（定长 16 字节）+ 三态无效值
//
// 定位：把"传感器读到了什么"变成一条可封存、可对账、可复现的记录。
//   上层（App）只说"要采什么"，本层负责：三态校验 → 定长编码 → crc。
//
// 依据：
//   apps/RECORD-SPEC.md §1（字段与字节布局）· §2（三态，硬约束）
//   aicu-ss/knowledge/H-架构与组织/H25-监护类数据的三个主体分离与测不到的记录义务.md §2.3
//   aicu-ss/knowledge/H-架构与组织/H23-执行不等于请求-断连续跑与重连对账.md（排序用 seq，不用时间戳）
//
// 铁律：非法组合抛错，不做降级对象。
//   降级对象会被上层当成正常记录写进去 —— 那正是"把'我不知道'伪造成'我知道'"。

'use strict';

const BYTES = 16;

const TYPE = {
  HR: 1,
  SPO2: 2,
  AMBIENT: 3,
  PRESENCE: 4,
  CONSENT: 5,
  SESSION: 6
};

const STATE = {
  VALID: 1,
  INVALID: 2,
  NOT_MEASURED: 3
};

const REASON = {
  NONE: 0,
  LOW_PERFUSION: 1,
  NOT_WORN: 2,
  MOTION: 3,
  AMBIENT_LIGHT: 4,
  NOT_READY: 5,
  NO_CONSENT: 6,
  OUT_OF_WINDOW: 7
};

const FLAG = {
  GAP_BEFORE: 1 << 0,
  CLOCK_STALE: 1 << 1,
  SYNTHETIC: 1 << 2
};

// ===== crc16 / CCITT-FALSE =====

function crc16(bytes, from, to) {
  const lo = from === undefined ? 0 : from;
  const hi = to === undefined ? bytes.length : to;
  let crc = 0xFFFF;
  for (let i = lo; i < hi; i++) {
    crc ^= (bytes[i] & 0xFF) << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc & 0xFFFF;
}

// ===== 三态校验 =====

function isReason(r) {
  return Number.isInteger(r) && r >= 1 && r <= 7;
}

function assertType(type) {
  if (!Number.isInteger(type) || type < 1 || type > 6) {
    throw new Error('sensor-record: 非法 type ' + JSON.stringify(type));
  }
}

// 造一条记录并做三态校验。
//   spec = { seq, tsUptime, type, state, reason, value, flags }
//   state=VALID        → value 必须有限数，reason 必须 0
//   state=INVALID      → value 必须 0（无值），reason 必须枚举
//   state=NOT_MEASURED → 同上
function makeRecord(spec) {
  const s = spec || {};
  assertType(s.type);

  const state = s.state === undefined ? STATE.VALID : s.state;
  if (state !== STATE.VALID && state !== STATE.INVALID && state !== STATE.NOT_MEASURED) {
    throw new Error('sensor-record: 非法 state ' + JSON.stringify(s.state));
  }

  const seq = s.seq;
  if (!Number.isInteger(seq) || seq < 0) {
    throw new Error('sensor-record: seq 必须是非负整数');
  }

  const ts = s.tsUptime;
  if (!Number.isInteger(ts) || ts < 0) {
    throw new Error('sensor-record: tsUptime 必须是非负整数');
  }

  const flags = (s.flags === undefined ? 0 : s.flags) & 0xFF;

  if (state === STATE.VALID) {
    const v = s.value;
    if (!Number.isFinite(v)) {
      throw new Error('sensor-record: VALID 必须带有限数 value（没测到请用 INVALID/NOT_MEASURED）');
    }
    if (v < 0 || v > 0xFFFF) {
      throw new Error('sensor-record: value 越界 0..65535，实际 ' + v);
    }
    if (s.reason !== undefined && s.reason !== REASON.NONE) {
      throw new Error('sensor-record: VALID 不许带 reason（测到就是测到，质量另用 flags 表达）');
    }
    return {
      seq, tsUptime: ts, type: s.type, state,
      reason: REASON.NONE,
      flags,
      value: Math.round(v)
    };
  }

  // INVALID / NOT_MEASURED
  if (s.value !== undefined && s.value !== null && s.value !== 0) {
    throw new Error('sensor-record: 无效值不许占位（state=' + state + ' 却带 value=' + s.value + '）');
  }
  if (!isReason(s.reason)) {
    throw new Error('sensor-record: 无效值必须带 reason 枚举，实际 ' + JSON.stringify(s.reason));
  }
  return {
    seq, tsUptime: ts, type: s.type, state,
    reason: s.reason,
    flags,
    value: 0
  };
}

// ===== 编解码（定长 16 字节） =====

function encode(rec) {
  const b = new Uint8Array(BYTES);
  b[0] = rec.seq & 0xFF;
  b[1] = (rec.seq >>> 8) & 0xFF;
  b[2] = (rec.seq >>> 16) & 0xFF;
  b[3] = (rec.seq >>> 24) & 0xFF;
  b[4] = rec.tsUptime & 0xFF;
  b[5] = (rec.tsUptime >>> 8) & 0xFF;
  b[6] = (rec.tsUptime >>> 16) & 0xFF;
  b[7] = (rec.tsUptime >>> 24) & 0xFF;
  b[8] = rec.type & 0xFF;
  b[9] = rec.state & 0xFF;
  b[10] = rec.reason & 0xFF;
  b[11] = rec.flags & 0xFF;
  b[12] = rec.value & 0xFF;
  b[13] = (rec.value >>> 8) & 0xFF;
  const c = crc16(b, 0, 14);
  b[14] = c & 0xFF;
  b[15] = (c >>> 8) & 0xFF;
  return b;
}

// 解码。crc 不符返回 {ok:false, reason:'crc'}，不抛错——
//   一条坏记录不该让整段历史解析失败（那等于把"有一条坏"放大成"全部不可用"）。
function decode(bytes) {
  if (!bytes || bytes.length < BYTES) return { ok: false, reason: 'short' };
  const c = crc16(bytes, 0, 14);
  const stored = (bytes[14] & 0xFF) | ((bytes[15] & 0xFF) << 8);
  if (c !== stored) return { ok: false, reason: 'crc' };
  return {
    ok: true,
    record: {
      seq: (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0,
      tsUptime: (bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24)) >>> 0,
      type: bytes[8],
      state: bytes[9],
      reason: bytes[10],
      flags: bytes[11],
      value: bytes[12] | (bytes[13] << 8)
    }
  };
}

// 便于上层判断"这条到底有没有值"
function hasValue(rec) {
  return !!rec && rec.state === STATE.VALID;
}

module.exports = {
  BYTES,
  TYPE,
  STATE,
  REASON,
  FLAG,
  crc16,
  makeRecord,
  encode,
  decode,
  hasValue
};
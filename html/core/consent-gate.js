// core/consent-gate.js — 同意门：谁给、怎么撤
//
// 定位：把"能不能采"从 App 的判断里拿出来，做成一个独立、可查、可撤回的门。
//
// 依据：
//   apps/RECORD-SPEC.md §4
//   aicu-ss/knowledge/H-架构与组织/H25-监护类数据的三个主体分离与测不到的记录义务.md §2.1 / §2.2
//
// 铁律两条：
//   1. 同意只能由【数据主体】给 —— 所以 grant 必须显式带 subjectId，没有"设备持有人代签"的入口。
//   2. 撤回必须可【物理】触发 —— revokeByPhysical() 不经过任何 App/网络，调用即生效。

'use strict';

const SR = require('./sensor-record');

const CONSENT = {
  NONE: 'none',
  GRANTED: 'granted',
  REVOKED: 'revoked'
};

function createConsent(opts) {
  const o = opts || {};
  let state = CONSENT.NONE;
  let subjectId = null;
  let since = null;          // 状态变更时刻（由调用方注入，本层不自取时钟）
  const log = [];            // 同意变更事件流水，必须留档

  function record(nextState, t, by) {
    state = nextState;
    since = (t === undefined ? null : t);
    log.push({ state: nextState, at: since, by: by || null });
  }

  // 授权：必须由数据主体本人给出。
  function grant(id, t) {
    if (!id || typeof id !== 'string') {
      throw new Error('consent: grant 必须显式给出数据主体标识（不接受代签）');
    }
    if (state === CONSENT.GRANTED && subjectId === id) return state;
    subjectId = id;
    record(CONSENT.GRANTED, t, id);
    return state;
  }

  // 物理撤回：按钮/拔线/离线开关都走这里；不需要网络，不需要 App。
  function revokeByPhysical(t) {
    record(CONSENT.REVOKED, t, 'physical');
    return state;
  }

  // 远程撤回（App 内操作）。它**不能替代**物理撤回，必须两条路都有。
  function revokeRemote(t, by) {
    record(CONSENT.REVOKED, t, by || 'remote');
    return state;
  }

  // 此刻能不能采？
//   不能采时给的是 NOT_MEASURED + NO_CONSENT —— 不是"0"，不是"沿用上次值"。
//   注意：本函数只回答"能不能"，不造记录（记录必须带真实 seq，不许占位）。
  function gate(t) {
    if (state === CONSENT.GRANTED) return { allowed: true };
    return { allowed: false, state: state, reason: SR.REASON.NO_CONSENT };
  }

  // 上层要落一条"因未同意而未采"的记录时用它——seq 由缓冲层给定，不许占位。
  function noConsentRecord(seq, t, type) {
    return SR.makeRecord({
      seq: seq, tsUptime: t,
      type: type === undefined ? SR.TYPE.CONSENT : type,
      state: SR.STATE.NOT_MEASURED,
      reason: SR.REASON.NO_CONSENT
    });
  }

  // 撤回后必须写一条事件记录（值 0），让"是哪一刻撤的"成为可举证的记录。
  function revokeEvent(seq, t) {
    return SR.makeRecord({
      seq: seq, tsUptime: t, type: SR.TYPE.CONSENT,
      state: SR.STATE.VALID, value: 0
    });
  }

  return {
    grant, revokeByPhysical, revokeRemote, gate, revokeEvent, noConsentRecord,
    get state() { return state; },
    get subjectId() { return subjectId; },
    get since() { return since; },
    get log() { return log.slice(); }
  };
}

module.exports = { CONSENT, createConsent };
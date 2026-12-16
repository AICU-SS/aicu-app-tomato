// core/record-buffer.js — 原始记录缓冲：两域两策略 + 丢弃留痕
//
// 定位：设备端只负责"最近这段还在"，历史交给端侧档案（L1）。
//   本层回答一个问题：**满了以后丢谁，以及丢了怎么让人知道。**
//
// 依据：
//   apps/RECORD-SPEC.md §3
//   aicu-ss/knowledge/H-架构与组织/H24-原始数据层与档案分层-两套账不可能与满载留痕.md §3
//   aicu-ss/knowledge/H-架构与组织/H09-哪个状态该永久存.md（写域：缓存域可覆盖，证据域不可）
//
// 铁律：覆盖可以允许，但覆盖必须留痕。
//   不记丢弃，下游分不清"那段时间没数据"与"数据被覆盖了"。

'use strict';

const SR = require('./sensor-record');

const MODE = {
  CACHE: 'cache',       // 缓存域：满了覆盖最旧
  EVIDENCE: 'evidence'  // 证据域：满了拒收 + 告警
};

function createBuffer(opts) {
  const o = opts || {};
  const capacity = Number.isInteger(o.capacity) && o.capacity > 0 ? o.capacity : 1024;
  const mode = o.mode === MODE.EVIDENCE ? MODE.EVIDENCE : MODE.CACHE;

  const items = [];        // 按 seq 升序
  let droppedCount = 0;
  let gapRanges = [];      // [{fromSeq, toSeq}] 连续丢弃合并
  let alarm = false;
  let lastDroppedSeq = null; // 用于把连续丢弃合并成一个区间

  function noteGap(seq) {
    if (lastDroppedSeq !== null && seq === lastDroppedSeq + 1 && gapRanges.length > 0) {
      gapRanges[gapRanges.length - 1].toSeq = seq;
    } else {
      gapRanges.push({ fromSeq: seq, toSeq: seq });
    }
    lastDroppedSeq = seq;
    droppedCount += 1;
  }

  // 追加一条记录。
  //   cache 满 → 覆盖最旧，返回被丢弃的 seq 列表
  //   evidence 满 → 拒收，置 alarm，返回 accepted:false
  function append(rec) {
    if (!rec || !Number.isInteger(rec.seq)) {
      throw new Error('record-buffer.append: 需要一条带 seq 的记录');
    }

    if (items.length >= capacity) {
      if (mode === MODE.EVIDENCE) {
        alarm = true;
        return { accepted: false, alarm: true, dropped: [] };
      }
      const victim = items.shift();
      noteGap(victim.seq);
      if (rec.flags !== undefined) {
        // gapBefore 由缓冲层置位：让单条记录自带"我之前有洞"
        rec.flags = rec.flags | SR.FLAG.GAP_BEFORE;
      }
      items.push(rec);
      return { accepted: true, alarm: false, dropped: [victim.seq] };
    }

    items.push(rec);
    return { accepted: true, alarm: false, dropped: [] };
  }

  // 供上层做"空档 vs 静默"判别用。
  function report() {
    return {
      mode: mode,
      capacity: capacity,
      count: items.length,
      bytes: items.length * SR.BYTES,
      oldestSeq: items.length ? items[0].seq : null,
      newestSeq: items.length ? items[items.length - 1].seq : null,
      oldestTs: items.length ? items[0].tsUptime : null,
      newestTs: items.length ? items[items.length - 1].tsUptime : null,
      droppedCount: droppedCount,
      gapRanges: gapRanges.map(g => ({ fromSeq: g.fromSeq, toSeq: g.toSeq })),
      alarm: alarm
    };
  }

  function all() {
    return items.slice();
  }

  // 清空（仅限测试与"已确认归档"之后；撤回同意**不许**走这里，见 H25 §4）
  function reset() {
    items.length = 0;
    droppedCount = 0;
    gapRanges = [];
    alarm = false;
    lastDroppedSeq = null;
  }

  return {
    mode, capacity,
    append, report, all, reset,
    get size() { return items.length; }
  };
}

module.exports = { MODE, createBuffer };
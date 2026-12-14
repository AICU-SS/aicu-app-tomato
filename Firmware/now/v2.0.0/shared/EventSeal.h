// EventSeal.h — AICU-SS v2.0.0 物理事件封印层
//
// ========================================================================
// ⚠️ 为什么有 RAM 层 + NVS 层？
// ========================================================================
//
// **快系统约束**：1ms tick 里做 sealEvent() = RC 积分 + 阈值 + 哈希 + NVS 写入。
// NVS putBytes 是 NOR Flash 擦写，~1ms/次 → 快系统必超时。
//
// **解法**：RAM 做 fast path（几 µs 写一个事件），NVS 做 slow path（异步批量写）。
//
//   快系统 tick (1ms):
//     RCIntegrator.tick() → sealEvent() → ✅ 写 RAM（几 µs）
//
//   慢系统 (100ms 周期):
//     HttpEventsApi.loop() → EventSeal.flushToNVS()
//     攒 10 条或每 100ms 批量写一次 NVS（同时擦写 10 次比单写 1 次更高效）
//
//   reconcile(since_ts):
//     先查 RAM（实时数据，最多 256 条）
//     不够再补 NVS（断电残留，reboot 后 RAM 丢了但 NVS 还在）
//
// **C6 vs S3 区别**：
//   - C6：WiFi 抢时间片 → flushToNVS() 可能延迟（降级检测兜底）
//   - S3：钉核隔离 → flushToNVS() 稳定在慢系统跑
//   但 **RAM + NVS 双层设计两个平台都适用**。
//
// **NVS 容量够用吗？**
//   default.csv 给 NVS 24KB，256 条 × 56 bytes = 14KB → ✅ 够。
//   但写入频率降了 10x（批量），擦写寿命也保护了。
// ========================================================================

#pragma once

#include <Arduino.h>
#include <Preferences.h>
#include "../c6/config.h"
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"

namespace AICU {

// RAM 环形缓冲容量（两个平台相同，RAM 充足）
static constexpr uint16_t SEAL_RING_SIZE = 256;
// NVS 批量 flush 阈值（攒够 N 条或到 FLUSH_INTERVAL_MS 就写）
static constexpr uint8_t  FLUSH_BATCH_SIZE = 10;
// NVS flush 时间间隔上限（ms）
static constexpr uint16_t FLUSH_INTERVAL_MS = 100;

class EventSeal {
public:
    EventSeal();

    // NVS 初始化（恢复上次掉电残留 + RAM 缓冲）
    void begin();

    // ========== 快系统调用（必须 < 10µs！）==========
    // 封印一个事件（只写 RAM，NVS 异步批量 flush）
    bool sealEvent(const aicu_evt_record_t& evt);

    // 便捷方法：产生 DISTURBANCE 并封印
    bool sealDisturbance(aicu_source_t source, float intensity, uint32_t device_ts);

    // 便捷方法：产生 STATE_CHANGE 并封印
    bool sealStateChange(uint8_t from, uint8_t to, uint32_t device_ts);

    // 便捷方法：产生 HEARTBEAT 并封印
    bool sealHeartbeat(uint32_t device_ts);

    // ========== 慢系统调用 ==========
    // 把 RAM 里的待封印事件批量写入 NVS
    // 返回本次写入的事件数
    uint16_t flushToNVS();

    // ========== 对账接口 ==========
    // 先 RAM 后 NVS，把 device_ts >= since_ts 的事件填入 out_buf
    uint16_t reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events);

    // 已封印事件总数（用于 sealed_count 对账）
    uint32_t sealedCount() const { return _totalSealed; }
    uint32_t totalCount() const { return _totalSealed; }
    uint32_t latestDeviceTs() const { return _latestTs; }

    // RAM 里待 flush 到 NVS 的事件数（调试用）
    uint16_t pendingFlushCount() const { return _pendingCount; }

    // ========== 断电保护（main loop 末尾）==========
    // 强制把所有 RAM 事件写入 NVS（关机前调一次）
    void flushAll();

private:
    // ========== RAM 层（快系统 fast path）==========
    aicu_evt_record_t _ring[SEAL_RING_SIZE];  // ~14KB RAM
    uint16_t _writeIdx;      // 下次写入 RAM 环形缓冲位置
    uint16_t _flushIdx;      // 下次 flush 到 NVS 的位置
    uint16_t _pendingCount;  // RAM 里待 flush 的事件数
    uint32_t _lastFlushMs;   // 上次 flush 时间（防超过 FLUSH_INTERVAL_MS）

    // ========== NVS 层（慢系统 slow path）==========
    Preferences _prefs;

    // ========== 元数据 ==========
    uint32_t _totalSealed;   // 历史累计封印数（单调递增）
    uint32_t _latestTs;      // 最新事件 device_ts（对账锚点）
    uint8_t  _lastHash[32];  // 链式 hash 锚点

    void _computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]);

    // NVS 辅助
    static String _makeNvsKey(uint16_t idx);
    void _loadFromNvs(uint16_t start_idx, aicu_evt_record_t* out, uint16_t count);
    void _saveMeta();
    void _loadMeta();
};

} // namespace AICU

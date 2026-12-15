// EventSeal.h — AICU-SS v2.0.0 物理事件封印层（已拆存储后端）
//
// ========================================================================
// 🎯 跨平台架构：RAM fast path 共用，存储后端可替换
// ========================================================================
//
// EventSeal 不再直接依赖 Preferences（NVS），而是依赖 IEventStorage* 接口。
// 三个硬件平台：
//
//   ESP32 C6/S3 (Level 1/2) → new NVSStorage()    // Preferences 封装
//   全志 V853  (Level 3)    → new FileStorage()   // ext4 文件（未来实现）
//   mock-bus.js (HTML)      → new InMemoryStorage() // 纯内存（已实现）
//
// RAM 环形缓冲（_ring[]）跨平台共用——sealEvent() 始终几 µs。
// 只有 flushToNVS() 的后端实现因平台而异。
//
// 🔗 协议：specs/aicu_bus_protocol.h 的 aicu_evt_record_t
// 🔗 存储接口：shared/IEventStorage.h
// 🔗 ESP32 实现：shared/NVSStorage.h
// ========================================================================

#pragma once

// 🚫 禁止 include <Arduino.h> 或 c6/config.h！
// EventSeal 是跨平台核心层，只依赖标准库 + specs/ 协议。
// 调试打印用 printf，常量直接在本头文件定义。

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include "IEventStorage.h"

namespace AICU {

// RAM 环形缓冲容量（三个平台相同）
static constexpr uint16_t SEAL_RING_SIZE = 256;
// 批量 flush 参数
static constexpr uint8_t  FLUSH_BATCH_SIZE = 10;
static constexpr uint16_t FLUSH_INTERVAL_MS = 100;

class EventSeal {
public:
    EventSeal(IEventStorage* storage);

    // 初始化（从存储后端加载上次残留）
    void begin();

    // ========== 快系统调用（必须 < 10µs！）==========
    // 封印一个事件（只写 RAM，NVS 异步批量 flush）
    bool sealEvent(const aicu_evt_record_t& evt);

    bool sealDisturbance(aicu_source_t source, float intensity, uint32_t device_ts);
    bool sealStateChange(uint8_t from, uint8_t to, uint32_t device_ts);
    bool sealHeartbeat(uint32_t device_ts);

    // ========== 慢系统调用 ==========
    // 批量把 RAM 里的事件写入存储后端（NVS / ext4 / ...）
    uint16_t flushToStorage();

    // ========== 对账接口 ==========
    uint16_t reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events);

    // 只读状态
    uint32_t sealedCount() const { return _totalSealed; }
    uint32_t totalCount()  const { return _totalSealed; }
    uint32_t latestDeviceTs() const { return _latestTs; }
    uint16_t pendingFlushCount() const { return _pendingCount; }

    // 强制刷完所有待 flush 事件（关机前调）
    void flushAll();

private:
    IEventStorage* _storage;  // 存储后端（NVS / File / ...）

    // ========== RAM fast path（三个平台共用）==========
    aicu_evt_record_t _ring[SEAL_RING_SIZE];
    uint16_t _writeIdx;      // RAM 写入位置
    uint16_t _flushIdx;      // 下次 flush 的位置
    uint16_t _pendingCount;  // 待 flush 事件数
    uint32_t _lastFlushMs;   // 上次 flush 时间

    // ========== 元数据（RAM 缓存）==========
    uint32_t _totalSealed;
    uint32_t _latestTs;
    uint8_t  _lastHash[32];

    void _computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]);
    void _saveMeta();
};

} // namespace AICU

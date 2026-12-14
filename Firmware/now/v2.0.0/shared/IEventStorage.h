// IEventStorage.h — AICU-SS 封印事件存储后端接口
// ========================================================================
// 🎯 设计目标：让 EventSeal 在三个硬件平台上前后兼容
//
//   ESP32 C6/S3 (Level 1/2) → NVSStorage   (Preferences 封装)
//   全志 V853  (Level 3)    → FileStorage  (ext4 文件)
//   mock-bus.js (HTML 调试)  → 纯内存实现
//
// RAM 环形缓冲是跨平台共用的 fast path（sealEvent() 几 µs），
// IEventStorage 只是慢系统 flushToNVS() 的后端——换实现不影响快系统。
//
// 🔗 协议：specs/aicu_bus_protocol.h 的 aicu_evt_record_t
// ========================================================================

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"

namespace AICU {

// 存储后端接口（纯抽象）
class IEventStorage {
public:
    virtual ~IEventStorage() = default;

    // 初始化（加载元数据 / 恢复上次状态）
    virtual void begin() = 0;

    // ========== 慢系统批量写入 ==========
    // 把 events[idx_start .. idx_end) 共 count 条写入后端
    // 这是唯一的写入 API——所有平台都是批量写（避免单条擦写）
    virtual bool writeBatch(const aicu_evt_record_t* events,
                            uint16_t idx_start, uint16_t count) = 0;

    // ========== 对账读取 ==========
    // 读指定索引的事件（环形缓冲 idx = 位置 % RING_SIZE）
    // 返回 true = 成功读出（out 被填充，可能是 0 初始化）
    virtual bool read(uint16_t idx, aicu_evt_record_t* out) = 0;

    // ========== 元数据持久化 ==========
    virtual uint32_t getTotalSealed() const = 0;
    virtual uint32_t getLatestTs() const = 0;
    virtual uint16_t getWriteIdx() const = 0;
    virtual bool     getLastHash(uint8_t out_hash[32]) const = 0;

    virtual void saveMeta(uint32_t total, uint32_t latest_ts,
                          uint16_t write_idx, const uint8_t last_hash[32]) = 0;
};

} // namespace AICU

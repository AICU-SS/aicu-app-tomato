// MockStorage.h — 内存版 IEventStorage（C 模拟器平台实现）
// 运行在 x86 PC 上，替代 ESP32 的 NVSStorage。零硬件零依赖。

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "../shared/IEventStorage.h"

namespace AICU {

// 环形缓冲大小（跟 EventSeal RAM ring 对齐）
#define MOCK_RING_SIZE 256

class MockStorage : public IEventStorage {
public:
    MockStorage();
    void begin() override;

    // ========== IEventStorage 接口 ==========
    bool writeBatch(const aicu_evt_record_t* events,
                    uint16_t idx_start, uint16_t count) override;
    bool read(uint16_t idx, aicu_evt_record_t* out) override;

    uint32_t getTotalSealed() const override { return _total_sealed; }
    uint32_t getLatestTs()   const override { return _latest_ts; }
    uint16_t getWriteIdx()   const override { return _write_idx; }
    bool     getLastHash(uint8_t out_hash[32]) const override;

    void saveMeta(uint32_t total, uint32_t latest_ts,
                  uint16_t write_idx, const uint8_t last_hash[32]) override;

    // ========== 模拟器专属 ==========
    void setOffline(bool offline) { _offline = offline; }
    bool isOffline() const { return _offline; }
    // 打印所有封印事件到 stdout（调试用）
    void dump() const;

private:
    aicu_evt_record_t _ring[MOCK_RING_SIZE];
    uint32_t _total_sealed;
    uint32_t _latest_ts;
    uint16_t _write_idx;
    uint8_t  _last_hash[32];
    bool     _offline;
};

} // namespace AICU

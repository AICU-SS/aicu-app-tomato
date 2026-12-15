// NVSStorage.h — ESP32 C6/S3 的 IEventStorage 实现
// 定位：PlatformIO/Arduino 框架下，用 Preferences（NVS API）实现批量读写
// 存储格式：
//   元数据 → NVS key "meta"（totalSealed, latestTs, writeIdx, lastHash[32]）
//   事件   → NVS key "evt_XXX"，XXX = idx % RING_SIZE
//
// 🔗 抽象接口：shared/IEventStorage.h（全志 Linux 用 FileStorage 替代）
// ========================================================================

#pragma once

#include ../../shared/IEventStorage.h
#include <Arduino.h>
#include <Preferences.h>
#include "config.h"

namespace AICU {

// 复用 EventSeal 的常量（共享头文件）
static constexpr uint16_t NVS_RING_SIZE = 256;

class NVSStorage : public IEventStorage {
public:
    NVSStorage() : _totalSealed(0), _latestTs(0), _writeIdx(0) {
        memset(_lastHash, 0, 32);
        memset(_metaBuf, 0, sizeof(_metaBuf));
    }

    void begin() override;
    bool writeBatch(const aicu_evt_record_t* events,
                    uint16_t idx_start, uint16_t count) override;
    bool read(uint16_t idx, aicu_evt_record_t* out) override;

    uint32_t getTotalSealed() const override { return _totalSealed; }
    uint32_t getLatestTs()    const override { return _latestTs; }
    uint16_t getWriteIdx()    const override { return _writeIdx; }
    bool     getLastHash(uint8_t out_hash[32]) const override {
        memcpy(out_hash, _lastHash, 32);
        return true;
    }

    void saveMeta(uint32_t total, uint32_t latest_ts,
                  uint16_t write_idx, const uint8_t last_hash[32]) override;

    // NVS 容量（给 main / 调试看）
    static uint16_t ringSize() { return NVS_RING_SIZE; }

private:
    Preferences _prefs;

    // 缓存（从 NVS 加载一次后就放 RAM，saveMeta() 时写回）
    uint32_t _totalSealed;
    uint32_t _latestTs;
    uint16_t _writeIdx;
    uint8_t  _lastHash[32];

    // 元数据序列化（一次 putBytes 搞定，减少 NVS 擦写次数）
    static constexpr uint8_t META_SIZE = 4 + 4 + 2 + 32;  // = 42 bytes
    uint8_t _metaBuf[42];

    static String _makeKey(uint16_t idx) {
        char buf[16];
        snprintf(buf, sizeof(buf), "evt_%03u", idx % NVS_RING_SIZE);
        return String(buf);
    }

    void _encodeMeta();
    void _decodeMeta();
};

} // namespace AICU

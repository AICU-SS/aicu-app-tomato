// MockStorage.cpp — 内存版 IEventStorage 实现

#include "MockStorage.h"
#include <cstdio>
#include <cstring>

namespace AICU {

MockStorage::MockStorage()
    : _total_sealed(0), _latest_ts(0), _write_idx(0), _offline(false) {
    memset(_last_hash, 0, 32);
    memset(_ring, 0, sizeof(_ring));
}

void MockStorage::begin() {
    // 内存模拟：每次启动都是空状态（不像 NVS 有持久化）
    _total_sealed = 0;
    _latest_ts = 0;
    _write_idx = 0;
    memset(_last_hash, 0, 32);
    memset(_ring, 0, sizeof(_ring));
}

bool MockStorage::writeBatch(const aicu_evt_record_t* events,
                            uint16_t idx_start, uint16_t count) {
    if (_offline) return false;  // 断网：快系统还在 RAM，慢系统写不进后端

    for (uint16_t i = 0; i < count; i++) {
        _ring[idx_start % MOCK_RING_SIZE] = events[i];
        idx_start++;
    }
    return true;
}

bool MockStorage::read(uint16_t idx, aicu_evt_record_t* out) {
    *out = _ring[idx % MOCK_RING_SIZE];
    return true;
}

bool MockStorage::getLastHash(uint8_t out_hash[32]) const {
    memcpy(out_hash, _last_hash, 32);
    return true;
}

void MockStorage::saveMeta(uint32_t total, uint32_t latest_ts,
                          uint16_t write_idx, const uint8_t last_hash[32]) {
    _total_sealed = total;
    _latest_ts = latest_ts;
    _write_idx = write_idx;
    memcpy(_last_hash, last_hash, 32);
}

void MockStorage::dump() const {
    printf("[MockStorage] total=%u latest_ts=%u write_idx=%u offline=%d\n",
           _total_sealed, _latest_ts, _write_idx, _offline);
    // 打印 hash 前 8 字节
    printf("  last_hash: ");
    for (int i = 0; i < 8; i++) printf("%02x", _last_hash[i]);
    printf("...\n");
}

} // namespace AICU

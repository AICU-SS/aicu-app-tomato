// EventSeal.cpp — RAM fast path（跨平台）+ 可替换存储后端
//
// 快系统 sealEvent()：SHA-256 + memcpy → ~25µs（三个平台都一样）
// 慢系统 flushToStorage()：_storage->writeBatch() → 后端实现因平台而异

#include "EventSeal.h"
#include <mbedtls/sha256.h>

namespace AICU {

EventSeal::EventSeal(IEventStorage* storage)
    : _storage(storage)
    , _writeIdx(0)
    , _flushIdx(0)
    , _pendingCount(0)
    , _lastFlushMs(0)
    , _totalSealed(0)
    , _latestTs(0) {
    memset(_lastHash, 0, 32);
    memset(_ring, 0, sizeof(_ring));
}

void EventSeal::begin() {
    if (!_storage) {
        Serial.println("[EventSeal] ❌ no storage backend!");
        return;
    }

    // 从存储后端加载上次状态
    _storage->begin();
    _totalSealed = _storage->getTotalSealed();
    _latestTs    = _storage->getLatestTs();
    _writeIdx    = _storage->getWriteIdx();
    _flushIdx    = _writeIdx;  // 首次启动假设 RAM 空（所有事件已 flush）
    _pendingCount = 0;

    _storage->getLastHash(_lastHash);

    Serial.printf("[EventSeal] RAM+Storage dual layer: total=%lu ring=%u flush_every %u ms or %u entries\n",
                  (unsigned long)_totalSealed, SEAL_RING_SIZE, FLUSH_INTERVAL_MS, FLUSH_BATCH_SIZE);
}

void EventSeal::_computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]) {
    mbedtls_sha256_context ctx;
    mbedtls_sha256_init(&ctx);
    mbedtls_sha256_starts(&ctx, 0);
    mbedtls_sha256_update(&ctx, _lastHash, 32);
    mbedtls_sha256_update(&ctx, reinterpret_cast<const uint8_t*>(&evt),
                          offsetof(aicu_evt_record_t, hash));
    mbedtls_sha256_finish(&ctx, out_hash);
    mbedtls_sha256_free(&ctx);
}

// ========== 快系统 sealEvent() — 跨平台共用，< 30µs ==========

bool EventSeal::sealEvent(const aicu_evt_record_t& evt) {
    uint8_t new_hash[32];
    _computeHash(evt, new_hash);

    aicu_evt_record_t record = evt;
    memcpy(record.hash, new_hash, 32);
    record.sealed = 1;

    _ring[_writeIdx] = record;
    _writeIdx = (_writeIdx + 1) % SEAL_RING_SIZE;
    _pendingCount++;

    memcpy(_lastHash, new_hash, 32);
    _totalSealed++;
    _latestTs = record.device_ts;

    if (_totalSealed % 1000 == 0) {
        Serial.printf("[EventSeal-RAM] total=%lu pending=%u\n",
                      (unsigned long)_totalSealed, _pendingCount);
    }
    return true;
}

bool EventSeal::sealDisturbance(aicu_source_t source, float intensity, uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event = EVT_DISTURBANCE;
    evt.source = source;
    evt.intensity = intensity;
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

bool EventSeal::sealStateChange(uint8_t from, uint8_t to, uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event = EVT_STATE_CHANGE;
    evt.source = static_cast<aicu_source_t>(from);
    evt.intensity = static_cast<float>(to);
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

bool EventSeal::sealHeartbeat(uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event = EVT_HEARTBEAT;
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

// ========== 慢系统 flushToStorage() — 后端可替换 ==========

uint16_t EventSeal::flushToStorage() {
    if (_pendingCount == 0) return 0;

    uint32_t now = millis();
    if (_pendingCount < FLUSH_BATCH_SIZE && (now - _lastFlushMs) < FLUSH_INTERVAL_MS) {
        return 0;
    }

    uint16_t flushed = 0;
    uint16_t this_batch = (_pendingCount < FLUSH_BATCH_SIZE) ? _pendingCount : FLUSH_BATCH_SIZE;

    // 计算环形缓冲位置
    uint16_t batch_start = _flushIdx;

    _storage->writeBatch(_ring, batch_start, this_batch);

    _flushIdx = (_flushIdx + this_batch) % SEAL_RING_SIZE;
    _pendingCount -= this_batch;
    flushed = this_batch;

    // 持久化元数据
    _storage->saveMeta(_totalSealed, _latestTs, _flushIdx, _lastHash);

    _lastFlushMs = now;
    if (flushed > 0) {
        Serial.printf("[EventSeal-Storage] flushed %u entries, pending=%u\n", flushed, _pendingCount);
    }
    return flushed;
}

void EventSeal::flushAll() {
    while (_pendingCount > 0) flushToStorage();
}

// ========== reconcile — 先 RAM 后 NVS/ext4 ==========

uint16_t EventSeal::reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events) {
    uint16_t filled = 0;

    // 1. RAM 环形缓冲（实时数据，所有平台相同）
    uint16_t ringCount = (_totalSealed < SEAL_RING_SIZE) ? _totalSealed : SEAL_RING_SIZE;
    uint16_t oldestIdx = (ringCount >= SEAL_RING_SIZE) ? _writeIdx : 0;

    for (uint16_t i = 0; i < ringCount && filled < max_events; i++) {
        uint16_t idx = (oldestIdx + i) % SEAL_RING_SIZE;
        const auto& rec = _ring[idx];
        if (rec.device_ts >= since_ts && rec.sealed) {
            out_buf[filled++] = rec;
        }
    }

    // 2. 存储后端已 flush 的事件（RAM 不够才查——比如 HTML 离线太久）
    if (filled < max_events) {
        uint16_t nvs_oldest = (_totalSealed >= SEAL_RING_SIZE)
                              ? ((_flushIdx + SEAL_RING_SIZE - _pendingCount) % SEAL_RING_SIZE)
                              : 0;
        uint16_t nvs_count = SEAL_RING_SIZE - _pendingCount;

        for (uint16_t i = 0; i < nvs_count && filled < max_events; i++) {
            uint16_t idx = (nvs_oldest + i) % SEAL_RING_SIZE;
            if (idx >= _flushIdx) continue;  // 还在 RAM 里

            aicu_evt_record_t rec = {};
            if (_storage->read(idx, &rec)) {
                if (rec.device_ts >= since_ts && rec.sealed) {
                    out_buf[filled++] = rec;
                }
            }
        }
    }

    return filled;
}

} // namespace AICU

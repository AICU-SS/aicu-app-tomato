// EventSeal.cpp — RAM fast path（跨平台）+ 可替换存储后端
//
// 快系统 sealEvent()：SHA-256 + memcpy → ~25µs（三个平台都一样）
// 慢系统 flushToStorage()：_storage->writeBatch() → 后端实现因平台而异

#include "EventSeal.h"
#ifdef USE_STUB_SHA256
#include "stub_sha256.h"   // 模拟器：非安全 stub（放在 sim/ 目录）
#else
#include <mbedtls/sha256.h> // 真机/有 mbedtls 的系统
#endif
#include <cstdio>
#include <cstddef>
#include <cstring>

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
        printf("[EventSeal] ❌ no storage backend!\n");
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

    printf("[EventSeal] RAM+Storage dual layer: total=%lu ring=%u flush_every %u ms or %u entries\n",
                  (unsigned long)_totalSealed, SEAL_RING_SIZE, FLUSH_INTERVAL_MS, FLUSH_BATCH_SIZE);
}

// 布局守卫：这两个数变了，历史 NVS 里已落盘的哈希链就断代了。
// 真要改，必须同时写旧格式迁移层，并把下面 _computeHash 的字段清单同步更新。
static_assert(sizeof(aicu_evt_record_t) == 64,
              "aicu_evt_record_t 尺寸变了：请同步 _computeHash 的 padding 规范化与字段清单，并评估哈希断代");
static_assert(offsetof(aicu_evt_record_t, hash) == 25,
              "offsetof(hash) 变了：既有封印链不可重算，必须显式迁移");

void EventSeal::_computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]) {
    // padding 规范化（2026-12-15）。
    // 下面这段切片以 offsetof(aicu_evt_record_t, hash) 为界，会把编译器为
    // device_ts 的 8 字节对齐插在 @12–@15 的 4 字节 padding 一并送进哈希。
    // 实测（knowledge/H-架构与组织/H17 §5.1）：零初始化对象的 padding 恒为 0，
    // 但从未零初始化的栈对象会带入残留值，且同源码在 -O0 / -O2 下摘要不同——
    // 这类缺陷"本地测试全绿 + 实机对账失败"，只能靠类型层保证。
    // 因此这里显式复制一份并逐字段赋值：不能整体 memcpy，那会把脏 padding 一起搬过来。
    // 对既有的全部 `aicu_evt_record_t x = {}` 调用方，本改动摘要逐字节不变。
    aicu_evt_record_t norm;
    memset(&norm, 0, sizeof norm);
    norm.event     = evt.event;
    norm.source    = evt.source;
    norm.intensity = evt.intensity;
    norm.device_ts = evt.device_ts;
    norm.sealed    = evt.sealed;
    // norm.hash[32] 落在切片之外，保持全零即可

    mbedtls_sha256_context ctx;
    mbedtls_sha256_init(&ctx);
    mbedtls_sha256_starts(&ctx, 0);
    mbedtls_sha256_update(&ctx, _lastHash, 32);
    mbedtls_sha256_update(&ctx, reinterpret_cast<const uint8_t*>(&norm),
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
        printf("[EventSeal-RAM] total=%lu pending=%u\n",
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

    // 简化：只依赖 FLUSH_BATCH_SIZE 触发。
    // 调用者（main.ino 慢系统）已有固定周期调 flushToStorage，时间间隔检查是重复机制。
    uint16_t this_batch = (_pendingCount < FLUSH_BATCH_SIZE) ? _pendingCount : FLUSH_BATCH_SIZE;

    // 计算环形缓冲位置
    uint16_t batch_start = _flushIdx;

    _storage->writeBatch(_ring, batch_start, this_batch);

    _flushIdx = (_flushIdx + this_batch) % SEAL_RING_SIZE;
    _pendingCount -= this_batch;

    // 持久化元数据
    _storage->saveMeta(_totalSealed, _latestTs, _flushIdx, _lastHash);

    if (_pendingCount == 0) {
        printf("[EventSeal-Storage] flushed all %u entries\n", _pendingCount + this_batch);
    }
    return this_batch;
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

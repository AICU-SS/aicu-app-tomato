// EventSeal.cpp — AICU-SS v2.0.0 物理事件封印层
// 架构：RAM 环形缓冲（主，reconcile 快）+ NVS（断电保护）
// 哈希链式：每条事件 hash = SHA-256(prev_hash + 事件字段)

#include "EventSeal.h"
#include <mbedtls/sha256.h>

namespace AICU {

EventSeal::EventSeal()
    : _writeIdx(0)
    , _totalSealed(0)
    , _latestTs(0) {
    _zeroHash(_initialHash);
    _zeroHash(_lastHash);
}

void EventSeal::_zeroHash(uint8_t h[32]) {
    memset(h, 0, 32);
}

void EventSeal::begin() {
    _prefs.begin(NVS_EVENTS_NS, false);

    // 加载元数据
    _writeIdx    = _prefs.getUShort("write_idx",    0);
    _totalSealed = _prefs.getUInt  ("total_sealed",  0);
    _latestTs    = _prefs.getUInt  ("latest_ts",     0);

    _prefs.getBytes("last_hash", _lastHash, 32);
    if (_prefs.getBytesLength("last_hash") < 32) _zeroHash(_lastHash);

    // 初始化种子 hash（如果 lastHash 全 0）
    bool hashEmpty = true;
    for (int i = 0; i < 32; i++) if (_lastHash[i]) { hashEmpty = false; break; }
    if (hashEmpty) {
        // 固定种子，防止哈希链起点可预测
        memset(_initialHash, 0xA1, 32);
        memcpy(_lastHash, _initialHash, 32);
    }

    Serial.printf("[EventSeal] loaded: write_idx=%u total=%lu latest_ts=%lu\n",
                  _writeIdx, (unsigned long)_totalSealed, (unsigned long)_latestTs);
    _prefs.end();
}

void EventSeal::_saveMeta() {
    _prefs.begin(NVS_EVENTS_NS, false);
    _prefs.putUShort("write_idx",    _writeIdx);
    _prefs.putUInt  ("total_sealed",  _totalSealed);
    _prefs.putUInt  ("latest_ts",     _latestTs);
    _prefs.putBytes ("last_hash",     _lastHash, 32);
    _prefs.end();
}

// SHA-256(prev_hash || event_bytes) — 哈希链式锚点
void EventSeal::_computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]) {
    mbedtls_sha256_context ctx;
    mbedtls_sha256_init(&ctx);
    mbedtls_sha256_starts(&ctx, 0);  // 0 = SHA-256

    // 1. 前一条 hash（32 字节，链式锚点）
    mbedtls_sha256_update(&ctx, _lastHash, 32);

    // 2. 事件字段（按结构体原始字节，避免字段顺序差异）
    mbedtls_sha256_update(&ctx, reinterpret_cast<const uint8_t*>(&evt),
                          offsetof(aicu_evt_record_t, hash));  // hash 字段自身不参与计算

    mbedtls_sha256_finish(&ctx, out_hash);
    mbedtls_sha256_free(&ctx);
}

bool EventSeal::sealEvent(const aicu_evt_record_t& evt) {
    // 1. 计算 hash 锚点
    uint8_t new_hash[32];
    _computeHash(evt, new_hash);

    // 2. 填充 hash + sealed 标志
    aicu_evt_record_t record = evt;
    memcpy(record.hash, new_hash, 32);
    record.sealed = 1;

    // 3. 写入 NVS ring buffer
    _prefs.begin(NVS_EVENTS_NS, false);
    String key = _makeKey(_writeIdx);
    _prefs.putBytes(key.c_str(), &record, sizeof(aicu_evt_record_t));

    // 4. 更新元数据
    _lastHash = new_hash;
    _totalSealed++;
    _latestTs = record.device_ts;
    _writeIdx = (_writeIdx + 1) % SEAL_RING_SIZE;

    _saveMeta();
    _prefs.end();

    // 快系统日志（低频率输出）
    if (_totalSealed % 100 == 0) {
        Serial.printf("[EventSeal] total=%lu latest_ts=%lu ring=%u\n",
                      (unsigned long)_totalSealed, (unsigned long)_latestTs, _writeIdx);
    }
    return true;
}

bool EventSeal::sealDisturbance(aicu_source_t source, float intensity, uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event     = EVT_DISTURBANCE;
    evt.source    = source;
    evt.intensity = intensity;
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

bool EventSeal::sealStateChange(uint8_t from, uint8_t to, uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event     = EVT_STATE_CHANGE;
    evt.source    = static_cast<aicu_source_t>(from);  // from 值临时放 source
    evt.intensity = static_cast<float>(to);             // to 值临时放 intensity
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

bool EventSeal::sealHeartbeat(uint32_t device_ts) {
    aicu_evt_record_t evt = {};
    evt.event     = EVT_HEARTBEAT;
    evt.source    = 0;
    evt.intensity = 0.0f;
    evt.device_ts = device_ts;
    return sealEvent(evt);
}

uint16_t EventSeal::reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events) {
    _prefs.begin(NVS_EVENTS_NS, true);

    uint16_t filled = 0;
    // 遍历 ring buffer：从最老到最新
    uint16_t ringCount = ringValidCount();
    uint16_t oldestIdx = (ringCount >= SEAL_RING_SIZE) ? _writeIdx : 0;

    for (uint16_t i = 0; i < ringCount && filled < max_events; i++) {
        uint16_t idx = (oldestIdx + i) % SEAL_RING_SIZE;
        String key = _makeKey(idx);

        size_t len = _prefs.getBytesLength(key.c_str());
        if (len != sizeof(aicu_evt_record_t)) continue;

        aicu_evt_record_t rec = {};
        _prefs.getBytes(key.c_str(), &rec, sizeof(aicu_evt_record_t));

        if (rec.device_ts >= since_ts) {
            out_buf[filled++] = rec;
        }
    }

    _prefs.end();
    return filled;
}

} // namespace AICU

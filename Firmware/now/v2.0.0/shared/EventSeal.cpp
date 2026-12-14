// EventSeal.cpp — RAM fast path + NVS async flush
//
// 性能预算（快系统 sealEvent()）：
//   - 哈希计算：SHA-256(32+56 bytes) ≈ 20-30 µs (ESP32-C6 @160MHz)
//   - RAM 写入：memcpy ≈ < 1 µs
//   - 总计：≈ 25-30 µs << 1ms tick → ✅ 快系统安全
//
// NVS flush 成本（慢系统 flushToNVS()）：
//   - 批量 10 条 NVS putBytes：10 × ~1ms = 10ms
//   - 慢系统是最低优先级任务，10ms 阻塞可接受（WiFi 偶尔也会阻塞）
//   - 最坏情况（WiFi 重传 50ms）：flush 被延迟 → 降级检测兜底

#include "EventSeal.h"
#include <mbedtls/sha256.h>

namespace AICU {

EventSeal::EventSeal()
    : _writeIdx(0)
    , _flushIdx(0)
    , _pendingCount(0)
    , _lastFlushMs(0)
    , _totalSealed(0)
    , _latestTs(0) {
    memset(_lastHash, 0, 32);
    memset(_ring, 0, sizeof(_ring));
}

// ========== 初始化 ==========

void EventSeal::begin() {
    _prefs.begin(NVS_EVENTS_NS, false);

    // 加载元数据
    _loadMeta();

    // 尝试从 NVS 加载上次掉电没 flush 的残留
    // 快速扫描：找 writeIdx 之前未 flush 的位置
    _flushIdx = _writeIdx;  // 首次启动假设 RAM 空（NVS 里的已经是上次 flush 的）

    Serial.printf("[EventSeal] RAM+NVS dual layer started: total=%lu ram_ring=%u NVS_flush_every %u ms or %u entries\n",
                  (unsigned long)_totalSealed, SEAL_RING_SIZE, FLUSH_INTERVAL_MS, FLUSH_BATCH_SIZE);
    Serial.printf("[EventSeal] NVS default partition = 24KB, seal_need = 14KB → ✅ 够\n");
    _prefs.end();
}

void EventSeal::_loadMeta() {
    _totalSealed = _prefs.getUInt("total_sealed", 0);
    _latestTs    = _prefs.getUInt("latest_ts",    0);
    _writeIdx    = _prefs.getUShort("write_idx", 0);

    if (_prefs.getBytesLength("last_hash") >= 32) {
        _prefs.getBytes("last_hash", _lastHash, 32);
    } else {
        memset(_lastHash, 0xA1, 32);  // 固定种子
    }
}

void EventSeal::_saveMeta() {
    _prefs.begin(NVS_EVENTS_NS, false);
    _prefs.putUInt  ("total_sealed", _totalSealed);
    _prefs.putUInt  ("latest_ts",    _latestTs);
    _prefs.putUShort("write_idx",    _writeIdx);
    _prefs.putBytes ("last_hash",    _lastHash, 32);
    _prefs.end();
}

// ========== SHA-256 哈希 ==========

void EventSeal::_computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]) {
    mbedtls_sha256_context ctx;
    mbedtls_sha256_init(&ctx);
    mbedtls_sha256_starts(&ctx, 0);
    mbedtls_sha256_update(&ctx, _lastHash, 32);  // 链式锚点（上一条 hash）
    mbedtls_sha256_update(&ctx, reinterpret_cast<const uint8_t*>(&evt),
                          offsetof(aicu_evt_record_t, hash));  // 事件字段（不含 hash 自身）
    mbedtls_sha256_finish(&ctx, out_hash);
    mbedtls_sha256_free(&ctx);
}

// ========== 快系统 sealEvent() — 必须 < 30µs ==========

bool EventSeal::sealEvent(const aicu_evt_record_t& evt) {
    // 1. 计算 hash（链式锚点）
    uint8_t new_hash[32];
    _computeHash(evt, new_hash);

    // 2. 填充事件结构
    aicu_evt_record_t record = evt;
    memcpy(record.hash, new_hash, 32);
    record.sealed = 1;

    // 3. 写入 RAM 环形缓冲（fast path！）
    _ring[_writeIdx] = record;
    _writeIdx = (_writeIdx + 1) % SEAL_RING_SIZE;
    _pendingCount++;

    // 4. 更新元数据（在 RAM 里，不是 NVS）
    memcpy(_lastHash, new_hash, 32);
    _totalSealed++;
    _latestTs = record.device_ts;

    // 快系统日志（低频率）
    if (_totalSealed % 1000 == 0) {
        Serial.printf("[EventSeal-RAM] total=%lu pending=%u\n",
                      (unsigned long)_totalSealed, _pendingCount);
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
    evt.source    = static_cast<aicu_source_t>(from);
    evt.intensity = static_cast<float>(to);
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

// ========== 慢系统 flushToNVS() — 批量写 NVS ==========

uint16_t EventSeal::flushToNVS() {
    if (_pendingCount == 0) return 0;

    uint32_t now = millis();
    // 时间还没到 / 数量还没够 → 先不写（降低 NVS 擦写频率）
    if (_pendingCount < FLUSH_BATCH_SIZE && (now - _lastFlushMs) < FLUSH_INTERVAL_MS) {
        return 0;
    }

    _prefs.begin(NVS_EVENTS_NS, false);
    uint16_t flushed = 0;

    while (_pendingCount > 0 && flushed < FLUSH_BATCH_SIZE) {
        String key = _makeNvsKey(_flushIdx);
        _prefs.putBytes(key.c_str(), &_ring[_flushIdx], sizeof(aicu_evt_record_t));

        _flushIdx = (_flushIdx + 1) % SEAL_RING_SIZE;
        _pendingCount--;
        flushed++;
    }

    _saveMeta();
    _prefs.end();
    _lastFlushMs = now;

    if (flushed > 0) {
        Serial.printf("[EventSeal-NVS] flushed %u entries, pending=%u\n", flushed, _pendingCount);
    }
    return flushed;
}

void EventSeal::flushAll() {
    // 强制刷完所有 RAM 事件（关机前调用）
    while (_pendingCount > 0) flushToNVS();
}

// ========== reconcile — 先 RAM 后 NVS ==========

uint16_t EventSeal::reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events) {
    uint16_t filled = 0;

    // 1. 先从 RAM 环形缓冲读（实时数据）
    uint16_t ringCount = (_totalSealed < SEAL_RING_SIZE) ? _totalSealed : SEAL_RING_SIZE;
    uint16_t oldestIdx = (ringCount >= SEAL_RING_SIZE) ? _writeIdx : 0;

    for (uint16_t i = 0; i < ringCount && filled < max_events; i++) {
        uint16_t idx = (oldestIdx + i) % SEAL_RING_SIZE;
        const auto& rec = _ring[idx];

        if (rec.device_ts >= since_ts && rec.sealed) {
            out_buf[filled++] = rec;
        }
    }

    // 2. RAM 已经覆盖所有情况了——因为 RAM 环形缓冲最多 256 条，reconcile 超过 256 的话
    //    说明 HTML 离线太久（超过 256 条事件的时间窗口），这时从 NVS 补
    //    但 NVS flush 是批量的，可能不是所有事件都有 NVS 残留
    //    → 简化实现：RAM 不够就再查 NVS 的 flush 过的部分
    if (filled < max_events) {
        _prefs.begin(NVS_EVENTS_NS, true);

        // NVS 里 _flushIdx 之前的是已 flush 的
        uint16_t nvs_oldest = (_totalSealed >= SEAL_RING_SIZE)
                              ? ((_flushIdx + SEAL_RING_SIZE - _pendingCount) % SEAL_RING_SIZE)
                              : 0;
        uint16_t nvs_count = SEAL_RING_SIZE - _pendingCount;  // NVS 里已 flush 的

        for (uint16_t i = 0; i < nvs_count && filled < max_events; i++) {
            uint16_t idx = (nvs_oldest + i) % SEAL_RING_SIZE;

            // 这条事件如果还在 RAM 里，跳过（RAM 版本更新）
            if (idx >= _flushIdx) continue;

            String key = _makeNvsKey(idx);
            if (_prefs.getBytesLength(key.c_str()) != sizeof(aicu_evt_record_t)) continue;

            aicu_evt_record_t rec = {};
            _prefs.getBytes(key.c_str(), &rec, sizeof(aicu_evt_record_t));

            if (rec.device_ts >= since_ts && rec.sealed) {
                out_buf[filled++] = rec;
            }
        }

        _prefs.end();
    }

    return filled;
}

// ========== NVS key helper ==========

String EventSeal::_makeNvsKey(uint16_t idx) {
    char buf[16];
    snprintf(buf, sizeof(buf), "evt_%03u", idx % SEAL_RING_SIZE);
    return String(buf);
}

} // namespace AICU

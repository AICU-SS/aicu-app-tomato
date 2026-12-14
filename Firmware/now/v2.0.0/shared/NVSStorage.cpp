// NVSStorage.cpp — ESP32 C6/S3 的 IEventStorage 实现

#include "NVSStorage.h"

namespace AICU {

void NVSStorage::begin() {
    _prefs.begin(NVS_EVENTS_NS, true);  // 只读打开加载
    _decodeMeta();
    _prefs.end();

    // 如果 lastHash 全 0（首次启动），写入固定种子
    bool hashEmpty = true;
    for (int i = 0; i < 32; i++) if (_lastHash[i]) { hashEmpty = false; break; }
    if (hashEmpty) {
        memset(_lastHash, 0xA1, 32);
    }

    Serial.printf("[NVSStorage] loaded: total=%lu write_idx=%u latest_ts=%lu ring=%u\n",
                  (unsigned long)_totalSealed, _writeIdx,
                  (unsigned long)_latestTs, NVS_RING_SIZE);
}

void NVSStorage::_encodeMeta() {
    uint8_t* p = _metaBuf;
    memcpy(p, &_totalSealed, 4);  p += 4;
    memcpy(p, &_latestTs,    4);  p += 4;
    memcpy(p, &_writeIdx,    2);  p += 2;
    memcpy(p, _lastHash,    32);
}

void NVSStorage::_decodeMeta() {
    // 元数据存在 "meta" key 里，一次 putBytes 存储，减少擦写
    size_t len = _prefs.getBytesLength("meta");
    if (len < META_SIZE) { Serial.println("[NVSStorage] no meta in NVS, starting fresh"); return; }
    _prefs.getBytes("meta", _metaBuf, META_SIZE);
    uint8_t* p = _metaBuf;
    memcpy(&_totalSealed, p, 4);  p += 4;
    memcpy(&_latestTs,    p, 4);  p += 4;
    memcpy(&_writeIdx,    p, 2);  p += 2;
    memcpy(_lastHash,     p, 32);
}

void NVSStorage::saveMeta(uint32_t total, uint32_t latest_ts,
                         uint16_t write_idx, const uint8_t last_hash[32]) {
    _totalSealed = total;
    _latestTs    = latest_ts;
    _writeIdx    = write_idx;
    memcpy(_lastHash, last_hash, 32);

    _prefs.begin(NVS_EVENTS_NS, false);
    _encodeMeta();
    _prefs.putBytes("meta", _metaBuf, META_SIZE);
    _prefs.end();
}

bool NVSStorage::writeBatch(const aicu_evt_record_t* events,
                           uint16_t idx_start, uint16_t count) {
    _prefs.begin(NVS_EVENTS_NS, false);
    for (uint16_t i = 0; i < count; i++) {
        uint16_t idx = (idx_start + i) % NVS_RING_SIZE;
        String key = _makeKey(idx);
        _prefs.putBytes(key.c_str(), &events[i], sizeof(aicu_evt_record_t));
    }
    _prefs.end();
    return true;
}

bool NVSStorage::read(uint16_t idx, aicu_evt_record_t* out) {
    _prefs.begin(NVS_EVENTS_NS, true);
    String key = _makeKey(idx);
    size_t len = _prefs.getBytesLength(key.c_str());
    if (len != sizeof(aicu_evt_record_t)) { _prefs.end(); return false; }
    _prefs.getBytes(key.c_str(), out, sizeof(aicu_evt_record_t));
    _prefs.end();
    return true;
}

} // namespace AICU

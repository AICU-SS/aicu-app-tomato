// ConfigManager.cpp — 跨平台配置管理实现
// 纯内存 + IConfigStorage* 持久化，零平台专属依赖

#include "ConfigManager.h"

namespace AICU {

ConfigManager::ConfigManager(IConfigStorage* storage)
    : _storage(storage) {
    // 默认值（ARM=false → 快系统不反射；mode=0 → 未设置）
    _cfg.mode = 0;
    _cfg.duration_sec = 0;
    _cfg.threshold_default = 0.8f;
    _cfg.armed = false;
    _cfg.session_start_ms = 0;
    _cfg.device_ts_anchor = 0;
    for (int i = 1; i <= 7; i++) _cfg.threshold_per_source[i] = 0.8f;
}

void ConfigManager::begin() {
    if (_storage) _load();
    printf("[ConfigManager] loaded: mode=%u dur=%lu thresh=%.2f armed=%d\n",
           _cfg.mode, (unsigned long)_cfg.duration_sec,
           _cfg.threshold_default, _cfg.armed);
}

void ConfigManager::_load() {
    _storage->begin();
    _cfg.mode              = _storage->getUChar(K_MODE, _cfg.mode);
    _cfg.duration_sec      = _storage->getUInt (K_DUR,   _cfg.duration_sec);
    _cfg.threshold_default = _storage->getFloat(K_THR_D, _cfg.threshold_default);
    _cfg.armed             = _storage->getBool (K_ARM,   _cfg.armed);
    _cfg.session_start_ms  = _storage->getUInt (K_SESS,  _cfg.session_start_ms);
    _cfg.device_ts_anchor  = _storage->getUInt (K_DTS,   _cfg.device_ts_anchor);

    char key[16];
    for (int i = 1; i <= 7; i++) {
        snprintf(key, sizeof(key), "%s%d", K_THR_SRC_PREFIX, i);
        _cfg.threshold_per_source[i] = _storage->getFloat(key, _cfg.threshold_default);
    }
}

void ConfigManager::_save() {
    _storage->putUChar(K_MODE, _cfg.mode);
    _storage->putUInt (K_DUR,  _cfg.duration_sec);
    _storage->putFloat(K_THR_D, _cfg.threshold_default);
    _storage->putBool (K_ARM,  _cfg.armed);
    _storage->putUInt (K_SESS, _cfg.session_start_ms);
    _storage->putUInt (K_DTS,  _cfg.device_ts_anchor);
    char key[16];
    for (int i = 1; i <= 7; i++) {
        snprintf(key, sizeof(key), "%s%d", K_THR_SRC_PREFIX, i);
        _storage->putFloat(key, _cfg.threshold_per_source[i]);
    }
}

void ConfigManager::setMode(uint8_t mode, uint32_t duration_sec, float threshold) {
    _cfg.mode = mode;
    _cfg.duration_sec = duration_sec;
    _cfg.threshold_default = threshold;
    _cfg.session_start_ms = 0;
    for (int i = 1; i <= 7; i++) _cfg.threshold_per_source[i] = threshold;
    _save();
    printf("[ConfigManager] SET_MODE: mode=%u dur=%lu thresh=%.2f\n",
           mode, (unsigned long)duration_sec, threshold);
}

void ConfigManager::setThreshold(aicu_source_t source_id, float threshold) {
    int idx = static_cast<int>(source_id);
    if (idx < 1 || idx > 7) return;
    _cfg.threshold_per_source[idx] = threshold;
    _save();
    printf("[ConfigManager] SET_THRESHOLD: src=%d thresh=%.2f\n", idx, threshold);
}

float ConfigManager::getThreshold(aicu_source_t source_id) const {
    int idx = static_cast<int>(source_id);
    if (idx < 1 || idx > 7) return _cfg.threshold_default;
    return _cfg.threshold_per_source[idx];
}

void ConfigManager::saveDeviceTs(uint32_t ts) {
    _cfg.device_ts_anchor = ts;
    _storage->putUInt(K_DTS, ts);
}

void ConfigManager::reset() {
    if (_storage) _storage->reset();
    _cfg.mode = 0; _cfg.duration_sec = 0; _cfg.threshold_default = 0.8f;
    _cfg.armed = false; _cfg.session_start_ms = 0; _cfg.device_ts_anchor = 0;
    for (auto& t : _cfg.threshold_per_source) t = 0.8f;
    printf("[ConfigManager] FACTORY RESET done\n");
}

} // namespace AICU

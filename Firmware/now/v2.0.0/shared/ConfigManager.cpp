// ConfigManager.cpp — AICU-SS v2.0.0 通用配置存储实现

#include "ConfigManager.h"

namespace AICU {

ConfigManager::ConfigManager() {
    // 默认值（ARM=false → 快系统不反射；mode=0 → 未设置）
    _cfg = {
        /* mode */             0,
        /* duration_sec */     0,
        /* threshold_default */ 0.8f,
        /* armed */            false,
        /* threshold_per_source */ {0.8f, 0.8f, 0.8f, 0.8f, 0.8f, 0.8f, 0.8f, 0.8f},
        /* session_start_ms */ 0,
        /* device_ts_anchor */ 0
    };
}

void ConfigManager::begin() {
    _load();
    Serial.printf("[ConfigManager] loaded: mode=%u dur=%lus thresh=%.2f armed=%d\n",
                  _cfg.mode, _cfg.duration_sec, _cfg.threshold_default, _cfg.armed);
}

void ConfigManager::_load() {
    _prefs.begin(NVS_CONFIG_NS, true);  // 只读打开
    _cfg.mode             = _prefs.getUChar("mode",             _cfg.mode);
    _cfg.duration_sec     = _prefs.getUInt("duration_sec",      _cfg.duration_sec);
    _cfg.threshold_default= _prefs.getFloat("thresh_default",   _cfg.threshold_default);
    _cfg.armed            = _prefs.getBool("armed",             _cfg.armed);
    _cfg.session_start_ms = _prefs.getUInt("session_start_ms",  _cfg.session_start_ms);
    _cfg.device_ts_anchor = _prefs.getUInt("device_ts",        _cfg.device_ts_anchor);

    // 各 source 单独阈值
    for (int i = 1; i <= 4; i++) {
        char key[16]; snprintf(key, sizeof(key), "thresh_src%d", i);
        _cfg.threshold_per_source[i] = _prefs.getFloat(key, _cfg.threshold_default);
    }
    _prefs.end();
}

void ConfigManager::_save() {
    _prefs.begin(NVS_CONFIG_NS, false);  // 读写打开
    _prefs.putUChar("mode",             _cfg.mode);
    _prefs.putUInt ("duration_sec",     _cfg.duration_sec);
    _prefs.putFloat("thresh_default",   _cfg.threshold_default);
    _prefs.putBool ("armed",            _cfg.armed);
    _prefs.putUInt ("session_start_ms",  _cfg.session_start_ms);
    _prefs.putUInt ("device_ts",        _cfg.device_ts_anchor);
    for (int i = 1; i <= 4; i++) {
        char key[16]; snprintf(key, sizeof(key), "thresh_src%d", i);
        _prefs.putFloat(key, _cfg.threshold_per_source[i]);
    }
    _prefs.end();
}

void ConfigManager::setMode(uint8_t mode, uint32_t duration_sec, float threshold) {
    _cfg.mode = mode;
    _cfg.duration_sec = duration_sec;
    _cfg.threshold_default = threshold;
    _cfg.session_start_ms = 0;  // session 开始时由快系统写入实际 device_ts
    // 覆盖 per_source 默认值
    for (int i = 1; i <= 4; i++) _cfg.threshold_per_source[i] = threshold;
    _save();
    Serial.printf("[ConfigManager] SET_MODE: mode=%u dur=%lus thresh=%.2f\n",
                  mode, duration_sec, threshold);
}

void ConfigManager::setThreshold(aicu_source_t source_id, float threshold) {
    int idx = static_cast<int>(source_id);
    if (idx < 1 || idx > 7) return;  // 范围保护
    _cfg.threshold_per_source[idx] = threshold;
    _save();
    Serial.printf("[ConfigManager] SET_THRESHOLD: src=%d thresh=%.2f\n", idx, threshold);
}

float ConfigManager::thresholdFor(aicu_source_t source_id) const {
    int idx = static_cast<int>(source_id);
    if (idx < 1 || idx > 7) return _cfg.threshold_default;
    return _cfg.threshold_per_source[idx];
}

void ConfigManager::saveDeviceTs(uint32_t ts) {
    _cfg.device_ts_anchor = ts;
    _prefs.begin(NVS_CONFIG_NS, false);
    _prefs.putUInt("device_ts", ts);
    _prefs.end();
}

void ConfigManager::reset() {
    _prefs.begin(NVS_CONFIG_NS, false);
    _prefs.clear();
    _prefs.end();
    ConfigManager();  // 临时：重新初始化默认值（实际会被 begin() 覆盖）
    _cfg.mode = 0; _cfg.duration_sec = 0; _cfg.threshold_default = 0.8f;
    _cfg.armed = false; _cfg.session_start_ms = 0; _cfg.device_ts_anchor = 0;
    for (auto& t : _cfg.threshold_per_source) t = 0.8f;
    Serial.println("[ConfigManager] FACTORY RESET done");
}

} // namespace AICU

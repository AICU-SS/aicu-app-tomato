// NVSConfigStorage.h — ESP32 C6/S3 的 IConfigStorage 实现（Preferences 封装）
// 🔑 专属层（平台实现）

#pragma once

#include "../../shared/IConfigStorage.h"
#include <Arduino.h>
#include <Preferences.h>

namespace AICU {

class NVSConfigStorage : public IConfigStorage {
public:
    NVSConfigStorage() : _prefs(nullptr) {}

    void begin() override;
    void reset() override;

    uint8_t  getUChar(const char* key, uint8_t def)     override { return _prefs->getUChar(key, def); }
    uint32_t getUInt (const char* key, uint32_t def)   override { return _prefs->getUInt (key, def); }
    float    getFloat(const char* key, float def)       override { return _prefs->getFloat(key, def); }
    bool     getBool (const char* key, bool def)        override { return _prefs->getBool (key, def); }

    void putUChar(const char* key, uint8_t val)     override { _prefs->putUChar(key, val); }
    void putUInt (const char* key, uint32_t val)   override { _prefs->putUInt (key, val); }
    void putFloat(const char* key, float val)       override { _prefs->putFloat(key, val); }
    void putBool (const char* key, bool val)        override { _prefs->putBool (key, val); }

private:
    // 持有 Preferences 实例（begin() 时创建，reset/end 时清理）
    Preferences* _prefs;
    static constexpr const char* NS = "aicucfg";
};

} // namespace AICU

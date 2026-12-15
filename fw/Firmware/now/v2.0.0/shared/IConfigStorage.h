// IConfigStorage.h — 固件运行时配置持久化抽象接口
// 🔑 公版 vs 专属：ConfigManager 依赖此抽象，NVSConfigStorage/FileConfigStorage 是平台实现
//
//   ESP32 C6/S3 (Level 1/2) → new NVSConfigStorage()    // Preferences 封装
//   全志 V853  (Level 3)    → new FileConfigStorage()   // ext4 文件
//
// ConfigManager 核心逻辑（阈值查询 / ARM 切换 / SET_MODE 处理）跨平台共用，
// 只有持久化后端因平台而异。

#pragma once

#include <stdint.h>
#include <stdbool.h>

namespace AICU {

// 配置持久化后端接口
class IConfigStorage {
public:
    virtual ~IConfigStorage() = default;

    virtual void begin() = 0;
    virtual void reset() = 0;

    // ========== 读取 ==========
    virtual uint8_t  getUChar(const char* key, uint8_t def)     = 0;
    virtual uint32_t getUInt (const char* key, uint32_t def)   = 0;
    virtual float    getFloat(const char* key, float def)       = 0;
    virtual bool     getBool (const char* key, bool def)        = 0;

    // ========== 写入 ==========
    virtual void putUChar(const char* key, uint8_t val)     = 0;
    virtual void putUInt (const char* key, uint32_t val)   = 0;
    virtual void putFloat(const char* key, float val)       = 0;
    virtual void putBool (const char* key, bool val)        = 0;
};

} // namespace AICU

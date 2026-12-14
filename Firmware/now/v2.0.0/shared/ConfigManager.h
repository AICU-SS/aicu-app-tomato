// ConfigManager.h — AICU-SS v2.0.0 通用配置存储（重构版，依赖 IConfigStorage）
//
// 🔑 公版 vs 专属：ConfigManager 核心逻辑跨平台共用，持久化后端可替换
//
//   shared/ConfigManager  — 阈值查询 / ARM 切换 / SET_MODE 处理（公版）
//   c6/NVSConfigStorage    — Preferences 持久化（ESP32 专属）
//   linux/FileConfigStorage — ext4 文件持久化（全志专属，🔜 Level 3）

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include <cstdio>
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"
#include "IConfigStorage.h"

namespace AICU {

// 固件运行时配置（从存储后端加载，SET_MODE/SET_THRESHOLD 指令写入）
struct FirmwareConfig {
    uint8_t  mode;              // 业务自定义值，固件不解释
    uint32_t duration_sec;      // 模式总时长
    float    threshold_default; // 默认阈值（0.0–1.0）
    bool     armed;             // ARM=true: 快系统阈值生效 + GPIO 反射

    // 各 source 的单独阈值（SET_THRESHOLD 指令覆盖默认）
    float    threshold_per_source[8];  // index = source_id (1-4, 可扩)

    uint32_t session_start_ms;  // 当前模式开始的 device_ts（ms）
    uint32_t device_ts_anchor;  // 上次保存的 device_ts（断电恢复用）
};

class ConfigManager {
public:
    ConfigManager(IConfigStorage* storage);

    // 从存储后端加载 + 默认值初始化
    void begin();

    // ========== 下行指令写入 ==========
    void setMode(uint8_t mode, uint32_t duration_sec, float threshold);
    void setThreshold(aicu_source_t source_id, float threshold);
    void arm()    { _cfg.armed = true;  _save(); }
    void disarm() { _cfg.armed = false; _save(); }

    // ========== 查询接口 ==========
    const FirmwareConfig& get() const { return _cfg; }
    float getThreshold(aicu_source_t source_id) const;
    bool  isArmed() const { return _cfg.armed; }

    // ========== 持久化辅助 ==========
    void saveDeviceTs(uint32_t ts);
    void reset();

private:
    IConfigStorage* _storage;   // 🔑 抽象接口（公版，跨平台）
    FirmwareConfig  _cfg;       // 内存中的配置（所有平台相同）

    void _save();
    void _load();

    // 跨平台常量（不 include config.h）
    static constexpr const char* NS_NAME = "aicucfg";
    static constexpr const char* K_MODE = "mode";
    static constexpr const char* K_DUR   = "duration_sec";
    static constexpr const char* K_THR_D = "thresh_default";
    static constexpr const char* K_ARM   = "armed";
    static constexpr const char* K_SESS  = "session_start_ms";
    static constexpr const char* K_DTS   = "device_ts";
    static constexpr const char* K_THR_SRC_PREFIX = "thresh_src";
};

} // namespace AICU

// ConfigManager.h — AICU-SS v2.0.0 通用配置存储
// 定位：NVS 持久化 SET_MODE / SET_THRESHOLD / ARM 状态
// 硬约束：mode 值固件不解释——只存 NVS + 计时 + GPIO 输出
// 🔗 协议：specs/aicu_bus_protocol.h 的 aicu_cmd_set_mode_t / aicu_cmd_set_threshold_t

#pragma once

#include <Arduino.h>
#include <Preferences.h>
#include "../c6/config.h"
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"

namespace AICU {

// 固件运行时配置（从 NVS 加载，SET_MODE/SET_THRESHOLD 指令写入）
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
    ConfigManager();

    // NVS 加载 + 默认值初始化
    void begin();

    // ========== 下行指令写入 ==========
    // SET_MODE — 设置模式 + 时长 + 默认阈值
    void setMode(uint8_t mode, uint32_t duration_sec, float threshold);
    // SET_THRESHOLD — 单独设置某 source 的阈值
    void setThreshold(aicu_source_t source_id, float threshold);
    // ARM / DISARM
    void arm()    { _cfg.armed = true;  _save(); }
    void disarm() { _cfg.armed = false; _save(); }

    // ========== 查询接口 ==========
    const FirmwareConfig& get() const { return _cfg; }
    float thresholdFor(aicu_source_t source_id) const;

    // ========== 持久化辅助 ==========
    void saveDeviceTs(uint32_t ts);  // 保存当前 device_ts（断电恢复锚点）
    void reset();                     // 恢复出厂（清空 NVS）

private:
    FirmwareConfig _cfg;
    Preferences _prefs;

    void _save();
    void _load();
};

} // namespace AICU

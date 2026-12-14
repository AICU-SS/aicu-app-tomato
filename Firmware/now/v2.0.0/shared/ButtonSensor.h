// ButtonSensor.h — S-BTN-D-01 按键传感器（数字 GPIO）
// 功耗等级：NANOWATT（INPUT_PULLUP + 按键 → 静态电流几乎为 0）
// 接口材质：数字 GPIO
// 协议 source：BUTTON=0x04
//
// ESP32 C6 实现：digitalRead + 消抖（ButtonManager 已存在，重构为继承 ISensor）
// 全志 Linux 实现：/dev/input/event0 poll()
// ========================================================================

#pragma once

#include "ISensor.h"

namespace AICU {

class ButtonSensor : public ISensor {
public:
    ButtonSensor(uint8_t pin, uint32_t debounce_ms = 20);

    bool begin() override;

    // 快系统调用：返回 0.0（松开）或 1.0（按下）
    float read() override;

    // 消抖 + 长按检测（硬件级，不是业务）
    bool isPressed() const;
    bool isLongPressed(uint32_t hold_ms) const;

    const SensorMeta& getMeta() const override { return kMeta; }

private:
    uint8_t _pin;
    uint32_t _debounce_ms;
    int      _stable_state;
    uint32_t _last_change_ms;
    uint32_t _press_start_ms;

    static const SensorMeta kMeta;
};

} // namespace AICU

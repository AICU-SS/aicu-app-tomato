// PirSensor.h — S-PIR-D-01 人体红外传感器（PIR + 数字 GPIO）
// 功耗等级：LOW（静态电流 ~65µA）
// 接口材质：数字 GPIO（IRQ 触发）
// 协议 source：PIR=0x03
//
// ESP32 C6 实现：attachInterrupt → 置位标志 → tick() 读标志并清
// 全志 Linux 实现：/dev/gpiochip0 poll()
//
// 🔗 抽象基类：shared/ISensor.h
// ========================================================================

#pragma once

#include "ISensor.h"

namespace AICU {

class PirSensor : public ISensor {
public:
    PirSensor(uint8_t pin);

    bool begin() override;

    // 快系统调用：返回 0.0（无人）或 1.0（有人）
    float read() override;

    const SensorMeta& getMeta() const override { return kMeta; }

    // PIR 特有的触发回调（可选，用于硬件级事件上报）
    using PirCallback = void(*)();
    void setOnMotion(PirCallback cb) { _cb = cb; }

private:
    uint8_t _pin;
    volatile bool _triggered;
    PirCallback  _cb;

    static const SensorMeta kMeta;
    static void IRAM_ATTR _isr(void* arg);
};

} // namespace AICU

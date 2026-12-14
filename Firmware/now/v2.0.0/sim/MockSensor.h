// MockSensor.h — ISensor 模拟器实现（随机值 / 固定值 / 手动触发）

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "../shared/ISensor.h"

namespace AICU {

class MockSensor : public ISensor {
public:
    enum class Mode {
        RANDOM,       // 随机波动（模拟真实传感器噪声）
        FIXED_HIGH,   // 固定高值（已触发状态）
        FIXED_LOW,    // 固定低值（安静状态）
        MANUAL,       // 手动 setValue() 控制
    };

    MockSensor(const SensorMeta& meta, Mode mode = Mode::RANDOM);

    bool begin() override { return true; }
    float read() override;
    const SensorMeta& getMeta() const override { return _meta; }

    // ========== 模拟器专属 ==========
    void setMode(Mode mode) { _mode = mode; }
    void setValue(float v) { _manual_val = v; }

private:
    const SensorMeta& _meta;
    Mode _mode;
    float _manual_val;
    float _random_state;
};

} // namespace AICU

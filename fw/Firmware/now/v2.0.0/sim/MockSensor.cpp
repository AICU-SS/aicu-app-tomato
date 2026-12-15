// MockSensor.cpp — ISensor 模拟器实现

#include "MockSensor.h"
#include <cstdlib>
#include <cmath>

namespace AICU {

MockSensor::MockSensor(const SensorMeta& meta, Mode mode)
    : _meta(meta), _mode(mode), _manual_val(0.0f), _random_state(0.0f) {
    // 初始随机值：在 default_thresh 附近波动
    _random_state = meta.default_thresh;
}

float MockSensor::read() {
    switch (_mode) {
        case Mode::FIXED_HIGH:   return 0.95f;
        case Mode::FIXED_LOW:    return 0.05f;
        case Mode::MANUAL:       return _manual_val;
        case Mode::RANDOM:
        default: {
            // 简单随机游走：每次 +-0.05，被截断到 [0, 1]
            float delta = ((float)std::rand() / RAND_MAX - 0.5f) * 0.10f;
            _random_state += delta;
            if (_random_state < 0.0f) _random_state = 0.0f;
            if (_random_state > 1.0f) _random_state = 1.0f;
            return _random_state;
        }
    }
}

} // namespace AICU

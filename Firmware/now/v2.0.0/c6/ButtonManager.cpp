// ButtonManager.cpp — AICU-SS v2.0.0 通用按键驱动
// 保留：消抖 + 长按硬件级功能（WiFi 重置 / 软复位）
// 剥离：短按 → 回调；长按硬件级 → 内部处理但也报告回调

#include "ButtonManager.h"
#include "config.h"
#include <Arduino.h>

namespace AICU {

ButtonManager::ButtonManager()
    : _pin(0)
    , _pressed(false)
    , _currentState(HIGH)
    , _lastState(HIGH)
    , _lastDebounceMs(0)
    , _pressStartMs(0)
    , _longPressReported(false) {}

void ButtonManager::init(int pin) {
    _pin = pin;
    pinMode(_pin, INPUT_PULLUP);
    _lastState = digitalRead(_pin);
}

unsigned long ButtonManager::pressDurationMs() const {
    if (!_pressed) return 0;
    return millis() - _pressStartMs;
}

void ButtonManager::update() {
    _currentState = digitalRead(_pin);
    unsigned long now = millis();

    // 消抖检测
    if (_currentState != _lastState) {
        _lastDebounceMs = now;
    }

    if ((now - _lastDebounceMs) > DEBOUNCE_DELAY_MS) {

        // ========== 按下瞬间 ==========
        if (_currentState == LOW && !_pressed) {
            _pressed = true;
            _pressStartMs = now;
            _longPressReported = false;
        }

        // ========== 长按期间持续报告 ==========
        if (_pressed && !_longPressReported) {
            unsigned long dur = now - _pressStartMs;
            if (dur >= LONG_PRESS_THRESHOLD_MS) {
                _longPressReported = true;

                // 长按 3s = WiFi 重置（硬件级）
                if (dur >= RESET_WIFI_HOLD_TIME && dur < SOFT_RESET_TIME) {
                    Serial.println("[ButtonManager] Long press 3s → WiFi reset");
                    // WiFi 重置由 main 里的 WiFiManager 处理，这里只报告事件
                }
                // 长按 7s = 软复位（硬件级）
                else if (dur >= SOFT_RESET_TIME) {
                    Serial.println("[ButtonManager] Long press 7s → Soft reset");
                    // 重启由 main 处理
                }

                if (_onLongPress) _onLongPress(dur);
            }
        }

        // ========== 松开瞬间 ==========
        if (_currentState == HIGH && _pressed) {
            unsigned long dur = now - _pressStartMs;
            _pressed = false;

            // 短按（< 1s）→ 回调让业务层处理
            if (dur < LONG_PRESS_THRESHOLD_MS && _onShortPress) {
                Serial.println("[ButtonManager] Short press");
                _onShortPress();
            }
        }
    }

    _lastState = _currentState;
}

} // namespace AICU

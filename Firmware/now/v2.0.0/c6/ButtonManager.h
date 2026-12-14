// ButtonManager.h — AICU-SS v2.0.0 通用按键驱动
// 定位：纯硬件层。消抖 + 长按硬件级功能（WiFi 重置 / 软复位）
// 剥离：短按"切换番茄钟状态" → 改成 onShortPress 回调（业务层自己处理）
// 来源：v1.0.1 ButtonManager.cpp（已归档 _archive/fw-v1.0.1-tomato-clock-2026-12-14/）

#pragma once

#include <functional>

namespace AICU {

// 按键事件回调类型
using ShortPressCallback = std::function<void()>;
using LongPressCallback  = std::function<void(unsigned long duration_ms)>;

class ButtonManager {
public:
    ButtonManager();

    // 初始化：设置 GPIO 引脚
    void init(int pin);

    // 主循环调用（由慢系统 loop() 或定时任务驱动）
    void update();

    // 注册回调 — 固件只触发，不解释业务
    void setOnShortPress(ShortPressCallback cb)   { _onShortPress = cb; }
    void setOnLongPress(LongPressCallback cb)     { _onLongPress = cb; }

    // 只读状态
    bool isPressed() const { return _pressed; }
    unsigned long pressDurationMs() const;

private:
    int _pin;
    bool _pressed;
    int _currentState;
    int _lastState;
    unsigned long _lastDebounceMs;
    unsigned long _pressStartMs;
    bool _longPressReported;

    ShortPressCallback _onShortPress;
    LongPressCallback  _onLongPress;

    static constexpr unsigned long DEBOUNCE_DELAY_MS = 50;
    static constexpr unsigned long LONG_PRESS_THRESHOLD_MS = 1000;  // > 1s 算长按
};

} // namespace AICU

#pragma once
#include <Arduino.h>

enum SystemState {
    STATE_IDLE_OFF,
    STATE_DEMO_MODE,
    STATE_GREEN_FOCUS,
    STATE_GREEN_WARNING,
    STATE_YELLOW_BREAK,
    STATE_YELLOW_WARNING,
    STATE_YELLOW_FLASHING,
    STATE_ACTIVITY_REMINDER  // 活动提醒状态（非阻塞闪烁）
};

namespace StateManager {
    extern SystemState currentState;
    extern unsigned long stateStartTime;
    extern bool isTimerRunning;
    extern int focusCount;
    extern unsigned long idleStartTime;  // 空闲开始时间
    extern unsigned long activityCheckCount;  // 活动检测次数
    extern unsigned long activityAlertStartTime;  // 活动提醒开始时间

    void setState(SystemState newState);
    String getStateText(SystemState state);
    unsigned long calculateRemainingTime();
    void update();
    void reset();
    
    // 番茄工作法相关函数（PIR功能已禁用）
    void handleMotionDetection();  // 已禁用PIR
    void checkActivityReminder();  // 定时提醒（不使用PIR）
    void startFocusSession();      // 开始专注会话
    bool isInFocusMode();         // 是否在专注模式
    bool isInBreakMode();         // 是否在休息模式
}

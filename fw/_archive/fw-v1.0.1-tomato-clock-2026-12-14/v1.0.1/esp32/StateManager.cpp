#include "StateManager.h"
#include "LEDManager.h"
#include "DemoManager.h"
#include "BuzzerManager.h"
#include "config.h"

SystemState StateManager::currentState = STATE_IDLE_OFF;
unsigned long StateManager::stateStartTime = 0;
bool StateManager::isTimerRunning = false;
int StateManager::focusCount = 0;
unsigned long StateManager::idleStartTime = 0;  // 空闲开始时间
unsigned long StateManager::activityCheckCount = 0;  // 活动检测次数
unsigned long StateManager::activityAlertStartTime = 0;  // 活动提醒开始时间

// ============================================================
// PIR人体感应功能已禁用
// 原因：PIR传感器不够精准，后续考虑使用其他方案：
// - 毫米波雷达传感器（LD2410等）检测人员存在
// - 摄像头+图像识别检测人员活动
// - 使用加速度传感器检测椅子/桌面振动
//
// 如需重新启用PIR功能：
// 1. 在SensorManager中实现PIR传感器读取
// 2. 注册PIR检测回调函数
// 3. 在STATE_GREEN_FOCUS状态中添加motionDetection逻辑
// ============================================================

void StateManager::setState(SystemState newState) {
    currentState = newState;
    stateStartTime = millis();
    LEDManager::breatheStop();
    activityAlertStartTime = 0;

    switch (newState) {
        case STATE_GREEN_FOCUS:
            isTimerRunning = true;
            focusCount++;
            idleStartTime = 0;
            activityCheckCount = 0;
            Serial.println("Focus started (25 min), count: " + String(focusCount));
            break;
        case STATE_GREEN_WARNING:
            Serial.println("Focus ending soon...");
            break;
        case STATE_YELLOW_BREAK:
            idleStartTime = 0;
            activityCheckCount = 0;
            Serial.println("Break started (5 min)");
            break;
        case STATE_YELLOW_WARNING:
            Serial.println("Break ending soon...");
            break;
        case STATE_YELLOW_FLASHING:
            Serial.println("Get ready for next focus session!");
            break;
        case STATE_ACTIVITY_REMINDER:
            // ==========================================
            // 活动提醒功能已禁用PIR检测
            // 原逻辑：PIR检测用户是否离开座位
            // 新逻辑：使用定时提醒替代PIR检测
            // ==========================================
            activityAlertStartTime = millis();
            Serial.println("Activity reminder triggered!");
            LEDManager::setWarningColor(LEDManager::COLOR_YELLOW);
            BuzzerManager::playBeep(1000, 200);  // 蜂鸣一声
            break;
        case STATE_IDLE_OFF:
            isTimerRunning = false;
            idleStartTime = millis();
            activityCheckCount = 0;
            Serial.println("Idle mode");
            break;
        default:
            break;
    }
}

String StateManager::getStateText(SystemState state) {
    switch (state) {
        case STATE_IDLE_OFF: return "待机";
        case STATE_DEMO_MODE: return "展示模式";
        case STATE_GREEN_FOCUS: return "专注中";
        case STATE_GREEN_WARNING: return "即将结束";
        case STATE_YELLOW_BREAK: return "休息中";
        case STATE_YELLOW_WARNING: return "休息即将结束";
        case STATE_YELLOW_FLASHING: return "即将开始";
        case STATE_ACTIVITY_REMINDER: return "活动提醒";
        default: return "未知";
    }
}

unsigned long StateManager::calculateRemainingTime() {
    unsigned long elapsed = millis() - stateStartTime;

    switch (currentState) {
        case STATE_GREEN_FOCUS:
            return max(0UL, FOCUS_DURATION - elapsed);
        case STATE_GREEN_WARNING:
            return max(0UL, WARNING_DURATION - elapsed);
        case STATE_YELLOW_BREAK:
            return max(0UL, BREAK_DURATION - elapsed);
        case STATE_YELLOW_WARNING:
        case STATE_YELLOW_FLASHING:
            return max(0UL, FLASHING_DURATION - elapsed);
        case STATE_ACTIVITY_REMINDER:
            return max(0UL, FLASHING_DURATION - elapsed);
        default:
            return 0;
    }
}

void StateManager::update() {
    unsigned long elapsed = millis() - stateStartTime;
    unsigned long currentTime = millis();

    // ============================================================
    // 专注模式：25分钟专注时间，专注期间禁用所有干扰检测
    // ============================================================
    if (currentState == STATE_GREEN_FOCUS || currentState == STATE_GREEN_WARNING) {
        if (!isTimerRunning) return;
        
        if (currentState == STATE_GREEN_FOCUS) {
            if (elapsed >= FOCUS_DURATION - WARNING_DURATION) {
                setState(STATE_GREEN_WARNING);
            }
        } else if (currentState == STATE_GREEN_WARNING) {
            if (elapsed >= WARNING_DURATION) {
                setState(STATE_YELLOW_BREAK);
            }
        }
    }
    
    // ============================================================
    // 休息模式：5分钟休息时间
    // 原计划：PIR检测用户活动
    // 现状：PIR功能已禁用，保留定时提醒逻辑
    // ============================================================
    else if (currentState == STATE_YELLOW_BREAK || currentState == STATE_YELLOW_WARNING) {
        if (!isTimerRunning) return;
        
        // 5分钟后开始活动提醒检查
        if (elapsed >= ACTIVITY_CHECK_START && activityCheckCount < ACTIVITY_CHECK_COUNT) {
            if (lastActivityCheckTime == 0) {
                lastActivityCheckTime = currentTime;
                activityCheckCount++;
                Serial.println("Activity check #" + String(activityCheckCount));
            } else if (currentTime - lastActivityCheckTime >= ACTIVITY_CHECK_INTERVAL) {
                lastActivityCheckTime = currentTime;
                activityCheckCount++;
                Serial.println("Activity check #" + String(activityCheckCount));
                
                // ==========================================
                // 活动提醒功能已禁用PIR检测
                // 原逻辑：if (!SensorManager::isOccupied())
                // 新逻辑：直接触发定时提醒，不依赖PIR
                // ==========================================
                Serial.println("Periodic activity reminder!");
                BuzzerManager::playBeep(1000, 200);  // 蜂鸣一声
                delay(300);
                BuzzerManager::playBeep(1000, 200);  // 蜂鸣第二声
                
                // 触发活动提醒状态（非阻塞）
                setState(STATE_ACTIVITY_REMINDER);
            }
        }
        
        if (currentState == STATE_YELLOW_BREAK) {
            if (elapsed >= BREAK_DURATION - WARNING_DURATION) {
                setState(STATE_YELLOW_WARNING);
            }
        } else if (currentState == STATE_YELLOW_WARNING) {
            if (elapsed >= WARNING_DURATION) {
                setState(STATE_YELLOW_FLASHING);
            }
        }
    }
    
    // ============================================================
    // 活动提醒状态：非阻塞式黄灯闪烁5秒
    // ============================================================
    else if (currentState == STATE_ACTIVITY_REMINDER) {
        // 非阻塞闪烁：在主循环中逐帧更新
        if (activityAlertStartTime > 0) {
            unsigned long alertElapsed = currentTime - activityAlertStartTime;
            
            // 每100ms切换一次LED状态（产生闪烁效果）
            if ((alertElapsed / 100) % 2 == 0) {
                LEDManager::setWarningColor(LEDManager::COLOR_YELLOW);
            } else {
                LEDManager::breatheStop();
            }
            
            // 5秒后自动退出活动提醒状态
            if (alertElapsed >= FLASHING_DURATION) {
                LEDManager::breatheStop();
                setState(STATE_YELLOW_BREAK);
            }
        }
    }
    
    // 闪烁状态：准备开始下一轮专注
    else if (currentState == STATE_YELLOW_FLASHING) {
        if (elapsed >= FLASHING_DURATION) {
            setState(STATE_IDLE_OFF);
        }
    }
    
    // ============================================================
    // 空闲模式：长时间不操作提醒
    // 原计划：结合PIR检测用户是否在使用设备
    // 现状：纯定时提醒，不依赖PIR
    // ============================================================
    else if (currentState == STATE_IDLE_OFF) {
        if (idleStartTime > 0) {
            unsigned long idleTime = currentTime - idleStartTime;
            
            // 空闲超过30分钟提醒
            if (idleTime >= 30 * 60 * 1000UL && idleTime < IDLE_TIMEOUT) {
                if (currentTime - lastActivityCheckTime >= 60000UL) {
                    lastActivityCheckTime = currentTime;
                    Serial.println("Idle > 30 min - Should start a focus session!");
                    BuzzerManager::playNotificationSound();
                }
            }
            // 空闲超过1小时，可以考虑软关机
            else if (idleTime >= IDLE_TIMEOUT) {
                Serial.println("Idle > 1 hour - Consider shutdown");
            }
        }
    }
}

void StateManager::reset() {
    currentState = STATE_IDLE_OFF;
    stateStartTime = 0;
    isTimerRunning = false;
    focusCount = 0;
    idleStartTime = millis();
    activityAlertStartTime = 0;
}

// ============================================================
// 以下函数已禁用PIR相关功能，保留接口以备将来使用
// ============================================================

void StateManager::handleMotionDetection() {
    // ==========================================
    // PIR人体感应功能已禁用
    // 原逻辑：专注期间检测人体干扰
    // 现状：专注期间不检测任何干扰，保持安静专注环境
    // ==========================================
    return;
}

void StateManager::checkActivityReminder() {
    // ==========================================
    // PIR活动检测功能已禁用
    // 原逻辑：PIR检测用户是否离开座位
    // 现状：使用纯定时提醒，不依赖PIR
    // ==========================================
    unsigned long currentTime = millis();
    
    if (currentTime - lastActivityCheckTime < 30000UL) {
        return;
    }
    lastActivityCheckTime = currentTime;
    
    // 触发定时活动提醒
    Serial.println("Periodic activity reminder!");
    setState(STATE_ACTIVITY_REMINDER);
    BuzzerManager::playWarningSound();
}

void StateManager::startFocusSession() {
    lastActivityCheckTime = 0;
    idleStartTime = 0;
    activityAlertStartTime = 0;
    setState(STATE_GREEN_FOCUS);
}

bool StateManager::isInFocusMode() {
    return currentState == STATE_GREEN_FOCUS || currentState == STATE_GREEN_WARNING;
}

bool StateManager::isInBreakMode() {
    return currentState == STATE_YELLOW_BREAK || 
           currentState == STATE_YELLOW_WARNING ||
           currentState == STATE_ACTIVITY_REMINDER;
}

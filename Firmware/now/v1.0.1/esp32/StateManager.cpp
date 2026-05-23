#include "StateManager.h"
#include "LEDManager.h"
#include "DemoManager.h"
#include "config.h"

SystemState StateManager::currentState = STATE_IDLE_OFF;
unsigned long StateManager::stateStartTime = 0;
bool StateManager::isTimerRunning = false;
int StateManager::focusCount = 0;

void StateManager::setState(SystemState newState) {
    currentState = newState;
    stateStartTime = millis();
    LEDManager::breatheStop();

    switch (newState) {
        case STATE_GREEN_FOCUS:
            isTimerRunning = true;
            focusCount++;
            Serial.println("Focus started, count: " + String(focusCount));
            break;
        case STATE_YELLOW_BREAK:
            Serial.println("Break started");
            break;
        case STATE_IDLE_OFF:
            isTimerRunning = false;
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
        default:
            return 0;
    }
}

void StateManager::update() {
    if (!isTimerRunning) return;

    unsigned long elapsed = millis() - stateStartTime;

    switch (currentState) {
        case STATE_GREEN_FOCUS:
            if (elapsed >= FOCUS_DURATION - WARNING_DURATION) {
                setState(STATE_GREEN_WARNING);
            }
            break;
        case STATE_GREEN_WARNING:
            if (elapsed >= WARNING_DURATION) {
                setState(STATE_YELLOW_BREAK);
            }
            break;
        case STATE_YELLOW_BREAK:
            if (elapsed >= BREAK_DURATION - WARNING_DURATION) {
                setState(STATE_YELLOW_WARNING);
            }
            break;
        case STATE_YELLOW_WARNING:
            if (elapsed >= WARNING_DURATION) {
                setState(STATE_YELLOW_FLASHING);
            }
            break;
        case STATE_YELLOW_FLASHING:
            if (elapsed >= FLASHING_DURATION) {
                setState(STATE_IDLE_OFF);
            }
            break;
        default:
            break;
    }
}

void StateManager::reset() {
    currentState = STATE_IDLE_OFF;
    stateStartTime = 0;
    isTimerRunning = false;
    focusCount = 0;
}

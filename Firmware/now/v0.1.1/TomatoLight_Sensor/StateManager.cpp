#include "StateManager.h"

SystemState StateManager::currentState = STATE_IDLE_OFF;
unsigned long StateManager::stateStartTime = 0;

void StateManager::setState(SystemState newState) {
    currentState = newState;
    stateStartTime = millis();
}

String StateManager::getStateText(SystemState state) {
    switch (state) {
        case STATE_IDLE_OFF: return "待机";
        case STATE_ACTIVE: return "活动";
        case STATE_WIFI_RESET: return "WiFi重置";
        case STATE_SOFT_RESET: return "软复位";
        default: return "未知";
    }
}

void StateManager::update() {
    // 状态机更新逻辑
}

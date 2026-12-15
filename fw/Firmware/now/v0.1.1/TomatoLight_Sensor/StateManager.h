#pragma once
#include <Arduino.h>

enum SystemState {
    STATE_IDLE_OFF,
    STATE_ACTIVE,
    STATE_WIFI_RESET,
    STATE_SOFT_RESET
};

namespace StateManager {
    extern SystemState currentState;
    extern unsigned long stateStartTime;

    void setState(SystemState newState);
    String getStateText(SystemState state);
    void update();
}

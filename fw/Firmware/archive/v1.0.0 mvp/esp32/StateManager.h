#pragma once
#include <Arduino.h>

enum SystemState {
    STATE_IDLE_OFF,
    STATE_DEMO_MODE,
    STATE_GREEN_FOCUS,
    STATE_GREEN_WARNING,
    STATE_YELLOW_BREAK,
    STATE_YELLOW_WARNING,
    STATE_YELLOW_FLASHING
};

namespace StateManager {
    extern SystemState currentState;
    extern unsigned long stateStartTime;
    extern bool isTimerRunning;
    extern int focusCount;

    void setState(SystemState newState);
    String getStateText(SystemState state);
    unsigned long calculateRemainingTime();
    void update();
    void reset();
}

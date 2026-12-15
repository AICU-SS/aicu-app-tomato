#include "DemoManager.h"
#include "StateManager.h"

bool DemoManager::isInDemoMode = false;
int DemoManager::demoStep = 0;
unsigned long DemoManager::demoStartTime = 0;

void DemoManager::start() {
    isInDemoMode = true;
    demoStep = 0;
    demoStartTime = millis();
    StateManager::setState(STATE_DEMO_MODE);
}

void DemoManager::reset() {
    isInDemoMode = false;
    demoStep = 0;
    demoStartTime = 0;
}

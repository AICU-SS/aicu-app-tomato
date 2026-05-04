#include "state_machine.h"
#include <Arduino.h>  // 必须包含这个！


int currentState = 0;
unsigned long state_start = 0;
bool is_running = false;

void state_init() {
  currentState = 0;
  state_start = millis();
  is_running = false;
}

void state_set(int s) {
  currentState = s;
  state_start = millis();
  is_running = (s != 0);
}

unsigned long state_remaining() {
  unsigned long elp = millis() - state_start;
  unsigned long total = 0;

  switch (currentState) {
    case 1: total = FOCUS_DURATION; break;
    case 3: total = BREAK_DURATION; break;
    case 2: case 4: total = WARNING_DURATION; break;
    case 5: total = FLASH_DURATION; break;
    default: return 0;
  }
  return (elp > total) ? 0 : total - elp;
}

void state_update() {
  unsigned long elp = millis() - state_start;

  switch (currentState) {
    case 1:
      if (elp > FOCUS_DURATION - WARNING_DURATION) state_set(2);
      else if (elp > FOCUS_DURATION) state_set(3);
      break;
    case 2:
      if (elp > WARNING_DURATION) state_set(3);
      break;
    case 3:
      if (elp > BREAK_DURATION - WARNING_DURATION) state_set(4);
      else if (elp > BREAK_DURATION) state_set(5);
      break;
    case 4:
      if (elp > WARNING_DURATION) state_set(5);
      break;
    case 5:
      if (elp > FLASH_DURATION) state_set(0);
      break;
  }
}
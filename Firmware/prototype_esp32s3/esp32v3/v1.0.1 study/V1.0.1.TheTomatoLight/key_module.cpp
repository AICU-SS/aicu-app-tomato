#include "key_module.h"
#include <Arduino.h>  // 必须包含这个！

#include "config.h"

#define DEBOUNCE_DELAY 50

static int last_state = HIGH;
static unsigned long last_debounce_time = 0;
static bool ready_to_press = true;

void key_init() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
}

bool key_pressed() {
  int current_state = digitalRead(BUTTON_PIN);

  if (current_state != last_state) {
    last_debounce_time = millis();
    ready_to_press = false;
  }

  if ((millis() - last_debounce_time) > DEBOUNCE_DELAY && !ready_to_press) {
    ready_to_press = true;
    last_state = current_state;
    return (current_state == LOW);
  }

  last_state = current_state;
  return false;
}
#include "key_module.h"
#include <Arduino.h>  // 必须包含这个！

#include "config.h"

#define DEBOUNCE_DELAY 50
#define SOFT_RESET_TIME 5000

static int last_state = HIGH;
static unsigned long last_debounce_time = 0;
static bool ready_to_press = true;
static unsigned long button_press_start = 0;
static bool button_pressed = false;
static bool is_long_press_handled = false;

void key_init() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
}

bool key_pressed() {
  int current_state = digitalRead(BUTTON_PIN);
  unsigned long current_time = millis();

  if (current_state != last_state) {
    last_debounce_time = current_time;
    ready_to_press = false;
  }

  if ((current_time - last_debounce_time) > DEBOUNCE_DELAY) {
    if (current_state == LOW) {
      if (!button_pressed) {
        button_pressed = true;
        button_press_start = current_time;
        is_long_press_handled = false;
      } else if (!is_long_press_handled) {
        unsigned long press_duration = current_time - button_press_start;
        // 长按5秒：软复位
        if (press_duration >= SOFT_RESET_TIME) {
          is_long_press_handled = true;
          Serial.println("按键：长按5秒，软复位");
          ESP.restart();
        }
      }
    } else if (button_pressed) {
      if (!is_long_press_handled && (current_time - button_press_start) < SOFT_RESET_TIME) {
        ready_to_press = true;
        last_state = current_state;
        button_pressed = false;
        return true;
      }
      button_pressed = false;
    }
  }

  last_state = current_state;
  return false;
}
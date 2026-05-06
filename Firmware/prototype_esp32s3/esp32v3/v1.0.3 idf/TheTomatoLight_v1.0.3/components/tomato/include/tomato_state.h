#ifndef TOMATO_STATE_H
#define TOMATO_STATE_H

#include "tomato_config.h"

typedef void (*tomato_state_callback_t)(tomato_state_t state);

esp_err_t tomato_state_init(tomato_state_callback_t callback);
esp_err_t tomato_state_set(tomato_state_t state);
tomato_state_t tomato_state_get(void);
unsigned long tomato_state_remaining(void);
bool tomato_state_is_running(void);
const char* tomato_state_text(tomato_state_t state);
bool tomato_state_is_focus_phase(void);
bool tomato_state_is_break_phase(void);

#endif
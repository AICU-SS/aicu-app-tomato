#ifndef TOMATO_LIGHT_H
#define TOMATO_LIGHT_H

#include "tomato_config.h"
#include "tomato_state.h"

esp_err_t tomato_light_init(void);
esp_err_t tomato_light_update(void);
esp_err_t tomato_light_set_demo_mode(bool enable);
bool tomato_light_is_demo_mode(void);

#endif
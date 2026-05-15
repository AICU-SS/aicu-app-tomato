#ifndef TOMATO_BUTTON_H
#define TOMATO_BUTTON_H

#include "tomato_config.h"

typedef void (*tomato_button_callback_t)(void);

esp_err_t tomato_button_init(tomato_button_callback_t callback);
esp_err_t tomato_button_update(void);

#endif
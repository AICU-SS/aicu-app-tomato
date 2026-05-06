#ifndef TOMATO_WEB_H
#define TOMATO_WEB_H

#include "esp_err.h"

esp_err_t tomato_web_init(void);
void tomato_web_handle_client(void);

#endif
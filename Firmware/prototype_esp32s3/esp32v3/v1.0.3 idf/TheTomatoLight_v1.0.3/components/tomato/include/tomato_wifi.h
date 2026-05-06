#ifndef TOMATO_WIFI_H
#define TOMATO_WIFI_H

#include "esp_err.h"

esp_err_t tomato_wifi_init(void);
bool tomato_wifi_is_connected(void);
const char* tomato_wifi_get_ip(void);

#endif
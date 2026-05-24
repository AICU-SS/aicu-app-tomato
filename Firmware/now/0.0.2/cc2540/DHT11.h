#ifndef DHT11_H
#define DHT11_H

#include "config.h"

// 函数声明
void DHT11_Init(void);
uint8_t DHT11_Read(void);
int8_t DHT11_GetTemperature(void);
uint8_t DHT11_GetHumidity(void);

#endif // DHT11_H
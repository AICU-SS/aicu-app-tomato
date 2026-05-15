#pragma once
#include "config.h"

extern int currentState;
extern unsigned long state_start;
extern bool is_running;

void state_init();
void state_set(int s);
unsigned long state_remaining();
void state_update();
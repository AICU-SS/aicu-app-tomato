#pragma once
#include <Arduino.h>
#include "SSD1306.h"

#define METEOR_TRAIL_LENGTH 8
#define METEOR_SPEED_MIN 3
#define METEOR_SPEED_MAX 6

typedef struct {
    int16_t x;
    int16_t y;
    int8_t speed;
    uint8_t length;
    bool active;
} Meteor;

typedef struct {
    int8_t x;
    int8_t y;
    int8_t speed;
    bool active;
} Raindrop;

class ScreenSaver {
private:
    SSD1306* display;
    Meteor meteors[METEOR_COUNT];
    Raindrop raindrops[SSD1306_WIDTH];
    uint8_t raindropRowCounts[RAINDROP_ROWS];
    unsigned long lastUpdateTime;
    unsigned long lastMeteorSpawn;
    bool enabled;
    bool isActive;
    unsigned long lastActivityTime;

    void initMeteor(Meteor* meteor);
    void updateMeteor(Meteor* meteor);
    void drawMeteor(Meteor* meteor);
    void spawnMeteor();
    void initRaindrop(int row, int col);
    void updateRaindrops();
    void drawRaindrops();

public:
    ScreenSaver(SSD1306* display);
    void init();
    void update();
    void activate();
    void deactivate();
    void resetActivity();
    bool isScreenSaverActive() { return isActive; }
    void setEnabled(bool enable) { enabled = enable; }
    bool isEnabled() { return enabled; }
};

extern ScreenSaver* screenSaver;

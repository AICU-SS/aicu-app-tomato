#pragma once
#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// 注意：这里不包含config.h！
// 因为display是全局对象，直接使用，不需要在类中引用

// 屏幕保护动画配置
#define METEOR_TRAIL_LENGTH 8
#define METEOR_SPEED_MIN 3
#define METEOR_SPEED_MAX 6
#define METEOR_COUNT 5          // 流星数量
#define RAINDROP_COUNT 15       // 雨滴数量
#define RAINDROP_ROWS 4         // 下雨行数
#define SCREENSAVER_INTERVAL 50 // 屏保更新间隔（毫秒）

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
    // 注意：不保存display引用！直接访问全局display对象
    Meteor meteors[METEOR_COUNT];
    Raindrop raindrops[RAINDROP_COUNT];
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
    ScreenSaver();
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

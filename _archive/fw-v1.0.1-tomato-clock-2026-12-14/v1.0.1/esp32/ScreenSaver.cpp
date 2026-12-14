#include "ScreenSaver.h"
#include "config.h"
#include "mySSD1306.h"  // 包含全局display对象声明

ScreenSaver* screenSaver = nullptr;

// 构造函数（不需要display参数）
ScreenSaver::ScreenSaver() {
    this->enabled = true;
    this->isActive = false;
    this->lastActivityTime = millis();
    this->lastUpdateTime = millis();
    this->lastMeteorSpawn = millis();
}

void ScreenSaver::init() {
    for (int i = 0; i < METEOR_COUNT; i++) {
        meteors[i].active = false;
    }
    for (int i = 0; i < RAINDROP_COUNT; i++) {
        raindrops[i].active = false;
    }
    for (int i = 0; i < RAINDROP_ROWS; i++) {       
        raindropRowCounts[i] = 0;
    }
}

void ScreenSaver::initMeteor(Meteor* meteor) {
    meteor->x = random(128, 148);  // 从屏幕右侧开始
    meteor->y = random(0, 16);     // 只在顶部1/4区域生成流星
    meteor->speed = METEOR_SPEED_MIN + random(METEOR_SPEED_MAX - METEOR_SPEED_MIN + 1);
    meteor->length = METEOR_TRAIL_LENGTH;
    meteor->active = true;
}

void ScreenSaver::updateMeteor(Meteor* meteor) {
    if (!meteor->active) return;

    meteor->x -= meteor->speed;
    meteor->y += meteor->speed / 2;

    if (meteor->x < -meteor->length || meteor->y >= 16) {
        meteor->active = false;
    }
}

void ScreenSaver::drawMeteor(Meteor* meteor) {
    if (!meteor->active) return;

    for (int i = 0; i < meteor->length; i++) {
        int x = meteor->x - i;
        int y = meteor->y - (i / 2);
        
        // 只在顶部1/4区域绘制（0-16像素）
        if (x >= 0 && x < 128 && y >= 0 && y < 16) {
            display.drawPixel(x, y, SSD1306_WHITE);
        }
    }
}

void ScreenSaver::spawnMeteor() {
    for (int i = 0; i < METEOR_COUNT; i++) {
        if (!meteors[i].active) {
            initMeteor(&meteors[i]);
            break;
        }
    }
}

void ScreenSaver::initRaindrop(int row, int col) {
    (void)row;  // 避免未使用警告
    int startCol = col;
    
    for (int i = 0; i < RAINDROP_COUNT; i++) {
        if (!raindrops[i].active) {
            raindrops[i].x = startCol;
            raindrops[i].y = 16 + random(8);  // 从第16行开始（流星区域下方）
            raindrops[i].speed = 2 + random(2);
            raindrops[i].active = true;
            break;
        }
    }
}

void ScreenSaver::updateRaindrops() {
    // 更新雨滴位置
    for (int i = 0; i < RAINDROP_COUNT; i++) {
        if (raindrops[i].active) {
            raindrops[i].y += raindrops[i].speed;
            
            if (raindrops[i].y >= 64) {
                raindrops[i].active = false;
            }
        }
    }

    // 随机生成新雨滴
    for (int row = 0; row < RAINDROP_ROWS; row++) {
        if (random(100) < 15) {
            int col = random(128);
            bool exists = false;
            
            for (int i = 0; i < RAINDROP_COUNT; i++) {
                if (raindrops[i].active && abs(raindrops[i].x - col) < 5) {
                    exists = true;
                    break;
                }
            }
            
            if (!exists) {
                initRaindrop(row, col);
            }
        }
    }
}

void ScreenSaver::drawRaindrops() {
    for (int i = 0; i < RAINDROP_COUNT; i++) {
        if (raindrops[i].active) {
            int y = raindrops[i].y;
            int x = raindrops[i].x;
            
            // 绘制雨滴（3个像素长）- 只在流星区域下方绘制（16-64像素）
            for (int j = 0; j < 3; j++) {
                int dropY = y - j * 2;
                if (dropY >= 16 && dropY < 64) {
                    display.drawPixel(x, dropY, SSD1306_WHITE);
                }
            }
        }
    }
}

void ScreenSaver::update() {
    if (!enabled) return;

    unsigned long now = millis();
    unsigned long idleTime = now - lastActivityTime;

    // 检查是否应该激活屏保
    if (idleTime >= SCREENSAVER_TIMEOUT && !isActive) {
        activate();
    }

    if (!isActive) {
        return;
    }

    // 如果有活动，取消屏保
    if (idleTime < SCREENSAVER_TIMEOUT) {
        deactivate();
        return;
    }

    // 每50ms更新一次动画
    if (now - lastUpdateTime >= SCREENSAVER_INTERVAL) {
        // 使用全局display对象（点号操作符）
        display.clearDisplay();

        // 随机生成新流星
        if (now - lastMeteorSpawn >= 500 + random(1000)) {
            spawnMeteor();
            lastMeteorSpawn = now;
        }

        // 更新和绘制流星
        for (int i = 0; i < METEOR_COUNT; i++) {
            updateMeteor(&meteors[i]);
            drawMeteor(&meteors[i]);
        }

        // 更新和绘制雨滴
        updateRaindrops();
        drawRaindrops();

        // 刷新屏幕
        display.display();
        lastUpdateTime = now;
    }
}

void ScreenSaver::activate() {
    isActive = true;
    display.clearDisplay();
    display.display();
    lastUpdateTime = millis();
    lastMeteorSpawn = millis();
}

void ScreenSaver::deactivate() {
    isActive = false;
    display.clearDisplay();
    display.display();
}

void ScreenSaver::resetActivity() {
    lastActivityTime = millis();
}

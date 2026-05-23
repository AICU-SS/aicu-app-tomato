#include "ScreenSaver.h"

ScreenSaver* screenSaver = nullptr;

ScreenSaver::ScreenSaver(SSD1306* display) {
    this->display = display;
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
    for (int i = 0; i < SSD1306_WIDTH; i++) {
        raindrops[i].active = false;
    }
    for (int i = 0; i < RAINDROP_ROWS; i++) {
        raindropRowCounts[i] = 0;
    }
}

void ScreenSaver::initMeteor(Meteor* meteor) {
    meteor->x = random(SSD1306_WIDTH, SSD1306_WIDTH + 20);
    meteor->y = random(0, 16);
    meteor->speed = METEOR_SPEED_MIN + random(METEOR_SPEED_MAX - METEOR_SPEED_MIN + 1);
    meteor->length = METEOR_TRAIL_LENGTH;
    meteor->active = true;
}

void ScreenSaver::updateMeteor(Meteor* meteor) {
    if (!meteor->active) return;

    meteor->x -= meteor->speed;
    meteor->y += meteor->speed / 2;

    if (meteor->x < -meteor->length || meteor->y >= SSD1306_HEIGHT) {
        meteor->active = false;
    }
}

void ScreenSaver::drawMeteor(Meteor* meteor) {
    if (!meteor->active) return;

    for (int i = 0; i < meteor->length; i++) {
        int x = meteor->x - i;
        int y = meteor->y - (i / 2);
        
        if (x >= 0 && x < SSD1306_WIDTH && y >= 0 && y < SSD1306_HEIGHT) {
            uint8_t brightness = (i == 0) ? 1 : 
                               (i < 3) ? 1 : 
                               (i < 5) ? 1 : 
                               1;
            display->setPixel(x, y, brightness);
            if (i < meteor->length - 1) {
                display->setPixel(x, y + 1, brightness);
            }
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
    int startCol = col;
    int startRow = row * 12 + 16;
    
    for (int i = 0; i < SSD1306_WIDTH; i++) {
        if (!raindrops[i].active) {
            raindrops[i].x = startCol;
            raindrops[i].y = startRow - random(0, 64);
            raindrops[i].speed = 2 + random(2);
            raindrops[i].active = true;
            break;
        }
    }
}

void ScreenSaver::updateRaindrops() {
    for (int i = 0; i < SSD1306_WIDTH; i++) {
        if (raindrops[i].active) {
            raindrops[i].y += raindrops[i].speed;
            
            if (raindrops[i].y >= SSD1306_HEIGHT) {
                raindrops[i].active = false;
            }
        }
    }

    for (int row = 0; row < RAINDROP_ROWS; row++) {
        if (random(100) < 15) {
            int col = random(SSD1306_WIDTH);
            bool exists = false;
            
            for (int i = 0; i < SSD1306_WIDTH; i++) {
                if (raindrops[i].active && raindrops[i].x == col) {
                    exists = true;
                    break;
                }
            }
            
            if (!exists) {
                int idx = -1;
                for (int i = 0; i < SSD1306_WIDTH; i++) {
                    if (!raindrops[i].active) {
                        idx = i;
                        break;
                    }
                }
                
                if (idx >= 0) {
                    raindrops[idx].x = col;
                    raindrops[idx].y = row * 12 + 8;
                    raindrops[idx].speed = 2 + random(2);
                    raindrops[idx].active = true;
                }
            }
        }
    }
}

void ScreenSaver::drawRaindrops() {
    for (int i = 0; i < SSD1306_WIDTH; i++) {
        if (raindrops[i].active) {
            int y = raindrops[i].y;
            int x = raindrops[i].x;
            
            for (int j = 0; j < 3; j++) {
                int dropY = y - j * 2;
                if (dropY >= 0 && dropY < SSD1306_HEIGHT) {
                    display->setPixel(x, dropY, true);
                }
            }
        }
    }
}

void ScreenSaver::update() {
    if (!enabled) return;

    unsigned long now = millis();
    unsigned long idleTime = now - lastActivityTime;

    if (idleTime >= SCREENSAVER_TIMEOUT && !isActive) {
        activate();
    }

    if (!isActive) {
        return;
    }

    if (idleTime < SCREENSAVER_TIMEOUT) {
        deactivate();
        return;
    }

    if (now - lastUpdateTime >= 50) {
        display->clear();

        if (now - lastMeteorSpawn >= 500 + random(1000)) {
            spawnMeteor();
            lastMeteorSpawn = now;
        }

        for (int i = 0; i < METEOR_COUNT; i++) {
            updateMeteor(&meteors[i]);
            drawMeteor(&meteors[i]);
        }

        updateRaindrops();
        drawRaindrops();

        display->display();
        lastUpdateTime = now;
    }
}

void ScreenSaver::activate() {
    isActive = true;
    display->clear();
    display->display();
    lastUpdateTime = millis();
    lastMeteorSpawn = millis();
}

void ScreenSaver::deactivate() {
    isActive = false;
    display->clear();
    display->display();
}

void ScreenSaver::resetActivity() {
    lastActivityTime = millis();
}

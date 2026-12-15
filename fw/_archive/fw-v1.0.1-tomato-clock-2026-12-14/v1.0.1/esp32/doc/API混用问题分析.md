# API混用问题错误分析

## 问题描述

代码中出现了三种不同的OLED API混用：

| 位置 | 使用的API | 问题 |
|------|----------|------|
| ScreenSaver.h | `mySSD1306` | 自定义类名 ❌ |
| ScreenSaver.cpp | `SSD1306*` + `setPixel()` | 错误的类型和函数 ❌ |
| DisplayManager.cpp | `SCREEN_WIDTH` / `SCREEN_HEIGHT` | 变量未定义 ❌ |
| 参考文件 | `Adafruit_SSD1306` + `drawPixel()` | 正确 ✅ |

## 根本原因

### 1. 三种不同的设计模式混用

**我错误地尝试在类中保存display引用**：
```cpp
// 错误的做法
class ScreenSaver {
private:
    Adafruit_SSD1306* display;  // ❌ 指针成员
public:
    ScreenSaver(Adafruit_SSD1306* display);  // ❌ 参数传递
};
```

**参考文件使用的是全局对象**：
```cpp
// 参考文件的正确做法
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, ...);  // 全局对象

// 直接使用，不需要类保存引用
display.clearDisplay();
display.drawPixel(x, y, SSD1306_WHITE);
```

### 2. 不同库的API差异

| 错误写法 | 正确写法 | 说明 |
|---------|---------|------|
| `SSD1306` | `Adafruit_SSD1306` | 类型名 |
| `setPixel()` | `drawPixel()` | 函数名 |
| `clear()` | `clearDisplay()` | 函数名 |
| `WHITE` | `SSD1306_WHITE` | 颜色常量 |

### 3. 缺少头文件包含

`ScreenSaver.cpp`使用了`SCREEN_WIDTH`和`SCREEN_HEIGHT`，但这些常量在`config.h`中定义，而`ScreenSaver.cpp`没有包含`config.h`。

## 修复方案

### 方案：全局对象模式（参考文件方式）

**1. mySSD1306.h - 定义全局对象声明**
```cpp
#pragma once
#include <Adafruit_SSD1306.h>
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
extern Adafruit_SSD1306 display;  // 全局对象声明
```

**2. mySSD1306.cpp - 定义全局对象**
```cpp
#include "mySSD1306.h"
#include "config.h"
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, ...);
```

**3. ScreenSaver.h - 不保存display引用**
```cpp
class ScreenSaver {
    // 注意：不保存display引用！
    // 直接访问全局display对象
public:
    ScreenSaver();  // 不需要display参数
    void update();
};
```

**4. ScreenSaver.cpp - 直接使用全局display**
```cpp
#include "ScreenSaver.h"
#include "config.h"
#include "mySSD1306.h"  // 包含全局display声明

ScreenSaver::ScreenSaver() {
    // 不需要保存display
}

void ScreenSaver::update() {
    // 直接使用全局display对象（点号操作符）
    display.clearDisplay();
    display.drawPixel(x, y, SSD1306_WHITE);
    display.display();
}
```

## 为什么会出现这个问题

### 1. 设计模式选择错误

我错误地认为"面向对象设计"意味着"把所有东西都封装进类里"。

实际上，参考文件的设计是：
- **全局对象**：display是全局的
- **类只管理业务逻辑**：ScreenSaver只管理动画逻辑，不持有display

### 2. 没有严格对照参考文件

参考文件的实现非常清晰：
```cpp
// display是全局的
Adafruit_SSD1306 display(...);

// ScreenSaver只是一个函数集合，不是类
void drawScreenSaver() {
    display.clearDisplay();  // 直接使用全局对象
    display.display();
}
```

### 3. C++语法混淆

- 混淆了指针声明 `*` 和指针使用 `->`
- 错误地认为：声明 `Adafruit_SSD1306* display` → 使用 `display->`

## 正确的API总结

### Adafruit_SSD1306 类

```cpp
// 构造
Adafruit_SSD1306 display(WIDTH, HEIGHT, MOSI, CLK, DC, RST, CS);

// 初始化
display.begin(SSD1306_SWITCHCAPVCC);

// 显示操作
display.clearDisplay();  // 清除缓冲区
display.display();       // 刷新屏幕

// 绘图函数
display.drawPixel(x, y, SSD1306_WHITE);    // 绘制像素
display.drawLine(x1, y1, x2, y2, color);  // 绘制线
display.drawRect(x, y, w, h, color);      // 绘制矩形
display.fillRect(x, y, w, h, color);      // 填充矩形

// 文本显示
display.setTextSize(size);
display.setTextColor(SSD1306_WHITE);
display.setCursor(x, y);
display.print("text");

// 颜色常量
SSD1306_WHITE    // 白色
SSD1306_BLACK    // 黑色
```

## 教训

1. **必须严格遵循参考文件的设计模式**
   - 参考文件用全局对象，就用全局对象
   - 不要"改进"参考文件的设计

2. **不要混合不同的设计模式**
   - 要么用全局对象，要么用类成员变量
   - 选定一种模式就要坚持到底

3. **确保所有头文件都正确包含**
   - 如果使用某个宏或常量，检查是否包含了对应的头文件

4. **验证API函数名**
   - 参考文件中的函数名是最可靠的
   - 不要凭记忆或猜测

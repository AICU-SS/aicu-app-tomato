# DisplayManager 使用指南

## 功能概览

DisplayManager 提供了完整的 OLED SSD1306 显示管理功能，支持多种文本渲染模式和复用函数。

## 主要功能

### 1. 显示模式
```cpp
namespace DisplayManager {
    enum DisplayMode {
        MODE_NORMAL,      // 正常显示（倒计时+传感器）
        MODE_TEMPERATURE, // 仅显示温度
        MODE_OFF          // 关闭屏幕
    };
}
```

### 2. 可复用的辅助函数

#### `drawTitleBar(title)`
绘制标题栏，包含黑色背景矩形和居中文本。
- **参数**: `title` - 标题文本
- **示例**: `drawTitleBar("  FOCUS MODE  ");`

#### `drawTime(remainingTime, y)`
绘制普通大小时间。
- **参数**: 
  - `remainingTime` - 剩余时间（毫秒）
  - `y` - Y坐标
- **示例**: `drawTime(1500000, 16);` // 显示 25:00

#### `drawTimeLarge(remainingTime, y)`
绘制大号时间（8x16像素字体）。
- **参数**: 
  - `remainingTime` - 剩余时间（毫秒）
  - `y` - Y坐标
- **示例**: `drawTimeLarge(1500000, 14);` // 显示大号 25:00

#### `drawSensorData(y)`
绘制传感器数据（温度和湿度）。
- **参数**: `y` - Y坐标
- **示例**: `drawSensorData(45);`

## SSD1306 文本渲染函数

### 基础文本
```cpp
display->drawText(x, y, "Hello");  // 5x8像素字体
```

### 大号文本（数字/冒号）
```cpp
display->drawTextLarge(x, y, "25:00");  // 8x16像素字体
```

### 缩放文本（1-8倍）
```cpp
display->drawTextScaled(x, y, "BIG", 3);  // 3倍大小
```

## 使用示例

### 专注界面
```cpp
void drawFocusScreen(unsigned long remainingTime) {
    clear();
    drawTitleBar("  FOCUS MODE  ");
    drawTimeLarge(remainingTime, 14);  // 使用大字体
    drawSensorData(42);
    display();
}
```

### 屏保模式
```cpp
// 空闲30秒后自动进入屏保，显示流星雨动画
if (idleTime >= SCREENSAVER_TIMEOUT) {
    drawMeteorRainAnimation();
}
```

## 按键操作

在专注/休息模式下，短按按键循环切换：
1. **MODE_NORMAL** → 正常显示倒计时
2. **MODE_TEMPERATURE** → 仅显示温度
3. **MODE_OFF** → 关闭屏幕

## 性能优化

- 提取了3个复用函数，减少约50行代码
- 大字体使用专用8x16字模，无需运行时缩放
- 屏保动画使用静态变量避免频繁内存分配

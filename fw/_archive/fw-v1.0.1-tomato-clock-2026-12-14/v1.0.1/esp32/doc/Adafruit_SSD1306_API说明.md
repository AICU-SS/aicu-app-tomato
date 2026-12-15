# Adafruit_SSD1306 库 API 修改说明

## 修改原因

### 1. 之前代码使用的API是ESP8266/旧版本Adafruit库

**旧API问题**：
- `SSD1306` 类型名不存在
- `display->setPixel()` 方法不存在
- `display->clear()` 方法不存在
- 颜色常量 `WHITE` 未定义

**原因**：之前可能使用的是针对ESP8266优化的简化版本或自定义封装类，不是标准的Adafruit_SSD1306库。

### 2. 正确的 Adafruit_SSD1306 API

#### 构造函数
```cpp
// 软件SPI模式
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, 
                         MOSI_PIN, CLK_PIN, DC_PIN, RST_PIN, CS_PIN);

// I2C模式
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, RST_PIN);
```

#### 初始化
```cpp
display.begin(SSD1306_SWITCHCAPVCC);  // 使用内部升压
display.begin(SSD1306_EXTERNALVCC);    // 使用外部电源
```

#### 显示操作
```cpp
display.clearDisplay();    // 清除显示缓冲区（不是clear()）
display.display();         // 将缓冲区内容发送到屏幕显示
```

#### 绘图函数
```cpp
display.drawPixel(x, y, color);      // 绘制像素（不是setPixel()）
display.drawLine(x1, y1, x2, y2, color);
display.drawRect(x, y, w, h, color);
display.fillRect(x, y, w, h, color);
display.drawCircle(x, y, r, color);
display.fillCircle(x, y, r, color);
```

#### 文本显示
```cpp
display.setTextSize(size);           // 设置字体大小（1-8）
display.setTextColor(color);         // 设置字体颜色
display.setCursor(x, y);             // 设置光标位置
display.print("text");               // 打印文本
display.println("text");             // 打印并换行
display.setRotation(rotation);       // 设置显示方向（0-3）
```

#### 颜色常量
```cpp
SSD1306_WHITE    // 白色
SSD1306_BLACK    // 黑色
SSD1306_INVERSE  // 反色
```

### 3. 常见错误对照表

| 错误写法 | 正确写法 | 说明 |
|---------|---------|------|
| `SSD1306` | `Adafruit_SSD1306` | 类型名 |
| `display->setPixel()` | `display->drawPixel()` | 函数名 |
| `display->clear()` | `display->clearDisplay()` | 函数名 |
| `WHITE` | `SSD1306_WHITE` | 颜色常量 |
| `Adafruit_SSD1306& display` | `Adafruit_SSD1306* display` | 建议使用指针 |

### 4. 软件SPI模式接线（ESP32-C6）

| SSD1306引脚 | ESP32-C6引脚 | 说明 |
|-------------|--------------|------|
| VCC | 3.3V | 电源 |
| GND | GND | 地 |
| CLK (SCK) | GPIO2 | 时钟 |
| MOSI (SDA) | GPIO3 | 数据 |
| DC | GPIO4 | 数据/命令 |
| RST | GPIO5 | 复位 |
| CS | 不连接 | 片选（设为-1） |

### 5. 需要的库

在Arduino IDE中安装以下库：
1. **Adafruit SSD1306** - OLED显示库
2. **Adafruit GFX Library** - 图形库（依赖）

安装方法：Arduino IDE → 工具 → 管理库 → 搜索"Adafruit SSD1306" → 安装

### 6. 完整示例

```cpp
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_MOSI   3
#define OLED_CLK    2
#define OLED_DC     4
#define OLED_RST    5
#define OLED_CS     -1

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, 
                          OLED_MOSI, OLED_CLK, OLED_DC, OLED_RST, OLED_CS);

void setup() {
    Serial.begin(115200);
    
    if (!display.begin(SSD1306_SWITCHCAPVCC)) {
        Serial.println("SSD1306 allocation failed");
        for(;;);
    }
    
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("Hello World!");
    display.display();
}

void loop() {
    // 空
}
```

### 7. 参考资料

- [Adafruit SSD1306 Library Documentation](https://adafruit.github.io/Adafruit_SSD1306/)
- [Adafruit GFX Library](https://github.com/adafruit/Adafruit-GFX-Library)
- [ESP32 SSD1306 Guide](https://randomnerdtutorials.com/esp32-ssd1306-oled-display-arduino/)

## 总结

之前代码的问题主要是：
1. **类型名称错误**：使用 `SSD1306` 而不是 `Adafruit_SSD1306`
2. **函数名称错误**：使用 `setPixel`、`clear` 而不是 `drawPixel`、`clearDisplay`
3. **颜色常量错误**：使用 `WHITE` 而不是 `SSD1306_WHITE`
4. **指针/引用混用**：头文件声明引用，cpp文件使用指针赋值

这些错误是因为之前代码可能是针对ESP8266的简化版本或使用了自定义封装类。

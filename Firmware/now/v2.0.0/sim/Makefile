# C 模拟器 Makefile — 零 ESP32 工具链依赖
# 任何有 g++ / clang++ 的机器（Linux/macOS/Windows MinGW）都能编译

CXX      ?= g++
CXXFLAGS ?= -std=c++14 -O2 -Wall -Wextra -Wno-unused-parameter -Wno-unused-variable
# shared/ 已改成 #include <aicu_bus_protocol.h>，用 -I 指向 specs 目录
SPECS_DIR := ../../../../../aicu-ss/specs
# stub SHA256（模拟器无 mbedtls 时用）
CXXFLAGS += -DUSE_STUB_SHA256
INCLUDES  = -I ../shared -I $(SPECS_DIR) -I .
LDFLAGS   =
# SHA256：EventSeal 依赖 mbedtls 或系统内置
# ESP32 自带 mbedtls，模拟器可以用系统的或自己实现
# 这里先假设系统有 mbedtls（或后续换成自带 SHA256 实现）

# ==========================================
# shared/ 层（公版代码，C 和 ESP32 共用）
# ==========================================
SHARED_SRC = \
    ../shared/ConfigManager.cpp \
    ../shared/DeviceClock.cpp \
    ../shared/EventSeal.cpp \
    ../shared/RCIntegrator.cpp \
    ../shared/HttpEventsApi.cpp

# ==========================================
# sim/ 层（平台实现：x86 PC）
# ==========================================
SIM_SRC = \
    MockStorage.cpp \
    MockConfigStorage.cpp \
    MockTimeProvider.cpp \
    MockSensor.cpp \
    main_sim.cpp

OBJ  = $(SHARED_SRC:.cpp=.o) $(SIM_SRC:.cpp=.o)
BIN  = aicu-sim

# ==========================================
# 跨平台 pthread 处理
# ==========================================
UNAME_S := $(shell uname -s 2>/dev/null || echo Windows)
ifeq ($(UNAME_S), Linux)
    LDFLAGS += -lpthread -lmbedcrypto
endif
ifeq ($(UNAME_S), Darwin)
    # macOS: pthread 内置，mbedtls 可用 brew install mbedtls
    CXXFLAGS += -I/usr/local/include
    LDFLAGS += -L/usr/local/lib -lpthread -lmbedcrypto
endif
ifeq ($(UNAME_S), Windows)
    # Windows MinGW: -lpthread 通常包含
    LDFLAGS += -lpthread
endif

# mbedtls 或系统 SHA256
# 如果编译 EventSeal 时找不到 mbedtls/sha256.h，取消下一行注释用自实现：
# CXXFLAGS += -DUSE_SYS_SHA256=1

.PHONY: all sim clean test syntax-check

all: sim

sim: $(BIN)

$(BIN): $(OBJ)
	$(CXX) $(CXXFLAGS) -o $@ $(OBJ) $(LDFLAGS)
	@echo "✅ 编译完成: $(BIN)"
	@echo "   用法: ./$(BIN) --clock 60x --inject 3 --duration 10"

%.o: %.cpp
	$(CXX) $(CXXFLAGS) $(INCLUDES) -c $< -o $@

clean:
	rm -f $(OBJ) $(BIN)

# 快速语法检查（不链接，仅验证 shared/ 层跨平台可编译）
syntax-check:
	@echo "=== shared/ 层语法检查 ==="
	@$(CXX) $(CXXFLAGS) $(INCLUDES) -fsyntax-only $(SHARED_SRC)
	@echo "✅ shared/ 层全部通过 g++ 语法检查"

# 运行内置测试
test: sim
	./$(BIN) --test --duration 10 --clock 60

# 验证 shared/ 层零平台专属 include
# 这是自检纪律（跟 grep 命令对齐）
sanity-check:
	@echo "=== 自检 1: shared/ 零平台专属 include ==="
	@grep -rn "Preferences\.h|#include <Arduino|#include <WebServer|c6/config" ../shared/ && echo "❌ 有违规！" || echo "✅ 全绿"
	@echo "=== 自检 2: shared/ 零 config.h include ==="
	@grep -rn "config\.h" ../shared/ && echo "❌ 有违规！" || echo "✅ 全绿"

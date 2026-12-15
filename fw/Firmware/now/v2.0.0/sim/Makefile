# C 模拟器 Makefile — 零 ESP32 工具链依赖
# 任何有 g++ / clang++ 的机器（Linux/macOS/Windows MinGW）都能编译

CXX      ?= g++
CC       ?= gcc
CXXFLAGS ?= -std=c++14 -O2 -Wall -Wextra -Wno-unused-parameter -Wno-unused-variable
# shared/ 已改成 #include <aicu_bus_protocol.h>，用 -I 指向 specs 目录
# 🐛 sim: 协议头走 vendored 抄本（fw/.vendor/specs/），母版在主仓 specs/，
#    由 aicu-ss/scripts/vendor_impl.ps1 同步 + 校验。CI 里不再依赖主仓路径。
#    SPECS_DIR 用 ?= 便于本地临时指向主仓 specs/ 做联调。
SPECS_DIR ?= ../../../../.vendor/specs
# SHA256 走本仓 vendored 抄本（sim/sha256.c）时置 1；置 0 则退回系统 mbedtls
USE_STUB_SHA256 ?= 1
ifeq ($(USE_STUB_SHA256),1)
    CXXFLAGS += -DUSE_STUB_SHA256
endif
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
    MockSensors.cpp \
    main_sim.cpp

# SHA-256 母版抄本（源自主仓 impl/crypto，由 vendor_impl.ps1 复制；本仓内独立编译）
SIM_C_SRC = sha256.c
SIM_C_OBJ = $(SIM_C_SRC:.c=.o)

OBJ  = $(SHARED_SRC:.cpp=.o) $(SIM_SRC:.cpp=.o) $(SIM_C_OBJ)
BIN  = aicu-sim

# ==========================================
# 跨平台 pthread 处理
# ==========================================
UNAME_S := $(shell uname -s 2>/dev/null || echo Windows)
ifeq ($(UNAME_S), Linux)
    LDFLAGS += -lpthread
    ifneq ($(USE_STUB_SHA256),1)
        LDFLAGS += -lmbedcrypto
    endif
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

# 断言测试程序（补 6 场景缺口：KAT / HttpEventsApi / ConfigManager / DISTURBANCE 链）
TEST_SRC = tests/test_api.cpp
TEST_OBJ = tests/test_api.o
TEST_BIN = test_api

.PHONY: all sim clean test test-api syntax-check

all: sim

sim: $(BIN)

$(BIN): $(OBJ)
	$(CXX) $(CXXFLAGS) -o $@ $(OBJ) $(LDFLAGS)
	@echo "✅ 编译完成: $(BIN)"
	@echo "   用法: ./$(BIN) --clock 60x --inject 3 --duration 10"

%.o: %.cpp
	$(CXX) $(CXXFLAGS) $(INCLUDES) -c $< -o $@

# C 源（vendored sha256.c）用 CC 按 C99 编译，避免 g++ 按 C++ 误解析
%.o: %.c
	$(CC) -std=c99 -O2 -Wall -Wextra $(INCLUDES) -c $< -o $@

# 快速语法检查（不链接，仅验证 shared/ 层跨平台可编译）
syntax-check:
	@echo "=== shared/ 层语法检查 ==="
	@$(CXX) $(CXXFLAGS) $(INCLUDES) -fsyntax-only $(SHARED_SRC)
	@echo "✅ shared/ 层全部通过 g++ 语法检查"

# 运行模拟器 6 场景 + 断言测试
test: sim test-api
	./$(BIN) --test --duration 10 --clock 60

# 断言测试：KAT v1 全 12 向量 + HttpEventsApi handler + ConfigManager 指令 + RC 自然触发
# 公共对象 = 全部 OBJ 去掉 main_sim.o（它有 main，会和 test_api.cpp 的 main 冲突）
LIB_OBJ = $(filter-out main_sim.o,$(OBJ))
$(TEST_BIN): $(LIB_OBJ) $(TEST_OBJ)
	$(CXX) $(CXXFLAGS) -o $@ $(LIB_OBJ) $(TEST_OBJ) $(LDFLAGS)
	@echo "✅ 断言测试编译完成: $(TEST_BIN)"

$(TEST_OBJ): $(TEST_SRC)
	$(CXX) $(CXXFLAGS) $(INCLUDES) -c $< -o $@

test-api: $(TEST_BIN)
	./$(TEST_BIN)

clean:
	rm -f $(OBJ) $(TEST_OBJ) $(BIN) $(TEST_BIN)

# 验证 shared/ 层零平台专属 include
# 🐛 用 grep -E：BRE 里 | 是字面量，旧版永远零匹配（假阴性）
sanity-check:
	@echo "=== 自检 1: shared/ 零平台专属 include ==="
	@grep -rnE "^[[:space:]]*#[[:space:]]*include.*(Preferences\.h|<Arduino|<WebServer|c6/config)" ../shared/ && echo "❌ 有违规！" || echo "✅ 全绿"
	@echo "=== 自检 2: shared/ 零 config.h include ==="
	@grep -rnE "^[[:space:]]*#[[:space:]]*include.*config\.h" ../shared/ && echo "❌ 有违规！" || echo "✅ 全绿"

// MockTimeProvider.cpp — 可调速 ITimeProvider 实现

#include "MockTimeProvider.h"
#include <cstdio>
#include <ctime>

#ifdef _WIN32
#include <windows.h>
#else
#include <sys/time.h>
#include <time.h>
#endif

namespace AICU {

static uint64_t _realNowUs() {
#ifdef _WIN32
    // Windows: QueryPerformanceCounter
    static LARGE_INTEGER freq;
    static bool init = false;
    if (!init) { QueryPerformanceFrequency(&freq); init = true; }
    LARGE_INTEGER now;
    QueryPerformanceCounter(&now);
    return (uint64_t)now.QuadPart * 1000000 / freq.QuadPart;
#else
    // POSIX: clock_gettime(CLOCK_MONOTONIC)
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000ULL + ts.tv_nsec / 1000ULL;
#endif
}

MockTimeProvider::MockTimeProvider()
    : _scale(1.0f), _jitter_ms(0), _degradation_ms(2), _start_us(_realNowUs()) {}

uint32_t MockTimeProvider::nowMicros() {
    uint64_t elapsed = _realNowUs() - _start_us;
    // 应用调速倍率
    uint64_t simulated_us = (uint64_t)(elapsed * _scale);
    // 🐛 sim: 不在时间源里叠加固定 jitter——那会凭空虚增模拟时间，污染 device_ts。
    // 调度抖动改由 fastLoopBody 的真实 _sleepMs(1 + jitter) 注入，
    // 使 DeviceClock::tickMs() 观测到 > 2ms 的真实间隔，isDegraded() 自然触发。
    return (uint32_t)(simulated_us & 0xFFFFFFFF);
}

} // namespace AICU

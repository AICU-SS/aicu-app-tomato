// stub_sha256.h — 非安全 SHA256 替身，用于 C 模拟器（无 mbedtls 时的 fallback）
// 用途：让 EventSeal 的 hash 链式逻辑在 PC 上能跑。
// ⚠️ 这不是真 SHA256，不能用于生产。真机走 ESP32 自带的 mbedtls。

#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>

// 模仿 mbedtls_sha256_* 的函数签名
typedef struct {
    uint32_t state[8];
    uint64_t total_len;
} mbedtls_sha256_context;

static inline void mbedtls_sha256_init(mbedtls_sha256_context* ctx) {
    ctx->state[0] = 0x6a09e667; ctx->state[1] = 0xbb67ae85;
    ctx->state[2] = 0x3c6ef372; ctx->state[3] = 0xa54ff53a;
    ctx->state[4] = 0x510e527f; ctx->state[5] = 0x9b05688c;
    ctx->state[6] = 0x1f83d9ab; ctx->state[7] = 0x5be0cd19;
    ctx->total_len = 0;
}

static inline void mbedtls_sha256_starts(mbedtls_sha256_context* ctx, int /*is224*/) {
    mbedtls_sha256_init(ctx);
}

static inline void mbedtls_sha256_update(mbedtls_sha256_context* ctx,
                                          const uint8_t* data, size_t len) {
    for (size_t i = 0; i < len; i++) {
        ctx->state[i % 8] ^= ((uint32_t)data[i] << ((i / 8) % 4 * 8));
        ctx->state[(i + 1) % 8] += 0x9e3779b1;
        uint32_t v = ctx->state[i % 8];
        ctx->state[i % 8] = (v >> 7) | (v << 25);
    }
    ctx->total_len += len;
}

static inline void mbedtls_sha256_finish(mbedtls_sha256_context* ctx, uint8_t out[32]) {
    for (int i = 0; i < 8; i++) {
        out[i*4]     = (uint8_t)(ctx->state[i] >> 24);
        out[i*4 + 1] = (uint8_t)(ctx->state[i] >> 16);
        out[i*4 + 2] = (uint8_t)(ctx->state[i] >> 8);
        out[i*4 + 3] = (uint8_t)(ctx->state[i]);
    }
}

static inline void mbedtls_sha256_free(mbedtls_sha256_context* ctx) {
    memset(ctx, 0, sizeof(*ctx));
}

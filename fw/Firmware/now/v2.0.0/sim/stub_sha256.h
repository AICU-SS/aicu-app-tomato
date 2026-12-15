// stub_sha256.h — mbedtls 兼容适配层（薄壳，不含算法）
//
// 历史：本文件曾是 tomato-fw 模拟器自带的 SHA-256 真实现（header-only static 函数，
//       mbedtls 风格签名）。2026-12-15 起算法母版统一到主仓 impl/crypto/sha256.c/h，
//       本文件只做 mbedtls_* → sha256_* 的符号映射，不再持有算法与 K 常量。
//
// 依赖：sim/sha256.c、sim/sha256.h（由 aicu-ss/scripts/vendor_impl.ps1 从主仓
//       impl/crypto 复制而来；各自独立编译，不跨仓 include —— CONSTRAINTS §一.1）
// 一致性：sha256 算法由 specs/kat/sha256-v1.txt 12 条向量守护（含分块边界组），
//       本仓 tests/test_api.cpp 逐条比对。
// 文件名与 include 路径保持不变，仅为兼容既有 #include "stub_sha256.h"；
// 真机走 ESP32 自带 mbedtls，不编译本文件。
#pragma once

#include "sha256.h"
#include <stdint.h>
#include <stddef.h>
#include <string.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef sha256_ctx_t mbedtls_sha256_context;

static inline void mbedtls_sha256_init(mbedtls_sha256_context *ctx) {
    sha256_init(ctx);
}

/* mbedtls 的 starts 语义 = 复位并选择 224/256；本适配只支持 256 */
static inline void mbedtls_sha256_starts(mbedtls_sha256_context *ctx, int is224) {
    (void)is224;
    sha256_init(ctx);
}

static inline void mbedtls_sha256_update(mbedtls_sha256_context *ctx,
                                         const uint8_t *data, size_t len) {
    sha256_update(ctx, data, len);
}

static inline void mbedtls_sha256_finish(mbedtls_sha256_context *ctx, uint8_t out[32]) {
    sha256_final(ctx, out);
}

static inline void mbedtls_sha256_free(mbedtls_sha256_context *ctx) {
    memset(ctx, 0, sizeof(*ctx));
}

#ifdef __cplusplus
}
#endif

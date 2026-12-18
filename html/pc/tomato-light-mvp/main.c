/*
 * 番茄灯 MVP · 本地 PC 版（iOS 风毛玻璃 / 贴边收灯条）
 *
 * 显示效果复刻 fw/Firmware/archive/v0.0.0-mvp/TheTomotaLightTimer 内嵌 Web 版：
 *   IDLE      : 半透明玻璃面板 —— 番茄 / 标题 / 特性 / 开始按钮
 *   FOCUS     : 界面全隐，只剩 0.3Hz 呼吸径向光晕 + 计时
 *   BREAK     : 整窗柔和黄底 + 计时
 *   COMPLETED : 回面板并提示完成
 *
 * 窗体：无边框、自由缩放（最小 200x160）、iOS 式毛玻璃、
 *       拖到屏幕边缘松手自动收成灯条（计时继续），点灯条恢复；
 *       右上三个角标（响 / － / ×）待机与专注模式都可用。
 *
 * 纯 Win32 + GDI + PlaySound，无第三方依赖，单文件 exe。
 * Licensed under the Apache License, Version 2.0
 * Copyright (c) 2026 悦和美物（YinHarmonoy，chider）
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <windowsx.h>
#include <mmsystem.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#ifndef min
#define min(a, b) (((a) < (b)) ? (a) : (b))
#endif
#ifndef max
#define max(a, b) (((a) > (b)) ? (a) : (b))
#endif

#define PI 3.14159265358979323846

#define ST_IDLE      0
#define ST_FOCUS     1
#define ST_BREAK     2
#define ST_COMPLETED 3

#ifndef FOCUS_MS
#define FOCUS_MS (25ULL * 60ULL * 1000ULL)
#endif
#ifndef BREAK_MS
#define BREAK_MS (5ULL  * 60ULL * 1000ULL)
#endif

/* ---------- 全局 ---------- */

static HWND      g_hwnd;
static int       g_state = ST_IDLE;
static ULONGLONG g_t0 = 0;
static int       g_locked = 0;
static int       g_muted = 0;
static double    g_scale = 1.0;

static RECT g_rcStart, g_rcMin, g_rcClose, g_rcMute;
static int  g_hoverStart, g_hoverMin, g_hoverClose, g_hoverMute, g_hoverBar;

/* 附着目标：屏幕边 / 某个窗口的标题栏 / 任务栏 */
#define ATT_SCREEN  0
#define ATT_WINDOW  1
#define ATT_TASKBAR 2

static int    g_att = ATT_SCREEN;
static HWND   g_attWnd = NULL;
static int    g_barVert = 0;        /* 附着条是竖的 */
static int    g_mini = 0;           /* 迷你灯：只剩呼吸点 + 剩余分钟 */
static double g_fade = 1.0;         /* 整体不透明度（附着窗口不在前台时压暗） */
static double g_fadeTgt = 1.0;
static int    g_needZ = 0;          /* 需要重新插到附着窗口之上 */
static HWND   g_lastFg = NULL;

/* 拖动 / 收灯条 */
static int   g_dragging = 0, g_dragMoved = 0;
static int   g_resizeDir = 0;      /* 0 不动；1 L 2 R 3 T 4 B 5 TL 6 TR 7 BL 8 BR */
static POINT g_dragStart;
static RECT  g_dragOrig;
static int   g_collapsed = 0;      /* 0 正常；1 上 2 下 3 左 4 右 */
static RECT  g_normalRect;

static int g_needRender = 1;

static void follow_attach(void);

/* 帧缓冲 */
static HDC     g_dc = NULL;
static HBITMAP g_bmp = NULL;
static BYTE   *g_pix = NULL;
static int     g_W = 0, g_H = 0, g_stride = 0;

/* 字体 */
static HFONT g_fTitle, g_fSub, g_fFeat, g_fBtn, g_fTimer, g_fTiny, g_fIcon, g_fSmall;
static int   g_fTimerPx = 0, g_fTitlePx = 0, g_fSmallPx = 0;
static int   g_fontGen = 1;

typedef struct {
    wchar_t text[96];
    int     gen;
    int     w, h;
    HBITMAP bmp;
    BYTE   *bits;
    INT_PTR used;
} Mask;
#define MASK_MAX 24
static Mask g_masks[MASK_MAX];
static int  g_maskGen = 0;

static BYTE *g_wavCoin = NULL, *g_wavMario = NULL;

static int S(int v) { return (int)(v * g_scale + 0.5); }

static double clamp01(double v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

/* ---------- 帧缓冲 ---------- */

static void fb_create(HDC ref, int W, int H)
{
    if (g_dc) { DeleteDC(g_dc); g_dc = NULL; }
    if (g_bmp) { DeleteObject(g_bmp); g_bmp = NULL; g_pix = NULL; }

    BITMAPINFO bmi;
    ZeroMemory(&bmi, sizeof(bmi));
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = W;
    bmi.bmiHeader.biHeight = -H;
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void *bits = NULL;
    g_bmp = CreateDIBSection(ref, &bmi, DIB_RGB_COLORS, &bits, NULL, 0);
    if (!g_bmp) return;
    g_pix = (BYTE *)bits;
    g_dc = CreateCompatibleDC(ref);
    SelectObject(g_dc, g_bmp);
    g_W = W; g_H = H; g_stride = W * 4;
}

static inline void fb_clear(void)
{
    if (g_pix) memset(g_pix, 0, (size_t)g_stride * g_H);
}

static inline void fb_blend(int x, int y, int r, int g, int b, double a)
{
    if (a <= 0) return;
    if (x < 0 || y < 0 || x >= g_W || y >= g_H) return;
    if (a > 1) a = 1;
    BYTE *p = g_pix + (size_t)y * g_stride + (size_t)x * 4;
    double da = p[3] / 255.0;
    double ia = da * (1.0 - a);
    int R = (int)(r * a + p[2] * ia);
    int G = (int)(g * a + p[1] * ia);
    int B = (int)(b * a + p[0] * ia);
    int A = (int)((a + da * (1.0 - a)) * 255.0);
    p[2] = (BYTE)(R > 255 ? 255 : R);
    p[1] = (BYTE)(G > 255 ? 255 : G);
    p[0] = (BYTE)(B > 255 ? 255 : B);
    p[3] = (BYTE)(A > 255 ? 255 : A);
}

static inline void fb_blendf(int x, int y, double r, double g, double b, double a)
{
    if (a <= 0) return;
    if (x < 0 || y < 0 || x >= g_W || y >= g_H) return;
    if (a > 1) a = 1;
    BYTE *p = g_pix + (size_t)y * g_stride + (size_t)x * 4;
    double da = p[3] / 255.0;
    double ia = da * (1.0 - a);
    int R = (int)(r * a + p[2] * ia + 0.5);
    int G = (int)(g * a + p[1] * ia + 0.5);
    int B = (int)(b * a + p[0] * ia + 0.5);
    int A = (int)((a + da * (1.0 - a)) * 255.0 + 0.5);
    p[2] = (BYTE)(R > 255 ? 255 : R);
    p[1] = (BYTE)(G > 255 ? 255 : G);
    p[0] = (BYTE)(B > 255 ? 255 : B);
    p[3] = (BYTE)(A > 255 ? 255 : A);
}

/* 8bit 输出下的缓变渐变会有台阶，加极小抖动打散 */
static inline double dither(int x, int y)
{
    unsigned h = (unsigned)(x * 374761393 + y * 668265263);
    h = (h ^ (h >> 13)) * 1274126177u;
    return ((double)((h >> 8) & 255) / 255.0) - 0.5;
}

static double rr_sdf(double px, double py, double x0, double y0, double x1, double y1, double rad)
{
    double cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5;
    double hx = (x1 - x0) * 0.5 - rad, hy = (y1 - y0) * 0.5 - rad;
    if (hx < 0) hx = 0;
    if (hy < 0) hy = 0;
    double dx = fabs(px - cx) - hx, dy = fabs(py - cy) - hy;
    double ox = dx > 0 ? dx : 0, oy = dy > 0 ? dy : 0;
    double outside = sqrt(ox * ox + oy * oy);
    double inside = fmin(fmax(dx, dy), 0.0);
    return outside + inside - rad;
}

static void fb_round(double x0, double y0, double x1, double y1, double rad,
                     int r, int g, int b, double a)
{
    int ix0 = (int)floor(x0) - 1, ix1 = (int)ceil(x1) + 1;
    int iy0 = (int)floor(y0) - 1, iy1 = (int)ceil(y1) + 1;
    for (int y = iy0; y <= iy1; y++) {
        for (int x = ix0; x <= ix1; x++) {
            double d = rr_sdf(x + 0.5, y + 0.5, x0, y0, x1, y1, rad);
            double cov = 0.5 - d;
            if (cov <= 0) continue;
            fb_blend(x, y, r, g, b, a * (cov > 1 ? 1 : cov));
        }
    }
}

static void fb_circle(double cx, double cy, double rad, int r, int g, int b, double a)
{
    int ix0 = (int)(cx - rad) - 1, ix1 = (int)(cx + rad) + 1;
    int iy0 = (int)(cy - rad) - 1, iy1 = (int)(cy + rad) + 1;
    for (int y = iy0; y <= iy1; y++) {
        for (int x = ix0; x <= ix1; x++) {
            double dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            double d = sqrt(dx * dx + dy * dy) - rad;
            double cov = 0.5 - d;
            if (cov <= 0) continue;
            fb_blend(x, y, r, g, b, a * (cov > 1 ? 1 : cov));
        }
    }
}

/* 玻璃底：圆角 + 顶部高光 + 亮边 */
static void draw_glass(double x0, double y0, double x1, double y1, double rad, double alpha)
{
    for (int y = (int)y0 - 1; y <= (int)y1 + 1; y++) {
        for (int x = (int)x0 - 1; x <= (int)x1 + 1; x++) {
            double d = rr_sdf(x + 0.5, y + 0.5, x0, y0, x1, y1, rad);
            double cov = 0.5 - d;
            if (cov <= 0) continue;
            if (cov > 1) cov = 1;
            double t = clamp01((y - y0) / max(1.0, (y1 - y0)));
            double r = 30 - 18 * t;
            double g = 33 - 20 * t;
            double b = 41 - 25 * t;
            double dz = dither(x, y);
            fb_blendf(x, y, r + dz * 3.0, g + dz * 3.0, b + dz * 3.0,
                      alpha * cov + dz * 0.024);
            double edge = fabs(d);
            if (edge < 1.1) {
                double k = 1.0 - edge / 1.1;
                double top = 1.0 - clamp01((y - y0) / max(1.0, (y1 - y0) * 0.5));
                fb_blend(x, y, 255, 255, 255, (0.10 + 0.14 * top) * k * cov);
            }
        }
    }
}

/* ---------- 文本遮罩 ---------- */

static HFONT font_get(HFONT *slot, int *lastPx, int px, int weight, const wchar_t *face)
{
    if (*slot && *lastPx == px) return *slot;
    if (*slot) DeleteObject(*slot);
    LOGFONTW lf;
    ZeroMemory(&lf, sizeof(lf));
    lf.lfHeight = -px;
    lf.lfWeight = weight;
    lf.lfCharSet = DEFAULT_CHARSET;
    lf.lfQuality = ANTIALIASED_QUALITY;
    wcsncpy(lf.lfFaceName, face, LF_FACESIZE - 1);
    *slot = CreateFontIndirectW(&lf);
    *lastPx = px;
    g_fontGen++;
    return *slot;
}

static void mask_free(Mask *m)
{
    if (m->bmp) DeleteObject(m->bmp);
    ZeroMemory(m, sizeof(*m));
}

static void masks_clear(void)
{
    for (int i = 0; i < MASK_MAX; i++) mask_free(&g_masks[i]);
}

static Mask *mask_get(const wchar_t *text, HFONT font)
{
    if (!font) return NULL;
    if (g_maskGen != g_fontGen) { masks_clear(); g_maskGen = g_fontGen; }

    for (int i = 0; i < MASK_MAX; i++) {
        Mask *m = &g_masks[i];
        if (m->bmp && m->bits && m->gen == g_fontGen && m->used == (INT_PTR)font &&
            wcscmp(m->text, text) == 0)
            return m;
    }
    int slot = -1;
    for (int i = 0; i < MASK_MAX; i++) {
        if (!g_masks[i].bmp) { slot = i; break; }
    }
    if (slot < 0) {
        /* 淘汰最旧的一条：先释放、整体前移、把尾部槽位彻底清零，
           否则尾部残留的副本会让同一个 HBITMAP 被重复释放，留下悬空指针 */
        mask_free(&g_masks[0]);
        memmove(&g_masks[0], &g_masks[1], sizeof(Mask) * (MASK_MAX - 1));
        ZeroMemory(&g_masks[MASK_MAX - 1], sizeof(Mask));
        slot = MASK_MAX - 1;
    }
    Mask *m = &g_masks[slot];
    mask_free(m);

    HDC dc = CreateCompatibleDC(NULL);
    HGDIOBJ of = SelectObject(dc, font);
    SIZE sz;
    GetTextExtentPoint32W(dc, text, (int)wcslen(text), &sz);
    int w = sz.cx + 4, h = sz.cy + 4;
    if (w < 1) w = 1;
    if (h < 1) h = 1;

    BITMAPINFO bmi;
    ZeroMemory(&bmi, sizeof(bmi));
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h;
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;
    void *bits = NULL;
    HBITMAP bmp = CreateDIBSection(dc, &bmi, DIB_RGB_COLORS, &bits, NULL, 0);
    if (!bmp || !bits) {
        if (bmp) DeleteObject(bmp);
        SelectObject(dc, of);
        DeleteDC(dc);
        return NULL;
    }
    HGDIOBJ ob = SelectObject(dc, bmp);
    RECT full = { 0, 0, w, h };
    HBRUSH blk = CreateSolidBrush(RGB(0, 0, 0));
    FillRect(dc, &full, blk);
    DeleteObject(blk);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, RGB(255, 255, 255));
    TextOutW(dc, 2, 2, text, (int)wcslen(text));
    SelectObject(dc, ob);
    SelectObject(dc, of);
    DeleteDC(dc);

    m->w = w; m->h = h; m->bmp = bmp; m->bits = (BYTE *)bits;
    m->gen = g_fontGen;
    m->used = (INT_PTR)font;
    wcsncpy(m->text, text, 95);
    m->text[95] = 0;
    return m;
}

static void draw_text_at(const wchar_t *text, HFONT font, int x, int y,
                         int r, int g, int b, double a)
{
    Mask *m = mask_get(text, font);
    if (!m) return;
    for (int j = 0; j < m->h; j++) {
        BYTE *row = m->bits + (size_t)j * m->w * 4;
        for (int i = 0; i < m->w; i++) {
            int cov = row[i * 4 + 2];
            if (!cov) continue;
            fb_blend(x + i, y + j, r, g, b, a * (cov / 255.0));
        }
    }
}

static void draw_text_center(const wchar_t *text, HFONT font, int cx, int cy,
                             int r, int g, int b, double a)
{
    Mask *m = mask_get(text, font);
    if (!m) return;
    draw_text_at(text, font, cx - m->w / 2, cy - m->h / 2, r, g, b, a);
}

static void draw_text_left(const wchar_t *text, HFONT font, int x, int cy,
                           int r, int g, int b, double a)
{
    Mask *m = mask_get(text, font);
    if (!m) return;
    draw_text_at(text, font, x, cy - m->h / 2, r, g, b, a);
}

/* ---------- 音效 ---------- */

static void put32(BYTE *p, DWORD v) { p[0] = v & 255; p[1] = (v >> 8) & 255; p[2] = (v >> 16) & 255; p[3] = (v >> 24) & 255; }
static void put16(BYTE *p, WORD v)  { p[0] = v & 255; p[1] = (v >> 8) & 255; }

#define SR 22050

static BYTE *build_wav(const int *freq, const int *dur, int n)
{
    int total_ms = 0;
    for (int i = 0; i < n; i++) total_ms += dur[i] + 25;
    DWORD samples = (DWORD)((double)total_ms * SR / 1000.0);
    DWORD dataBytes = samples * 2;
    DWORD len = 44 + dataBytes;
    BYTE *b = (BYTE *)calloc(1, len);
    if (!b) return NULL;
    memcpy(b, "RIFF", 4); put32(b + 4, len - 8);
    memcpy(b + 8, "WAVE", 4);
    memcpy(b + 12, "fmt ", 4); put32(b + 16, 16);
    put16(b + 20, 1); put16(b + 22, 1);
    put32(b + 24, SR); put32(b + 28, SR * 2);
    put16(b + 32, 2); put16(b + 34, 16);
    memcpy(b + 36, "data", 4); put32(b + 40, dataBytes);

    short *pcm = (short *)(b + 44);
    DWORD idx = 0;
    for (int i = 0; i < n; i++) {
        int cnt = (int)((double)dur[i] * SR / 1000.0);
        double f = (double)freq[i];
        for (int k = 0; k < cnt && idx < samples; k++, idx++) {
            double t = (double)k / SR;
            double env = 1.0;
            double at = 0.008 * SR, rl = 0.030 * SR;
            if (k < at) env = (double)k / at;
            if ((double)(cnt - k) < rl) {
                double e2 = (double)(cnt - k) / rl;
                if (e2 < env) env = e2;
            }
            pcm[idx] = (short)(sin(2 * PI * f * t) * env * 0.22 * 32767.0);
        }
        idx += (DWORD)(25.0 * SR / 1000.0);
    }
    return b;
}

static void play(BYTE *wav)
{
    if (!wav || g_muted) return;
    PlaySoundA((LPCSTR)wav, NULL, SND_MEMORY | SND_ASYNC | SND_NODEFAULT);
}

static void sound_build(void)
{
    static const int coin_f[] = { 800, 1000 };
    static const int coin_d[] = { 100, 150 };
    g_wavCoin = build_wav(coin_f, coin_d, 2);

    static const int m_f[] = {
        523, 659, 784, 1047, 1319, 1568, 1047, 784, 659, 523,
        659, 784, 1047, 1319, 1568, 1047, 784, 659, 784, 1047, 1319
    };
    static const int m_d[] = {
        150, 150, 150, 150, 300, 300, 150, 150, 150, 150,
        150, 150, 150, 150, 300, 150, 150, 150, 150, 150, 300
    };
    g_wavMario = build_wav(m_f, m_d, 21);
}

/* ---------- 状态机 ---------- */

static void start_focus(void)
{
    if (g_locked) return;
    g_state = ST_FOCUS;
    g_t0 = GetTickCount64();
    g_locked = 1;
    g_needRender = 1;
    play(g_wavCoin);
}

static void back_to_idle(void)
{
    PlaySoundA(NULL, NULL, 0);
    g_state = ST_IDLE;
    g_locked = 0;
    g_needRender = 1;
}

static void tick(void)
{
    ULONGLONG now = GetTickCount64();
    if (g_state == ST_FOCUS) {
        if (now - g_t0 >= FOCUS_MS) { g_state = ST_BREAK; g_t0 = now; g_needRender = 1; }
    } else if (g_state == ST_BREAK) {
        if (now - g_t0 >= BREAK_MS) {
            g_state = ST_COMPLETED;
            g_locked = 0;
            play(g_wavMario);
            g_needRender = 1;
        }
    }
    if (g_state == ST_FOCUS || g_state == ST_BREAK) {
        static int lastSec = -1;
        int sec = (int)((now - g_t0) / 1000);
        if (sec != lastSec) { lastSec = sec; g_needRender = 1; }
    }
    if (g_state == ST_FOCUS) g_needRender = 1;
    if (g_collapsed) g_needRender = 1;   /* 灯条要持续呼吸 */
    follow_attach();                     /* 贴窗口/任务栏时跟随 + 前后台淡出 */
}

static double breath_value(void)
{
    double s = (double)(GetTickCount64() - g_t0) / 1000.0;
    return (1.0 + cos(2 * PI * 0.3 * s)) * 127.5;
}

static long long remain_ms(void)
{
    long long rem;
    if (g_state == ST_FOCUS)      rem = (long long)FOCUS_MS - (long long)(GetTickCount64() - g_t0);
    else if (g_state == ST_BREAK) rem = (long long)BREAK_MS - (long long)(GetTickCount64() - g_t0);
    else                          rem = (long long)FOCUS_MS;
    return rem < 0 ? 0 : rem;
}

static void timer_text(wchar_t *buf, int n)
{
    long long rem = remain_ms();
    swprintf(buf, n, L"%02lld:%02lld", rem / 60000, (rem % 60000) / 1000);
}

static double progress_frac(void)
{
    ULONGLONG now = GetTickCount64();
    if (g_state == ST_FOCUS) return clamp01((double)(now - g_t0) / (double)FOCUS_MS);
    if (g_state == ST_BREAK) return clamp01((double)(now - g_t0) / (double)BREAK_MS);
    return 0;
}

static void state_color(int *r, int *g, int *b)
{
    switch (g_state) {
    case ST_FOCUS:     *r = 0;   *g = 200; *b = 148; break;
    case ST_BREAK:     *r = 253; *g = 203; *b = 110; break;
    case ST_COMPLETED: *r = 226; *g = 112; *b = 85;  break;
    default:           *r = 120; *g = 132; *b = 146; break;
    }
}

/* ---------- 布局 ---------- */

static int idle_top(int H)
{
    int blockH = S(336);
    int t = (H - blockH) / 2;
    if (t < S(12)) t = S(12);
    return t;
}

static int idle_full(int W, int H)
{
    return (W >= S(310) && H >= S(430));
}

static void layout(int W, int H)
{
    int cx = W / 2;
    int btnH = S(56);
    if (btnH > H / 4) btnH = H / 4;
    if (btnH < S(30)) btnH = S(30);
    int btnW = S(280);
    if (btnW > W - S(56)) btnW = W - S(56);
    if (btnW < S(140)) btnW = W - S(48);
    if (btnW < S(90)) btnW = W - S(28);

    int by;
    if (idle_full(W, H)) {
        by = idle_top(H) + S(240);
    } else {
        int block = btnH;
        if (H > btnH + S(96)) block += S(46);
        if (H > btnH + S(160) && W > S(230)) block += S(44);
        int top = (H - block) / 2;
        if (top < S(10)) top = S(10);
        by = top + block - btnH;
    }
    g_rcStart.left = cx - btnW / 2; g_rcStart.right = cx + btnW / 2;
    g_rcStart.top = by; g_rcStart.bottom = by + btnH;

    int bs = S(22);
    if (bs > W / 4) bs = W / 4;
    g_rcClose.right = W - S(12); g_rcClose.left = g_rcClose.right - bs;
    g_rcClose.top = S(12); g_rcClose.bottom = g_rcClose.top + bs;

    g_rcMin.right = g_rcClose.left - S(6); g_rcMin.left = g_rcMin.right - bs;
    g_rcMin.top = g_rcClose.top; g_rcMin.bottom = g_rcClose.bottom;

    g_rcMute.right = g_rcMin.left - S(6); g_rcMute.left = g_rcMute.right - bs;
    g_rcMute.top = g_rcClose.top; g_rcMute.bottom = g_rcClose.bottom;
}

/* ---------- 渲染 ---------- */

static void draw_badges(double base, int dark)
{
    struct { RECT *rc; const wchar_t *glyph; int hot; } items[3] = {
        { &g_rcMute,  g_muted ? L"静" : L"响", g_hoverMute },
        { &g_rcMin,   L"–", g_hoverMin },
        { &g_rcClose, L"×", g_hoverClose },
    };
    for (int i = 0; i < 3; i++) {
        RECT *rc = items[i].rc;
        double hot = items[i].hot;
        if (dark) {
            fb_round(rc->left, rc->top, rc->right, rc->bottom, (rc->right - rc->left) * 0.5,
                     60, 42, 12, hot ? 0.16 : (0.06 + 0.06 * base));
            draw_text_center(items[i].glyph, g_fIcon,
                             (rc->left + rc->right) / 2, (rc->top + rc->bottom) / 2,
                             52, 38, 10, hot ? 0.95 : (0.42 + 0.40 * base));
        } else {
            fb_round(rc->left, rc->top, rc->right, rc->bottom, (rc->right - rc->left) * 0.5,
                     255, 255, 255, hot ? 0.34 : (0.10 + 0.10 * base));
            draw_text_center(items[i].glyph, g_fIcon,
                             (rc->left + rc->right) / 2, (rc->top + rc->bottom) / 2,
                             240, 245, 252, hot ? 0.98 : (0.30 + 0.45 * base));
        }
    }
}

static void render_idle(void)
{
    int W = g_W, H = g_H;
    int cx = W / 2;

    draw_glass(0, 0, W, H, S(20), 0.56);

    for (int y = 0; y < H; y++) {
        double t = 1.0 - (double)y / (double)H;
        double a = 0.08 * pow(t, 2.6);
        for (int x = 0; x < W; x++) {
            double dx = (x - cx) / (W * 0.95);
            double k = 1.0 - dx * dx;
            if (k <= 0) continue;
            fb_blend(x, y, 0, 190, 150, a * k + dither(x, y) * 0.006);
        }
    }

    int full = idle_full(W, H);
    int top = idle_top(H);
    int by = g_rcStart.top;
    int btnH = g_rcStart.bottom - g_rcStart.top;

    if (full) {
        int ty = top + S(20);
        double rr = S(14);
        fb_circle(cx, ty, rr, 226, 74, 56, 0.98);
        fb_circle(cx - rr * 0.35, ty - rr * 0.38, rr * 0.30, 255, 150, 130, 0.45);
        fb_round(cx - rr * 0.58, ty - rr * 1.30, cx + rr * 0.58, ty - rr * 0.94, rr * 0.22,
                 74, 176, 96, 0.95);
        fb_round(cx - rr * 0.12, ty - rr * 1.66, cx + rr * 0.12, ty - rr * 0.98, rr * 0.1,
                 74, 176, 96, 0.95);

        int px = (int)min(W * 0.062, 34.0 * g_scale);
        if (px < S(20)) px = S(20);
        HFONT f = font_get(&g_fTitle, &g_fTitlePx, px, FW_SEMIBOLD, L"Microsoft YaHei UI");
        draw_text_center(L"沉浸式番茄专注", f, cx, top + S(66), 242, 247, 252, 0.97);

        const wchar_t *sub = (g_state == ST_COMPLETED) ? L"一个番茄完成，起来动一动吧"
                                                       : L"全屏沉浸，屏蔽干扰，专注 25 分钟";
        if (g_state == ST_COMPLETED)
            draw_text_center(sub, g_fSub, cx, top + S(104), 0, 220, 156, 0.92);
        else
            draw_text_center(sub, g_fSub, cx, top + S(104), 168, 179, 192, 0.86);

        int y = top + S(142);
        int lineH = S(26);
        int left = cx - S(112);
        const wchar_t *lines[3] = {
            L"·  点开始后，界面完全隐去",
            L"·  0.3Hz 呼吸光晕，进入专注",
            L"·  拖到屏幕边缘自动收成灯条",
        };
        for (int i = 0; i < 3; i++)
            draw_text_left(lines[i], g_fFeat, left, y + i * lineH, 176, 186, 199, 0.80);
    } else {
        if (H > btnH + S(160) && W > S(230)) {
            double rr = S(9);
            int ty = by - S(44);
            fb_circle(cx, ty, rr, 226, 74, 56, 0.98);
            fb_circle(cx - rr * 0.35, ty - rr * 0.38, rr * 0.28, 255, 150, 130, 0.45);
            fb_round(cx - rr * 0.55, ty - rr * 1.3, cx + rr * 0.55, ty - rr * 0.95, rr * 0.22,
                     74, 176, 96, 0.95);
        }
        if (H > btnH + S(96) && W > S(150)) {
            int px = (int)min(W * 0.075, 24.0 * g_scale);
            if (px < S(14)) px = S(14);
            HFONT f = font_get(&g_fTitle, &g_fTitlePx, px, FW_SEMIBOLD, L"Microsoft YaHei UI");
            draw_text_center(L"番茄专注", f, cx, by - S(26), 242, 247, 252, 0.96);
        }
    }

    /* 开始按钮 */
    {
        double x0 = g_rcStart.left, y0 = g_rcStart.top;
        double x1 = g_rcStart.right, y1 = g_rcStart.bottom;
        double rad = (y1 - y0) * 0.5;
        int hot = g_hoverStart;
        for (int i = 14; i >= 1; i--) {
            double e = i * 0.75 * g_scale;
            fb_round(x0 - e, y0 - e, x1 + e, y1 + e, rad + e, 0, 222, 165, 0.012);
        }
        fb_round(x0, y0, x1, y1, rad, hot ? 6 : 0, hot ? 214 : 190, hot ? 160 : 142,
                 hot ? 0.92 : 0.82);
        fb_round(x0 + 1, y0 + 1, x1 - 1, y0 + (y1 - y0) * 0.45, rad * 0.9, 255, 255, 255, 0.10);
        const wchar_t *label = (g_state == ST_COMPLETED) ? L"再来一个番茄" : L"开始专注";
        draw_text_center(label, g_fBtn, (int)((x0 + x1) / 2), (int)((y0 + y1) / 2),
                         255, 255, 255, 0.98);
        if (full)
            draw_text_center(L"25 分钟专注 + 5 分钟休整", g_fTiny, cx, (int)y1 + S(40),
                             140, 150, 162, 0.5);
    }

    draw_badges(1.0, 0);
}

static void render_focus(void)
{
    int W = g_W, H = g_H;
    double b = breath_value();
    double pulse = 0.30 + 0.70 * (b / 255.0);

    double cx = W * 0.5, cy = H * 0.5;
    double maxR = min(W, H) * 0.62 * (0.45 + 0.55 * pulse);

    /* 专注态同样是磨砂玻璃：底玻璃 + 一层暗罩（保证数字对比） + 呼吸光晕 */
    draw_glass(0, 0, W, H, S(20), 0.40);

    double maxD = sqrt(cx * cx + cy * cy);
    for (int y = 0; y < H; y++) {
        for (int x = 0; x < W; x++) {
            double d = rr_sdf(x + 0.5, y + 0.5, 0, 0, W, H, S(20));
            double cov = 0.5 - d;
            if (cov <= 0) continue;
            if (cov > 1) cov = 1;

            double dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            double dist = sqrt(dx * dx + dy * dy);
            double vig = 0.22 + 0.18 * (dist / (maxD > 1 ? maxD : 1));
            fb_blend(x, y, 8, 11, 15, vig * cov);

            if (dist < maxR && maxR > 1) {
                double t = dist / maxR;
                double fall = 1.0 - t;
                /* 光晕的“亮度”跟着呼吸走：谷底几乎没有，峰值最亮 */
                fb_blend(x, y, 0, 208, 154, 0.92 * fall * fall * pulse * cov);
            }
        }
    }

    wchar_t tb[16];
    timer_text(tb, 16);
    draw_text_center(tb, g_fTimer, (int)cx, (int)cy, 255, 255, 255, 0.95);

    draw_badges(0.75, 0);  /* 专注模式角标可用，半隐 */
}

static void render_break(void)
{
    int W = g_W, H = g_H;

    /* 休息态也保留磨砂：底玻璃 + 半透明暖黄，能看到桌面透出来 */
    draw_glass(0, 0, W, H, S(20), 0.36);

    for (int y = 0; y < H; y++) {
        for (int x = 0; x < W; x++) {
            double d = rr_sdf(x + 0.5, y + 0.5, 0, 0, W, H, S(20));
            double cov = 0.5 - d;
            if (cov <= 0) continue;
            if (cov > 1) cov = 1;
            double t = (double)y / (H > 1 ? H - 1 : 1);
            fb_blend(x, y, (int)(253 - 8 * t), (int)(203 - 10 * t), (int)(110 - 8 * t), 0.66 * cov);
        }
    }

    wchar_t tb[16];
    timer_text(tb, 16);
    draw_text_center(tb, g_fTimer, W / 2, H / 2, 44, 32, 12, 0.90);

    draw_badges(0.75, 1);
}

/* 灯条专用配色：待机也给一点番茄绿，收起来不至于是一条灰条 */
static void bar_color(int *r, int *g, int *b)
{
    switch (g_state) {
    case ST_FOCUS:     *r = 0;   *g = 205; *b = 150; break;
    case ST_BREAK:     *r = 253; *g = 203; *b = 110; break;
    case ST_COMPLETED: *r = 232; *g = 120; *b = 88;  break;
    default:           *r = 0;   *g = 190; *b = 148; break;
    }
}

/* 灯条呼吸：专注/休息跟 0.3Hz 呼吸同步，待机用更慢的 0.12Hz 缓呼吸 */
static double bar_breath(void)
{
    if (g_state == ST_FOCUS || g_state == ST_BREAK) return breath_value() / 255.0;
    double s = (double)GetTickCount64() / 1000.0;
    return 0.5 + 0.5 * sin(2 * PI * 0.12 * s);
}

/* 灯条方向：贴屏幕上下边是横的，左右边是竖的；附着到窗口/任务栏时看 g_barVert */
static int bar_horiz(void)
{
    if (g_att != ATT_SCREEN) return !g_barVert;
    return (g_collapsed == 1 || g_collapsed == 2);
}

static void render_bar(void)
{
    int W = g_W, H = g_H;
    int horiz = bar_horiz();
    double rad = (horiz ? H : W) * 0.5;

    draw_glass(0, 0, W, H, rad, g_hoverBar ? 0.60 : 0.50);

    int cr, cg, cb;
    bar_color(&cr, &cg, &cb);

    double br = bar_breath();
    double f = progress_frac();
    if (g_state == ST_IDLE || g_state == ST_COMPLETED) f = 0.0;

    int inset = S(4);
    double ix0 = inset, iy0 = inset, ix1 = W - inset, iy1 = H - inset;
    double irad = (horiz ? (iy1 - iy0) : (ix1 - ix0)) * 0.5;

    /* 先把整条染色，再按剩余进度叠更亮的一段 —— 呼吸和颜色都保留 */
    for (int i = 3; i >= 1; i--) {
        double e = i * 1.4 * g_scale;
        fb_round(ix0 - e, iy0 - e, ix1 + e, iy1 + e, irad + e,
                 cr, cg, cb, 0.10 * br);
    }
    fb_round(ix0, iy0, ix1, iy1, irad, cr, cg, cb, 0.08 + 0.50 * br);

    if (f > 0.004) {
        double a = 0.30 + 0.45 * br;
        if (horiz) {
            double w = (ix1 - ix0) * f;
            if (w < (iy1 - iy0)) w = (iy1 - iy0);
            fb_round(ix0, iy0, ix0 + w, iy1, irad, cr, cg, cb, a);
        } else {
            double hgt = (iy1 - iy0) * f;
            if (hgt < (ix1 - ix0)) hgt = (ix1 - ix0);
            fb_round(ix0, iy1 - hgt, ix1, iy1, irad, cr, cg, cb, a);
        }
    }

    wchar_t tb[16];
    if (g_mini) {
        /* 迷你灯：只留一个呼吸色点 + 剩余分钟 */
        swprintf(tb, 16, L"%lld", (remain_ms() + 59999) / 60000);
        if (horiz) {
            int px = (int)(H * 0.42);
            if (px < S(10)) px = S(10);
            HFONT fnt = font_get(&g_fSmall, &g_fSmallPx, px, FW_BOLD, L"Consolas");
            double dr = H * 0.24;
            double dcx = S(6) + dr, dcy = H * 0.5;
            fb_circle(dcx, dcy, dr * 1.9, cr, cg, cb, 0.13 * br);
            fb_circle(dcx, dcy, dr, cr, cg, cb, 0.42 + 0.58 * br);
            draw_text_left(tb, fnt, (int)(dcx + dr + S(7)), H / 2, 255, 255, 255, 0.93);
        } else {
            int px = (int)(W * 0.36);
            if (px < S(10)) px = S(10);
            HFONT fnt = font_get(&g_fSmall, &g_fSmallPx, px, FW_BOLD, L"Consolas");
            double dr = W * 0.20;
            double dcx = W * 0.5, dcy = H * 0.34;
            fb_circle(dcx, dcy, dr * 1.9, cr, cg, cb, 0.13 * br);
            fb_circle(dcx, dcy, dr, cr, cg, cb, 0.42 + 0.58 * br);
            draw_text_center(tb, fnt, W / 2, (int)(H * 0.66), 255, 255, 255, 0.93);
        }
    } else if (horiz) {
        timer_text(tb, 16);
        int px = (int)(H * 0.46);
        if (px < S(11)) px = S(11);
        HFONT fnt = font_get(&g_fSmall, &g_fSmallPx, px, FW_BOLD, L"Consolas");
        draw_text_center(tb, fnt, W / 2, H / 2, 255, 255, 255, 0.95);
    } else {
        swprintf(tb, 16, L"%lld", remain_ms() / 60000);
        int px = (int)(W * 0.44);
        if (px < S(10)) px = S(10);
        HFONT fnt = font_get(&g_fSmall, &g_fSmallPx, px, FW_BOLD, L"Consolas");
        draw_text_center(tb, fnt, W / 2, H / 2, 255, 255, 255, 0.95);
    }

    if (g_hoverBar) {
        fb_round(g_rcClose.left, g_rcClose.top, g_rcClose.right, g_rcClose.bottom,
                 (g_rcClose.right - g_rcClose.left) * 0.5, 255, 255, 255, 0.22);
        draw_text_center(L"×", g_fIcon, (g_rcClose.left + g_rcClose.right) / 2,
                         (g_rcClose.top + g_rcClose.bottom) / 2, 255, 255, 255, 0.88);
    }
}

static void render(void)
{
#ifdef NO_RENDER
    return;
#endif
    if (!g_pix || g_W <= 0 || g_H <= 0) return;

    if (!g_collapsed) {
        int tpx = (int)(min(g_W, g_H) * 0.22);
        if (tpx < S(36)) tpx = S(36);
        if (tpx > S(160)) tpx = S(160);
        font_get(&g_fTimer, &g_fTimerPx, tpx, FW_BOLD, L"Consolas");
    }

    fb_clear();
    if (g_collapsed)              render_bar();
    else if (g_state == ST_FOCUS) render_focus();
    else if (g_state == ST_BREAK) render_break();
    else                          render_idle();

    int sa = (int)(255.0 * g_fade + 0.5);
    if (sa < 0) sa = 0;
    if (sa > 255) sa = 255;

    /* 淡出只能靠压像素本身的 alpha：UpdateLayeredWindow 在 AC_SRC_ALPHA 下
       会忽略 BLENDFUNCTION.SourceConstantAlpha（实测完全不动），所以整帧按比例衰减。
       缓冲是预乘 ARGB，四个通道同乘一个系数即可。 */
    if (sa < 255) {
        static BYTE lut[256];
        static int lutFor = -1;
        if (lutFor != sa) {
            for (int i = 0; i < 256; i++) lut[i] = (BYTE)((i * sa + 127) / 255);
            lutFor = sa;
        }
        size_t n = (size_t)g_stride * g_H;
        BYTE *p = g_pix;
        for (size_t i = 0; i + 3 < n; i += 4) {
            p[i] = lut[p[i]]; p[i + 1] = lut[p[i + 1]];
            p[i + 2] = lut[p[i + 2]]; p[i + 3] = lut[p[i + 3]];
        }
    }

#ifdef DEBUG_TITLE
    {
        wchar_t dbg[200];
        {
            HWND fg = GetForegroundWindow();
            HWND fr = fg ? GetAncestor(fg, GA_ROOT) : NULL;
            swprintf(dbg, 200, L"f=%.2f %dx%d col=%d att=%d mini=%d sa=%d hv=%d dr=%d fg=%d aim=%d",
                     g_fade, g_W, g_H, g_collapsed, g_att, g_mini, sa,
                     g_hoverBar, g_dragging,
                     (fr != g_attWnd && fr != g_hwnd) ? 1 : 0, g_fadeTgt < 0.9 ? 1 : 0);
        }
        SetWindowTextW(g_hwnd, dbg);
    }
#endif

    HDC screen = GetDC(NULL);
    POINT src = { 0, 0 };
    SIZE size = { g_W, g_H };
    BLENDFUNCTION bf = { AC_SRC_OVER, 0, 255, AC_SRC_ALPHA };
    UpdateLayeredWindow(g_hwnd, screen, NULL, &size, g_dc, &src, 0, &bf, ULW_ALPHA);
    ReleaseDC(NULL, screen);
}

/* ---------- 毛玻璃 ---------- */

typedef struct { int AccentState; int AccentFlags; int GradientColor; int AnimationId; } ACCENT_POLICY;
typedef struct { int Attribute; PVOID Data; SIZE_T SizeOfData; } WINCOMPATTRDATA;
typedef BOOL(WINAPI *PFN_SWCA)(HWND, WINCOMPATTRDATA *);

#ifndef BLUR_STATE
#define BLUR_STATE 3
#endif
#ifndef BLUR_FLAGS
#define BLUR_FLAGS 0
#endif

static void enable_blur(HWND hwnd)
{
    HMODULE user32 = GetModuleHandleW(L"user32.dll");
    PFN_SWCA set = (PFN_SWCA)(void *)GetProcAddress(user32, "SetWindowCompositionAttribute");
    if (!set) return;

    ACCENT_POLICY ap;
    ZeroMemory(&ap, sizeof(ap));
    ap.AccentState = BLUR_STATE;        /* 4 = 亚克力（更接近 iOS），3 = 普通模糊 */
    ap.AccentFlags = BLUR_FLAGS;
    ap.GradientColor = 0x01201A18;      /* AABBGGRR，几乎不着色 */

    WINCOMPATTRDATA data;
    data.Attribute = 19;
    data.Data = &ap;
    data.SizeOfData = sizeof(ap);
    set(hwnd, &data);
}

/* ---------- 附着：屏幕边 / 窗口标题栏 / 任务栏 ---------- */

typedef HRESULT(WINAPI *PFN_DGW)(HWND, int, PVOID, DWORD);
static PFN_DGW g_pDwmGet;

#define DWMWA_CAPBTN    5
#define DWMWA_EXTFRAME  9

static int dwm_get(HWND h, int attr, RECT *out)
{
    if (!g_pDwmGet) {
        HMODULE m = LoadLibraryW(L"dwmapi.dll");
        if (!m) return 0;
        g_pDwmGet = (PFN_DGW)(void *)GetProcAddress(m, "DwmGetWindowAttribute");
        if (!g_pDwmGet) return 0;
    }
    return SUCCEEDED(g_pDwmGet(h, attr, out, sizeof(RECT)));
}

/* 可见边框（去掉 Win10/11 那圈隐形阴影边距） */
static int frame_rect(HWND h, RECT *out)
{
    if (!h) return 0;
    if (dwm_get(h, DWMWA_EXTFRAME, out)) return 1;
    return GetWindowRect(h, out) ? 1 : 0;
}

/* “– □ ×”三枚角标的屏幕坐标矩形；拿不到就返回 0 */
static int cap_btn_rect(HWND h, RECT *out)
{
    RECT cb, wr, fr;
    if (!dwm_get(h, DWMWA_CAPBTN, &cb)) return 0;
    if (cb.right - cb.left < S(20) || cb.bottom - cb.top < S(10)) return 0;
    if (!GetWindowRect(h, &wr)) return 0;
    if (!frame_rect(h, &fr)) fr = wr;

    /* 这个矩形在不同 DWM 版本下基准点不一致，取“右边缘更贴近窗口右边”的那个基准 */
    POINT c0 = { 0, 0 };
    ClientToScreen(h, &c0);
    int e1 = abs((wr.left + cb.right) - fr.right);
    int e2 = abs((c0.x + cb.right) - fr.right);
    int bx = (e1 <= e2) ? wr.left : c0.x;
    int by = (e1 <= e2) ? wr.top  : c0.y;

    out->left   = bx + cb.left;
    out->top    = by + cb.top;
    out->right  = bx + cb.right;
    out->bottom = by + cb.bottom;
    return 1;
}

static int work_area(RECT *out)
{
    HMONITOR mon = MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST);
    MONITORINFO mi;
    mi.cbSize = sizeof(mi);
    if (!GetMonitorInfoW(mon, &mi)) return 0;
    *out = mi.rcWork;
    return 1;
}

static HWND taskbar_hwnd(void)
{
    HWND tb = FindWindowW(L"Shell_TrayWnd", NULL);
    return tb;
}

/* 光标是不是落在任务栏里 / 紧贴任务栏外沿 */
static int taskbar_at(POINT c)
{
    HWND tb = taskbar_hwnd();
    RECT r;
    if (!tb || !GetWindowRect(tb, &r)) return 0;
    if (PtInRect(&r, c)) return 1;
    int tw = r.right - r.left, th = r.bottom - r.top;
    if (th <= tw)   /* 横向任务栏：上沿上方一小条也算 */
        return (c.x >= r.left && c.x <= r.right && c.y >= r.top - S(26) && c.y < r.top);
    return (c.y >= r.top && c.y <= r.bottom && c.x >= r.left - S(26) && c.x < r.left);
}

/* 光标位置的窗口，且光标落在它的标题栏带区。
   注意不能直接用 WindowFromPoint：拖到一半时我们自己的灯条就压在光标下面，
   所以从自己的 z 序往下逐个问“你的标题栏是不是盖住了这个点”。 */
static int titlebar_at(POINT c, HWND *out)
{
    HWND h = g_hwnd;
    int guard = 0;
    while ((h = GetWindow(h, GW_HWNDNEXT)) != NULL && guard++ < 512) {
        if (!IsWindowVisible(h) || IsIconic(h)) continue;
        if (GetAncestor(h, GA_ROOT) != h) continue;
        if (GetWindowLongW(h, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) continue;

        wchar_t cls[64] = L"";
        GetClassNameW(h, cls, 64);
        if (wcscmp(cls, L"Progman") == 0 || wcscmp(cls, L"WorkerW") == 0 ||
            wcscmp(cls, L"Shell_TrayWnd") == 0 || wcscmp(cls, L"TomatoLightIOSWnd") == 0)
            continue;

        RECT fr;
        if (!frame_rect(h, &fr)) continue;
        if (c.x < fr.left || c.x > fr.right) continue;
        if (c.y < fr.top - S(4)) continue;

        int capH = S(32);
        RECT cb;
        if (cap_btn_rect(h, &cb)) {
            int hh = cb.bottom - cb.top;
            if (hh > S(16) && hh < S(64)) capH = hh;
        }
        if (c.y > fr.top + capH) continue;

        *out = h;
        return 1;
    }
    return 0;
}

static void apply_rect(int x, int y, int w, int h, HWND z, int force)
{
    RECT cur;
    GetWindowRect(g_hwnd, &cur);
    if (!force && cur.left == x && cur.top == y &&
        cur.right - cur.left == w && cur.bottom - cur.top == h)
        return;
    SetWindowPos(g_hwnd, z, x, y, w, h, SWP_NOACTIVATE);
    g_needRender = 1;
}

/* SetWindowPos 的 hWndInsertAfter 语义是“插入到它下面”，
   想贴在目标窗口之上，要取目标窗口上面那个窗口当参照 */
static HWND z_above(HWND target)
{
    if (!target) return HWND_TOP;
    HWND above = GetWindow(target, GW_HWNDPREV);
    return above ? above : HWND_TOP;
}

/* 贴在窗口标题栏上：优先挤在角标左侧，塞不下就缩成迷你灯，再塞不下就竖挂在窗口右上 */
static void layout_attach_window(int force)
{
    RECT fr;
    if (!frame_rect(g_attWnd, &fr)) return;

    int capH = S(32);
    int capL = fr.right - S(140);
    RECT cb;
    if (cap_btn_rect(g_attWnd, &cb)) {
        int hh = cb.bottom - cb.top;
        if (hh > S(16) && hh < S(64)) capH = hh;
        capL = cb.left;
    }

    int barH = capH - S(6);
    if (barH < S(20)) barH = S(20);
    if (barH > S(34)) barH = S(34);
    int y = fr.top + (capH - barH) / 2;

    int avail = (capL - S(10)) - (fr.left + S(10));
    g_barVert = 0;
    g_mini = 0;

    if (avail >= S(170)) {
        int w = (avail >= S(300)) ? S(300) : avail;
        int x = capL - S(10) - w;
        if (x < fr.left + S(6)) x = fr.left + S(6);
        apply_rect(x, y, w, barH, z_above(g_attWnd), force);
        return;
    }
    if (avail >= S(62)) {
        int w = S(72);
        if (w > avail) w = avail;
        int x = capL - S(10) - w;
        if (x < fr.left + S(4)) x = fr.left + S(4);
        g_mini = 1;
        apply_rect(x, y, w, barH, z_above(g_attWnd), force);
        return;
    }
    /* 标题栏挤不下：竖着贴窗口右上，标题栏下方 */
    {
        int vw = S(46);
        int vh = fr.bottom - (fr.top + capH) - S(10);
        if (vh > S(132)) vh = S(132);
        if (vh < S(76)) vh = S(76);
        g_mini = 1;
        g_barVert = 1;
        apply_rect(fr.right - vw - S(6), fr.top + capH + S(6), vw, vh, z_above(g_attWnd), force);
    }
}

/* 贴在任务栏边沿：横条浮在任务栏正上方右侧（竖任务栏则贴在它左侧） */
static void layout_attach_taskbar(int force)
{
    HWND tb = taskbar_hwnd();
    RECT r;
    if (!tb || !GetWindowRect(tb, &r)) return;

    int tw = r.right - r.left, th = r.bottom - r.top;
    g_mini = 0;
    if (th <= tw) {
        int h = th - S(8);
        if (h > S(34)) h = S(34);
        if (h < S(22)) h = S(22);
        int w = S(300);
        if (w > tw * 3 / 5) w = tw * 3 / 5;
        if (w < S(120)) w = S(120);
        g_barVert = 0;
        apply_rect(r.right - w - S(14), r.top - h - S(6), w, h, HWND_TOPMOST, force);
    } else {
        int w = tw - S(8);
        if (w > S(34)) w = S(34);
        if (w < S(22)) w = S(22);
        int h = S(300);
        if (h > th * 3 / 5) h = th * 3 / 5;
        if (h < S(120)) h = S(120);
        g_barVert = 1;
        apply_rect(r.left - w - S(6), r.bottom - h - S(14), w, h, HWND_TOPMOST, force);
    }
}

static void attach_window(HWND t)
{
    g_att = ATT_WINDOW;
    g_attWnd = t;
    g_collapsed = 1;
    g_fade = 1.0;
    g_fadeTgt = 1.0;
    SetForegroundWindow(t);      /* 落在谁的标题栏上，就把谁提到前面 */
    layout_attach_window(1);
    g_needRender = 1;
}

static void attach_taskbar(void)
{
    g_att = ATT_TASKBAR;
    g_attWnd = NULL;
    g_collapsed = 1;
    g_fade = 1.0;
    g_fadeTgt = 1.0;
    layout_attach_taskbar(1);
    g_needRender = 1;
}

/* 离哪条边最近就收哪条边（同时贴着两条边时按最近的算，距离相同优先上下） */
static int edge_of(RECT wr)
{
    RECT wa;
    if (!work_area(&wa)) return 0;
    int m = S(18);
    int d[5] = { 1 << 28, wr.top - wa.top, wa.bottom - wr.bottom,
                 wr.left - wa.left, wa.right - wr.right };
    int best = 0;
    for (int i = 1; i <= 4; i++) {
        if (d[i] > m) continue;
        if (best == 0 || d[i] < d[best]) best = i;
    }
    return best;
}

static void collapse_to_edge(int edge, int keepNormal)
{
    RECT wr;
    GetWindowRect(g_hwnd, &wr);
    if (!g_collapsed && !keepNormal) g_normalRect = wr;  /* 从灯条换边时不要覆盖记住的面板尺寸 */

    RECT wa;
    if (!work_area(&wa)) return;

    int horiz = (edge == 1 || edge == 2);
    int barW = horiz ? S(300) : S(46);
    int barH = horiz ? S(46) : S(300);
    if (barW > wa.right - wa.left) barW = wa.right - wa.left;
    if (barH > wa.bottom - wa.top) barH = wa.bottom - wa.top;

    int x, y;
    if (horiz) {
        x = (wr.left + wr.right) / 2 - barW / 2;
        if (x < wa.left) x = wa.left;
        if (x + barW > wa.right) x = wa.right - barW;
        y = (edge == 1) ? wa.top : wa.bottom - barH;
    } else {
        y = (wr.top + wr.bottom) / 2 - barH / 2;
        if (y < wa.top) y = wa.top;
        if (y + barH > wa.bottom) y = wa.bottom - barH;
        x = (edge == 3) ? wa.left : wa.right - barW;
    }

    g_att = ATT_SCREEN;
    g_attWnd = NULL;
    g_fade = g_fadeTgt = 1.0;
    g_mini = 0;
    g_collapsed = edge;
    SetWindowPos(g_hwnd, HWND_TOPMOST, x, y, barW, barH, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    g_needRender = 1;
}

/* 附着目标消失（窗口关了 / 最小化 / 任务栏没了）→ 退回最近的屏幕边，继续当灯条 */
static void detach_to_screen(void)
{
    if (g_att == ATT_SCREEN) { g_attWnd = NULL; return; }
    g_att = ATT_SCREEN;
    g_attWnd = NULL;
    g_mini = 0;
    g_fade = g_fadeTgt = 1.0;

    RECT cur;
    GetWindowRect(g_hwnd, &cur);
    int e = edge_of(cur);
    if (!e) e = 1;
    g_collapsed = 0;
    collapse_to_edge(e, 1);
}

static void expand_from_bar(void)
{
    g_collapsed = 0;
    g_att = ATT_SCREEN;
    g_attWnd = NULL;
    g_mini = 0;
    g_barVert = 0;
    g_fade = g_fadeTgt = 1.0;

    RECT wa;
    if (!work_area(&wa)) return;

    RECT r = g_normalRect;
    int w = r.right - r.left, h = r.bottom - r.top;
    if (w < S(220)) w = S(420);
    if (h < S(180)) h = S(560);
    int x = r.left, y = r.top;
    if (x + w > wa.right) x = wa.right - w;
    if (y + h > wa.bottom) y = wa.bottom - h;
    if (x < wa.left) x = wa.left;
    if (y < wa.top) y = wa.top;

    SetWindowPos(g_hwnd, HWND_NOTOPMOST, x, y, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    g_needRender = 1;
}

/* 光标是否压在工作区边缘那一小条里：贴边手势要优先于“挂到别人标题栏”，
   否则拖到屏幕顶端会被最大化窗口的标题栏抢走 */
static int cursor_edge(POINT c)
{
    RECT wa;
    if (!work_area(&wa)) return 0;
    int m = S(8);
    if (c.y >= wa.top && c.y - wa.top <= m) return 1;
    if (c.y <= wa.bottom && wa.bottom - c.y <= m) return 2;
    if (c.x >= wa.left && c.x - wa.left <= m) return 3;
    if (c.x <= wa.right && wa.right - c.x <= m) return 4;
    return 0;
}

static void settle_after_drag(void)
{
    RECT wr;
    GetWindowRect(g_hwnd, &wr);
    POINT c;
    GetCursorPos(&c);

    /* 面板：直接丢到任务栏/别人标题栏上也能挂上去，否则按屏幕边收条 */
    if (!g_collapsed) {
        if (taskbar_at(c)) { g_normalRect = wr; attach_taskbar(); return; }
        int ce = cursor_edge(c);
        if (ce) { collapse_to_edge(ce, 0); return; }
        HWND t2;
        if (titlebar_at(c, &t2)) { g_normalRect = wr; attach_window(t2); return; }
        int e = edge_of(wr);
        if (e) collapse_to_edge(e, 0);
        return;
    }
    /* 已经是灯条：先看有没有插进任务栏 / 某个窗口的标题栏 */
    if (taskbar_at(c)) { attach_taskbar(); return; }
    int ce = cursor_edge(c);
    if (ce) { collapse_to_edge(ce, 1); return; }
    HWND t;
    if (titlebar_at(c, &t)) { attach_window(t); return; }

    int e = edge_of(wr);
    if (!e) { expand_from_bar(); return; }
    collapse_to_edge(e, 1);
}

/* 每帧跟随：位置、z 序、前后台淡出 */
static void follow_attach(void)
{
    HWND fg = GetForegroundWindow();
    HWND fgRoot = fg ? GetAncestor(fg, GA_ROOT) : NULL;
    if (fgRoot != g_lastFg) { g_lastFg = fgRoot; g_needZ = 1; }

    double tgt = 1.0;
    if (g_att == ATT_WINDOW) {
        HWND h = g_attWnd;
        if (!h || !IsWindow(h) || !IsWindowVisible(h) || IsIconic(h)) {
            detach_to_screen();
            g_needZ = 1;
            return;
        }
        layout_attach_window(g_needZ);
        g_needZ = 0;
        if (fgRoot != h && fgRoot != g_hwnd) tgt = 0.30;   /* 附着窗口不在前台 → 淡到很低的透明度，但仍看得出还在计时 */
        if (g_hoverBar || g_dragging) tgt = 1.0;
#ifdef DEBUG_TITLE
        /* 验收用：后台进程抢不到前台时，用它强制走一遍淡出渲染分支 */
        if (GetEnvironmentVariableW(L"TOMATO_FADE_TEST", NULL, 0) > 0) tgt = 0.30;
#endif
    } else if (g_att == ATT_TASKBAR) {
        static ULONGLONG lastCheck = 0;
        ULONGLONG now = GetTickCount64();
        if (now - lastCheck > 400) {
            lastCheck = now;
            if (!taskbar_hwnd()) { detach_to_screen(); return; }
            layout_attach_taskbar(0);
        }
        g_needZ = 0;
    } else {
        g_needZ = 0;
    }

    if (tgt != g_fadeTgt) g_fadeTgt = tgt;
    if (g_fade != g_fadeTgt) {
        double d = g_fadeTgt - g_fade;
        if (fabs(d) < 0.02) g_fade = g_fadeTgt;
        else g_fade += d * 0.20;
        g_needRender = 1;
    }
}

/* ---------- 窗口过程 ---------- */

/* 自研缩放热点：0 无，1 L 2 R 3 T 4 B 5 TL 6 TR 7 BL 8 BR */
static int zone_at(POINT p, int W, int H)
{
    int b = S(7);
    if (b > W / 4) b = W / 4;
    if (b > H / 4) b = H / 4;
    int L = p.x < b, R = p.x >= W - b, T = p.y < b, B = p.y >= H - b;
    if (T && L) return 5;
    if (T && R) return 6;
    if (B && L) return 7;
    if (B && R) return 8;
    if (L) return 1;
    if (R) return 2;
    if (T) return 3;
    if (B) return 4;
    return 0;
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp)
{
    switch (msg) {
    case WM_CREATE: {
        HDC dc = GetDC(hwnd);
        g_scale = GetDeviceCaps(dc, LOGPIXELSX) / 96.0;
        ReleaseDC(hwnd, dc);

        g_fSub  = CreateFontW(-S(14), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
                              OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                              DEFAULT_PITCH, L"Microsoft YaHei UI");
        g_fFeat = CreateFontW(-S(13), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
                              OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                              DEFAULT_PITCH, L"Microsoft YaHei UI");
        g_fBtn  = CreateFontW(-S(17), 0, 0, 0, FW_SEMIBOLD, 0, 0, 0, DEFAULT_CHARSET,
                              OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                              DEFAULT_PITCH, L"Microsoft YaHei UI");
        g_fTiny = CreateFontW(-S(11), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
                              OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                              DEFAULT_PITCH, L"Microsoft YaHei UI");
        g_fIcon = CreateFontW(-S(12), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
                              OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                              DEFAULT_PITCH, L"Microsoft YaHei UI");

        sound_build();
#ifndef NO_BLUR
        enable_blur(hwnd);
#endif
        SetTimer(hwnd, 1, 33, NULL);
        return 0;
    }

    case WM_TIMER:
        if (wp == 1) {
            tick();
            if (g_needRender) { g_needRender = 0; render(); }
        }
        return 0;

    case WM_SIZE: {
        RECT rc;
        GetClientRect(hwnd, &rc);
        layout(rc.right, rc.bottom);
        HDC dc = GetDC(hwnd);
        fb_create(dc, rc.right, rc.bottom);
        ReleaseDC(hwnd, dc);
        g_needRender = 1;
        return 0;
    }

    case WM_ERASEBKGND:
        return 1;

    case WM_PAINT: {
        PAINTSTRUCT ps;
        BeginPaint(hwnd, &ps);
        EndPaint(hwnd, &ps);
        if (g_needRender) { g_needRender = 0; render(); }
        return 0;
    }

    case WM_NCHITTEST:
        /* 无系统边框，拖动与缩放全部自己处理（避免系统帧带来的尺寸偏差） */
        return HTCLIENT;

    case WM_GETMINMAXINFO: {
        DefWindowProcW(hwnd, msg, wp, lp);   /* 先拿默认值，否则尺寸会被系统缩掉 */
        MINMAXINFO *mmi = (MINMAXINFO *)lp;
        mmi->ptMinTrackSize.x = S(120);
        mmi->ptMinTrackSize.y = S(90);
        return 0;
    }

    case WM_SETCURSOR:
        if (LOWORD(lp) == HTCLIENT) {
            POINT p;
            GetCursorPos(&p);
            ScreenToClient(hwnd, &p);
            RECT rc;
            GetClientRect(hwnd, &rc);
            int z = g_collapsed ? 0 : zone_at(p, rc.right, rc.bottom);
            if (z) {
                LPWSTR id = IDC_ARROW;
                if (z == 1 || z == 2) id = IDC_SIZEWE;
                else if (z == 3 || z == 4) id = IDC_SIZENS;
                else if (z == 5 || z == 8) id = IDC_SIZENWSE;
                else if (z == 6 || z == 7) id = IDC_SIZENESW;
                SetCursor(LoadCursor(NULL, id));
                return TRUE;
            }
            if (PtInRect(&g_rcMute, p) || PtInRect(&g_rcMin, p) || PtInRect(&g_rcClose, p) ||
                (!g_collapsed && PtInRect(&g_rcStart, p)) || g_collapsed) {
                SetCursor(LoadCursor(NULL, IDC_HAND));
                return TRUE;
            }
        }
        break;

    case WM_MOUSEMOVE: {
        POINT p = { GET_X_LPARAM(lp), GET_Y_LPARAM(lp) };
        if (g_dragging || g_resizeDir) {
            POINT c;
            GetCursorPos(&c);
            int dx = c.x - g_dragStart.x, dy = c.y - g_dragStart.y;
            if (!g_dragMoved && (abs(dx) > S(3) || abs(dy) > S(3))) g_dragMoved = 1;
            if (g_dragMoved) {
                /* 一旦真的拖动就脱离原附着目标，否则跟随逻辑会把它拽回去 */
                if (g_att != ATT_SCREEN) {
                    g_att = ATT_SCREEN;
                    g_attWnd = NULL;
                    g_fade = g_fadeTgt = 1.0;
                    g_needRender = 1;
                }
                if (!g_resizeDir) {
                    SetWindowPos(hwnd, 0, g_dragOrig.left + dx, g_dragOrig.top + dy, 0, 0,
                                 SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
                } else {
                    int minW = S(g_collapsed ? 46 : 200);
                    int minH = S(g_collapsed ? 46 : 160);
                    RECT r = g_dragOrig;
                    switch (g_resizeDir) {
                    case 1: r.left   += dx; break;
                    case 2: r.right  += dx; break;
                    case 3: r.top    += dy; break;
                    case 4: r.bottom += dy; break;
                    case 5: r.left += dx; r.top += dy; break;
                    case 6: r.right += dx; r.top += dy; break;
                    case 7: r.left += dx; r.bottom += dy; break;
                    case 8: r.right += dx; r.bottom += dy; break;
                    }
                    if (r.right - r.left < minW) {
                        if (g_resizeDir == 1 || g_resizeDir == 5 || g_resizeDir == 7)
                            r.left = r.right - minW;
                        else
                            r.right = r.left + minW;
                    }
                    if (r.bottom - r.top < minH) {
                        if (g_resizeDir == 3 || g_resizeDir == 5 || g_resizeDir == 6)
                            r.top = r.bottom - minH;
                        else
                            r.bottom = r.top + minH;
                    }
                    SetWindowPos(hwnd, 0, r.left, r.top, r.right - r.left, r.bottom - r.top,
                                 SWP_NOZORDER | SWP_NOACTIVATE);
                }
            }
            return 0;
        }
        int hs = !g_collapsed && PtInRect(&g_rcStart, p) &&
                 g_state != ST_FOCUS && g_state != ST_BREAK;
        int hm = !g_collapsed && PtInRect(&g_rcMute, p);
        int hn = !g_collapsed && PtInRect(&g_rcMin, p);
        int hc = !g_collapsed && PtInRect(&g_rcClose, p);
        int hb = g_collapsed ? 1 : 0;
        if (hs != g_hoverStart || hm != g_hoverMute || hn != g_hoverMin ||
            hc != g_hoverClose || hb != g_hoverBar) {
            g_hoverStart = hs; g_hoverMute = hm; g_hoverMin = hn;
            g_hoverClose = hc; g_hoverBar = hb;
            g_needRender = 1;
        }
        TRACKMOUSEEVENT tme = { sizeof(tme), TME_LEAVE, hwnd, 0 };
        TrackMouseEvent(&tme);
        return 0;
    }

    case WM_MOUSELEAVE:
        g_hoverStart = g_hoverMin = g_hoverClose = g_hoverMute = 0;
        g_hoverBar = 0;
        g_needRender = 1;
        return 0;

    case WM_LBUTTONDOWN: {
        POINT p = { GET_X_LPARAM(lp), GET_Y_LPARAM(lp) };
        if (!g_collapsed) {
            if (PtInRect(&g_rcClose, p)) { DestroyWindow(hwnd); return 0; }
            if (PtInRect(&g_rcMin, p))   { ShowWindow(hwnd, SW_MINIMIZE); return 0; }
            if (PtInRect(&g_rcMute, p)) {
                g_muted = !g_muted;
                if (g_muted) PlaySoundA(NULL, NULL, 0);
                g_needRender = 1;
                return 0;
            }
            if (PtInRect(&g_rcStart, p)) { start_focus(); return 0; }
        } else if (PtInRect(&g_rcClose, p)) {
            DestroyWindow(hwnd);
            return 0;
        }

        SetCapture(hwnd);
        g_dragging = 1;
        g_dragMoved = 0;
        g_resizeDir = 0;
        if (!g_collapsed) {
            RECT rc;
            GetClientRect(hwnd, &rc);
            g_resizeDir = zone_at(p, rc.right, rc.bottom);
        }
        GetCursorPos(&g_dragStart);
        GetWindowRect(hwnd, &g_dragOrig);
        return 0;
    }

    case WM_LBUTTONUP:
        if (g_dragging) {
            g_dragging = 0;
            g_resizeDir = 0;
            ReleaseCapture();
            if (!g_dragMoved) {
                if (g_collapsed) expand_from_bar();
            } else {
                settle_after_drag();
            }
        }
        return 0;

    case WM_KEYDOWN:
        if (wp == VK_SPACE) {
            if (g_collapsed) expand_from_bar();
            else start_focus();
            return 0;
        }
        if (wp == VK_ESCAPE) {
            if (g_collapsed) expand_from_bar();
            else if (g_state == ST_FOCUS || g_state == ST_BREAK) back_to_idle();
            return 0;
        }
        if (wp == 'M') {
            g_muted = !g_muted;
            if (g_muted) PlaySoundA(NULL, NULL, 0);
            g_needRender = 1;
            return 0;
        }
        return 0;

    case WM_DESTROY:
        KillTimer(hwnd, 1);
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, PWSTR cmdline, int nShow)
{
    (void)hPrev; (void)cmdline;

    SetProcessDPIAware();

    WNDCLASSEXW wc;
    ZeroMemory(&wc, sizeof(wc));
    wc.cbSize = sizeof(wc);
    wc.style = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hCursor = LoadCursor(NULL, IDC_ARROW);
    wc.hIcon = LoadIcon(NULL, IDI_APPLICATION);
    wc.hbrBackground = NULL;
    wc.lpszClassName = L"TomatoLightIOSWnd";
    RegisterClassExW(&wc);

    DWORD style = WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU | WS_CLIPCHILDREN;
    DWORD ex = WS_EX_LAYERED | WS_EX_APPWINDOW;

    int w = 420, h = 560;

    int sw = GetSystemMetrics(SM_CXSCREEN), sh = GetSystemMetrics(SM_CYSCREEN);

    g_hwnd = CreateWindowExW(ex, wc.lpszClassName, L"番茄灯",
                             style, (sw - w) / 2, (sh - h) / 2, w, h,
                             NULL, NULL, hInst, NULL);
    if (!g_hwnd) return 1;

    GetWindowRect(g_hwnd, &g_normalRect);

    ShowWindow(g_hwnd, nShow);
    SetForegroundWindow(g_hwnd);
    render();

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return 0;
}

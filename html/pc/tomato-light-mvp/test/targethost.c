/* 验收靶子：一个标准 Win32 窗口（经典标题栏 + 最小化/最大化/关闭角标），
   用来验证“灯条能否贴进别的 exe 的标题栏”。仅用于测试，不随产品交付。 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

static LRESULT CALLBACK WP(HWND h, UINT m, WPARAM w, LPARAM l)
{
    if (m == WM_DESTROY) { PostQuitMessage(0); return 0; }
    return DefWindowProcW(h, m, w, l);
}

int WINAPI wWinMain(HINSTANCE hi, HINSTANCE hp, PWSTR cmd, int show)
{
    (void)hp; (void)cmd;
    WNDCLASSEXW wc = { 0 };
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WP;
    wc.hInstance = hi;
    wc.hCursor = LoadCursor(NULL, IDC_ARROW);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    wc.lpszClassName = L"TomatoTargetHost";
    wc.lpszMenuName = L"";
    RegisterClassExW(&wc);

    HWND h = CreateWindowExW(0, wc.lpszClassName, L"番茄灯 · 标题栏测试靶子",
                             WS_OVERLAPPEDWINDOW, 240, 260, 1000, 560,
                             NULL, NULL, hi, NULL);
    if (!h) return 1;
    ShowWindow(h, show);
    UpdateWindow(h);

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return 0;
}

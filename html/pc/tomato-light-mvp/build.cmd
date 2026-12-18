@echo off
rem 番茄灯 MVP · 本地 PC 版构建脚本
setlocal
set GCC=C:\msys64\ucrt64\bin\gcc.exe
if not exist "%GCC%" (
  echo 找不到 gcc: %GCC%
  echo 请修改本脚本里的 GCC 路径，或把 mingw-w64 的 bin 目录加入 PATH。
  exit /b 1
)
"%GCC%" -O2 -s -mwindows -municode main.c -o TomatoLight-MVP.exe -lwinmm -lgdi32 -luser32
if errorlevel 1 (
  echo 编译失败
  exit /b 1
)
for %%A in (TomatoLight-MVP.exe) do echo 构建完成: %%~fA  (%%~zA 字节)
endlocal

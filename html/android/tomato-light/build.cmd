@echo off
setlocal
rem Tomato Light Android build. Self-contained: does not rely on system env vars.
rem Toolchain lives in C:\Users\load\Android\ (see README "Build prerequisites").
set "JAVA_HOME=C:\Users\load\Android\jdk"
set "ANDROID_HOME=C:\Users\load\Android\sdk"
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
set "GRADLE=C:\Users\load\Android\gradle\gradle-8.9\bin\gradle.bat"
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%PATH%"
cd /d "%~dp0"
if not exist "%JAVA_HOME%\bin\java.exe" goto nojdk
if not exist "%GRADLE%" goto nogradle
echo [1/2] assembleRelease ...
call "%GRADLE%" --no-daemon assembleRelease
if errorlevel 1 goto failed
echo [2/2] done
echo APK: %~dp0app\build\outputs\apk\release\app-release.apk
exit /b 0

:nojdk
echo JDK not found: %JAVA_HOME%
exit /b 1
:nogradle
echo Gradle not found: %GRADLE%
exit /b 1
:failed
echo Build failed. Scroll up for the Gradle error.
exit /b 1

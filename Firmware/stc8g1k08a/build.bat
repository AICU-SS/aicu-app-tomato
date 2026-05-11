@echo off
echo Cleaning intermediate files...
del /f /q *.asm *.lst *.mem *.rel *.rst *.sym *.lk *.map *.ihx 2>nul
del /f /q src\*.asm src\*.lst src\*.mem src\*.rel src\*.rst src\*.sym 2>nul

echo Compiling...
sdcc main.c -I . -mmcs51 --model-small --code-loc 0x0000 --out-fmt-ihx -o main.ihx

if %errorlevel% equ 0 (
    echo Packing hex file...
    packihx main.ihx > main.hex
    
    echo Cleaning intermediate files...
    del /f /q *.asm *.lst *.mem *.rel *.rst *.sym *.lk *.map *.ihx 2>nul
    
    echo Build completed successfully!
) else (
    echo Build failed!
)
@echo off
echo Cleaning all intermediate files...
del /f /q *.asm *.lst *.mem *.rel *.rst *.sym *.lk *.map *.ihx 2>nul
del /f /q src\*.asm src\*.lst src\*.mem src\*.rel src\*.rst src\*.sym 2>nul
del /f /q main.hex 2>nul
echo Clean completed!
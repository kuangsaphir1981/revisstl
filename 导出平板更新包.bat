@echo off
chcp 65001 >nul
cd /d "%~dp0"
node android\export-bundle.mjs
if errorlevel 1 pause & exit /b 1
echo.
echo Transferez dist\revisstl-bundle.json sur la tablette, puis :
echo   Ma base -^> Panneau Android -^> Importer un paquet .json
pause

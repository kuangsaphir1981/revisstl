@echo off
chcp 65001 >nul
cd /d "%~dp0"
set HOST=0.0.0.0
echo =========================================
echo   RevisSTL - Mode tablette (reseau local)
echo =========================================
echo.
echo   Utilisez l'adresse "Adresse tablette" affichee ci-dessous
echo   dans le panneau Android de l'application.
echo.
node server.mjs --no-open
pause

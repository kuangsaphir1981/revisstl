@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo =========================================
echo   RevisSTL - Construction APK Android
echo =========================================
echo.
node android\build.mjs
if errorlevel 1 (
  echo.
  echo [ECHEC] Verifiez Android SDK et JAVA_HOME.
  pause
  exit /b 1
)
echo.
echo APK prete dans le dossier dist\
pause

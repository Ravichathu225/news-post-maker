@echo off
setlocal EnableExtensions EnableDelayedExpansion
title News Post Maker - Server ^& Auto-Post Background Worker
cd /d "%~dp0"

set "APP_DIR=%~dp0news-post-maker"
set "VENV_PY=%APP_DIR%\venv\Scripts\python.exe"

REM Auto-run setup if virtual environment or puppeteer-core is missing
if not exist "%VENV_PY%" (
    echo [INFO] First-time launch detected ^(venv missing^). Running automatic setup...
    call "%~dp0setup.bat" --no-pause
    if !ERRORLEVEL! NEQ 0 (
        pause
        exit /b 1
    )
)
if not exist "%APP_DIR%\node_modules\puppeteer-core" (
    echo [INFO] Node dependencies missing. Running automatic setup...
    call "%~dp0setup.bat" --no-pause
    if !ERRORLEVEL! NEQ 0 (
        pause
        exit /b 1
    )
)
if not exist "%APP_DIR%\.env" (
    if exist "%APP_DIR%\.env.example" (
        copy /Y "%APP_DIR%\.env.example" "%APP_DIR%\.env" >nul
        echo [INFO] Created news-post-maker\.env from .env.example.
    )
)

REM Check if port 5000 is already running
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo ==============================================================
    echo   News Post Maker is ALREADY running on http://127.0.0.1:5000
    echo   Opening browser window...
    echo ==============================================================
    start "" "http://127.0.0.1:5000"
    if /i not "%~1"=="--no-pause" timeout /t 3 >nul
    exit /b 0
)

echo ==============================================================
echo   Starting News Post Maker ^& Daily Auto-Post Worker...
echo   Web Studio URL : http://127.0.0.1:5000
echo   Press Ctrl+C in this window to stop the server.
echo ==============================================================
echo.

REM Open browser automatically once Flask starts listening on port 5000
if /i not "%~1"=="--no-browser" (
    start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; if (Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue) { Start-Process 'http://127.0.0.1:5000'; break } }"
)

pushd "%APP_DIR%"
"%VENV_PY%" "%APP_DIR%\app.py"
set "EXIT_CODE=%ERRORLEVEL%"
popd

if %EXIT_CODE% NEQ 0 (
    echo.
    echo [ERROR] Server exited with code %EXIT_CODE%.
    pause
)
exit /b %EXIT_CODE%

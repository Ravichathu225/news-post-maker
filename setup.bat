@echo off
setlocal EnableExtensions EnableDelayedExpansion
title News Post Maker - Automatic Setup
cd /d "%~dp0"

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

echo ==============================================================
echo   News Post Maker ^& FB Auto-Poster - Automatic Setup
echo ==============================================================
echo.

REM 1. Locate Python 3.10+
set "PY_CMD="
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if !ERRORLEVEL! EQU 0 set "PY_CMD=python"
)
if not defined PY_CMD (
    where py >nul 2>nul
    if !ERRORLEVEL! EQU 0 (
        py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
        if !ERRORLEVEL! EQU 0 set "PY_CMD=py -3"
    )
)
if not defined PY_CMD (
    echo [ERROR] Python 3.10 or newer was not found in PATH.
    echo         Download Python from: https://www.python.org/downloads/
    echo         ^(Make sure to tick "Add Python to PATH" during installation.^)
    goto :fail
)
for /f "delims=" %%V in ('%PY_CMD% --version 2^>^&1') do set "PY_VER=%%V"
echo [1/6] Found %PY_VER%

REM 2. Locate Node.js & npm
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js was not found in PATH.
    echo         Download Node.js 20+ LTS from: https://nodejs.org/
    goto :fail
)
for /f "delims=" %%N in ('node --version 2^>^&1') do set "NODE_VER=%%N"
echo [2/6] Found Node.js %NODE_VER%

REM 3. Create Python Virtual Environment & Install Python Packages
set "APP_DIR=%~dp0news-post-maker"
set "VENV_PY=%APP_DIR%\venv\Scripts\python.exe"

if not exist "%VENV_PY%" (
    echo [3/6] Creating Python virtual environment in news-post-maker\venv ...
    %PY_CMD% -m venv "%APP_DIR%\venv"
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Failed to create Python virtual environment.
        goto :fail
    )
) else (
    echo [3/6] Python virtual environment already exists.
)

echo       Installing Python dependencies from requirements.txt ...
"%VENV_PY%" -m pip install --upgrade pip --quiet
"%VENV_PY%" -m pip install -r "%APP_DIR%\requirements.txt"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to install Python packages.
    goto :fail
)

echo       Verifying bundled FFmpeg binary for 10s Reel MP4 encoding ...
"%VENV_PY%" -c "import imageio_ffmpeg; print('      FFmpeg ready:', imageio_ffmpeg.get_ffmpeg_exe())"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] FFmpeg verification failed.
    goto :fail
)

REM 4. Install Node.js dependencies for news-post-maker (puppeteer-core)
echo [4/6] Installing Node.js packages in news-post-maker ...
pushd "%APP_DIR%"
call npm install --no-fund --no-audit
set "NPM1_ERR=%ERRORLEVEL%"
popd
if %NPM1_ERR% NEQ 0 (
    echo [ERROR] npm install failed inside news-post-maker.
    goto :fail
)

REM 5. Install Node.js dependencies & directories for fb-poster queue/scheduler
set "POSTER_DIR=%~dp0fb-poster"
if exist "%POSTER_DIR%\package.json" (
    echo [5/6] Installing Node.js packages in fb-poster ...
    pushd "%POSTER_DIR%"
    call npm install --no-fund --no-audit
    set "NPM2_ERR=%ERRORLEVEL%"
    if not exist "content\inbox" mkdir "content\inbox"
    if not exist "content\ready" mkdir "content\ready"
    if not exist "content\done" mkdir "content\done"
    if not exist "data" mkdir "data"
    if not exist "logs" mkdir "logs"
    if not exist "screenshots" mkdir "screenshots"
    popd
    if !NPM2_ERR! NEQ 0 (
        echo [ERROR] npm install failed inside fb-poster.
        goto :fail
    )
) else (
    echo [5/6] Skipping fb-poster ^(folder not present^).
)

REM 6. Initialize .env files safely (never overwrite existing keys)
echo [6/6] Checking environment configuration ^(.env^) ...
if not exist "%APP_DIR%\.env" (
    if exist "%APP_DIR%\.env.example" (
        copy /Y "%APP_DIR%\.env.example" "%APP_DIR%\.env" >nul
        echo       Created news-post-maker\.env from .env.example.
        echo       ^>^> IMPORTANT: Open news-post-maker\.env and add your GROQ_API_KEY and FREENEWSAPI_KEY.
    )
) else (
    echo       news-post-maker\.env already exists ^(kept intact^).
)

if exist "%POSTER_DIR%\.env.example" (
    if not exist "%POSTER_DIR%\.env" (
        copy /Y "%POSTER_DIR%\.env.example" "%POSTER_DIR%\.env" >nul
        echo       Created fb-poster\.env from .env.example.
    )
)

REM Check for Chrome or Edge
set "FOUND_BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "FOUND_BROWSER=Google Chrome"
if not defined FOUND_BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "FOUND_BROWSER=Google Chrome"
if not defined FOUND_BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "FOUND_BROWSER=Google Chrome"
if not defined FOUND_BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "FOUND_BROWSER=Microsoft Edge"
if not defined FOUND_BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "FOUND_BROWSER=Microsoft Edge"

if defined FOUND_BROWSER (
    echo       Detected browser for Puppeteer automation: !FOUND_BROWSER!
) else (
    echo [WARN] Google Chrome / Microsoft Edge not detected in standard paths. Install Chrome for FB Browser Automation.
)

echo.
echo ==============================================================
echo   Setup Complete - Run "run.bat" anytime to launch the app.
echo ==============================================================
if "%NO_PAUSE%"=="0" pause
exit /b 0

:fail
echo.
echo [SETUP FAILED] Please fix the error above and run setup.bat again.
if "%NO_PAUSE%"=="0" pause
exit /b 1

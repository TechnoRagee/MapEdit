@echo off
cd /d "%~dp0"
title AI Image Map Editor - FastAPI AI Backend Service
echo ===================================================
echo Starting FastAPI AI Backend Service...
echo ===================================================
echo.
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8001
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Port 8001 is in use. Falling back to port 8002...
    echo ===================================================
    python -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
)
pause

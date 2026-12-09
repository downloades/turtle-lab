@echo off
chcp 65001 > nul
title Turtle Lab Server

echo ========================================================
echo         🐢 Turtle Lab - Production Server Runner
echo ========================================================
echo.

:: 1. Check Python virtual environment
if not exist "venv\Scripts\python.exe" (
    echo [!] Python venv가 존재하지 않습니다. 생성을 진행합니다...
    python -m venv venv
    call venv\Scripts\activate
    pip install --upgrade pip
    pip install -r backend\requirements.txt greenlet
) else (
    echo [*] Python 가상환경 확인 완료.
)

:: 2. Check and Build Frontend if needed
if not exist "frontend\dist\index.html" (
    echo [*] Frontend 빌드를 진행합니다...
    cd frontend
    call npm install
    call npm run build
    cd ..
) else (
    echo [*] Frontend 빌드 파일 확인 완료.
)

:: 3. Run FastAPI Unified Server
echo.
echo ========================================================
echo [*] Turtle Lab 서버가 포트 8000에서 시작됩니다!
echo [*] 학생 접속 주소 : http://127.0.0.1:8000/
echo [*] 관리자 접속 주소: http://127.0.0.1:8000/admin/login
echo ========================================================
echo.

venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000

pause

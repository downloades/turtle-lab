#!/bin/bash
# ==============================================================================
# Turtle Lab - Linux Production Server Runner
# 바인딩: 127.0.0.1:8012 (기본값)
# 사용법:
#   ./start_production.sh          # 일반 서버 시작 (기존 빌드 및 DB 유지)
#   ./start_production.sh --build  # 프론트엔드 재빌드 후 서버 시작
# ==============================================================================

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

echo "========================================================"
echo "        🐢 Turtle Lab - Linux Production Server"
echo "========================================================"

# 0. 환경변수 파일(.env) 확인 및 로드
if [ -f "$PROJECT_DIR/.env" ]; then
    echo "[*] 환경 설정 파일(.env) 로드 완료"
    set -a
    . "$PROJECT_DIR/.env"
    set +a
fi

# 1. Python 가상환경 확인
if [ ! -d "venv" ]; then
    echo "[*] Python venv 생성 및 의존성 설치를 진행합니다..."
    python3 -m venv venv
    source venv/bin/activate
    pip install --upgrade pip
    pip install -r backend/requirements.txt greenlet
else
    source venv/bin/activate
fi

# 2. 프론트엔드 빌드 (명시적 옵션 --build 또는 dist 부재 시에만 실행)
BUILD_FLAG="${1:-}"
if [ "$BUILD_FLAG" = "--build" ] || [ ! -f "frontend/dist/index.html" ]; then
    echo "[*] 프론트엔드 빌드를 진행합니다..."
    if command -v npm >/dev/null 2>&1; then
        cd frontend
        npm install --silent
        npm run build
        cd "$PROJECT_DIR"
        echo "✔ 프론트엔드 빌드 완료."
    else
        echo "⚠️  npm이 설치되어 있지 않아 프론트엔드 빌드를 건너뜁니다."
    fi
else
    echo "✔ 기존 프론트엔드 빌드 확인 완료 (재빌드가 필요하면 './start_production.sh --build' 실행)"
fi

# 3. Uvicorn 프로덕션 서버 실행 (127.0.0.1:8012 바인딩)
PORT=${PORT:-8012}
HOST=${HOST:-127.0.0.1}

echo "[*] Turtle Lab 프로덕션 서버를 시작합니다 (바인딩: ${HOST}:${PORT})..."
exec python3 -m uvicorn backend.app.main:app --host "${HOST}" --port "${PORT}"

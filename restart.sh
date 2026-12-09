#!/bin/bash
# ==============================================================================
# Turtle Lab - 서버 안전 재시작 스크립트 (GNU Screen 전용)
# 대상: 127.0.0.1:8012 포트 및 Screen 세션 'turtle'만 안전하게 재시작
# 주의: 8000번 서비스 및 Nginx에는 일절 간섭하지 않습니다.
# ==============================================================================

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

PORT=8012

echo "========================================================"
echo "  🔄 Turtle Lab 서버 안전 재시작을 진행합니다..."
echo "========================================================"

# 0. 환경변수 파일(.env) 확인 및 로드
if [ -f "$PROJECT_DIR/.env" ]; then
    echo "[*] 환경 설정 파일(.env) 로드 완료"
    set -a
    . "$PROJECT_DIR/.env"
    set +a
fi

# 1. 새 서버 실행 환경 및 설정 사전 검증 (기존 서버를 내리기 전에 먼저 완벽히 검증)
echo "[1단계] 새 서버 실행 환경 및 보안 설정 사전 점검..."
VENV_DIR="$PROJECT_DIR/venv"
PYTHON_BIN=""

if [ -f "$VENV_DIR/bin/python3" ]; then
    PYTHON_BIN="$VENV_DIR/bin/python3"
elif [ -f "$VENV_DIR/bin/python" ]; then
    PYTHON_BIN="$VENV_DIR/bin/python"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON_BIN="python3"
else
    echo "❌ [중단] Python 실행 환경을 찾을 수 없어 재시작을 진행하지 않습니다."
    echo "   - 기존 실행 중인 서버를 보호하기 위해 재시작을 중단합니다."
    exit 1
fi

CHECK_SCRIPT="
import sys
try:
    import uvicorn, fastapi, pydantic, jwt, sqlalchemy
    from backend.app.config import settings, KNOWN_INSECURE_SECRET_KEYS
    
    app_env = getattr(settings, 'APP_ENV', '').lower()
    secret = getattr(settings, 'SECRET_KEY', '').strip()
    cookie_sec = getattr(settings, 'COOKIE_SECURE', False)
    
    errors = []
    if app_env == 'production':
        if not secret or secret in KNOWN_INSECURE_SECRET_KEYS:
            errors.append('SECRET_KEY가 설정되지 않았거나 기본/취약한 키가 사용되었습니다.')
        elif len(secret) < 16:
            errors.append('SECRET_KEY 길이가 너무 짧습니다. (최소 32자 이상 권장)')
        if not cookie_sec:
            errors.append('운영 환경(APP_ENV=production)에서는 COOKIE_SECURE가 True여야 합니다.')
    else:
        if not secret:
            errors.append('SECRET_KEY가 비어있습니다.')
            
    if errors:
        for err in errors:
            sys.stderr.write(f'[ERROR] {err}\n')
        sys.exit(1)
        
    sys.stdout.write(f'[OK] 설정 검증 통과 (환경: {app_env}, COOKIE_SECURE: {cookie_sec}, 비밀키: 등록 완료 [길이: {len(secret)}자])\n')
    sys.exit(0)
except Exception as e:
    sys.stderr.write(f'[ERROR] 설정 로드 실패: {e}\n')
    sys.exit(1)
"

if ! "$PYTHON_BIN" -c "$CHECK_SCRIPT"; then
    echo "❌ [중단] 새 서버 설정 검증에 실패했습니다."
    echo "   - 기존 실행 중인 서버를 종료하지 않고 안전하게 유지합니다."
    echo "   - .env 파일의 SECRET_KEY 설정 및 의존성을 점검한 후 다시 시도하세요."
    exit 1
fi
echo "✔ 실행 환경 및 보안 설정 사전 점검 완료"
echo ""

# 2. 기존 서버 안전 종료 (stop.sh 실행)
echo "[2단계] 기존 Turtle Lab 서버 안전 종료 진행..."
if [ ! -f "$PROJECT_DIR/stop.sh" ]; then
    echo "❌ [오류] stop.sh 스크립트가 존재하지 않습니다."
    exit 1
fi

if ! bash "$PROJECT_DIR/stop.sh"; then
    echo "❌ [중단] 기존 서버 정상 종료에 실패했습니다."
    echo "   - 안전을 위해 새 서버를 시작하지 않고 작업을 중단합니다."
    echo "   - 'screen -r turtle' 명령으로 프로세스를 직접 확인해주세요."
    exit 1
fi

# 3. 포트 8012 해제 재검증
echo "[3단계] 포트 $PORT 해제 재검증 중..."
sleep 1

get_listen_pid() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1
    elif command -v ss >/dev/null 2>&1; then
        ss -tulpn 2>/dev/null | grep -E ":$PORT\b" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -n 1
    fi
}

REMAINING_PID="$(get_listen_pid)"
if [ -n "$REMAINING_PID" ]; then
    echo "❌ [오류] 포트 $PORT가 여전히 점유되어 있습니다. (PID: $REMAINING_PID)"
    echo "   - 새 서버를 시작하지 않고 중단합니다."
    exit 1
fi

# 4. 새 서버 시작 (start.sh 실행)
echo "[4단계] 새 Turtle Lab 서버 시작 진행..."
if [ ! -f "$PROJECT_DIR/start.sh" ]; then
    echo "❌ [오류] start.sh 스크립트가 존재하지 않습니다."
    exit 1
fi

if ! bash "$PROJECT_DIR/start.sh"; then
    echo "❌ [오류] 새 서버 시작에 실패했습니다."
    echo "   - 복구 방법:"
    echo "     1) 'screen -r turtle' 명령으로 오류 로그를 확인하세요."
    echo "     2) 원인 해결 후 './start.sh'를 다시 실행하세요."
    exit 1
fi

# 5. 재시작 후 최종 상태 점검
echo ""
echo "[5단계] 재시작 후 최종 상태 확인..."
if [ -f "$PROJECT_DIR/status.sh" ]; then
    bash "$PROJECT_DIR/status.sh"
fi

echo "========================================================"
echo "✅ Turtle Lab 서버 안전 재시작이 성공적으로 완료되었습니다."
echo "========================================================"

#!/bin/bash
# ==============================================================================
# Turtle Lab - 서버 시작 스크립트 (GNU Screen 전용)
# 포트: 127.0.0.1:8012 (외부 직접 노출 차단, Nginx 전용)
# 주의: 8000번 포트 및 다른 Python/Screen 세션에는 일절 간섭하지 않습니다.
# ==============================================================================

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

SESSION_NAME="turtle"
PORT=8012
HOST="127.0.0.1"

echo "========================================================"
echo "  🐢 Turtle Lab 서버 시작 (포트: $PORT, 세션: $SESSION_NAME)"
echo "========================================================"

# 1. 8012번 포트에서 TCP LISTEN 상태인 PID 확인 함수
get_listen_pid() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1
    elif command -v ss >/dev/null 2>&1; then
        ss -tulpn 2>/dev/null | grep -E ":$PORT\b" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -n 1
    fi
}

# 2. 프로세스 검증 함수
verify_turtle_process() {
    local pid="$1"
    [ -z "$pid" ] && return 1

    local cmd=""
    local cwd=""

    if [ -d "/proc/$pid" ]; then
        [ -r "/proc/$pid/cmdline" ] && cmd="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
        [ -e "/proc/$pid/cwd" ] && cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
    fi

    if [ -z "$cmd" ] && command -v ps >/dev/null 2>&1; then
        cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
    fi

    local has_app_module=false
    if echo "$cmd" | grep -qE "backend(\.app|\/app)\.main"; then
        has_app_module=true
    fi

    local has_valid_path=false
    if [ -n "$cwd" ] && { [ "$cwd" = "$PROJECT_DIR" ] || echo "$cwd" | grep -q "turtle-lab"; }; then
        has_valid_path=true
    elif echo "$cmd" | grep -qE "(turtle-lab|turtle_lab)"; then
        has_valid_path=true
    fi

    if [ "$has_app_module" = true ] && [ "$has_valid_path" = true ]; then
        return 0
    else
        return 1
    fi
}

LISTEN_PID="$(get_listen_pid)"
SCREEN_EXISTS=false
if screen -ls 2>/dev/null | grep -qE "[0-9]+\.${SESSION_NAME}[[:space:]]"; then
    SCREEN_EXISTS=true
fi

# 3. 8012번 포트 중복 실행 방지
if [ -n "$LISTEN_PID" ]; then
    if verify_turtle_process "$LISTEN_PID"; then
        echo "ℹ  [알림] Turtle Lab 서버가 이미 정상 실행 중입니다. (PID: $LISTEN_PID, 세션: $SESSION_NAME)"
        echo "   - 서버를 재시작하려면 './restart.sh'를 실행하세요."
        echo "   - 상태를 확인하려면 './status.sh'를 실행하세요."
        exit 0
    else
        CMD_INFO="$(ps -p "$LISTEN_PID" -o command= 2>/dev/null || tr '\0' ' ' < "/proc/$LISTEN_PID/cmdline" 2>/dev/null || echo '확인 불가')"
        echo "❌ [오류] 8012번 포트가 다른 프로세스(PID: $LISTEN_PID)에 의해 점유되어 있습니다."
        echo "   - 실행 중인 명령어: $CMD_INFO"
        echo "   - 포트 충돌을 확인하고 해당 프로세스를 먼저 조치하세요."
        exit 1
    fi
fi

# 4. Screen 세션이 이미 존재하는 경우 (함부로 삭제하지 않고 안내)
if [ "$SCREEN_EXISTS" = true ]; then
    echo "⚠️  [주의] Screen 세션 '$SESSION_NAME'이 이미 존재합니다."
    echo "   - 8012번 포트에서 서버가 돌지 않는 상태이므로, 이전 작업 화면이나 터미널이 남아있을 수 있습니다."
    echo "   - 확인 방법: 'screen -r $SESSION_NAME' 명령으로 세션에 들어가 상태를 확인하세요."
    echo "   - 세션 정리 후 재시작 방법:"
    echo "     1) 'screen -r $SESSION_NAME' 접속 후 'exit'를 입력해 닫거나,"
    echo "     2) 터미널에서 './stop.sh'를 실행하여 세션을 정리한 후 다시 './start.sh'를 실행하세요."
    exit 1
fi

# 5. 환경변수 파일(.env) 확인 및 로드
if [ -f "$PROJECT_DIR/.env" ]; then
    echo "[*] 환경 설정 파일(.env) 로드 완료"
    set -a
    . "$PROJECT_DIR/.env"
    set +a
fi

# 6. Python 가상환경 및 설정 사전 검증
VENV_DIR="$PROJECT_DIR/venv"
PYTHON_BIN=""

if [ -f "$VENV_DIR/bin/python3" ]; then
    PYTHON_BIN="$VENV_DIR/bin/python3"
elif [ -f "$VENV_DIR/bin/python" ]; then
    PYTHON_BIN="$VENV_DIR/bin/python"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON_BIN="python3"
else
    echo "❌ [오류] Python 실행 환경을 찾을 수 없습니다."
    exit 1
fi

echo "[*] Python 실행 환경 확인: $PYTHON_BIN"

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
    echo "❌ [오류] 서버 시작 전 설정 검증에 실패했습니다."
    echo "   - .env 파일의 SECRET_KEY 설정 및 의존성을 점검한 후 다시 시도하세요."
    exit 1
fi
echo "✔ 실행 환경 및 보안 설정 점검 완료"

# 7. Screen 세션에서 Uvicorn 백엔드 실행 (127.0.0.1:8012 바인딩)
echo "[*] Screen 세션 '$SESSION_NAME'에서 서버를 시작합니다 (바인딩: $HOST:$PORT)..."
screen -dmS "$SESSION_NAME" bash -c "cd '$PROJECT_DIR' && [ -f .env ] && set -a && . .env && set +a; [ -f venv/bin/activate ] && source venv/bin/activate; exec $PYTHON_BIN -m uvicorn backend.app.main:app --host $HOST --port $PORT"

# 8. Health API 응답 검증 (http://127.0.0.1:8012/api/health)
echo "[*] 서버 기동 및 Health API 응답 대기 중..."
HEALTH_SUCCESS=false

for i in {1..8}; do
    sleep 1
    CURR_PID="$(get_listen_pid)"
    if [ -n "$CURR_PID" ]; then
        if command -v curl >/dev/null 2>&1; then
            HEALTH_OUTPUT="$(curl -s --max-time 2 "http://$HOST:$PORT/api/health" 2>/dev/null || true)"
            if echo "$HEALTH_OUTPUT" | grep -iq '"status"[[:space:]]*:[[:space:]]*"ok"'; then
                HEALTH_SUCCESS=true
                break
            fi
        else
            HEALTH_SUCCESS=true
            break
        fi
    fi
    echo "   ... 기동 확인 중 ($i/8초)"
done

FINAL_PID="$(get_listen_pid)"

if [ "$HEALTH_SUCCESS" = true ] && [ -n "$FINAL_PID" ]; then
    echo "✅ Turtle Lab 서버가 성공적으로 시작되었습니다!"
    echo "   - 바인딩 주소: http://$HOST:$PORT (Nginx 프록시 보호)"
    echo "   - 프로세스 PID: $FINAL_PID"
    echo "   - Screen 세션명: $SESSION_NAME"
    echo "   - 로그 확인 명령: screen -r $SESSION_NAME"
    exit 0
elif [ -n "$FINAL_PID" ]; then
    echo "⚠️  [안내] 서버 프로세스(PID: $FINAL_PID)는 시작되었으나, 8초 이내에 Health API 응답 확인이 지연되었습니다."
    echo "   - 초기 DB 검사 또는 마이그레이션 작업으로 인해 준비 중일 수 있습니다."
    echo "   - 잠시 후 './status.sh'로 상태를 확인하거나, 'screen -r $SESSION_NAME'으로 실행 로그를 확인하세요."
    exit 0
else
    echo "❌ [오류] 서버 시작에 실패했습니다. (8012번 포트 미점유)"
    echo "   - 오류 원인 확인: 'screen -r $SESSION_NAME' 명령으로 실행 화면의 오류 메시지를 확인하세요."
    exit 1
fi

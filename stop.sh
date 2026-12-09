#!/bin/bash
# ==============================================================================
# Turtle Lab - 서버 안전 종료 스크립트 (GNU Screen 전용)
# 대상: 127.0.0.1:8012 포트에서 LISTEN 중인 Turtle Lab Uvicorn 프로세스
# 주의: 8000번 포트, Nginx, 다른 Python/Screen 세션에는 일절 간섭하지 않습니다.
# ==============================================================================

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

SESSION_NAME="turtle"
PORT=8012

echo "========================================================"
echo "  🐢 Turtle Lab 서버 안전 종료 (포트: $PORT)"
echo "========================================================"

# 1. 8012번 포트에서 TCP LISTEN 상태인 PID만 정밀 추출
get_listen_pid() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1
    elif command -v ss >/dev/null 2>&1; then
        ss -tulpn 2>/dev/null | grep -E ":$PORT\b" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -n 1
    fi
}

# 2. 실행 명령어 및 실제 작업 경로(/home/ubuntu/turtle-lab) 정밀 검증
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

# 8012번 서버 프로세스가 실행 중이지 않은 경우
if [ -z "$LISTEN_PID" ]; then
    echo "ℹ  [알림] 8012번 포트에서 실행 중인 Turtle Lab 서버 프로세스가 없습니다."
    
    # Screen 세션이 남아있는지 확인만 하고 강제 종료하지 않음
    if screen -ls 2>/dev/null | grep -qE "[0-9]+\.${SESSION_NAME}[[:space:]]"; then
        echo "   - Screen 세션 '$SESSION_NAME'이 존재합니다. (터미널 쉘 또는 로그 화면일 수 있음)"
        echo "   - Screen 화면을 확인하려면 'screen -r $SESSION_NAME'을 실행하세요."
        echo "   - 필요 시 세션 내부에서 'exit'를 입력하여 정리할 수 있습니다."
    fi
    exit 0
fi

# 3. 8012번 프로세스 정밀 검증
echo "[*] 포트 $PORT LISTEN 프로세스 확인 (PID: $LISTEN_PID)"

if ! verify_turtle_process "$LISTEN_PID"; then
    CMD_INFO="$(ps -p "$LISTEN_PID" -o command= 2>/dev/null || tr '\0' ' ' < "/proc/$LISTEN_PID/cmdline" 2>/dev/null || echo '확인 불가')"
    echo "❌ [오류] 8012번 포트를 점유 중인 프로세스(PID: $LISTEN_PID)가 Turtle Lab으로 정확히 식별되지 않습니다."
    echo "   - 실행 명령: $CMD_INFO"
    echo "   - 타 서비스 보호를 위해 프로세스를 종료하지 않고 안전하게 중단합니다."
    exit 1
fi

# 4. 정상 종료 신호(SIGTERM / kill -15) 전송
echo "[*] Turtle Lab Uvicorn 프로세스 검증 완료. 정상 종료 신호(SIGTERM)를 전송합니다..."
kill -15 "$LISTEN_PID" 2>/dev/null || true

# 최대 8초간 정상 종료 확인
SHUTDOWN_SUCCESS=false
for i in {1..8}; do
    if kill -0 "$LISTEN_PID" 2>/dev/null; then
        echo "   ... 종료 대기 중 ($i/8초)"
        sleep 1
    else
        SHUTDOWN_SUCCESS=true
        break
    fi
done

# 자동 kill -9 금지
if [ "$SHUTDOWN_SUCCESS" = false ]; then
    echo "❌ [오류] 프로세스(PID: $LISTEN_PID)가 제한 시간(8초) 내에 정상 종료되지 않았습니다."
    echo "   - 학생 요청 처리 중이거나 데이터베이스 작업 중일 수 있습니다."
    echo "   - 안전을 위해 강제 종료(kill -9)를 실행하지 않았습니다."
    echo "   - 'screen -r $SESSION_NAME' 명령으로 서버 콘솔 상태를 확인해주세요."
    exit 1
fi

# 5. Screen 세션 상태 확인 (프로세스 종료 시 Screen이 함께 자동 종료됐는지 확인)
sleep 1
if screen -ls 2>/dev/null | grep -qE "[0-9]+\.${SESSION_NAME}[[:space:]]"; then
    # Screen 세션이 여전히 남아있는 경우에만 정리
    screen -S "$SESSION_NAME" -X quit 2>/dev/null || true
    sleep 1
    screen -wipe >/dev/null 2>&1 || true
fi

# 6. 최종 포트 해제 검증
FINAL_CHECK="$(get_listen_pid)"
if [ -z "$FINAL_CHECK" ]; then
    echo "✅ Turtle Lab 서버(포트 $PORT)가 안전하게 종료되었습니다."
    exit 0
else
    echo "❌ [오류] 포트 $PORT가 여전히 점유되어 있습니다. (PID: $FINAL_CHECK)"
    exit 1
fi

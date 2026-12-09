#!/bin/bash
# ==============================================================================
# Turtle Lab - 서버 상태 및 포트 모니터링 스크립트 (완전한 읽기 전용)
# 대상: 127.0.0.1:8012 및 Screen 세션 'turtle' 상태 점검
# 주의: 임시 파일을 생성하지 않으며, 어떤 프로세스도 변경/종료하지 않습니다.
# ==============================================================================

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SESSION_NAME="turtle"
PORT=8012
HOST="127.0.0.1"

echo "========================================================"
echo "        🐢 Turtle Lab 서버 상태 모니터링 보고서"
echo "========================================================"
echo "점검 시각: $(date '+%Y-%m-%d %H:%M:%S')"
echo ""

# 1. Screen 세션 확인 (읽기 전용)
echo "[1] GNU Screen 세션 확인:"
SCREEN_INFO="$(screen -ls 2>/dev/null | grep -E "[0-9]+\.${SESSION_NAME}[[:space:]]" || true)"
if [ -n "$SCREEN_INFO" ]; then
    echo "  ✔ Screen 세션 '$SESSION_NAME'이 활성화되어 있습니다."
    echo "    - 세션 정보: $SCREEN_INFO"
    echo "    - 접속 명령어: screen -r $SESSION_NAME"
else
    echo "  ✖ Screen 세션 '$SESSION_NAME'이 존재하지 않습니다."
fi
echo ""

# 2. 포트 8012 TCP LISTEN 및 프로세스 점검 (읽기 전용)
echo "[2] Turtle Lab (포트 $PORT) 네트워크 바인딩 상태:"

get_listen_pid() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1
    elif command -v ss >/dev/null 2>&1; then
        ss -tulpn 2>/dev/null | grep -E ":$PORT\b" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -n 1
    fi
}

LISTEN_PID="$(get_listen_pid)"

if [ -n "$LISTEN_PID" ]; then
    echo "  ✔ 포트 $PORT가 정상적으로 LISTEN 중입니다. (PID: $LISTEN_PID)"

    # 프로세스 상세 정보 (ps)
    if command -v ps >/dev/null 2>&1; then
        PROC_DETAIL="$(ps -p "$LISTEN_PID" -o pid,user,%cpu,%mem,etime,command | tail -n +2)"
        echo "    - 프로세스 정보: $PROC_DETAIL"
    fi

    # 바인딩 IP 주소 확인 (127.0.0.1 여부)
    SOCKET_INFO="$(ss -tulpn 2>/dev/null | grep -E ":$PORT\b" || netstat -tuln 2>/dev/null | grep -E ":$PORT\b" || true)"
    if [ -n "$SOCKET_INFO" ]; then
        if echo "$SOCKET_INFO" | grep -q "127.0.0.1:$PORT"; then
            echo "    - 🔒 보안 바인딩: 127.0.0.1 (외부 직접 접근 차단, Nginx 프록시 보호 중)"
        elif echo "$SOCKET_INFO" | grep -q "0.0.0.0:$PORT"; then
            echo "    - ⚠️  외부 바인딩: 0.0.0.0 (외부 포트 노출 상태 - 127.0.0.1 전환 권장)"
        else
            echo "    - 소켓 바인딩: $SOCKET_INFO"
        fi
    fi
else
    echo "  ✖ 포트 $PORT가 닫혀 있거나 Uvicorn 프로세스가 실행 중이지 않습니다."
fi
echo ""

# 3. 백엔드 Health API HTTP 검증 (메모리 내 처리, 임시 파일 일절 미생성)
echo "[3] 백엔드 Health API 응답 테스트 (http://$HOST:$PORT/api/health):"
if command -v curl >/dev/null 2>&1; then
    # curl 결과를 메모리 변수에 저장하고 HTTP 상태 코드와 본문을 분리
    RAW_RESPONSE="$(curl -s --max-time 3 -w "\n%{http_code}" "http://$HOST:$PORT/api/health" 2>/dev/null || echo "000")"
    HTTP_CODE="$(echo "$RAW_RESPONSE" | tail -n 1)"
    HTTP_BODY="$(echo "$RAW_RESPONSE" | sed '$d')"

    if [ "$HTTP_CODE" = "200" ] && echo "$HTTP_BODY" | grep -iq '"status"[[:space:]]*:[[:space:]]*"ok"'; then
        echo "  ✔ API 응답 정상 (HTTP $HTTP_CODE): $HTTP_BODY"
    elif [ "$HTTP_CODE" != "000" ] && [ -n "$HTTP_BODY" ]; then
        echo "  ⚠️  API 응답 수신 (HTTP $HTTP_CODE): $HTTP_BODY"
    else
        echo "  ✖ Health API 응답 없음 (HTTP $HTTP_CODE - 서버 미기동 또는 응답 지연)"
    fi
else
    echo "  ℹ curl 도구가 없어 HTTP 테스트를 건너뜁니다."
fi
echo ""

# 4. 별도 웹사이트(8000번 포트) 격리 상태 점검 (읽기 전용)
echo "[4] 별도 웹사이트 (포트 8000) 보호 상태 (읽기 전용 점검):"
get_8000_pid() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:8000 -sTCP:LISTEN -t 2>/dev/null | head -n 1
    elif command -v ss >/dev/null 2>&1; then
        ss -tulpn 2>/dev/null | grep -E ":8000\b" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -n 1
    fi
}

PID_8000="$(get_8000_pid)"
if [ -n "$PID_8000" ]; then
    echo "  ✔ 포트 8000 서비스가 독립적으로 정상 실행 중입니다. (PID: $PID_8000)"
    echo "    - 8000번 서비스는 Turtle Lab 작업 시 일절 영향을 받지 않습니다."
else
    echo "  ℹ 포트 8000 서비스: 현재 미실행 또는 별도 포트 구성"
fi

echo "========================================================"

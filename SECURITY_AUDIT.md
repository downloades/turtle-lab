# Turtle-Lab 보안 점검 및 보안 강화 감사 보고서 (SECURITY AUDIT)

- **점검 일자**: 2026-10-08
- **대상 프로젝트**: `turtle-lab` (FastAPI + SQLite + React 19 + Monaco Editor + WebSocket)
- **운영 환경**: Ubuntu / Nginx Reverse Proxy / Cloudflare / HTTPS (`turtle.cdoeroom.cloud`)
- **실습 환경 특성**: 학교 컴퓨터실 단일 공인 IP(NAT) 환경에서 35명 이상의 학생 동시 실습 및 1~2명의 교사/관리자 운영

---

## 1. 개요 및 위협 모델 (Threat Model)

본 보안 점검은 기존 정상 기능(35명 동시 수업, 실시간 학생 모니터링, 코드 실행 및 제출, 갤러리 전시 등)을 완벽히 유지하면서, 학교 컴퓨터실 환경에서 발생할 수 있는 주요 웹 취약점 및 어뷰징 위협을 선제적으로 차단하고 강화하는 것을 목적으로 수행되었습니다.

### 주요 위협 시나리오 및 대응
1. **학교 컴퓨터실 단일 IP(NAT) 오탐 방지**: 35명 이상의 학생이 동일한 외부 IP에서 동시 접속/로그인할 때 IP 기반 일괄 차단(False Positive)으로 수업이 중단되지 않도록 **학번 단위 세부 제한**과 **여유 있는 IP 상한선(300회/분)**으로 설계.
2. **관리자 권한 도용 및 IDOR**: 학생이 개발자도구(F12), curl, 스크립트 등을 통해 관리자 API를 직접 호출하거나 다른 학생의 학번을 변조하여 타인의 코드/과제를 열람 및 변조하는 행위를 백엔드 세션 기반으로 원천 차단.
3. **무차별 대입(Brute-force) 공격 및 실시간 경보**: 관리자 계정 및 특정 학생 학번에 대한 연속 5회 이상 로그인 실패 시 관리자 대시보드로 실시간 보안 경보(WebSocket)를 즉각 전파.
4. **악성 파일 업로드 및 Path Traversal**: 상위 디렉터리 탐색(`../`) 및 위장된 악성 파일(SVG, HTML, EXE) 업로드를 차단하기 위해 UUID 파일명 생성 및 파일 매직 바이트(Magic Bytes) 서명 검증 적용.
5. **DDoS 및 스팸 저장**: 학생 코드 저장/실행 스팸(0.2초 쿨다운, 60회/분) 및 대용량 코드(64 KiB 초과) 전송 차단.

---

## 2. API Endpoint 역할 분류 및 권한 매트릭스

| 엔드포인트 분류 | Endpoint Prefix / Path | 인증 / 권한 요구사항 | 비인가/오류 시 응답 |
|---|---|---|---|
| **PUBLIC** | `/api/auth/student/login` | 누구나 학번+이름으로 로그인 요청 가능 (Rate Limit 적용) | 401 / 429 |
| **PUBLIC** | `/api/auth/admin/login` | 관리자 ID+비밀번호 로그인 요청 가능 (Rate Limit 적용) | 401 / 429 |
| **PUBLIC** | `/api/auth/student/logout`, `/api/auth/admin/logout` | 세션/쿠키 종료 | 200 |
| **STUDENT** | `/api/student/*` (`/activity/current`, `/status`, `/help-request` 등) | 유효한 학생 세션 (`require_student`) | 401 (미로그인), 403 (비활성) |
| **STUDENT** | `/api/work/*` (`/save`, `/{activity_id}/{lesson_id}`, `/revisions`) | 유효한 학생 세션 (`require_student`, 본인 ID 고정) | 401 / 403 / 413 / 429 |
| **STUDENT / ADMIN** | `/api/gallery/*` (`/submit`, `/list`, `/like`, `/publish`) | 학생(제출/조회/좋아요), 관리자(공개 승인/삭제) | 401 / 403 / 413 |
| **ADMIN** | `/api/admin/*` (전체 서브 라우트 일체) | 유효한 관리자 토큰/세션 (`get_current_admin` 라우터 레벨 일괄 적용) | 401 (미로그인), 403 (학생 세션) |
| **WEBSOCKET** | `/ws` | 학생 세션 토큰 또는 관리자 JWT 토큰 검증 | 4001 / 4003 / Close |

---

## 3. 보안 점검 항목 및 조치 상세

### 3.1. Production 환경 OpenAPI / Swagger 비활성화
- **조치 내용**: `backend/app/config.py`의 `APP_ENV`가 `production`일 경우 FastAPI 생성 시 `docs_url=None`, `redoc_url=None`, `openapi_url=None`으로 자동 설정.
- **추가 방어**: SPA Catch-all 라우터에서도 프로덕션 환경 시 `/docs`, `/redoc`, `/openapi.json` 경로 요청에 대해 `404 Not Found`를 명시적으로 반환.
- **검증**: `pytest`를 통해 Production 모드에서 `/docs`, `/redoc`, `/openapi.json` 모두 404 반환 확인.

### 3.2. 관리자(ADMIN) 권한 검증 전면 점검 및 Router-level 강제
- **조치 내용**: 
  - `backend/app/routers/admin.py`에 `dependencies=[Depends(get_current_admin)]`를 적용하여 모든 하위 관리자 API에 대해 권한 검증을 강제.
  - 학생 세션을 소지한 사용자가 관리자 API를 직접 호출할 경우 명시적으로 **403 Forbidden** (`관리자 권한이 필요합니다.`) 반환.
  - 비인가 요청에 대해서는 **401 Unauthorized** 반환.
  - 클라이언트가 임의로 전송하는 `is_admin`, `role` 등의 Body/Query 파라미터를 일절 신뢰하지 않으며, 암호화된 관리자 JWT 및 DB 레코드(`Admin`) 존재 여부로만 검증.

### 3.3. 학생 권한 및 IDOR (Insecure Direct Object Reference) 방어
- **조치 내용**:
  - 학생 작업물 저장/조회(`POST /api/work/save`, `GET /api/work/{activity_id}/{lesson_id}`), 과제 제출(`POST /api/gallery/submit`), 채점 요청 등 모든 학생 엔드포인트에서 클라이언트 파라미터가 아닌 `current_student.id` 세션 컨텍스트만을 사용하여 DB를 쿼리/저장.
  - 학생 A가 요청 파라미터나 URL을 조작하더라도 다른 학생 B의 코드, 리비전, 진행도에 접근할 수 없도록 격리.

### 3.4. 파일 경로 조작(Path Traversal) 방어 및 안전한 파일 저장
- **조치 내용**:
  - 사용자가 제공하는 임의의 파일명/경로(`filename`, `folder`, `path` 등)를 서버 파일시스템 경로로 결합하는 구조를 원천 배제.
  - 저장 시 `uuid.uuid4().hex` 기반 고유 파일명을 서버에서 직접 생성 (`/uploads/previews/<uuid>.png` 또는 `.jpg`).
  - `pathlib.Path.resolve()` 및 `is_relative_to(BASE_UPLOAD_DIR)` 검사를 통해 지정된 디렉터리 외부로의 이탈을 완벽 차단.

### 3.5. 학생 Python 코드 크기 및 입력값 검증 (DoS / XSS 방지)
- **조치 내용**:
  - Python 실습 코드는 정상적인 주석/특수문자를 보존하되, 크기를 `MAX_CODE_SIZE` (64 KiB)로 엄격히 제한 (초과 시 `413 Payload Too Large`).
  - 작품명(`title`: 최대 100자), 작품 설명(`description`: 최대 2,000자), 학번(5자리 숫자), 학생 이름(`^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ\s]+$`) 등 모든 입력 스키마에 Pydantic 정규식 및 길이 제한 적용.
  - 프론트엔드 React 컴포넌트 전반에 걸쳐 `dangerouslySetInnerHTML`을 사용하지 않고 텍스트 노드로 안전하게 렌더링.

### 3.6. 미리보기 이미지(Preview) 업로드 유효성 검사
- **조치 내용**:
  - 업로드 크기를 `MAX_PREVIEW_SIZE` (5 MiB)로 제한.
  - 파일 확장자나 Base64 헤더 문자열만 믿지 않고, 파일 바이너리의 매직 바이트 서명을 직접 검증:
    - **PNG**: `\x89PNG\r\n\x1a\n`
    - **JPEG**: `\xff\xd8\xff`
  - 위조된 SVG, HTML, 실행 파일(EXE/ELF) 등의 업로드를 즉각 차단.

### 3.7. 학교 컴퓨터실 환경 맞춤형 다계층 처리율 제한 (Rate Limiting)
- **조치 내용**:
  - 메모리 기반 슬라이딩 윈도우(Sliding Window) 알고리즘 적용 (`backend/app/rate_limiter.py`).
  - **프록시 헤더 인식**: Cloudflare (`CF-Connecting-IP`), Nginx (`X-Forwarded-For`), `X-Real-IP`를 안전하게 파싱하여 실제 클라이언트 IP 식별.
  - **다계층 제한 정책**:
    1. **관리자 로그인**: 동일 IP+사용자명 기준 1분당 5회 / 15분당 20회 초과 시 차단 (429).
    2. **학생 로그인**: 동일 학번 기준 1분당 10회 / 15분당 30회 제한 (단일 학번 브루트포스 차단) + 단일 IP 기준 1분당 300회 여유 한도 (학교 35명 동시 접속 정상 보장).
    3. **코드 저장/실행**: 학생당 1분당 60회 + 연속 요청 간 최소 0.2초 쿨다운 (단축키 스팸 차단).
    4. **관리자 데이터 Export**: 1분당 10회 제한.
  - **[보안 플러스 기능] 실시간 침입 경보 (Security Alert Broadcasting)**:
    - 동일 학번 또는 관리자 계정에 대해 **5회 이상 연속 로그인 실패** 발생 시, 시스템 이벤트 로그(`EventLog`)에 기록됨과 동시에 연결된 모든 관리자 웹소켓(`ws_manager.broadcast_to_admins`)으로 클라이언트 IP, 시도 학번, 학생 이름이 포함된 실시간 보안 경보(`security_alert`)가 즉시 전송됩니다.

### 3.8. 웹소켓(WebSocket) 보안
- **조치 내용**:
  - 핸드셰이크 시 학생 세션 토큰 및 관리자 JWT 검증.
  - 학생 세션의 만료 및 활성(`active`) 상태를 상시 검증.
  - 수신 메시지 크기 64 KiB 초과 시 연결 즉시 종료 (`4009 Message Too Big`).
  - 학생 웹소켓을 통한 관리자 브로드캐스트/공지 등 권한 상승 명령 실행 차단.

### 3.9. 세션 및 쿠키 보안 / 에러 응답 정제
- **조치 내용**:
  - 세션 토큰은 암호학적으로 안전한 `secrets.token_urlsafe(32)`로 생성.
  - 쿠키 설정 시 `httponly=True`, `samesite="lax"`, 프로덕션 시 `secure=True` 적용.
  - 로그인 시 기존 세션을 폐기하고 새 토큰을 발급하여 세션 고정(Session Fixation) 방어.
  - 서버 내부 예외(Unhandled Exception) 발생 시 파일 경로, 스택 트레이스, DB 정보 노출을 차단하는 전역 예외 핸들러 등록.

### 3.10. 전체 시스템 활동 감사 로그(Audit Log) 및 6개월 수명 주기 관리
- **조치 내용**:
  - 학생 접속/종료, 중복 로그인 시도, 강제 세션 전환, 코드 실행, 과제 채점, 최종 제출, 보안 경보, 관리자 작업 일체를 비동기 논블로킹 방식으로 `EventLog` 테이블에 기록.
  - **로그 보관 정책**: 알림(로그) 기록 일시 기준 최근 6개월(180일) 보관 원칙 적용.
  - **Excel 호환 CSV 스트리밍**: 관리자가 특정 날짜 범위(`start_date` ~ `end_date`)를 선택하여 UTF-8 BOM(한글 깨짐 방지) CSV 파일로 백업할 수 있는 전용 엔드포인트(`GET /api/admin/logs/export`) 구현.
  - **오래된 로그 안전 정리**: 180일 경과 로그 원클릭 일괄 정리(`POST /api/admin/logs/purge-older-than-6-months`) 지원 및 해당 정리 작업 자체도 감사 추적을 위해 관리자 활동 로그(`admin_action`)로 즉시 기록.

### 3.11. 학생 브라우저 3중 DevTools 차단 및 안티 디버깅(Anti-Debugging)
- **조치 내용**:
  - **1계층 (단축키/마우스 차단)**: F12, Ctrl+Shift+I/J/C, 마우스 우클릭 콘텍스트 메뉴 전면 차단.
  - **2계층 (실시간 뷰포트 지오메트리 & 논블로킹 감지)**: 크롬 메뉴(더보기 > 도구 더보기 > 개발자 도구)로 우회 진입할 경우 resize 이벤트 및 뷰포트 크기 차이를 즉시(0ms) 감지하여 전체 화면 보안 경고 오버레이 및 배경 블러 처리를 활성화하고 개발자 도구 종료 시 자동 복귀.
  - **3계층 (학생 콘솔 무력화)**: 학생 화면 진입 시 `console.log`, `console.info`, `console.warn`, `console.error`를 안전한 더미 함수로 덮어씌워 내부 구조 노출을 억제.

---

## 4. 자동화 보안 테스트 결과

`pytest`를 통해 구축된 총 20개의 통합 및 단위 보안 테스트를 실행하여 100% 통과를 확인하였습니다.

```bash
============================= test session starts =============================
platform win32 -- Python 3.13.9, pytest-9.1.1, pluggy-1.6.0
rootdir: C:\Users\user\.gemini\antigravity\scratch\turtle-lab
collected 20 items

backend/tests/test_event_logs.py::test_event_logger_and_api PASSED       [  5%]
backend/tests/test_security_audit.py::test_01_production_openapi_disabled PASSED [ 10%]
backend/tests/test_security_audit.py::test_02_unauthenticated_admin_api PASSED [ 15%]
backend/tests/test_security_audit.py::test_03_student_accessing_admin_api_forbidden PASSED [ 20%]
backend/tests/test_security_audit.py::test_04_valid_admin_access PASSED  [ 25%]
backend/tests/test_security_audit.py::test_05_idor_protection PASSED     [ 30%]
backend/tests/test_security_audit.py::test_06_path_traversal_defense PASSED [ 35%]
backend/tests/test_security_audit.py::test_07_xss_stored_plain_text PASSED [ 40%]
backend/tests/test_security_audit.py::test_08_code_size_limit PASSED     [ 45%]
backend/tests/test_security_audit.py::test_09_10_preview_file_validation PASSED [ 50%]
backend/tests/test_security_audit.py::test_11_admin_login_rate_limit PASSED [ 55%]
backend/tests/test_security_audit.py::test_12_35_students_same_nat_ip PASSED [ 60%]
backend/tests/test_security_audit.py::test_13_student_brute_force_rate_limited PASSED [ 65%]
backend/tests/test_security_audit.py::test_14_save_spam_rate_limited PASSED [ 70%]
backend/tests/test_security_audit.py::test_15_security_alert_logged_on_repeated_failure PASSED [ 75%]
backend/tests/test_turtle_lab.py::test_01_student_login PASSED           [ 80%]
backend/tests/test_turtle_lab.py::test_02_work_save_and_revisions PASSED [ 85%]
backend/tests/test_turtle_lab.py::test_03_idor_protection PASSED         [ 90%]
backend/tests/test_turtle_lab.py::test_04_admin_authorization PASSED     [ 95%]
backend/tests/test_turtle_lab.py::test_05_concurrent_students_save PASSED [100%]

====================== 20 passed in 14.43s ======================
```

---

## 5. Nginx 및 프로덕션 환경 권장 설정

실제 운영 서버(`turtle.cdoeroom.cloud`)의 Nginx 및 시스템 설정 시 다음 내용을 반영하는 것을 권장합니다.

### 5.1. Nginx 설정 스니펫 (`/etc/nginx/sites-available/turtle-lab`)
```nginx
server {
    server_name turtle.cdoeroom.cloud;

    # 1. 요청 본문 최대 크기 제한 (이미지 업로드 및 대용량 요청 DoS 방어)
    client_max_body_size 10M;

    # 2. 보안 헤더
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # 3. 프록시 IP 헤더 전달 (Cloudflare / Real IP)
    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 5.2. 환경 변수 (`.env`)
```ini
APP_ENV=production
SECRET_KEY=your_production_secure_secret_key_here
ADMIN_SECRET_KEY=your_production_admin_secret_key_here
MAX_CODE_SIZE=65536
MAX_PREVIEW_SIZE=5242880
```

---
*보고서 작성 완료: Turtle-Lab Security Audit & Hardening Team*

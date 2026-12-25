# Turtle-Lab Security Audit & Hardening Report (SECURITY AUDIT)

[🇺🇸 English Documentation](#-english-documentation) | [🇰🇷 한국어 문서](#-한국어-문서)

---

## 🇺🇸 English Documentation

- **Audit Date**: 2026-10-08
- **Target Project**: `turtle-lab` (FastAPI + SQLite + React 19 + Monaco Editor + WebSocket)
- **Production Environment**: Ubuntu / Nginx Reverse Proxy / Cloudflare / HTTPS (`turtle.cdoeroom.cloud`)
- **Classroom Profile**: 35+ concurrent students behind a single school NAT public IP + 1–2 teachers/admins

---

### 1. Overview & Threat Model

This security audit was conducted to proactively block web vulnerabilities and abuse vectors in a school computer lab environment while preserving all normal classroom workflows (35+ concurrent students, live monitoring, code execution/submission, and gallery showcase).

#### Key Threat Scenarios & Mitigations
1. **Preventing False Positives on Single School NAT IP**: Uses **per-student-number granular limits** and a **generous per-IP threshold (300 req/min)** so 35+ students logging in simultaneously from the same school IP are never blocked.
2. **Admin Privilege Escalation & IDOR**: Blocks students from calling admin APIs via DevTools (F12), `curl`, or scripts, or tampering with student numbers to read/modify another student's work via strict server-side session binding.
3. **Brute-Force Attacks & Real-Time Alerts**: Broadcasts real-time WebSocket security alerts (`security_alert`) to the admin dashboard after 5+ consecutive failed login attempts.
4. **Malicious File Uploads & Path Traversal**: Prevents `../` traversal and disguised payloads (SVG, HTML, EXE) using UUID filenames and binary magic-byte signature verification.
5. **DDoS & Save Spam**: Enforces a 0.2s cooldown and 60 req/min cap on code save/run, plus a 64 KiB maximum code size.

---

### 2. API Endpoint Role & Authorization Matrix

| Category | Endpoint Prefix / Path | Auth / Permission Requirement | Error Response |
| :--- | :--- | :--- | :--- |
| **PUBLIC** | `/api/auth/student/login` | Student number + name login (rate-limited) | `401` / `429` |
| **PUBLIC** | `/api/auth/admin/login` | Admin username + password login (rate-limited) | `401` / `429` |
| **PUBLIC** | `/api/auth/student/logout`, `/api/auth/admin/logout` | Terminates session/cookie | `200` |
| **STUDENT** | `/api/student/*` (`/activity/current`, `/status`, `/help-request`, etc.) | Valid student session (`require_student`) | `401` (unauth), `403` (inactive) |
| **STUDENT** | `/api/work/*` (`/save`, `/{activity_id}/{lesson_id}`, `/revisions`) | Valid student session (`require_student`, bound to own ID) | `401` / `403` / `413` / `429` |
| **STUDENT / ADMIN** | `/api/gallery/*` (`/submit`, `/list`, `/like`, `/publish`) | Student (submit/view/like), Admin (publish/delete) | `401` / `403` / `413` |
| **ADMIN** | `/api/admin/*` (all sub-routes) | Valid admin token/session (router-level `get_current_admin`) | `401` (unauth), `403` (student session) |
| **WEBSOCKET** | `/ws` | Student session token or Admin JWT verification | `4001` / `4003` / Close |

---

### 3. Security Findings & Hardening Details

#### 3.1. Disable OpenAPI / Swagger in Production
- In `backend/app/config.py`, when `APP_ENV=production`, FastAPI initializes with `docs_url=None`, `redoc_url=None`, `openapi_url=None`.
- The SPA catch-all router also explicitly returns `404 Not Found` for `/docs`, `/redoc`, and `/openapi.json` in production.

#### 3.2. Router-Level Admin Authorization Enforcement
- `backend/app/routers/admin.py` applies `dependencies=[Depends(get_current_admin)]` globally.
- Student sessions calling admin routes receive `403 Forbidden`; unauthenticated requests receive `401 Unauthorized`.
- Client-supplied `is_admin` or `role` parameters are ignored; verification relies solely on signed JWTs and DB `AdminSession` / `Admin` records.

#### 3.3. Student Authorization & IDOR Defense
- All student endpoints (`POST /api/work/save`, `GET /api/work/{activity_id}/{lesson_id}`, `POST /api/gallery/submit`, etc.) query and mutate solely via `current_student.id` from the authenticated session context.

#### 3.4. Path Traversal Defense & Safe File Storage
- Ignores user-supplied filenames/paths; generates server-side `uuid.uuid4().hex` filenames (`/uploads/previews/<uuid>.png` or `.jpg`).
- Validates `pathlib.Path.resolve()` and `is_relative_to(BASE_UPLOAD_DIR)`.

#### 3.5. Code Size Limits & Input Validation (DoS / XSS)
- Caps Python code size at `MAX_CODE_SIZE` (64 KiB, returning `413 Payload Too Large`).
- Applies Pydantic length and regex validation to artwork titles (max 100 chars), descriptions (max 2,000 chars), student numbers, and student names.
- Renders plain text safely in React without `dangerouslySetInnerHTML`.

#### 3.6. Preview Image Upload Validation
- Caps upload size at `MAX_PREVIEW_SIZE` (5 MiB) and verifies binary magic bytes (`\x89PNG\r\n\x1a\n` for PNG, `\xff\xd8\xff` for JPEG), rejecting SVG/HTML/EXE payloads.

#### 3.7. Multi-Tier Rate Limiting for School NAT Environments
- Sliding-window rate limiter (`backend/app/rate_limiter.py`) with trusted proxy header parsing (`CF-Connecting-IP`, `X-Forwarded-For`, `X-Real-IP`):
  1. **Admin Login**: 5/min and 20/15min per IP+username (`429`).
  2. **Student Login**: 10/min and 30/15min per student number + 300/min per IP.
  3. **Code Save/Run**: 60/min per student + 0.2s minimum cooldown.
  4. **Admin Export**: 10/min.
- **Real-Time Intrusion Alert**: 5+ consecutive login failures trigger an `EventLog` entry and a `security_alert` WebSocket broadcast to all connected admins.

#### 3.8. WebSocket Security
- Validates student session tokens and admin JWTs on handshake, enforces 64 KiB max message size (`4009 Message Too Big`), and blocks privilege escalation commands from student sockets.

#### 3.9. Session, Cookie & Error Sanitization
- Generates tokens via `secrets.token_urlsafe(32)`, sets `httponly=True`, `samesite="lax"`, `secure=True` (in production), rotates tokens on login to prevent session fixation, and strips stack traces in global exception handlers.

#### 3.10. 6-Month Audit Log Lifecycle & CSV Export
- Records logins, forced switches, code runs, grading, submissions, security alerts, and admin actions asynchronously in `EventLog`.
- Supports UTF-8 BOM Excel-compatible CSV streaming (`GET /api/admin/logs/export`) and audited 180-day purge (`POST /api/admin/logs/purge-older-than-6-months`).

#### 3.11. 3-Layer Student DevTools & Anti-Debugging Protection
1. Blocks F12, Ctrl+Shift+I/J/C, and right-click context menus.
2. Detects viewport geometry changes (0ms) and blurs/locks the screen if DevTools is opened via browser menus, auto-restoring on close.
3. Overrides `console.log/info/warn/error` on student views.

---

### 4. Automated Security Test Results

Initial audit verified 20 tests passing (`14.43s`), and the current expanded suite passes **43 / 43 tests** on **Python 3.13.9, pytest-9.1.1**:
```bash
.\venv\Scripts\python.exe -m pytest -v
# 43 passed in 45.57s
```

---

### 5. Recommended Nginx & Production `.env` Configuration

```nginx
server {
    server_name turtle.cdoeroom.cloud;
    client_max_body_size 10M;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        proxy_pass http://127.0.0.1:8012;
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

```ini
APP_ENV=production
SECRET_KEY=your_production_secure_secret_key_here
ADMIN_SECRET_KEY=your_production_admin_secret_key_here
MAX_CODE_SIZE=65536
MAX_PREVIEW_SIZE=5242880
```

---

## 🇰🇷 한국어 문서

# Turtle-Lab 보안 점검 및 보안 강화 감사 보고서 (SECURITY AUDIT)

- **점검 일자**: 2026-10-08
- **대상 프로젝트**: `turtle-lab` (FastAPI + SQLite + React 19 + Monaco Editor + WebSocket)
- **운영 환경**: Ubuntu / Nginx Reverse Proxy / Cloudflare / HTTPS (`turtle.cdoeroom.cloud`)
- **실습 환경 특성**: 학교 컴퓨터실 단일 공인 IP(NAT) 환경에서 35명 이상의 학생 동시 실습 및 1~2명의 교사/관리자 운영

---

### 1. 개요 및 위협 모델 (Threat Model)

본 보안 점검은 기존 정상 기능(35명 동시 수업, 실시간 학생 모니터링, 코드 실행 및 제출, 갤러리 전시 등)을 완벽히 유지하면서, 학교 컴퓨터실 환경에서 발생할 수 있는 주요 웹 취약점 및 어뷰징 위협을 선제적으로 차단하고 강화하는 것을 목적으로 수행되었습니다.

#### 주요 위협 시나리오 및 대응
1. **학교 컴퓨터실 단일 IP(NAT) 오탐 방지**: 35명 이상의 학생이 동일한 외부 IP에서 동시 접속/로그인할 때 IP 기반 일괄 차단(False Positive)으로 수업이 중단되지 않도록 **학번 단위 세부 제한**과 **여유 있는 IP 상한선(300회/분)**으로 설계.
2. **관리자 권한 도용 및 IDOR**: 학생이 개발자도구(F12), curl, 스크립트 등을 통해 관리자 API를 직접 호출하거나 다른 학생의 학번을 변조하여 타인의 코드/과제를 열람 및 변조하는 행위를 백엔드 세션 기반으로 원천 차단.
3. **무차별 대입(Brute-force) 공격 및 실시간 경보**: 관리자 계정 및 특정 학생 학번에 대한 연속 5회 이상 로그인 실패 시 관리자 대시보드로 실시간 보안 경보(WebSocket)를 즉각 전파.
4. **악성 파일 업로드 및 Path Traversal**: 상위 디렉터리 탐색(`../`) 및 위장된 악성 파일(SVG, HTML, EXE) 업로드를 차단하기 위해 UUID 파일명 생성 및 파일 매직 바이트(Magic Bytes) 서명 검증 적용.
5. **DDoS 및 스팸 저장**: 학생 코드 저장/실행 스팸(0.2초 쿨다운, 60회/분) 및 대용량 코드(64 KiB 초과) 전송 차단.

---

### 2. API Endpoint 역할 분류 및 권한 매트릭스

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

### 3. 보안 점검 항목 및 조치 상세

#### 3.1. Production 환경 OpenAPI / Swagger 비활성화
- `backend/app/config.py`의 `APP_ENV`가 `production`일 경우 FastAPI 생성 시 `docs_url=None`, `redoc_url=None`, `openapi_url=None`으로 자동 설정.
- SPA Catch-all 라우터에서도 프로덕션 환경 시 `/docs`, `/redoc`, `/openapi.json` 경로 요청에 대해 `404 Not Found`를 명시적으로 반환.

#### 3.2. 관리자(ADMIN) 권한 검증 전면 점검 및 Router-level 강제
- `backend/app/routers/admin.py`에 `dependencies=[Depends(get_current_admin)]`를 적용하여 모든 하위 관리자 API에 대해 권한 검증을 강제.
- 학생 세션을 소지한 사용자가 관리자 API를 직접 호출할 경우 명시적으로 **403 Forbidden** 반환, 비인가 요청은 **401 Unauthorized** 반환.
- 클라이언트가 임의로 전송하는 `is_admin`, `role` 등의 Body/Query 파라미터를 일절 신뢰하지 않으며, 암호화된 관리자 JWT 및 DB 레코드 존재 여부로만 검증.

#### 3.3. 학생 권한 및 IDOR 방어
- 모든 학생 엔드포인트에서 클라이언트 파라미터가 아닌 `current_student.id` 세션 컨텍스트만을 사용하여 DB를 쿼리/저장.

#### 3.4. 파일 경로 조작(Path Traversal) 방어 및 안전한 파일 저장
- 저장 시 `uuid.uuid4().hex` 기반 고유 파일명을 서버에서 직접 생성하고 `pathlib.Path.resolve()` 및 `is_relative_to(BASE_UPLOAD_DIR)` 검사로 디렉터리 이탈을 완벽 차단.

#### 3.5. 학생 Python 코드 크기 및 입력값 검증 (DoS / XSS 방지)
- 코드 크기를 `MAX_CODE_SIZE` (64 KiB)로 제한(`413 Payload Too Large`), Pydantic 정규식·길이 제한 적용, React 텍스트 노드 안전 렌더링.

#### 3.6. 미리보기 이미지(Preview) 업로드 유효성 검사
- `MAX_PREVIEW_SIZE` (5 MiB) 제한 및 PNG(`\x89PNG\r\n\x1a\n`), JPEG(`\xff\xd8\xff`) 매직 바이트 직접 검증.

#### 3.7. 학교 컴퓨터실 환경 맞춤형 다계층 처리율 제한 (Rate Limiting)
- `backend/app/rate_limiter.py` 슬라이딩 윈도우 알고리즘 및 프록시 헤더(`CF-Connecting-IP`, `X-Forwarded-For`, `X-Real-IP`) 파싱:
  1. **관리자 로그인**: 동일 IP+사용자명 기준 1분당 5회 / 15분당 20회 초과 시 차단 (429).
  2. **학생 로그인**: 동일 학번 기준 1분당 10회 / 15분당 30회 제한 + 단일 IP 기준 1분당 300회 여유 한도.
  3. **코드 저장/실행**: 학생당 1분당 60회 + 0.2초 쿨다운.
  4. **관리자 데이터 Export**: 1분당 10회 제한.
- **실시간 침입 경보**: 5회 이상 연속 로그인 실패 시 `EventLog` 기록 및 관리자 웹소켓(`security_alert`) 실시간 전송.

#### 3.8. 웹소켓(WebSocket) 보안
- 핸드셰이크 시 토큰 검증, 수신 메시지 크기 64 KiB 초과 시 종료(`4009 Message Too Big`), 학생 소켓을 통한 관리자 명령 차단.

#### 3.9. 세션 및 쿠키 보안 / 에러 응답 정제
- `secrets.token_urlsafe(32)` 세션 토큰, `httponly=True`, `samesite="lax"`, 프로덕션 `secure=True`, 로그인 시 세션 고정 방어 및 전역 예외 핸들러 정제.

#### 3.10. 전체 시스템 활동 감사 로그(Audit Log) 및 6개월 수명 주기 관리
- 비동기 논블로킹 `EventLog` 기록, UTF-8 BOM CSV 스트리밍(`GET /api/admin/logs/export`), 180일 경과 로그 일괄 정리(`POST /api/admin/logs/purge-older-than-6-months`).

#### 3.11. 학생 브라우저 3중 DevTools 차단 및 안티 디버깅
- 단축키/우클릭 차단, 뷰포트 지오메트리 0ms 감지 및 블러 오버레이, 학생 콘솔 함수 무력화.

---

### 4. 자동화 보안 테스트 결과

초기 감사 시 20개 통과(`14.43s`)에 이어 현재 전체 확장 테스트 스위트 **43 / 43개**가 **Python 3.13.9, pytest-9.1.1** 환경에서 100% 통과합니다:
```bash
.\venv\Scripts\python.exe -m pytest -v
# 43 passed in 45.57s
```

---
*보고서 작성 완료: Turtle-Lab Security Audit & Hardening Team*

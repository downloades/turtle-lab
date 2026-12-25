# Turtle Lab — Final Comprehensive Security Audit & Deployment Verification Report

**Document ID:** `SECURITY_FINAL_AUDIT.md`  
**Audit Date:** 2026-10-10  
**Target System:** Turtle Lab (FastAPI / React / Skulpt / SQLite / WebSocket)  
**Domain & Environment:** `https://turtle.cdoeroom.cloud` (Ubuntu, Nginx Reverse Proxy, Uvicorn `127.0.0.1:8012`)

[🇺🇸 English Documentation](#-english-documentation) | [🇰🇷 한국어 문서](#-한국어-문서)

---

## 🇺🇸 English Documentation

### A. Executive Summary

#### 1. Overall Security Posture
A comprehensive review and hardening pass was completed across Turtle Lab's architecture, authentication/authorization, web security, browser sandbox, WebSocket telemetry, and server management scripts:
- **Browser-Based Isolation (Skulpt & Iframe):** Student Python code executes 100% inside the browser via Skulpt; **there is zero arbitrary code execution path on the Ubuntu server**. The iframe uses `sandbox="allow-scripts"` (without `allow-same-origin`), preventing token theft or DOM manipulation.
- **Authorization & IDOR Isolation:** All student endpoints bind strictly to the server-side session (`get_current_student`), blocking cross-student data access.
- **Admin Session Invalidation (VULN-01 Resolved):** Added `AdminSession` database verification to `get_current_admin` and WebSocket connection/revalidation so logging out immediately invalidates both HTTP JWTs (`401`) and active WebSockets (`4002`).
- **Script Safety:** Server scripts (`start.sh`, `stop.sh`, `restart.sh`, `status.sh`) target only port `8012` and the `turtle` screen session without interfering with port `8000` or Nginx/firewall rules.

#### 2. Production Readiness: `READY`
- **VULN-01** (post-logout JWT reuse) is completely resolved and verified; no deployment blockers remain.

#### 3. Summary of Key Risks
1. **[RESOLVED] Reuse of Logged-Out Admin JWT:** Fixed via `AdminSession` DB validation on HTTP and WebSocket channels.
2. **[Low/Design] Classroom Student Auth (Student Number + Name):** Physical visibility of peer IDs/names in a classroom could allow mischievous session takeovers (`force: true`), mitigated by real-time `student_force_login` WebSocket alerts, rate limits, and persistent audit logs.

---

### B. Vulnerability Remediation Results

#### [VULN-01] Immediate JWT Invalidation Upon Admin Logout (`RESOLVED` — Medium)
- **Files:** `backend/app/auth.py` (`get_current_admin`), `backend/app/routers/ws.py` (initial connect + 30s revalidation), `backend/app/websocket.py` (`disconnect_admin`), `backend/app/routers/auth.py` (`admin_logout`).
- **Fix:** Enforced `AdminSession` DB existence checks on every admin HTTP request and WebSocket lifecycle, deleting the session record and closing active sockets with code `4002` immediately on logout.
- **Verification:** `backend/tests/test_admin_jwt_logout.py` (2/2 tests passed).

#### [DESIGN-01] Student Number + Name Auth & Forced Login Risk (`Low / Architectural`)
- **Files:** `backend/app/routers/auth.py`
- **Controls:** Per-student brute-force rate limit (10/min, 30/15min), 5-failure real-time admin alert, and `student_force_login` IP/event logging.

---

### C. Detailed Verification Matrix

| Area | Checks Verified | Status |
| :--- | :--- | :---: |
| **Attacker Profiles (A/B/C)** | Admin UI bypass (`403`), IDOR, forged WS packets, unauthenticated access (`401`), origin checks (`4008`), brute-force (`429`), `os.system` in Skulpt, infinite loops (`execLimit` + 800ms watchdog), 64 KiB stdout cap, iframe escape | **PASS** |
| **Auth & Authorization** | `HTTPBearer`, student-to-admin `403`, HMAC-SHA256 JWT, expired token cleanup, `AdminSession` logout invalidation, disabled account `403`, 35-student NAT IP concurrency | **PASS** |
| **Sandbox & Execution** | Zero server `exec`/`eval`, `sandbox="allow-scripts"`, `postMessage` origin/source checks, 64 KiB code & stdout caps, 5 MiB server / 6 MiB client canvas caps | **PASS** |
| **WebSocket Security** | `4001`/`4002` auth rejections, `4008` origin whitelist, 30s background session revalidation, `finally` resource cleanup, 64 KiB packet cap, `Lesson` existence checks | **PASS** |
| **Server, Env & Files** | Production `SECRET_KEY` enforcement (`RuntimeError`), `Secure`/`HttpOnly`/`SameSite=Lax` cookies, strict CORS, trusted proxy IP extraction, UUID filenames + `is_relative_to`, PNG/JPEG magic bytes, SQLAlchemy ORM, React XSS escaping, production `/docs` 404 | **PASS** |
| **Server Scripts** | `start.sh`, `stop.sh`, `restart.sh`, `status.sh`, `start_production.sh` | **PASS** |

#### Test Statistics
- Initial Audit Baseline: 31 Pytest + 24 Python compile checks + 1 TypeScript build + 33 security checks = **89 / 89 PASS**.
- Current Local Verification (`Python 3.13.9`): **43 / 43 Pytest cases PASSED** (`45.57s`) + **Vite/TypeScript production build PASSED** (`3.77s`).

---

### D. Final Deployment Verdict: `READY`

---

## 🇰🇷 한국어 문서

# Turtle Lab — 최종 종합 보안 감사 및 배포 검증 보고서

**문서 식별자:** `SECURITY_FINAL_AUDIT.md`  
**감사 기준일:** 2026-10-10  
**대상 시스템:** Turtle Lab (FastAPI / React / Skulpt / SQLite / WebSocket)  
**도메인 및 환경:** `https://turtle.cdoeroom.cloud` (Ubuntu, Nginx 리버스 프록시, Uvicorn `127.0.0.1:8012`)  

---

### A. 종합 결과

#### 1. 전체 보안 상태 평가
Turtle Lab 프로젝트의 아키텍처, 인증·인가 체계, 웹 애플리케이션 보안, 브라우저 샌드박스, WebSocket 실시간 통신, 서버 관리 스크립트에 대한 전수 검증 및 보안 보완을 완료하였습니다.

- **브라우저 기반 격리 (Skulpt & Iframe):** 학생이 작성한 Python 코드는 100% 브라우저 내에서 자바스크립트 엔진(Skulpt)으로 변환되어 실행되며, **Ubuntu 서버에서 임의 코드가 실행되는 경로는 원천적으로 존재하지 않습니다.** 부모 프레임과의 통신은 `sandbox="allow-scripts"`(단독 속성, `allow-same-origin` 제외)로 엄격히 차단되어 토큰 탈취 및 DOM 조작이 불가능합니다.
- **인가 및 데이터 격리 (IDOR 방어):** 모든 학생 데이터(코드 저장, 버전 기록, 진도, 과제 제출)는 요청 본문의 식별자가 아닌 서버 측 세션(`get_current_student`)에 바인딩되어 타 학생의 데이터 접근 및 변조가 완벽히 차단됩니다.
- **관리자 세션 무효화 (VULN-01 조치 완료):** `get_current_admin` 및 WebSocket 연결/재검증 로직에 `AdminSession` 데이터베이스 검증을 추가하여, 관리자가 로그아웃하는 즉시 해당 JWT 및 WebSocket 연결이 완전히 무효화(401 Unauthorized / 4002 Disconnect)되도록 조치되었습니다.
- **인프라 및 서버 스크립트 안전성:** 서버 관리 스크립트(`start.sh`, `stop.sh`, `restart.sh`, `status.sh`)는 8012번 포트와 `turtle` Screen 세션만을 정밀 식별하여 제어하며, 운영 중인 8000번 독립 서비스 및 Nginx, 방화벽 설정에 일절 간섭하지 않습니다.

#### 2. 운영 배포 가능 여부: `READY` (배포 준비 완료)
- 식별되었던 **VULN-01(로그아웃 후 JWT 재사용 가능성)이 완벽히 수정 및 검증**되었으며, 발견된 모든 배포 차단 문제가 해소되었습니다.

#### 3. 주요 위험 요소 요약
1. **[조치 완료] 로그아웃된 관리자 JWT 토큰 재사용:** `get_current_admin` 및 WebSocket 핸들러에서 `AdminSession` 검증을 적용하여 로그아웃 즉시 토큰 및 WebSocket 세션 무효화 완료.
2. **[Low/Design] 학생 인증 체계(학번+이름)의 물리적 노출 특성:** 교실 환경에서 동료 학생의 학번과 이름을 알고 있을 경우 대리 로그인 및 강제 로그인(세션 전환) 시도 가능. (실시간 관리자 알림 및 감사 로그로 추적성 확보됨).

---

### B. 발견한 취약점 조치 결과

#### [VULN-01] 관리자 로그아웃 후 JWT 토큰 즉시 무효화 (조치 완료 - RESOLVED)
- **위험도:** `Medium` (수정 완료)
- **파일 및 위치:** [`backend/app/auth.py`](backend/app/auth.py#L133-L190), [`backend/app/routers/ws.py`](backend/app/routers/ws.py#L70-L140), [`backend/app/websocket.py`](backend/app/websocket.py#L170-L180), [`backend/app/routers/auth.py`](backend/app/routers/auth.py#L298-L310)
- **조치 내용:** `AdminSession` DB 조회 및 `admin_logout` 시 레코드 삭제 + `ws_manager.disconnect_admin` 4002 즉시 종료 연동.
- **테스트 결과:** `backend/tests/test_admin_jwt_logout.py` 테스트 케이스 2종 100% 통과.

#### [DESIGN-01] 학생 학번+이름 기반 인증 체계와 중복/강제 로그인 위험 (Low / Architectural)
- **파일 및 위치:** [`backend/app/routers/auth.py`](backend/app/routers/auth.py#L27-L165)
- **적용된 방어:** 학번당 1분 10회/15분 30회 제한, 5회 연속 실패 시 실시간 경보, 강제 로그인 시 `student_force_login` 알림 및 영구 기록.

---

### C. 상세 영역별 점검 및 테스트 결과

| 영역 | 주요 점검 항목 | 상태 |
| :--- | :--- | :---: |
| **공격자 관점 검증** | F12 관리자 API 호출(`403`), IDOR, 허위 WS 패킷, 미인증(`401`), Origin 화이트리스트(`4008`), 브루트포스(`429`), Skulpt `os.system` 차단, 무한루프(`execLimit`+800ms), 64 KiB stdout 캡, iframe 격리 | **PASS** |
| **인증 및 권한 검사** | `HTTPBearer`, 학생 토큰 `403`, HMAC-SHA256 JWT, 만료 토큰 정리, `AdminSession` 무효화, 비활성 계정 `403`, 35명 공용 NAT IP 동시 로그인 | **PASS** |
| **샌드박스 보안** | 서버 `exec`/`eval` 부재, `sandbox="allow-scripts"`, `postMessage` 출처 검증, 64 KiB 코드/출력 캡, 5MB 서버/6MB 클라이언트 캔버스 캡 | **PASS** |
| **WebSocket 보안** | `4001`/`4002` 차단, `4008` Origin 차단, 30초 백그라운드 세션 재검증, `finally` 리소스 정리, 64 KiB 패킷 캡, `Lesson` 실존 검증 | **PASS** |
| **서버·환경·파일 보안** | 운영 `SECRET_KEY` 강제, `Secure`/`HttpOnly`/`SameSite=Lax` 쿠키, 엄격 CORS, 신뢰 프록시 IP 추출, UUID 파일명+`is_relative_to`, PNG/JPEG 매직 바이트, ORM 파라미터화, React XSS 이스케이프, 운영 `/docs` 404 | **PASS** |
| **서버 관리 스크립트** | `start.sh`, `stop.sh`, `restart.sh`, `status.sh`, `start_production.sh` | **PASS** |

#### 종합 테스트 통계
- 감사 기준일 검증: Pytest 31개 + Python 문법 컴파일 24개 + TypeScript 빌드 1개 + 보안 요구사항 33개 = **89 / 89 PASS**.
- 최신 로컬 검증 (**Python 3.13.9**): **43 / 43개 Pytest 전수 통과** (`45.57s`) + **프론트엔드 Vite/TypeScript 빌드 통과** (`3.77s`).

---

### D. 운영 배포 판단

#### 최종 판정: `READY` (운영 배포 승인)
- VULN-01 조치로 관리자 세션 생명주기 관리가 완성되었으며, 모든 자동화 테스트가 전원 통과되었습니다.
- 운영 서버(`.env`)의 `SECRET_KEY` 및 `APP_ENV=production` 설정을 유지한 상태로 안심하고 배포를 진행하실 수 있습니다.

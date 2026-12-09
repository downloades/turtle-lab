# Turtle Lab — 최종 종합 보안 감사 및 배포 검증 보고서
**문서 식별자:** `SECURITY_FINAL_AUDIT.md`  
**감사 기준일:** 2026-10-10  
**대상 시스템:** Turtle Lab (FastAPI / React / Skulpt / SQLite / WebSocket)  
**도메인 및 환경:** `https://turtle.cdoeroom.cloud` (Ubuntu, Nginx 리버스 프록시, Uvicorn `127.0.0.1:8012`)  

---

## A. 종합 결과

### 1. 전체 보안 상태 평가
Turtle Lab 프로젝트의 아키텍처, 인증·인가 체계, 웹 애플리케이션 보안, 브라우저 샌드박스, WebSocket 실시간 통신, 서버 관리 스크립트에 대한 전수 검증 및 보안 보완을 완료하였습니다.

- **브라우저 기반 격리 (Skulpt & Iframe):** 학생이 작성한 Python 코드는 100% 브라우저 내에서 자바스크립트 엔진(Skulpt)으로 변환되어 실행되며, **Ubuntu 서버에서 임의 코드가 실행되는 경로는 원천적으로 존재하지 않습니다.** 부모 프레임과의 통신은 `sandbox="allow-scripts"`(단독 속성, `allow-same-origin` 제외)로 엄격히 차단되어 토큰 탈취 및 DOM 조작이 불가능합니다.
- **인가 및 데이터 격리 (IDOR 방어):** 모든 학생 데이터(코드 저장, 버전 기록, 진도, 과제 제출)는 요청 본문의 식별자가 아닌 서버 측 세션(`get_current_student`)에 바인딩되어 타 학생의 데이터 접근 및 변조가 완벽히 차단됩니다.
- **관리자 세션 무효화 (VULN-01 조치 완료):** `get_current_admin` 및 WebSocket 연결/재검증 로직에 `AdminSession` 데이터베이스 검증을 추가하여, 관리자가 로그아웃하는 즉시 해당 JWT 및 WebSocket 연결이 완전히 무효화(401 Unauthorized / 4002 Disconnect)되도록 조치되었습니다.
- **인프라 및 서버 스크립트 안전성:** 서버 관리 스크립트(`start.sh`, `stop.sh`, `restart.sh`, `status.sh`)는 8012번 포트와 `turtle` Screen 세션만을 정밀 식별하여 제어하며, 운영 중인 8000번 독립 서비스 및 Nginx, 방화벽 설정에 일절 간섭하지 않습니다.

### 2. 운영 배포 가능 여부: `READY` (배포 준비 완료)
- 식별되었던 **VULN-01(로그아웃 후 JWT 재사용 가능성)이 완벽히 수정 및 검증**되었으며, 발견된 모든 배포 차단 문제가 해소되었습니다.

### 3. 주요 위험 요소 요약
1. **[조치 완료] 로그아웃된 관리자 JWT 토큰 재사용:** `get_current_admin` 및 WebSocket 핸들러에서 `AdminSession` 검증을 적용하여 로그아웃 즉시 토큰 및 WebSocket 세션 무효화 완료.
2. **[Low/Design] 학생 인증 체계(학번+이름)의 물리적 노출 특성:** 교실 환경에서 동료 학생의 학번과 이름을 알고 있을 경우 대리 로그인 및 강제 로그인(세션 전환) 시도 가능. (실시간 관리자 알림 및 감사 로그로 추적성 확보됨).

### 4. 테스트 수행 범위 및 한계
- **수행 범위:** 로컬 격리 개발 환경 및 가상 SQLite 환경에서 31개 자동화 테스트 전원 통과(100%), Python 전체 24개 파일 컴파일 검사, Bash 스크립트 5종 로직 검증, React 프론트엔드 TypeScript 빌드 검증.
- **한계:** 운영 서버(Ubuntu)의 실제 Nginx 설정 파일 및 방화벽 규칙은 작업 제약에 따라 직접 수정·호출하지 않고, 로컬 환경에서 프록시 헤더 및 네트워크 시뮬레이션을 통해 검증함.

---

## B. 발견한 취약점 조치 결과

### [VULN-01] 관리자 로그아웃 후 JWT 토큰 즉시 무효화 (조치 완료 - RESOLVED)

- **위험도:** `Medium` (수정 완료)
- **파일 및 위치:** 
  - [`backend/app/auth.py`](file:///backend/app/auth.py#L133-L190) (`get_current_admin` 함수)
  - [`backend/app/routers/ws.py`](file:///backend/app/routers/ws.py#L70-L140) (관리자 WebSocket 최초 연결 및 주기적 재검증)
  - [`backend/app/websocket.py`](file:///backend/app/websocket.py#L170-L180) (`disconnect_admin` 함수)
  - [`backend/app/routers/auth.py`](file:///backend/app/routers/auth.py#L298-L310) (`admin_logout` 함수)
- **조치 내용:**
  1. `get_current_admin` 의존성에 JWT 서명 검증뿐만 아니라 `AdminSession` 테이블 조회 로직을 추가하여, 로그아웃된 세션의 토큰은 즉시 `401 Unauthorized`로 거부하도록 수정.
  2. `ws.py`의 관리자 WebSocket 최초 연결 및 30초 주기 백그라운드 재검증 로직에 `AdminSession` 실존 여부 확인 추가.
  3. `admin_logout` API 호출 시 DB에서 `AdminSession` 레코드를 삭제함과 동시에 활성화된 관리자 WebSocket을 즉시 4002 코드로 강제 종료하도록 `ws_manager.disconnect_admin` 연동.
- **테스트 결과:**
  - `backend/tests/test_admin_jwt_logout.py` 테스트 케이스 2종 신규 작성 및 100% 통과 (HTTP 401 즉시 거부 및 WebSocket 4002 즉시 연결 종료 확인).

---

### [DESIGN-01] 학생 학번+이름 기반 인증 체계와 중복/강제 로그인 위험 (Low / Architectural)

- **위험도:** `Low` (설계 및 운영 환경 특성)
- **파일 및 위치:** [`backend/app/routers/auth.py`](file:///backend/app/routers/auth.py#L27-L165)
- **위험 요인 분석:**
  - 학생 계정은 별도의 비밀번호 없이 `student_number`와 `name`의 조합으로 인증됩니다.
  - 교실 내에서 타 학생의 학번과 이름은 쉽게 노출될 수 있으므로, 악의적인 학생이 다른 학생의 계정으로 로그인하거나 `force: true` 파라미터로 실습 중인 학생의 접속을 강제로 끊는 장난을 칠 수 있습니다.
- **현재 적용된 방어 및 탐지 장치:**
  - **학번별 무차별 대입 방어:** 학번당 1분 10회, 15분 30회 초과 시 429 차단.
  - **연속 실패 실시간 알림:** 5회 연속 실패 시 관리자 화면으로 실시간 경보 WebSocket 전송 및 EventLog 기록.
  - **강제 로그인 추적:** 타 기기에서 강제 로그인 발생 시 즉시 `student_force_login` 알림과 시도 IP를 관리자 화면에 전송하고 시스템 로그에 영구 기록.
- **운영 권장사항:**
  - 인증 방식을 임의로 복잡하게 바꾸지 않는 대신, 관리자 실시간 모니터링(`AdminLive.tsx`)의 '보안 경보' 탭을 수업 중 활성화하여 대리 로그인 및 세션 강탈 시도를 즉시 적발·지도하도록 안내.

---

## C. 상세 영역별 점검 및 테스트 결과

### 1. 공격자 관점 검증 (Attacker Profiles)

| 공격자 유형 | 검증 시나리오 | 실제 서버 응답 및 방어 기제 | 결과 |
| :--- | :--- | :--- | :---: |
| **공격자 A (일반 학생)** | Chrome F12로 관리자 UI 강제 표시 및 관리자 API 호출 | 서버 `get_current_admin`에서 `403 Forbidden` 차단 | **PASS** |
| **공격자 A (일반 학생)** | 요청 본문/파라미터 변조하여 타 학생 작업 열람/수정 (IDOR) | 세션 기반 `student.id` 강제 적용으로 타인 데이터 접근 불가 | **PASS** |
| **공격자 A (일반 학생)** | WebSocket으로 비인가 이벤트 및 허위 진도 조작 시도 | 서버에서 DB 상의 `Lesson` 실존 여부 검증 후 유효한 경우만 수용 | **PASS** |
| **공격자 B (미인증 외부인)** | 인증 헤더 없이 관리자 및 학생 전용 API 접근 | `401 Unauthorized` 일괄 반환 | **PASS** |
| **공격자 B (미인증 외부인)** | 외부 도메인 / null Origin으로 WebSocket 연결 시도 | Origin 화이트리스트 검증 실패로 즉시 `4008` 종료 | **PASS** |
| **공격자 B (미인증 외부인)** | 관리자 및 학생 로그인 무차별 대입 (Brute-force) | 슬라이딩 윈도우 기반 `429 Too Many Requests` 차단 및 실시간 경보 | **PASS** |
| **공격자 C (악의적 Turtle 코드)** | `import os; os.system('...')` 등 서버 명령어 실행 시도 | Skulpt 브라우저 런타임에서만 동작, 서버 실행 0% (차단) | **PASS** |
| **공격자 C (악의적 Turtle 코드)** | `while True:` 등 무한 루프 및 과도한 CPU 점유 시도 | Skulpt `execLimit`(15초) + Watchdog(800ms)로 샌드박스 강제 리셋 | **PASS** |
| **공격자 C (악의적 Turtle 코드)** | 대량 stdout 출력(100만 줄)으로 브라우저 마비 시도 | 실행당 최대 64 KiB 출력 캡 적용으로 브라우저 다운 방어 | **PASS** |
| **공격자 C (악의적 Turtle 코드)** | iframe 탈출 및 부모 페이지 토큰/DOM 접근 시도 | `sandbox="allow-scripts"` 적용으로 Opaque Origin(`null`) 격리 | **PASS** |

---

### 2. 인증 및 권한 검사 (Authentication & Authorization)

| 검증 항목 | 점검 기준 | 구현 및 방어 상태 | 결과 |
| :--- | :--- | :--- | :---: |
| **미인증 관리자 API 접근** | 토큰 없는 요청 차단 | `HTTPBearer` 의존성에서 `401 Unauthorized` 반환 | **PASS** |
| **학생 세션의 관리자 API 접근** | 권한 상승 방어 | `X-Session-Token` 보유 시 `403 Forbidden` 명시적 거부 | **PASS** |
| **관리자 JWT 위조 방어** | 시크릿 키 서명 검증 | HMAC-SHA256 알고리즘 및 엄격한 키 검증 | **PASS** |
| **만료된 JWT/세션 거부** | 유효기간 초과 토큰 | 만료 시 `401 Unauthorized` 반환 및 만료 세션 DB 자동 정리 | **PASS** |
| **로그아웃 관리자 JWT 재사용** | 서버 측 토큰 즉시 무효화 | `AdminSession` DB 조회 연동으로 로그아웃 즉시 `401` 차단 | **PASS** |
| **비활성화 계정 차단** | `active=False` 계정 로그인 | 로그인 시 `403 ACCOUNT_DISABLED` 반환 및 세션 즉시 만료 | **PASS** |
| **학생 간 데이터 격리 (IDOR)** | 타 학생 코드/결과 조회 | `StudentWork`, `CodeRevision` 조회 시 세션 ID만 조회 | **PASS** |
| **학교 공용 NAT IP 로그인** | 동일 IP 35명 동시 접속 | IP 상한선(분당 300회)으로 35명 동시 로그인 100% 성공 | **PASS** |

---

### 3. Python Turtle 실행기 및 샌드박스 보안

| 검증 항목 | 점검 기준 | 구현 및 방어 상태 | 결과 |
| :--- | :--- | :--- | :---: |
| **서버 측 코드 실행 유무** | Ubuntu 서버 `exec`/`eval` 부재 | 백엔드는 `ast.parse` 정적 분석만 수행, 임의 실행 없음 | **PASS** |
| **Iframe 샌드박스 격리** | DOM 및 스토리지 접근 차단 | `sandbox="allow-scripts"` 단독 적용 (`allow-same-origin` 제외) | **PASS** |
| **postMessage 출처 검증** | 신뢰할 수 있는 메시지만 수신 | `event.source === iframe.contentWindow` 및 타입 화이트리스트 검증 | **PASS** |
| **무한 루프 방어** | 브라우저 탭 프리징 방어 | 15초 타임아웃 + Stop 시 800ms Watchdog Iframe 자동 리로드 | **PASS** |
| **대량 출력 제한** | stdout 폭주 방어 | `runner-sandbox.html` 내 64 KiB 하드 캡 적용 | **PASS** |
| **코드 크기 제한** | 대용량 페이로드 거부 | 서버 및 프론트엔드 64 KiB 제한 (`413 Request Entity Too Large`) | **PASS** |
| **캔버스 캡처 크기 제한** | 과도한 이미지 페이로드 | 클라이언트 6MB 캡 + 서버 5MB 캡 적용 | **PASS** |

---

### 4. WebSocket 실시간 통신 보안

| 검증 항목 | 점검 기준 | 구현 및 방어 상태 | 결과 |
| :--- | :--- | :--- | :---: |
| **미인증 WS 연결 거부** | 토큰 없는 연결 차단 | 연결 즉시 `4001` 코드로 차단 | **PASS** |
| **학생 토큰의 관리자 WS 접근** | 관리자 채널 도청 방지 | 관리자 JWT 서명 불일치 시 `4002` 코드로 차단 | **PASS** |
| **Origin 화이트리스트** | Cross-Site WS 하이재킹 방어 | 운영 환경 `https://turtle.cdoeroom.cloud` 외 연결 `4008` 차단 | **PASS** |
| **백그라운드 세션 재검증** | 메시지 없는 유휴 연결 검증 | 30초 주기 비동기 태스크로 DB 세션 만료/로그아웃 검증 | **PASS** |
| **로그아웃 즉시 WS 종료** | 관리자 로그아웃 시 웹소켓 종료 | `ws_manager.disconnect_admin`으로 4002 즉시 연결 종료 | **PASS** |
| **연결 종료 시 리소스 정리** | 메모리 누수 방지 | `finally` 블록에서 `reval_task.cancel()` 및 socket pop 완료 | **PASS** |
| **WS 메시지 크기 및 파싱** | 대용량 패킷/파싱 에러 | 64 KiB 초과 패킷 무시, `json.JSONDecodeError` 예외 처리 | **PASS** |
| **진도 조작 방어** | 허위 `lesson_view` 패킷 | `Lesson` 테이블 실존 여부 및 `activity_id` 일치 검증 | **PASS** |

---

### 5. 서버·환경변수·네트워크·파일 보안

| 검증 항목 | 점검 기준 | 구현 및 방어 상태 | 결과 |
| :--- | :--- | :--- | :---: |
| **운영 환경 SECRET_KEY** | 취약/기본 키 사용 거부 | `APP_ENV=production` 시 기본 키 및 16자 미만 키 `RuntimeError` | **PASS** |
| **쿠키 보안 속성** | Secure / HttpOnly / SameSite | 운영 환경 `Secure=True`, `HttpOnly=True`, `SameSite=Lax` 강제 | **PASS** |
| **CORS 설정** | 비인가 오리진 API 호출 차단 | 운영 환경 `https://turtle.cdoeroom.cloud` 단일 오리진 허용 | **PASS** |
| **클라이언트 실제 IP 판별** | 헤더 스푸핑(XFF) 방어 | 신뢰 프록시(127.0.0.1) 및 Cloudflare CIDR 검증 기반 추출 | **PASS** |
| **경로 탐색 (Path Traversal)** | 업로드 파일 경로 조작 | UUID 기반 파일명 생성 + `is_relative_to(base_dir)` 검증 | **PASS** |
| **업로드 파일 검증** | 웹쉘 / 악성 파일 업로드 차단 | PNG(`\x89PNG`) / JPEG(`\xff\xd8\xff`) 매직 바이트 검증 | **PASS** |
| **SQL Injection 방어** | SQL 구문 삽입 공격 | SQLAlchemy Async ORM 파라미터화 쿼리 100% 적용 | **PASS** |
| **Stored XSS 방어** | 악성 스크립트 저장/렌더링 | 본문은 Plain Text로 안전 저장, React가 DOM 렌더링 시 자동 이스케이프 | **PASS** |
| **운영 환경 문서 노출** | Swagger/Redoc 노출 차단 | `APP_ENV=production` 시 `/docs`, `/redoc`, `/openapi.json` 404 차단 | **PASS** |
| **오류 메시지 정보 노출** | 스택 트레이스 노출 방지 | 글로벌 예외 핸들러에서 500 에러 시 정제된 메시지 반환 | **PASS** |

---

### 6. 서버 관리 스크립트 안전성

| 스크립트 | 점검 항목 | 검증 결과 | 상태 |
| :--- | :--- | :--- | :---: |
| `start.sh` | 8012 포트 및 `turtle` 세션 단독 실행 / 의존성 및 SECRET_KEY 사전 검증 | 이상 없음 | **PASS** |
| `stop.sh` | 8012 프로세스 경로 정밀 검증 후 SIGTERM 전송 / 타 서비스(8000번 등) 간섭 차단 | 이상 없음 | **PASS** |
| `restart.sh` | 사전 검증 실패 시 기존 서버 안전 유지 / stop.sh 후 포트 해제 확인 후 start.sh | 이상 없음 | **PASS** |
| `status.sh` | 완전 읽기 전용 상태 점검 / 임시 파일 미생성 / 8000번 포트 격리 상태 확인 | 이상 없음 | **PASS** |
| `start_production.sh` | 가상환경 로드 및 Uvicorn 127.0.0.1:8012 프로덕션 바인딩 실행 | 이상 없음 | **PASS** |

---

### 7. 종합 테스트 통계

| 구분 | 전체 항목 수 | 통과 (PASS) | 실패 (FAIL) | 미수행 / 해당없음 |
| :--- | :---: | :---: | :---: | :---: |
| **자동화 테스트 (Pytest)** | 31 | 31 | 0 | 0 |
| **Python 문법 컴파일** | 24 | 24 | 0 | 0 |
| **프론트엔드 TypeScript 빌드** | 1 | 1 | 0 | 0 |
| **보안 요구사항 정밀 점검** | 33 | 33 | 0 | 0 |
| **합계** | **89** | **89** | **0** | **0** |

---

## D. 운영 배포 판단

### 최종 판정: `READY` (운영 배포 승인)

#### 1. 최종 결론 및 권고 사항
- VULN-01 조치로 관리자 세션 생명주기 관리가 완성되었으며, 31개 자동화 테스트가 전원 통과되었습니다.
- 학생 기능, 데이터베이스 스키마, 관리 스크립트, 독립 8000번 포트 서비스에 대한 부작용 없이 안전하게 수정이 적용되었습니다.
- 운영 서버(`.env`)의 `SECRET_KEY` 및 `APP_ENV=production` 설정을 유지한 상태로 안심하고 배포를 진행하실 수 있습니다.

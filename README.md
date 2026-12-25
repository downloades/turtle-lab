# Turtle Lab 🐢 (Python Lab v2.5)

> **A high-performance interactive Python & Turtle coding education platform designed for 35+ concurrent students in a classroom**

[🇺🇸 English Documentation](#-english-documentation) | [🇰🇷 한국어 문서](#-한국어-문서)

---

## 🇺🇸 English Documentation

> **Language Notice:** This platform—including the student/teacher web UI, built-in Python/Turtle lessons, beginner-friendly error diagnostics, and operation manuals—is **built natively in Korean** for Korean classroom environments.

Turtle Lab (branded in-app as **Python Lab**) runs Python code inside a client-side browser sandbox (**Skulpt**), keeping server CPU load near **0%** even when dozens of students execute heavy graphics code simultaneously. It provides smart canvas-aware tab-switch detection, real-time teacher/admin tab-close live feeds, unsaved-work data-loss guards, 3-layer anti-cheat (external copy/paste blocking), 0ms live student code synchronization, 2-stage slide sync (Google Slides & PowerPoint), source-protected document streaming, comment-aware AST/token grading, reference-solution comparison, a 6.5:3.5 CLI readability split view, 1.2x FHD-optimized UI modals, and strict SuperAdmin/Teacher role separation.

---

### 📸 Live Local Execution Screenshots

All screenshots below were captured directly from a live local instance running on **Windows 11 Pro** (`http://127.0.0.1:8012/`):

#### 1. Student Login Page (`/`)
> Students log in using their student number and name (e.g., `20000` / `김치동`) with built-in device fingerprinting and rate-limit protection.

![Student Login Page](docs/screenshots/01-student-login.png)

#### 2. Student Coding Workspace & Turtle Canvas (`/editor`)
> Split-pane workspace featuring the lesson mission, **Monaco Editor** (`main.py`), real-time **Skulpt** Turtle graphics canvas, and terminal output. Shown below after executing Lesson 2 (`02 기본 이동 - 정사각형`).

![Student Coding Workspace](docs/screenshots/02-student-workspace.png)

#### 3. Admin & Teacher Login Page (`/admin/login`)
> Dedicated role-based authentication portal for SuperAdmins and Teachers with duplicate-login detection and brute-force lockout protection.

![Admin Login Page](docs/screenshots/03-admin-login.png)

#### 4. Admin Control Dashboard (`/admin/monitoring`)
> Real-time classroom overview displaying total/active students, daily code runs, grading passes, group breakdown, teacher account management, and quick access to the operation manual.

![Admin Control Dashboard](docs/screenshots/04-admin-live-monitoring.png)

#### 5. Built-in System Operation Guide (`/admin/guide`)
> Comprehensive in-app manual for teachers covering student onboarding, live monitoring, grading policies, and Excel report exports.

![Admin System Guide](docs/screenshots/05-admin-system-guide.png)

---

### 💻 Verified Local Environment & Exact Versions

The following environment and package versions were verified on the local machine where this project was built, tested, and captured:

#### System & Runtime
| Component | Verified Version |
| :--- | :--- |
| **OS** | Microsoft Windows 11 Pro (`10.0.26200 N/A Build 26200`) |
| **Python** | `3.13.9` (isolated in `venv`) |
| **Node.js** | `v24.15.0` |
| **npm** | `11.12.1` |
| **Git** | `2.56.1.windows.2` |

#### Backend (`venv` Python Packages)
| Package | Verified Version | Purpose |
| :--- | :--- | :--- |
| **FastAPI** | `0.142.2` | Async REST API & WebSocket backend |
| **Uvicorn** | `0.54.0` | ASGI server (`--host 127.0.0.1 --port 8012`) |
| **SQLAlchemy** | `2.1.3` | Async ORM for SQLite (`WAL` mode) |
| **aiosqlite** | `0.22.1` | Non-blocking async SQLite driver |
| **Pydantic** | `2.13.5` | Strict request/response & config validation |
| **PyJWT** | `2.15.1` | Admin JWT authentication & session tokens |
| **passlib / bcrypt** | `1.7.4` / `5.0.0` | Password hashing |
| **Pillow** | `12.3.0` | Image processing & preview validation |
| **openpyxl** | `3.1.5` | Excel report generation |
| **websockets** | `17.1` | Real-time bidirectional classroom telemetry |
| **pytest / pytest-asyncio** | `9.1.1` / `1.4.0` | Automated backend & security test suite |

#### Frontend (`frontend/package.json`)
| Package | Verified Version | Purpose |
| :--- | :--- | :--- |
| **React / React DOM** | `^19.2.8` | SPA UI framework |
| **TypeScript** | `~6.0.2` | Static type checking (`tsc -b`) |
| **Vite** | `^8.3.0` (built with `8.3.2`) | Fast bundler & HMR dev server |
| **Tailwind CSS** | `^4.3.3` | Utility-first styling (`@tailwindcss/vite`) |
| **@monaco-editor/react** | `^4.7.0` | VS Code-grade Python editor |
| **lucide-react** | `^1.51.0` | UI icon suite |
| **canvas-confetti** | `^1.9.4` | Celebration effects on lesson completion |

---

### 🌟 Core Features & Architecture

1. **Client-Side Skulpt Sandbox**: Executes Python & Turtle code 100% in the student's browser inside an isolated iframe (`sandbox="allow-scripts"`), preventing arbitrary server code execution, infinite-loop browser freezes (timeout + `[Stop]` watchdog), and providing beginner-friendly Korean error diagnostics.
2. **Save-Before-Run Pipeline**: Clicking `[Run]` transitions to `Saving...` and syncs code to the server DB before execution, backed by per-second `localStorage` drafts and `RUN #1`, `RUN #2` revision snapshots for one-click rollback.
3. **3-Layer Anti-Cheat & Autonomous Mode**:
   - Tracks internal Monaco clipboard (`editorInternalClipboard`).
   - Blocks and instantly purges external pastes (e.g., ChatGPT/notes) at 0ms.
   - Broadcasts real-time `paste_blocked_alert` WebSocket alerts to the teacher dashboard.
   - Teachers can toggle `[Block External Paste]` off per activity for open exploration.
4. **Live Slide Sync & Presentation Helper**: Supports Google Slides Chrome extension sync (0.05s tracking), a local PowerPoint helper, single-root ZIP downloads, and 2-stage lock/apply quick messages.
5. **Activity Safety Lock**: Editing, duplicating, deleting activities, or modifying lessons is safely locked (`🔒`) while an activity is `RUNNING` to protect live student data.
6. **Real-Time Activity Switching & Race-Condition Guard**: Uses `switchSeqRef` to discard stale async responses when students rapidly switch tabs, while immediately updating teacher dashboards via WebSocket.
7. **Live Monitoring & Offline Data Persistence**: Preserves `last_seen`, `last_run`, completion status, and full code history even after students close their browsers (`• Offline`).
8. **Single-Device Principle & Force-Switch Policy**: Detects duplicate sessions across browsers/PCs and allows forced session takeover with full SuperAdmin security feed auditing.
9. **Comment-Aware Intelligent Grading & Solution Comparison**: Uses `tokenize`-based comment stripping (`strip_python_comments`) preserving hex colors like `#2563eb`, AST/token partial scoring (15–100 pts) for Turtle graphics, and optional solution viewing (resets score to 0 until the student independently passes).
10. **SuperAdmin vs. Teacher Role Separation**:
    - **SuperAdmin (`admin`)**: Teacher account management, system/network diagnostics, 6-month audit logs & UTF-8 BOM CSV export, DB backup, real-time login feed, and bulk IP/device unlock.
    - **Teacher (`teacher`)**: Student CSV import, 30s device-change approval popups, activity lifecycle & deep copy, live student inspection modal, and slide presentation control.
11. **Unsaved Changes Guard**: Monitors 14 form fields for dirty state with an in-app `ConfirmModal` before discarding edits, plus browser unload warnings on the student editor.
12. **Drag & Drop Slide Upload & 2-Stage Broadcast**: Supports PDF, PPTX, PPT, SHOW, and ODP files; materials only go live to students when the teacher clicks `[Select Broadcast]`.
13. **6.5 : 3.5 CLI Split View**: Optimizes CLI/text-mode exercises with 65% problem description and 35% terminal output.
14. **Login Integrity & Instant Cancel Sync**: Locks out after 5 student / 3 admin failures (`429`), and immediately dismisses teacher approval popups via WebSocket if a student cancels login.
15. **Smart Stopped-Activity Filtering**: Automatically hides stopped activities when a running activity exists and remembers each student's selected activity in browser storage.
16. **Zero-False-Positive Tab-Leave Monitor**: Propagates `sandbox_interaction` from the Turtle iframe so normal canvas clicks never trigger false tab-leave alerts, combining 0s `visibilitychange` detection with a 2.5s focus-out debounce.
17. **Teacher/Admin Tab-Close Live Feed**: Sends 4-second live toast alerts and audit-log entries when an admin closes their tab without logging out, while ignoring F5 refreshes (<1s reconnect).
18. **1.2x FHD Readability & Separated Security Cards**: Enlarged modals (580px bulk unlock) with 3 color-coded cards (`IP Block`, `Student Number Lock`, `Device Lock`).
19. **0ms Live Code Sync & Fixed-Height Inspection Modal (`h-[92vh]`)**: Eliminates layout jitter when switching lesson tabs during live teacher inspection.
20. **DDoS & IP-Spoofing Defense**: Designed to sit behind Cloudflare (Bot Fight Mode + KR Geo-Blocking) with `device_id` fingerprinting and 250 req / 2 min burst protection.

---

### 📂 Repository Structure

```text
turtle-lab/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, SPA static serving, CORS & exception handlers
│   │   ├── config.py            # Environment & security configuration
│   │   ├── database.py          # Async SQLAlchemy + SQLite WAL setup
│   │   ├── models.py            # ORM models (Admin, Student, Activity, Lesson, EventLog, etc.)
│   │   ├── auth.py              # JWT & session-token authentication
│   │   ├── rate_limiter.py      # Sliding-window rate limiter & proxy IP extraction
│   │   ├── websocket.py         # WebSocket connection manager
│   │   ├── seed.py              # Initial DB seeding (admin, sample student, 10 Turtle lessons)
│   │   └── routers/             # auth, student, work, gallery, admin, ws
│   ├── tests/                   # Automated pytest suite (43 tests) & 35-client load test
│   └── requirements.txt         # Python dependencies
├── frontend/
│   ├── public/                  # Skulpt offline bundle & runner-sandbox.html
│   ├── src/                     # React 19 + TypeScript + Monaco + Tailwind CSS v4
│   └── package.json             # Frontend scripts & dependencies
├── deploy/                      # Nginx config, systemd service, production deploy guide
├── docs/screenshots/            # Verified local execution screenshots
├── start_windows.bat            # One-click Windows production runner (port 8000)
├── start.sh / stop.sh / restart.sh / status.sh / start_production.sh
├── Dockerfile & docker-compose.yml
├── README.md                    # This bilingual guide
├── SECURITY_AUDIT.md            # Security audit report (EN + KO)
└── SECURITY_FINAL_AUDIT.md      # Final security & deployment verification report (EN + KO)
```

---

### 🚀 Quick Start (Local Development & Production)

#### 1. Backend Setup & Seed (Windows PowerShell)
> **Note**: In `production` mode (`APP_ENV=production`), `config.py` strictly requires a secure `SECRET_KEY` in `.env`. For local development, set `APP_ENV=development`.

```powershell
# 1. Activate virtual environment
.\venv\Scripts\Activate.ps1

# 2. Install dependencies (if not already installed)
pip install -r backend\requirements.txt greenlet

# 3. Initialize & seed the SQLite database
$env:APP_ENV="development"
python -m backend.app.seed

# 4. Run the FastAPI server (e.g. port 8012)
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8012
```

#### 2. Frontend Build / Dev Server
```powershell
cd frontend
npm install

# Option A: Production build (served directly by FastAPI at http://127.0.0.1:8012/)
npm run build

# Option B: Vite HMR dev server (port 5173)
npm run dev
```

*(Alternatively, on Windows you can run `start_windows.bat` to build and serve on port `8000` automatically.)*

---

### 🔑 Default Seeded Accounts (`backend/app/seed.py`)

- **Student Workspace**: `http://127.0.0.1:8012/`
  - Student Number: `20000` / Name: `김치동`
- **Admin / Teacher Dashboard**: `http://127.0.0.1:8012/admin/login`
  - SuperAdmin: `admin` / Password: `admin1234!@`
- **System Operation Guide**: `http://127.0.0.1:8012/admin/guide`

---

### 🧪 Automated Tests & Build Verification

Verified locally on **Python 3.13.9** and **Node.js v24.15.0**:

```powershell
# 1. Run full backend test suite (43 passed in 45.57s)
.\venv\Scripts\python.exe -m pytest -v

# 2. 35-client concurrent WebSocket & save stress test
.\venv\Scripts\python.exe backend\tests\load_test_35_clients.py

# 3. Frontend TypeScript type-check & production Vite build (built in 3.77s)
cd frontend
npm run build
```

---

### 📚 Additional Documentation

- [Security Audit Report (`SECURITY_AUDIT.md`)](SECURITY_AUDIT.md)
- [Final Security & Deployment Audit (`SECURITY_FINAL_AUDIT.md`)](SECURITY_FINAL_AUDIT.md)
- [Production Deployment Guide (`deploy/deploy_guide.md`)](deploy/deploy_guide.md)
- [Frontend Technical Guide (`frontend/README.md`)](frontend/README.md)

---

---

## 🇰🇷 한국어 문서

> **언어 안내:** 이 시스템은 대한민국 학교 정보 수업 및 코딩 교육 환경에 맞추어 **웹 UI, 기본 Python/Turtle 실습 커리큘럼, 초보자용 문법 오류 진단, 교사용 운영 매뉴얼까지 모두 한국어로 제작**되었습니다.

> **교실 내 35명 이상의 학생이 동시 접속하여 실습하는 고성능 Python & Turtle 인터랙티브 코딩 교육 플랫폼**

Turtle Lab(앱 내 표기: **Python Lab**)은 클라이언트 브라우저 샌드박스(**Skulpt**) 기반으로 동작하여 수십 명의 학생이 동시에 무거운 그래픽 코드를 실행해도 서버 CPU 부하가 **0%**에 수렴합니다. 캔버스 오탐 없는 스마트 탭 이탈 감지, 교사/관리자 탭 닫힘 실시간 피드, 미저장 작업 데이터 유실 방지 가드, 실시간 3중 부정행위(외부 코드 복붙) 방지, 학생 코드 실시간 0ms Live 동기화, 실시간 슬라이드(Google Slides & PowerPoint) 2단계 승인 동기화, 강의 자료 원본 유출 차단 스트리밍, 주석 감안 지능형 채점, 모범 답안 비교 학습, CLI 6.5:3.5 가독성 뷰, 노트북/FHD 최적화 1.2배 UI, 최고 관리자/교사 권한 분리 관제를 완벽하게 제공합니다.

---

### 📸 로컬 실행 화면 스크린샷

아래 스크린샷은 모두 **Windows 11 Pro** 로컬 환경(`http://127.0.0.1:8012/`)에서 실제 서버를 구동한 뒤 직접 촬영한 화면입니다.

#### 1. 학생 로그인 화면 (`/`)
> 학번과 이름(예: `20000` / `김치동`)으로 간편하게 접속하며, 기기 핑거프린팅 및 무차별 대입 차단(Rate Limit)이 내장되어 있습니다.

![학생 로그인 화면](docs/screenshots/01-student-login.png)

#### 2. 학생 코딩 실습 및 Turtle 캔버스 화면 (`/editor`)
> 좌측의 단계별 미션과 **Monaco Editor**(`main.py`), 우측의 실시간 **Skulpt** 거북이 그래픽 캔버스 및 하단 터미널 출력으로 구성됩니다. 아래는 `2단계: 02 기본 이동 - 정사각형` 실행 완료 화면입니다.

![학생 코딩 실습 화면](docs/screenshots/02-student-workspace.png)

#### 3. 관리자 및 교사 로그인 화면 (`/admin/login`)
> 최고 관리자 및 일반 교사용 전용 로그인 페이지로, 중복 로그인 감지 및 연속 실패 잠금 보호가 적용되어 있습니다.

![관리자 로그인 화면](docs/screenshots/03-admin-login.png)

#### 4. 관리자 실시간 수업 관제 대시보드 (`/admin/monitoring`)
> 전체 등록 학생, 실시간 접속 학생, 오늘 코드 실행/채점 통과 건수, 그룹별 인원, 교사 계정 관리 및 운영 매뉴얼 바로가기를 한눈에 확인할 수 있습니다.

![관리자 대시보드 화면](docs/screenshots/04-admin-live-monitoring.png)

#### 5. 교사용 시스템 운영 매뉴얼 (`/admin/guide`)
> 학생 등록부터 실시간 관제, 채점 정책, 엑셀 보고서 추출까지 상세히 안내하는 내장 운영 가이드입니다.

![시스템 운영 매뉴얼 화면](docs/screenshots/05-admin-system-guide.png)

---

### 💻 검증된 로컬 PC 환경 및 상세 버전 정보

본 프로젝트의 테스트 실행, 프론트엔드 빌드 및 로컬 스크린샷 촬영이 검증된 실제 컴퓨터 환경입니다.

#### 시스템 및 런타임
| 항목 | 확인된 버전 |
| :--- | :--- |
| **운영체제 (OS)** | Microsoft Windows 11 Pro (`10.0.26200 N/A Build 26200`) |
| **Python** | `3.13.9` (`venv` 가상환경 격리 실행) |
| **Node.js** | `v24.15.0` |
| **npm** | `11.12.1` |
| **Git** | `2.56.1.windows.2` |

#### 백엔드 (`venv` 설치 패키지)
| 패키지 | 확인된 버전 | 역할 |
| :--- | :--- | :--- |
| **FastAPI** | `0.142.2` | 비동기 REST API 및 WebSocket 서버 |
| **Uvicorn** | `0.54.0` | ASGI 웹 서버 (`--host 127.0.0.1 --port 8012`) |
| **SQLAlchemy** | `2.1.3` | 비동기 ORM (SQLite `WAL` 모드) |
| **aiosqlite** | `0.22.1` | 논블로킹 비동기 SQLite 드라이버 |
| **Pydantic** | `2.13.5` | 요청/응답 스키마 및 설정 유효성 검사 |
| **PyJWT** | `2.15.1` | 관리자 JWT 인증 및 세션 검증 |
| **passlib / bcrypt** | `1.7.4` / `5.0.0` | 비밀번호 암호화 해싱 |
| **Pillow** | `12.3.0` | 이미지 처리 및 미리보기 매직 바이트 검증 |
| **openpyxl** | `3.1.5` | 엑셀 학습 결과 보고서 생성 |
| **websockets** | `17.1` | 실시간 양방향 수업 관제 통신 |
| **pytest / pytest-asyncio** | `9.1.1` / `1.4.0` | 백엔드 통합 및 보안 자동화 테스트 |

#### 프론트엔드 (`frontend/package.json`)
| 패키지 | 확인된 버전 | 역할 |
| :--- | :--- | :--- |
| **React / React DOM** | `^19.2.8` | SPA 클라이언트 UI 프레임워크 |
| **TypeScript** | `~6.0.2` | 정적 타입 무결성 검사 (`tsc -b`) |
| **Vite** | `^8.3.0` (`8.3.2` 빌드 검증) | 초고속 번들러 및 HMR 개발 서버 |
| **Tailwind CSS** | `^4.3.3` | 유틸리티 기반 다크 테마 스타일링 |
| **@monaco-editor/react** | `^4.7.0` | VS Code 기반 파이썬 에디터 및 클립보드 제어 |
| **lucide-react** | `^1.51.0` | 모던 벡터 아이콘 |
| **canvas-confetti** | `^1.9.4` | 과제 통과 시 축하 애니메이션 |

---

### 🌟 핵심 기능 및 아키텍처 (Core Features)

#### 1. 학생 브라우저 내 격리 실행 (Client-Side Skulpt Sandbox)
- **서버 무부하 클라이언트 실행**: 파이썬 코드를 서버에서 직접 프로세스로 띄우지 않고, 학생 브라우저의 격리된 Skulpt 런타임(`sandbox="allow-scripts"`)에서 안전하게 컴파일 및 렌더링합니다.
- **무한 루프 방지 및 강제 중지**: `while True` 등 무한 루프 발생 시 타임아웃 감지 및 즉시 `[■ 중지]` 버튼으로 브라우저 프리징을 완벽 차단합니다.
- **친절한 한국어 문법 진단**: `SyntaxError`, `NameError`, 인덴트 오류 등을 줄 번호와 함께 직관적인 한글 가이드로 변환하여 학생의 자기주도적 문제 해결을 돕습니다.

#### 2. 엄격한 실행 전 자동 저장 (Save-Before-Run Pipeline)
- **Zero-Data-Loss 보장**: `[▶ 실행]` 클릭 시 `저장 중...` 상태로 즉시 전환되며, 서버 DB에 코드가 100% 안전하게 동기화된 후 실행됩니다.
- **네트워크 장애 대비 로컬 백업**: 일시적인 네트워크 단절 시에도 브라우저 `localStorage`에 실시간 초단위 임시 백업이 유지되어 데이터 유실을 방지합니다.
- **리비전 히스토리 (Revision Snapshots)**: 실행 시점마다 `RUN #1`, `RUN #2` 등 타임스탬프와 함께 코드 스냅샷이 누적되어 언제든 이전 코드로 원클릭 롤백할 수 있습니다.

#### 3. 실시간 외부 코드 복사/붙여넣기 3중 차단 & 자율 모드 (Anti-Cheat & Free Mode)
- **3중 복붙 방지 파이프라인**:
  1. **Monaco 내부 클립보드 감시**: 에디터 내부에서 드래그하여 복사한 안전한 텍스트만 내부 클립보드(`editorInternalClipboard`)에 등록됩니다.
  2. **외부 클립보드 차단 및 0초 즉시 삭제**: ChatGPT, 외부 블로그, 메모장 등 외부에서 가져온 텍스트는 붙여넣기 이벤트 감지 즉시 차단되며 에디터에 주입되더라도 0초 만에 강제 삭제됩니다.
  3. **실시간 교사 웹소켓 경보 전송**: 외부 코드 복붙 시도가 발생하면 즉시 교사 화면에 학생 이름, 단계 번호, 차단된 코드 조각이 포함된 실시간 토스트 경보(`paste_blocked_alert`)가 전송됩니다.
- **외부 복붙 차단 ON/OFF 자율 실습 모드**: 교사가 활동 설정에서 [외부 복붙(OCR) 차단]을 끄면 자율 실습 모드로 전환되어 자유롭게 붙여넣으며 자율 탐구 실습을 진행할 수 있습니다.
- **딴짓(탭 이탈) 감지**: 브라우저 창을 벗어나거나 다른 탭으로 이동한 횟수와 누적 이탈 시간을 실시간으로 측정하여 교사 대시보드에 초단위로 표시합니다.

#### 4. 실시간 슬라이드 동기화 & 프레젠테이션 (Slide Sync & Helper)
- **Google Slides 실시간 연동**: 크롬 확장 프로그램 등록 시 교사가 구글 슬라이드 발표 시 학생 화면이 0.05초 만에 자동으로 슬라이드 페이지를 추종합니다.
- **마이크로소프트 파워포인트(PPT) 로컬 헬퍼**: 로컬 헬퍼를 실행하면 교사 PC의 PPT 발표 화면을 감지하여 실시간 프레임 캡처 및 페이지를 학생 화면에 자동 브로드캐스트합니다.
- **진도 잠금(Lock) 및 빠른 문구 2단계 제어**: 빠른 문구 클릭 시 입력창에만 채워지며, 교사가 검토 후 `[적용]` 버튼을 눌러야만 학생 화면에 전송됩니다.

#### 5. 수업 진행 상태 안전 잠금 정책 (Activity Safety Lock)
- 수업이 진행 중(`RUNNING`)인 활동은 데이터 손상 및 충돌 방지를 위해 **활동 수정**, **복제**, **삭제**, **문제 추가/수정/삭제**가 🔒 자물쇠 아이콘과 함께 안전하게 비활성화됩니다.

#### 6. 학생 활동 전환 실시간 관제 & 비동기 핑퐁 방지
- 학생이 다른 활동으로 전환하면 교사 화면에 즉시 알림이 발생하며, `switchSeqRef` 시퀀스 관리로 빠른 탭 전환 시 레이스 컨디션을 원천 차단합니다.

#### 7. 실시간 현황 관제 및 오프라인 데이터 영구 보존
- 학생이 창을 닫아 `• 오프라인`이 되더라도 마지막 통신 시각(`last_seen`), 마지막 코드 실행 시각(`last_run`), 단계 통과 현황, 작성 코드 전체가 DB에 영구 보존됩니다.

#### 8. 1기기 접속 원칙 & 중복 로그인 강제 전환 정책
- 교사/최고 관리자 중복 로그인 시 팝업이 발생하며 `[기존 기기 종료 후 로그인 (강제 전환)]` 시 실시간 보안 피드에 기록됩니다.

#### 9. 주석 감안 지능형 채점 & 모범 답안 개방 정책
- `tokenize` 기반 주석 제거(`strip_python_comments`)로 `#2563eb` 같은 문자열 내 헥스 색상 코드는 보존하며 주석 차이로 인한 불이익을 없앴습니다.
- 터틀 AST & 토큰 동적 평가(15~100점 부분 점수) 및 모범 답안 열람(0점 처리 후 자력 재통과 시 복원)을 지원합니다.

#### 10. 최고 관리자(SuperAdmin)와 교사(Teacher) 권한 분리
- **최고 관리자 (`admin`)**: 교사 계정 발급/초기화, 네트워크·서버 진단, 6개월 감사 로그 및 UTF-8 BOM CSV 다운로드, DB 백업, 실시간 보안 피드 및 일괄 잠금 해제.
- **일반 교사 (`teacher`)**: 학생 CSV 일괄 등록, 기기 변경 30초 승인 팝업, 활동 생성/복제/시작/중지, 실시간 학생 코드 관제 및 슬라이드 제어.

#### 11. 미저장 데이터 유실 방지 가드 (Unsaved Changes Guard)
- 문제 작성/수정 모달 14개 필드의 Dirty 상태를 감지하여 `ConfirmModal` 경고를 띄우며, 학생 에디터 이탈 시 브라우저 기본 경고창과 초단위 `localStorage` 백업이 동작합니다.

#### 12. 슬라이드 드래그 앤 드롭 & [방송 선택] 2단계 파이프라인
- PDF, PPTX, PPT, SHOW, ODP 드래그 앤 드롭 등록 후 교사가 **[방송 선택]** 버튼을 눌러야만 학생 화면에 송출됩니다.

#### 13. 학생 CLI 지문 : 결과창 6.5 : 3.5 황금 비율 뷰
- CLI/텍스트 모드 실습 시 문제 지문 영역(65%)과 결과 출력 터미널(35%)로 화면을 최적화했습니다.

#### 14. 로그인 무결성 & 승인 요청 취소 즉시 소멸
- 학생 5회 / 교사 3회 로그인 실패 시 `429 Lockout`이 작동하며, 기기 변경 승인 대기 취소 시 교사 화면 팝업이 웹소켓으로 즉시 소멸합니다.

#### 15. 중지된 활동 자동 필터링 & 선택 상태 영구 지속
- 진행 중인 활동이 있을 경우 중지된 활동은 학생 탭에서 자동 숨김 처리되며, 선택한 활동 ID는 브라우저 스토리지에 유지됩니다.

#### 16. 무결점 탭 이탈(딴짓) 감지 아키텍처
- 거북이 샌드박스 iframe 내부 조작 시 `sandbox_interaction` 신호를 부모 창으로 전파해 정상 실습 중 오탐을 방지하며, `visibilitychange` 0초 감지와 2.5초 포커스 아웃 디바운스를 결합했습니다.

#### 17. 교사 & 최고 관리자 탭 닫힘 실시간 피드
- 로그아웃 없이 탭을 닫아도 다른 관리자에게 4초 실시간 토스트 및 보안 피드 배지를 전송하며, F5 새로고침(1초 내 재접속)은 오탐을 방지합니다.

#### 18. 노트북 및 FHD 환경 가독성 1.2배 UI & 분리형 보안 카드
- 일괄 잠금 해제 창(580px)을 3개의 독립 컬러 카드(`IP 차단`, `학번 잠금`, `기기 잠금`)로 분리하고 공통 모달 가독성을 1.2배 확대했습니다.

#### 19. 학생 코드 실시간 0ms Live 동기화 & 고정 뷰포트 (`h-[92vh]`)
- 웹소켓 양방향 채널로 코드 및 캔버스 스냅샷을 0ms 지연 없이 동기화하며, 모달 높이를 고정해 문제 전환 시 덜컹거림을 제거했습니다.

#### 20. 분산 대량 접속(DDoS / IP 변조) 방어 체계
- Cloudflare 엣지 방어(Bot Fight Mode + KR Geo-Blocking)와 `device_id` 핑거프린팅 기반 2분 250회 자동 차단을 지원합니다.

---

### 🚀 빠른 시작 (Quick Start)

#### 1. Backend 설정 및 실행 (Windows PowerShell 기준)
> **참고**: `APP_ENV=production` 모드에서는 `.env`에 안전한 `SECRET_KEY`가 필수입니다. 로컬 개발/테스트 시에는 `$env:APP_ENV="development"`를 지정하세요.

```powershell
# 1. 가상환경 활성화
.\venv\Scripts\Activate.ps1

# 2. 필수 라이브러리 설치
pip install -r backend\requirements.txt greenlet

# 3. DB 초기화 및 기본 계정/활동 시드 생성
$env:APP_ENV="development"
python -m backend.app.seed

# 4. FastAPI 비동기 서버 구동 (예: 8012 포트)
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8012
```

#### 2. Frontend 빌드 및 실행
```powershell
cd frontend
npm install

# 방법 A: 프로덕션 빌드 (FastAPI 서버가 http://127.0.0.1:8012/ 에서 직접 서빙)
npm run build

# 방법 B: Vite 개발 서버 실행 (포트 5173)
npm run dev
```

*(Windows 환경에서는 루트의 `start_windows.bat`을 실행하면 8000번 포트에서 자동 빌드 및 통합 실행됩니다.)*

---

### 🔑 기본 시드 접속 계정 (`backend/app/seed.py` 기준)

- **학생 실습 페이지**: `http://127.0.0.1:8012/`
  - 기본 시드 학번: `20000` / 이름: `김치동`
- **교사·관리자 로그인**: `http://127.0.0.1:8012/admin/login`
  - 최고 관리자 계정: `admin` / 비밀번호: `admin1234!@`
- **시스템 설명 & 운영 가이드**: `http://127.0.0.1:8012/admin/guide`

---

### 🧪 자동화 테스트 및 빌드 검증 결과

로컬 환경(**Python 3.13.9**, **Node.js v24.15.0**)에서 직접 실행 및 통과를 확인한 명령어입니다:

```powershell
# 1. 백엔드 전체 통합/보안 테스트 (43개 전수 통과: 43 passed in 45.57s)
.\venv\Scripts\python.exe -m pytest -v

# 2. 35명 동시 웹소켓 연결 및 저장 스트레스 부하 테스트
.\venv\Scripts\python.exe backend\tests\load_test_35_clients.py

# 3. 프론트엔드 TypeScript 타입 검사 및 Vite 프로덕션 빌드 (3.77s 빌드 완료)
cd frontend
npm run build
```

---

### 📄 라이선스 (License)

본 프로젝트는 고등학교 정보 수업 및 프로그래밍 동아리 실습을 위해 최적화된 오픈소스 교육용 소프트웨어입니다.

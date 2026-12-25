# Turtle Lab Frontend (React 19 + TypeScript + Vite 8 + Tailwind CSS 4)

[🇺🇸 English Documentation](#-english-documentation) | [🇰🇷 한국어 문서](#-한국어-문서)

---

## 🇺🇸 English Documentation

This directory contains the Single-Page Application (SPA) frontend for **Turtle Lab (Python Lab)**, built with React 19, TypeScript, Vite 8, Tailwind CSS v4, Monaco Editor, and an offline Skulpt Python/Turtle runtime.

### Verified Local Versions
- **Node.js**: `v24.15.0`
- **npm**: `11.12.1`
- **React / React DOM**: `^19.2.8`
- **TypeScript**: `~6.0.2`
- **Vite**: `^8.3.0` (built with `8.3.2`)
- **Tailwind CSS / `@tailwindcss/vite`**: `^4.3.3`
- **`@monaco-editor/react`**: `^4.7.0`
- **`lucide-react`**: `^1.51.0`
- **`canvas-confetti`**: `^1.9.4`
- **`oxlint`**: `^1.81.0`

### Key Architecture
- **Sandboxed Python Execution (`public/runner-sandbox.html`, `public/skulpt.min.js`, `public/skulpt-stdlib.js`)**: Executes student Python & Turtle code inside a strict `sandbox="allow-scripts"` iframe with 64 KiB stdout caps and infinite-loop watchdog protection.
- **Monaco Editor & Anti-Cheat (`src/pages/StudentEditor.tsx`)**: Tracks internal clipboard state, blocks external copy/paste when anti-cheat is enabled, and syncs code snapshots via REST + WebSocket (`src/services/ws.ts`).
- **Role-Based Dashboards (`src/pages/Admin*.tsx`)**: Live student monitoring, activity/lesson management, security & IP/device unlock panels, server diagnostics, and built-in teacher operation guide.

### Scripts
```powershell
# Install packages
npm install

# Run Vite HMR development server (port 5173)
npm run dev

# Type-check and build production bundle (outputs to frontend/dist/)
npm run build

# Run Oxlint checks
npm run lint

# Preview production build
npm run preview
```

---

## 🇰🇷 한국어 문서

이 디렉터리는 **Turtle Lab (Python Lab)**의 SPA 프론트엔드 소스코드를 포함하며, React 19, TypeScript, Vite 8, Tailwind CSS v4, Monaco Editor 및 오프라인 Skulpt Python/Turtle 런타임으로 구성되어 있습니다.

### 검증된 로컬 버전
- **Node.js**: `v24.15.0`
- **npm**: `11.12.1`
- **React / React DOM**: `^19.2.8`
- **TypeScript**: `~6.0.2`
- **Vite**: `^8.3.0` (`8.3.2` 빌드 검증)
- **Tailwind CSS / `@tailwindcss/vite`**: `^4.3.3`
- **`@monaco-editor/react`**: `^4.7.0`
- **`lucide-react`**: `^1.51.0`
- **`canvas-confetti`**: `^1.9.4`
- **`oxlint`**: `^1.81.0`

### 주요 구조
- **샌드박스 Python 실행기 (`public/runner-sandbox.html`, `public/skulpt.min.js`, `public/skulpt-stdlib.js`)**: `sandbox="allow-scripts"` 격리 iframe 내부에서 학생 Python/Turtle 코드를 실행하며, 64 KiB 출력 상한 및 무한 루프 워치독을 제공합니다.
- **Monaco 에디터 & 부정행위 방지 (`src/pages/StudentEditor.tsx`)**: 내부 클립보드를 추적하고 외부 복붙 차단 시 즉시 삭제 및 교사 WebSocket 경보를 전송합니다.
- **관리자/교사용 대시보드 (`src/pages/Admin*.tsx`)**: 실시간 학생 관제, 활동/단계 관리, 네트워크·보안 잠금 해제 패널, 서버 상태 진단, 내장 운영 가이드를 제공합니다.

### 실행 스크립트
```powershell
# 패키지 설치
npm install

# Vite HMR 개발 서버 실행 (포트 5173)
npm run dev

# TypeScript 타입 검사 및 프로덕션 빌드 (frontend/dist/ 생성)
npm run build

# Oxlint 정적 분석 실행
npm run lint

# 프로덕션 빌드 미리보기
npm run preview
```

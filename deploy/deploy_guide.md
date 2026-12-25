# Turtle Lab Production Deployment & Operations Guide

[🇺🇸 English Documentation](#-english-documentation) | [🇰🇷 한국어 문서](#-한국어-문서)

---

## 🇺🇸 English Documentation

This guide explains how to deploy **Turtle Lab** safely and independently on an **Ubuntu 22.04** server without conflicting with existing services or ports.

### 1. Port & Domain Configuration
- **Domain**: `https://turtle.cdoeroom.cloud`
- **Short URL**: `숏.한국/터틀` → `https://turtle.cdoeroom.cloud`
- **Internal Backend Port**: `127.0.0.1:8012` (isolated from existing services on port 8000)
- **Database**: SQLite (`WAL` mode enabled, optimized for 35+ concurrent students)

### 2. Server Preparation & Deployment Steps

#### Step 1: Copy Source Code
```bash
sudo mkdir -p /var/www/turtle-lab
sudo chown -R $USER:$USER /var/www/turtle-lab
cd /var/www/turtle-lab
```

#### Step 2: Python Virtual Environment & Dependencies
```bash
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt greenlet
```

#### Step 3: Build Frontend
```bash
cd /var/www/turtle-lab/frontend
npm install
npm run build
cd /var/www/turtle-lab
```

#### Step 4: Initialize Database & Seed Initial Data
```bash
source venv/bin/activate
python -m backend.app.seed
```

### 3. Register `systemd` Service
Register `deploy/turtle-lab.service` with systemd:
```bash
sudo cp /var/www/turtle-lab/deploy/turtle-lab.service /etc/systemd/system/turtle-lab.service
sudo systemctl daemon-reload
sudo systemctl enable turtle-lab
sudo systemctl start turtle-lab

# Check status
sudo systemctl status turtle-lab
```

### 4. Nginx Configuration & SSL (Certbot)
> ⚠️ **Warning**: Do not overwrite existing Nginx configs or the `default` site. Create a separate server block at `/etc/nginx/sites-available/turtle-lab.conf`.

```bash
# 1. Copy Nginx configuration
sudo cp /var/www/turtle-lab/deploy/turtle-lab.nginx.conf /etc/nginx/sites-available/turtle-lab.conf
sudo ln -s /etc/nginx/sites-available/turtle-lab.conf /etc/nginx/sites-enabled/

# 2. Test Nginx syntax
sudo nginx -t

# 3. Issue SSL certificate via Certbot
sudo certbot --nginx -d turtle.cdoeroom.cloud

# 4. Reload Nginx
sudo systemctl reload nginx
```

### 5. Default Accounts & Student CSV Import
- **Admin URL**: `https://turtle.cdoeroom.cloud/admin`
- **Default Admin Account (`backend/app/seed.py`)**: `admin` / `admin1234!@` *(change immediately in production)*
- **Student URL**: `https://turtle.cdoeroom.cloud/` or `숏.한국/터틀`
- **Student Login**: Student Number (e.g., `20000`) + Name (e.g., `김치동`)

#### Student CSV Import Example
```csv
student_number,name
2101,김민수
2102,이서윤
2103,박지훈
```
Upload via `[Student Management] -> [CSV Bulk Import]` in the admin dashboard to preview and register students.

### 6. Database Backup & Restore
Because SQLite WAL mode is enabled, hot online backups are safe:
```bash
# Online hot backup
sqlite3 /var/www/turtle-lab/turtle_lab.db ".backup '/var/www/turtle-lab/backups/turtle_lab_$(date +%Y%m%d_%H%M%S).db'"

# Restore:
# 1. Stop service
sudo systemctl stop turtle-lab
# 2. Replace DB file
cp /var/www/turtle-lab/backups/turtle_lab_YYYYMMDD_HHMMSS.db /var/www/turtle-lab/turtle_lab.db
# 3. Start service
sudo systemctl start turtle-lab
```

---

## 🇰🇷 한국어 문서

# Turtle Lab Production 배포 및 운영 가이드

Turtle Lab을 Ubuntu 22.04 서버에 안전하고 독립적으로 배포하기 위한 가이드입니다.  
기존 서버에 다른 사이트나 포트가 운영 중일 경우에도 충돌 없이 안전하게 공존하도록 설계되었습니다.

---

### 1. 포트 및 도메인 정보

- **도메인**: `https://turtle.cdoeroom.cloud`
- **단축 URL**: `숏.한국/터틀` → `https://turtle.cdoeroom.cloud` 연결
- **Backend 내부 포트**: `127.0.0.1:8012` (기존 서비스와 포트 충돌 방지)
- **DB**: SQLite (`WAL mode` 활성화, 동시 35+명 실시간 읽기/쓰기 최적화)

---

### 2. 서버 사전 준비 및 배포 순서

#### Step 1: 소스코드 복사
```bash
# 서버의 /var/www/turtle-lab 경로에 코드 복사
sudo mkdir -p /var/www/turtle-lab
sudo chown -R $USER:$USER /var/www/turtle-lab
cd /var/www/turtle-lab
```

#### Step 2: Python 가상환경 및 패키지 설치
```bash
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt greenlet
```

#### Step 3: Frontend 빌드
```bash
cd /var/www/turtle-lab/frontend
npm install
npm run build
cd /var/www/turtle-lab
```

#### Step 4: DB 초기화 및 기본 데이터 시드
```bash
# 기본 관리자 (admin / admin1234!@), 샘플 학생 (20000 / 김치동), 10단계 레슨 자동 생성
source venv/bin/activate
python -m backend.app.seed
```

---

### 3. systemd 서비스 등록

`deploy/turtle-lab.service` 파일을 systemd에 등록합니다.

```bash
sudo cp /var/www/turtle-lab/deploy/turtle-lab.service /etc/systemd/system/turtle-lab.service
sudo systemctl daemon-reload
sudo systemctl enable turtle-lab
sudo systemctl start turtle-lab

# 상태 확인
sudo systemctl status turtle-lab
```

---

### 4. Nginx 설정 및 SSL 발급 (Certbot)

> ⚠️ **주의**: 기존 Nginx 설정 파일이나 default 사이트를 덮어쓰지 않고, `/etc/nginx/sites-available/turtle-lab.conf`로 별도 server block을 생성합니다.

```bash
# 1. Nginx 설정 복사
sudo cp /var/www/turtle-lab/deploy/turtle-lab.nginx.conf /etc/nginx/sites-available/turtle-lab.conf
sudo ln -s /etc/nginx/sites-available/turtle-lab.conf /etc/nginx/sites-enabled/

# 2. Nginx 문법 검사
sudo nginx -t

# 3. Certbot으로 SSL 인증서 발급
sudo certbot --nginx -d turtle.cdoeroom.cloud

# 4. Nginx 재시작
sudo systemctl reload nginx
```

---

### 5. 관리자 계정 및 초기 학생 명단

- **관리자 접속 URL**: `https://turtle.cdoeroom.cloud/admin`
- **기본 아이디**: `admin`
- **기본 비밀번호 (`backend/app/seed.py`)**: `admin1234!@` *(운영 배포 후 즉시 변경 권장)*
- **학생 접속 URL**: `https://turtle.cdoeroom.cloud/` 또는 `숏.한국/터틀`
- **학생 로그인**: 학번(예: `20000`) + 이름(예: `김치동`)

#### 학생 명단 CSV Import 예시:
```csv
student_number,name
2101,김민수
2102,이서윤
2103,박지훈
```
관리자 화면의 `[학생 관리] -> [CSV 일괄 등록]` 메뉴에서 업로드하여 미리보기 확인 후 바로 등록할 수 있습니다.

---

### 6. 데이터베이스 백업 및 복원

SQLite WAL 모드가 켜져 있으므로 온라인 중에도 안전하게 핫 백업이 가능합니다.

```bash
# 백업 (sqlite3 .backup 명령어 사용)
sqlite3 /var/www/turtle-lab/turtle_lab.db ".backup '/var/www/turtle-lab/backups/turtle_lab_$(date +%Y%m%d_%H%M%S).db'"

# 복원 시:
# 1. 서비스 중지
sudo systemctl stop turtle-lab
# 2. 파일 교체
cp /var/www/turtle-lab/backups/turtle_lab_YYYYMMDD_HHMMSS.db /var/www/turtle-lab/turtle_lab.db
# 3. 서비스 시작
sudo systemctl start turtle-lab
```

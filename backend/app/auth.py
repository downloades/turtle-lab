import ipaddress
import secrets
from datetime import datetime, timedelta
from typing import Optional, Union
from fastapi import Request, WebSocket, Response, HTTPException, status, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt
import bcrypt
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from .config import settings
from .database import get_db
from .models import Admin, Student, StudentSession, AdminSession

security_bearer = HTTPBearer(auto_error=False)

TRUSTED_PROXIES = {"127.0.0.1", "::1", "localhost", "testclient"}

CLOUDFLARE_NETWORKS = [
    ipaddress.ip_network("173.245.48.0/20"),
    ipaddress.ip_network("103.21.244.0/22"),
    ipaddress.ip_network("103.22.200.0/22"),
    ipaddress.ip_network("103.31.4.0/22"),
    ipaddress.ip_network("141.101.64.0/18"),
    ipaddress.ip_network("108.162.192.0/18"),
    ipaddress.ip_network("190.93.240.0/20"),
    ipaddress.ip_network("188.114.96.0/20"),
    ipaddress.ip_network("197.234.240.0/22"),
    ipaddress.ip_network("198.41.128.0/17"),
    ipaddress.ip_network("162.158.0.0/15"),
    ipaddress.ip_network("104.16.0.0/13"),
    ipaddress.ip_network("104.24.0.0/14"),
    ipaddress.ip_network("172.64.0.0/13"),
    ipaddress.ip_network("131.0.72.0/22"),
    ipaddress.ip_network("2400:cb00::/32"),
    ipaddress.ip_network("2606:4700::/32"),
    ipaddress.ip_network("2803:f800::/32"),
    ipaddress.ip_network("2405:b500::/32"),
    ipaddress.ip_network("2405:8100::/32"),
    ipaddress.ip_network("2a06:98c0::/29"),
    ipaddress.ip_network("2c0f:f248::/32"),
]

def is_valid_ip(ip_str: str) -> bool:
    try:
        ipaddress.ip_address(ip_str.strip())
        return True
    except (ValueError, AttributeError):
        return False

def parse_user_agent_simple(ua_str: str) -> dict:
    """HTTP User-Agent 헤더를 기반으로 기본 OS, 브라우저, 기기 유형을 안전하게 파싱합니다."""
    if not ua_str:
        return {"device_type": "노트북 / PC", "os_name": "Windows 11", "browser_name": "Google Chrome"}

    # 1. OS Detection
    os_name = "기타 OS"
    if "Windows NT 10.0" in ua_str:
        os_name = "Windows 11"
    elif "Windows NT 6.3" in ua_str:
        os_name = "Windows 8.1"
    elif "Windows NT 6.1" in ua_str:
        os_name = "Windows 7"
    elif "Windows" in ua_str:
        os_name = "Windows"
    elif "Macintosh" in ua_str or "Mac OS X" in ua_str:
        os_name = "macOS"
    elif "iPhone" in ua_str:
        os_name = "iOS (iPhone)"
    elif "iPad" in ua_str:
        os_name = "iPadOS"
    elif "Android" in ua_str:
        os_name = "Android"
    elif "CrOS" in ua_str:
        os_name = "Chrome OS"
    elif "Linux" in ua_str:
        os_name = "Linux"

    # 2. Browser Detection
    browser_name = "Google Chrome"
    if "Whale/" in ua_str:
        browser_name = "Naver Whale"
    elif "Edg/" in ua_str:
        browser_name = "Microsoft Edge"
    elif "SamsungBrowser/" in ua_str:
        browser_name = "Samsung Internet"
    elif "Opera" in ua_str or "OPR/" in ua_str:
        browser_name = "Opera"
    elif "Chrome/" in ua_str:
        browser_name = "Google Chrome"
    elif "Firefox/" in ua_str:
        browser_name = "Mozilla Firefox"
    elif "Safari/" in ua_str and "Chrome" not in ua_str:
        browser_name = "Apple Safari"

    # 3. Device Type Detection
    device_type = "노트북 / PC"
    if any(m in ua_str for m in ["iPhone", "Android"]) and "iPad" not in ua_str and "Tablet" not in ua_str:
        device_type = "스마트폰"
    elif any(t in ua_str for t in ["iPad", "Tablet"]):
        device_type = "태블릿"

    return {
        "device_type": device_type,
        "os_name": os_name,
        "browser_name": browser_name,
    }

def is_cloudflare_ip(ip_obj: Union[ipaddress.IPv4Address, ipaddress.IPv6Address]) -> bool:
    return any(ip_obj in net for net in CLOUDFLARE_NETWORKS)

def get_client_ip(request: Union[Request, WebSocket]) -> str:
    """
    Extract real client IP safely.
    - If connecting directly from Cloudflare Edge IP or trusted proxy (127.0.0.1):
      - Extracts CF-Connecting-IP or leftmost IP from X-Forwarded-For.
      - If Nginx stamps X-Real-IP from non-Cloudflare, returns X-Real-IP directly.
    - If connecting directly from an untrusted client (not Cloudflare and not local Nginx):
      - Strictly uses socket IP (ignores all spoofed headers).
    """
    direct_host = "127.0.0.1"
    if request.client and request.client.host:
        direct_host = request.client.host.strip()

    cf_ip = request.headers.get("cf-connecting-ip")
    real_ip_str = request.headers.get("x-real-ip")
    xff = request.headers.get("x-forwarded-for")

    # Case A: Direct connection from a verified Cloudflare Edge IP (e.g. Uvicorn behind Cloudflare/proxy)
    try:
        direct_ip_obj = ipaddress.ip_address(direct_host)
        if is_cloudflare_ip(direct_ip_obj):
            if cf_ip and is_valid_ip(cf_ip):
                return cf_ip.strip()
            if xff:
                cand = xff.split(",")[0].strip()
                if is_valid_ip(cand):
                    return cand
            return direct_host
    except ValueError:
        pass

    # Case B: Connection from trusted local proxy (Nginx at 127.0.0.1)
    if direct_host in TRUSTED_PROXIES:
        if real_ip_str and is_valid_ip(real_ip_str):
            try:
                real_ip_obj = ipaddress.ip_address(real_ip_str.strip())
                # If Nginx saw a connection from Cloudflare
                if is_cloudflare_ip(real_ip_obj):
                    if cf_ip and is_valid_ip(cf_ip):
                        return cf_ip.strip()
                    if xff:
                        cand = xff.split(",")[0].strip()
                        if is_valid_ip(cand):
                            return cand
                # If Nginx saw a direct connection from a normal client (not Cloudflare)
                return str(real_ip_obj)
            except ValueError:
                pass
        # Fallback if no valid X-Real-IP
        if xff:
            cand = xff.split(",")[0].strip()
            if is_valid_ip(cand):
                return cand
        return direct_host

    # Case C: Untrusted direct connection -> ignore all spoofed headers
    return direct_host if is_valid_ip(direct_host) else "127.0.0.1"

# Password hashing with direct bcrypt
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False

def create_admin_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "role": "admin", "jti": secrets.token_hex(16)})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ADMIN_JWT_ALGORITHM)
    return encoded_jwt

def generate_session_token() -> str:
    return secrets.token_hex(32)

async def get_current_admin(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: AsyncSession = Depends(get_db)
) -> Admin:
    # 1. Check if caller presented a student session
    student_token = request.headers.get("X-Session-Token") or request.cookies.get("turtle_session")
    if student_token and not credentials:
        stmt = select(StudentSession).where(StudentSession.token == student_token)
        res = await db.execute(stmt)
        if res.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="관리자 권한이 필요합니다. 학생 계정으로는 접근할 수 없습니다."
            )

    # 2. Check admin bearer credentials
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="관리자 로그인이 필요합니다.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ADMIN_JWT_ALGORITHM])
        username: str = payload.get("sub")
        role: str = payload.get("role")
        if username is None or role != "admin":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="유효하지 않은 관리자 토큰입니다."
            )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="토큰이 만료되었거나 유효하지 않습니다."
        )
    
    stmt = select(Admin).where(Admin.username == username)
    result = await db.execute(stmt)
    admin = result.scalar_one_or_none()
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="관리자 계정을 찾을 수 없습니다."
        )

    # Validate that the token exists in active AdminSession (prevents reuse after logout)
    sess_stmt = select(AdminSession).where(AdminSession.token == token, AdminSession.admin_id == admin.id)
    sess_res = await db.execute(sess_stmt)
    admin_sess = sess_res.scalar_one_or_none()
    if not admin_sess:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="로그아웃되었거나 유효하지 않은 관리자 세션입니다."
        )

    return admin

async def get_current_student(
    request: Request,
    db: AsyncSession = Depends(get_db)
) -> Student:
    session_token = request.headers.get("X-Session-Token")
    if not session_token:
        session_token = request.cookies.get("turtle_session")
        
    if not session_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="로그인이 필요합니다. 학번과 이름으로 로그인해주세요."
        )
    
    stmt = select(StudentSession).where(StudentSession.token == session_token)
    result = await db.execute(stmt)
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="세션이 만료되었습니다. 다시 로그인해주세요."
        )
    
    # Check session expiration
    now = datetime.utcnow()
    if (now - session.created_at).total_seconds() > settings.STUDENT_SESSION_EXPIRE_HOURS * 3600:
        await db.delete(session)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="세션이 만료되었습니다. 다시 로그인해주세요."
        )
    
    # Update last heartbeat (Throttled to once every 60s to avoid unnecessary DB write locks)
    if not session.last_heartbeat or (now - session.last_heartbeat).total_seconds() > 60:
        session.last_heartbeat = now
        await db.commit()
    
    student_stmt = select(Student).where(Student.id == session.student_id, Student.active == True)
    student_res = await db.execute(student_stmt)
    student = student_res.scalar_one_or_none()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="비활성화되었거나 존재하지 않는 학생입니다."
        )
    return student

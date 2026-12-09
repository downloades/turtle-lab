import time
import asyncio
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from fastapi import HTTPException, status, Request

# --- In-Memory Device & IP Storage ---
_student_device_attempts: Dict[str, List[float]] = {}
_student_device_lockouts: Dict[str, float] = {}   # device_key -> lockout_timestamp
_student_account_attempts: Dict[str, List[float]] = {}  # ip:student_number -> attempts
_student_account_lockouts: Dict[str, float] = {}  # ip:student_number -> lockout_timestamp
_alerted_student_lockouts: Dict[str, float] = {}

_admin_device_attempts: Dict[str, List[float]] = {}
_admin_device_lockouts: Dict[str, float] = {}     # ip_key -> lockout_timestamp
_alerted_admin_lockouts: Dict[str, float] = {}

_ip_student_login_attempts: Dict[str, List[float]] = {}
_ip_lockout_last_alert: Dict[str, float] = {}
_student_save_attempts: Dict[int, List[float]] = {}
_admin_export_attempts: Dict[int, List[float]] = {}

# Metadata for currently locked devices/accounts/IPs (for admin inspection & per-device unblocking)
_locked_devices_meta: Dict[str, dict] = {}
# Real-time login attempt stream buffer (last 100 student & teacher login attempts)
_recent_login_attempts: List[dict] = []

def record_login_attempt_feed(
    site: str,           # "student" | "admin"
    success: bool,
    target: str,         # e.g. "20101 홍길동" or "admin"
    client_ip: str,
    device_id: str = "",
    reason: str = ""
):
    """Record login attempt into in-memory feed and broadcast to connected admins."""
    import uuid
    global _recent_login_attempts
    entry = {
        "id": str(uuid.uuid4())[:8],
        "site": site,
        "success": success,
        "target": target,
        "client_ip": client_ip,
        "device_id": device_id,
        "reason": reason,
        "timestamp": time.time()
    }
    _recent_login_attempts.append(entry)
    if len(_recent_login_attempts) > 100:
        _recent_login_attempts = _recent_login_attempts[-100:]
    
    try:
        from .websocket import ws_manager
        asyncio.create_task(ws_manager.broadcast_to_admins({
            "type": "login_attempt_feed",
            "attempt": entry
        }))
    except Exception:
        pass

def _clean_and_count(attempts_list: List[float], now: float, window_seconds: float) -> List[float]:
    """Prune timestamps older than window and return active timestamps."""
    return [t for t in attempts_list if now - t < window_seconds]

def get_device_identifier(request: Optional[Request], client_ip: str) -> str:
    """Extract persistent device ID from headers or cookies, fallback to client IP."""
    dev_id = None
    if request:
        dev_id = request.headers.get("X-Device-Id") or request.headers.get("x-device-id")
        if not dev_id:
            dev_id = request.cookies.get("turtle_device_id")
    if dev_id and len(dev_id.strip()) >= 8:
        return f"dev:{dev_id.strip()}"
    return f"ip:{client_ip}"


# --- Admin Login Rate Limiting (Strictly IP-based: 3 attempts -> 3 minutes lockout) ---
ADMIN_LOCKOUT_DURATION = 180       # 3 minutes (180 seconds)
ADMIN_MAX_FAILURES = 3             # 3 consecutive failures
ADMIN_ATTEMPT_WINDOW = 300.0       # 5 minute rolling window (prevents quick decay between manual typings)

def check_admin_login_rate_limit(request: Optional[Request], client_ip: str, username: str = ""):
    now = time.time()
    ip_key = f"ip:{client_ip}"
    
    # 1. Check if IP is currently locked out
    lockout_until = _admin_device_lockouts.get(ip_key, 0)
    if lockout_until > now:
        retry_after = max(1, int(lockout_until - now))
        record_login_attempt_feed(
            site="admin",
            success=False,
            target=username or "admin",
            client_ip=client_ip,
            device_id=ip_key,
            reason=f"관리자 3분 차단 중 접근 ({retry_after}초 남음)"
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"관리자 로그인 3회 연속 실패로 인해 해당 IP에서 3분간 로그인이 제한됩니다. ({retry_after}초 후 재시도 가능)",
            headers={
                "Retry-After": str(retry_after),
                "X-Lockout-Remaining": str(retry_after),
                "X-Lockout-Until": str(int(lockout_until * 1000))
            }
        )
    elif lockout_until > 0 and lockout_until <= now:
        _admin_device_lockouts.pop(ip_key, None)
        _admin_device_attempts.pop(ip_key, None)
        _locked_devices_meta.pop(ip_key, None)

async def record_admin_login_failure(request: Optional[Request], client_ip: str, username: str):
    now = time.time()
    ip_key = f"ip:{client_ip}"
    
    attempts = _admin_device_attempts.get(ip_key, [])
    attempts.append(now)
    attempts = _clean_and_count(attempts, now, ADMIN_ATTEMPT_WINDOW)
    _admin_device_attempts[ip_key] = attempts

    is_super = (username or "").strip().lower() == "admin"
    role_label = "👑 최고 관리자" if is_super else "👨‍🏫 일반 교사"
    target_label = "admin [👑 최고 관리자]" if is_super else f"{username or '교사'} [👨‍🏫 일반 교사]"
    reason_label = "👑 최고 관리자(admin) 비밀번호 불일치" if is_super else f"👨‍🏫 일반 교사({username}) 비밀번호 불일치"
    
    record_login_attempt_feed(
        site="admin",
        success=False,
        target=target_label,
        client_ip=client_ip,
        device_id=ip_key,
        reason=reason_label
    )
    
    current_fails = len(attempts)
    
    # Broadcast failure warning alert to admins for every attempt (1st, 2nd)
    if current_fails < ADMIN_MAX_FAILURES:
        warn_title = f"⚠️ {role_label} 로그인 {current_fails}회 실패 (3회 시 3분 잠금)"
        warn_detail = f"IP [{client_ip}]에서 {role_label} 계정({username or 'admin'}) 비밀번호 입력이 {current_fails}회 실패했습니다. (3회 연속 실패 시 해당 IP 3분간 잠금 차단)"
        try:
            from .event_logger import log_event_async
            from .websocket import ws_manager
            await log_event_async(
                event_type="security_alert",
                title=warn_title,
                detail=warn_detail,
                client_ip=client_ip
            )
            await ws_manager.broadcast_to_admins({
                "type": "security_alert",
                "title": warn_title,
                "detail": warn_detail,
                "client_ip": client_ip,
                "failed_count": current_fails,
                "max_failures": ADMIN_MAX_FAILURES,
                "timestamp": now
            })
        except Exception:
            pass

    if len(attempts) >= ADMIN_MAX_FAILURES:
        lockout_until = now + ADMIN_LOCKOUT_DURATION
        _admin_device_lockouts[ip_key] = lockout_until
        _admin_device_attempts.pop(ip_key, None)
        _locked_devices_meta[ip_key] = {
            "key": ip_key,
            "type": "admin",
            "ip": client_ip,
            "uuid": "",
            "student_number": "",
            "name": f"admin (👑 최고 관리자)" if is_super else f"{username} (👨‍🏫 일반 교사)",
            "failed_count": len(attempts),
            "lockout_until": lockout_until,
            "lockout_duration": ADMIN_LOCKOUT_DURATION,
            "created_at": now
        }
        
        try:
            from .event_logger import log_event_async
            from .websocket import ws_manager
            
            title = f"🚨 {role_label} 로그인 3회 연속 실패 (해당 IP 3분 잠금 차단)"
            detail = f"IP [{client_ip}]에서 {role_label} 계정({username or 'admin'}) 로그인 3회 연속 실패로 인해 해당 IP에서의 로그인이 3분간 차단되었습니다."
            
            await log_event_async(
                event_type="security_alert",
                title=title,
                detail=detail,
                client_ip=client_ip
            )
            await ws_manager.broadcast_to_admins({
                "type": "security_alert",
                "title": title,
                "detail": detail,
                "client_ip": client_ip,
                "lockout_seconds": ADMIN_LOCKOUT_DURATION,
                "timestamp": now
            })
        except Exception:
            pass
        return True, ADMIN_LOCKOUT_DURATION, lockout_until

    return False, 0, 0.0

def clear_admin_login_failures(request: Optional[Request], client_ip: str, username: str = ""):
    ip_key = f"ip:{client_ip}"
    _admin_device_attempts.pop(ip_key, None)
    _admin_device_lockouts.pop(ip_key, None)
    _locked_devices_meta.pop(ip_key, None)


# --- Student Login Rate Limiting (5 attempts -> 1 minute lockout) ---
STUDENT_LOCKOUT_DURATION = 60      # 1 minute (60 seconds)
STUDENT_MAX_FAILURES = 5           # 5 consecutive failures
STUDENT_ATTEMPT_WINDOW = 300.0     # 5 minute rolling window (prevents quick decay between manual typings)
STUDENT_IP_CEILING_LIMIT = 250     # 250 attempts per IP per 2 minutes (Accommodates 30 students in club/class)
STUDENT_IP_WINDOW = 120.0          # 2 minutes (120 seconds) rolling window

def check_student_login_rate_limit(request: Optional[Request], client_ip: str, student_number: str = ""):
    now = time.time()
    dev_key = get_device_identifier(request, client_ip)
    clean_num = student_number.strip() if student_number else ""
    acc_key = f"acc:{client_ip}:{clean_num}" if clean_num else None
    
    # 1. Check if device is currently locked out
    lockout_until = _student_device_lockouts.get(dev_key, 0)
    if lockout_until > now:
        retry_after = max(1, int(lockout_until - now))
        record_login_attempt_feed(
            site="student",
            success=False,
            target=clean_num or "기기 잠김",
            client_ip=client_ip,
            device_id=dev_key,
            reason=f"기기 1분 잠금 중 재시도 ({retry_after}초 남음)"
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"로그인 5회 연속 실패로 인해 1분간 로그인이 제한됩니다. ({retry_after}초 후 재시도 가능)",
            headers={
                "Retry-After": str(retry_after),
                "X-Lockout-Remaining": str(retry_after),
                "X-Lockout-Until": str(int(lockout_until * 1000)),
                "X-Lockout-Type": "device"
            }
        )
    elif lockout_until > 0 and lockout_until <= now:
        _student_device_lockouts.pop(dev_key, None)
        _student_device_attempts.pop(dev_key, None)
        _locked_devices_meta.pop(dev_key, None)

    # 1-1. Check if this student account from this IP is locked out (prevents switching browsers)
    if acc_key:
        acc_lockout = _student_account_lockouts.get(acc_key, 0)
        if acc_lockout > now:
            retry_after = max(1, int(acc_lockout - now))
            record_login_attempt_feed(
                site="student",
                success=False,
                target=clean_num or "학번 잠김",
                client_ip=client_ip,
                device_id=dev_key,
                reason=f"해당 학번 1분 잠금 중 재시도 ({retry_after}초 남음)"
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"해당 학번은 5회 연속 로그인 실패로 인해 1분간 로그인이 제한됩니다. ({retry_after}초 후 재시도 가능)",
                headers={
                    "Retry-After": str(retry_after),
                    "X-Lockout-Remaining": str(retry_after),
                    "X-Lockout-Until": str(int(acc_lockout * 1000)),
                    "X-Lockout-Type": "account"
                }
            )
        elif acc_lockout > 0 and acc_lockout <= now:
            _student_account_lockouts.pop(acc_key, None)
            _student_account_attempts.pop(acc_key, None)
            _locked_devices_meta.pop(acc_key, None)

    # 2. Check IP ceiling (Includes all login attempts from this IP in rolling 120s / 2 minutes)
    ip_attempts = _clean_and_count(_ip_student_login_attempts.get(client_ip, []), now, STUDENT_IP_WINDOW)
    _ip_student_login_attempts[client_ip] = ip_attempts
    if len(ip_attempts) >= STUDENT_IP_CEILING_LIMIT:
        oldest = min(ip_attempts)
        retry_after = max(1, int(STUDENT_IP_WINDOW - (now - oldest)))
        lockout_until = oldest + STUDENT_IP_WINDOW
        
        record_login_attempt_feed(
            site="student",
            success=False,
            target=clean_num or "IP 차단",
            client_ip=client_ip,
            device_id=dev_key,
            reason=f"교실 IP 250회 초과 (DDoS 의심 방어 차단)"
        )
        
        # Alert admins if not already alerted within 15 seconds
        if now - _ip_lockout_last_alert.get(client_ip, 0) > 15:
            _ip_lockout_last_alert[client_ip] = now
            try:
                from .event_logger import log_event_async
                from .websocket import ws_manager
                title = f"🚨 네트워크 IP 로그인 차단 (2분당 250회 초과)"
                detail = f"IP [{client_ip}]에서 2분(120초)간 로그인 시도가 250회를 초과하여 로그인이 일시 차단되었습니다. 대시보드 하단 보안 패널에서 실시간 확인 및 즉시 해제할 수 있습니다."
                asyncio.create_task(log_event_async(
                    event_type="security_alert",
                    title=title,
                    detail=detail,
                    client_ip=client_ip
                ))
                asyncio.create_task(ws_manager.broadcast_to_admins({
                    "type": "ip_lockout_alert",
                    "title": title,
                    "detail": detail,
                    "client_ip": client_ip,
                    "attempt_count": len(ip_attempts),
                    "limit": STUDENT_IP_CEILING_LIMIT,
                    "window_seconds": int(STUDENT_IP_WINDOW),
                    "retry_after": retry_after,
                    "lockout_until": int(lockout_until * 1000),
                    "timestamp": now
                }))
            except Exception:
                pass

        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"해당 IP에서 로그인 요청이 너무 많습니다 (2분당 250회 초과). {retry_after}초 후 다시 시도하거나 선생님께 문의하세요.",
            headers={
                "Retry-After": str(retry_after),
                "X-Lockout-Remaining": str(retry_after),
                "X-Lockout-Until": str(int(lockout_until * 1000)),
                "X-Lockout-Type": "ip"
            }
        )

    # 3. Record this login attempt for the IP (Both successful and failed attempts are counted)
    _ip_student_login_attempts[client_ip].append(now)

async def record_student_login_failure(request: Optional[Request], client_ip: str, student_number: str, name: str):
    now = time.time()
    dev_key = get_device_identifier(request, client_ip)
    clean_num = student_number.strip() if student_number else ""
    acc_key = f"acc:{client_ip}:{clean_num}" if clean_num else None
    
    # Record Device attempt
    attempts = _student_device_attempts.get(dev_key, [])
    attempts.append(now)
    attempts = _clean_and_count(attempts, now, STUDENT_ATTEMPT_WINDOW)
    _student_device_attempts[dev_key] = attempts

    # Record Account attempt
    acc_attempts_count = 0
    if acc_key:
        acc_attempts = _student_account_attempts.get(acc_key, [])
        acc_attempts.append(now)
        acc_attempts = _clean_and_count(acc_attempts, now, STUDENT_ATTEMPT_WINDOW)
        _student_account_attempts[acc_key] = acc_attempts
        acc_attempts_count = len(acc_attempts)
    
    name_display = f"{student_number} {name}".strip() if (student_number or name) else "미등록"
    fail_num = max(len(attempts), acc_attempts_count)
    record_login_attempt_feed(
        site="student",
        success=False,
        target=name_display,
        client_ip=client_ip,
        device_id=dev_key,
        reason=f"학번 또는 이름 불일치 (연속 {fail_num}회 실패)"
    )
    
    # Broadcast per-failure warnings (1st ~ 4th failure)
    if fail_num < STUDENT_MAX_FAILURES:
        uuid_str = dev_key.replace("dev:", "") if dev_key.startswith("dev:") else ""
        warn_title = f"⚠️ 학생 로그인 {fail_num}회 실패 ({name_display})"
        warn_detail = f"IP [{client_ip}]에서 학생 로그인 {fail_num}회 실패가 발생했습니다. (5회 시 1분 잠금)"
        if uuid_str:
            warn_detail += f"\nUUID: {uuid_str}"
        try:
            from .event_logger import log_event_async
            from .websocket import ws_manager
            await log_event_async(
                event_type="security_alert",
                title=warn_title,
                detail=warn_detail,
                student_number=student_number,
                student_name=name,
                client_ip=client_ip
            )
            await ws_manager.broadcast_to_admins({
                "type": "security_alert",
                "title": warn_title,
                "detail": warn_detail,
                "student_number": student_number,
                "student_name": name,
                "client_ip": client_ip,
                "device_id": dev_key,
                "uuid": uuid_str,
                "failed_count": fail_num,
                "max_failures": STUDENT_MAX_FAILURES,
                "timestamp": now
            })
        except Exception:
            pass

    # Requirement: When 5 or more failed attempts occur on device OR account, lockout for 1 min and broadcast alert with IP and UUID on 2nd line
    if len(attempts) >= STUDENT_MAX_FAILURES or acc_attempts_count >= STUDENT_MAX_FAILURES:
        lockout_until = now + STUDENT_LOCKOUT_DURATION
        _student_device_lockouts[dev_key] = lockout_until
        _student_device_attempts.pop(dev_key, None)
        if acc_key:
            _student_account_lockouts[acc_key] = lockout_until
            _student_account_attempts.pop(acc_key, None)

        uuid_val = dev_key.replace("dev:", "") if dev_key.startswith("dev:") else ""

        # Store exactly ONE entry in _locked_devices_meta under dev_key (linking acc_key)
        _locked_devices_meta[dev_key] = {
            "key": dev_key,
            "type": "device",
            "ip": client_ip,
            "uuid": uuid_val,
            "student_number": student_number,
            "name": name,
            "acc_key": acc_key,
            "failed_count": max(len(attempts), acc_attempts_count),
            "lockout_until": lockout_until,
            "lockout_duration": STUDENT_LOCKOUT_DURATION,
            "created_at": now
        }
        
        try:
            from .event_logger import log_event_async
            from .websocket import ws_manager
            
            name_display_box = f"[{student_number} {name}]" if (student_number and name) else f"[{student_number or name or '미등록'}]"
            alert_title = f"🚨 학생 기기 5회 연속 실패 (1분 잠금 차단)"
            
            # Line 1: IP & Attempt account
            alert_detail = f"IP [{client_ip}]에서 학생 로그인 5회 연속 실패가 발생하여 1분간 잠금 차단되었습니다."
            if student_number or name:
                alert_detail += f" (마지막 시도: {name_display_box})"
            # Line 2: Dedicated UUID line for clean distinction
            if uuid_val:
                alert_detail += f"\n기기 UUID: {uuid_val}"
            
            await log_event_async(
                event_type="security_alert",
                title=alert_title,
                detail=alert_detail,
                student_number=student_number,
                student_name=name,
                client_ip=client_ip
            )
            await ws_manager.broadcast_to_admins({
                "type": "security_alert",
                "title": alert_title,
                "detail": alert_detail,
                "student_number": student_number,
                "student_name": name,
                "client_ip": client_ip,
                "device_id": dev_key,
                "uuid": uuid_val,
                "lockout_seconds": STUDENT_LOCKOUT_DURATION,
                "timestamp": now
            })
        except Exception:
            pass
        return True, STUDENT_LOCKOUT_DURATION, lockout_until

    return False, 0, 0.0

def clear_student_login_failures(request: Optional[Request], client_ip: str, student_number: str = ""):
    dev_key = get_device_identifier(request, client_ip)
    _student_device_attempts.pop(dev_key, None)
    _student_device_lockouts.pop(dev_key, None)
    _locked_devices_meta.pop(dev_key, None)
    if student_number:
        clean_num = student_number.strip()
        acc_key = f"acc:{client_ip}:{clean_num}"
        _student_account_attempts.pop(acc_key, None)
        _student_account_lockouts.pop(acc_key, None)
        _locked_devices_meta.pop(acc_key, None)

def unlock_single_lockout(key: str) -> bool:
    """Unlocks a specific device and all associated account locks/attempts completely."""
    meta = _locked_devices_meta.pop(key, None)
    _student_device_lockouts.pop(key, None)
    _student_device_attempts.pop(key, None)
    _student_account_lockouts.pop(key, None)
    _student_account_attempts.pop(key, None)
    _admin_device_lockouts.pop(key, None)
    _admin_device_attempts.pop(key, None)
    
    # Thoroughly unlock any linked account, IP, and UUID
    if meta:
        acc_key = meta.get("acc_key")
        if acc_key:
            _student_account_lockouts.pop(acc_key, None)
            _student_account_attempts.pop(acc_key, None)
            _locked_devices_meta.pop(acc_key, None)
        client_ip = meta.get("ip")
        st_num = meta.get("student_number")
        uuid = meta.get("uuid")
        if client_ip and st_num:
            ak = f"acc:{client_ip}:{st_num.strip()}"
            _student_account_lockouts.pop(ak, None)
            _student_account_attempts.pop(ak, None)
            _locked_devices_meta.pop(ak, None)
        if client_ip and uuid:
            dk = f"dev:{uuid.strip()}"
            _student_device_lockouts.pop(dk, None)
            _student_device_attempts.pop(dk, None)
            _locked_devices_meta.pop(dk, None)
        if client_ip:
            ip_k = f"ip:{client_ip}"
            _student_device_lockouts.pop(ip_k, None)
            _student_device_attempts.pop(ip_k, None)
    return True

def reset_all_lockouts(client_ip: Optional[str] = None):
    """
    Clears all IP rate limits, student device lockouts, student account lockouts,
    and admin IP lockouts. If client_ip is provided, clears specifically for that IP.
    """
    global _ip_student_login_attempts, _student_device_lockouts, _student_device_attempts
    global _student_account_lockouts, _student_account_attempts, _admin_device_lockouts, _admin_device_attempts
    global _ip_lockout_last_alert, _locked_devices_meta

    if client_ip:
        _ip_student_login_attempts.pop(client_ip, None)
        _ip_lockout_last_alert.pop(client_ip, None)
        _admin_device_lockouts.pop(f"ip:{client_ip}", None)
        _admin_device_attempts.pop(f"ip:{client_ip}", None)
        
        keys_to_del = [k for k in _student_device_lockouts if client_ip in k]
        for k in keys_to_del:
            _student_device_lockouts.pop(k, None)
            _student_device_attempts.pop(k, None)
            _locked_devices_meta.pop(k, None)
            
        acc_keys_to_del = [k for k in _student_account_lockouts if f":{client_ip}:" in k]
        for k in acc_keys_to_del:
            _student_account_lockouts.pop(k, None)
            _student_account_attempts.pop(k, None)
            _locked_devices_meta.pop(k, None)
    else:
        _ip_student_login_attempts.clear()
        _ip_lockout_last_alert.clear()
        _student_device_lockouts.clear()
        _student_device_attempts.clear()
        _student_account_lockouts.clear()
        _student_account_attempts.clear()
        _admin_device_lockouts.clear()
        _admin_device_attempts.clear()
        _locked_devices_meta.clear()

def get_security_lockout_status(client_ip: Optional[str] = None) -> dict:
    """Return real-time lockout metrics with second-level countdowns, active locked device list, and recent attempts for admin dashboard."""
    now = time.time()
    ip_attempts = _clean_and_count(_ip_student_login_attempts.get(client_ip, []), now, STUDENT_IP_WINDOW) if client_ip else []
    is_ip_locked = len(ip_attempts) >= STUDENT_IP_CEILING_LIMIT
    
    ip_retry_after = 0
    ip_lockout_until = 0
    if is_ip_locked and ip_attempts:
        oldest = min(ip_attempts)
        ip_retry_after = max(0, int(STUDENT_IP_WINDOW - (now - oldest)))
        ip_lockout_until = int((oldest + STUDENT_IP_WINDOW) * 1000)
    
    active_device_locks = sum(1 for v in _student_device_lockouts.values() if v > now)
    active_account_locks = sum(1 for v in _student_account_lockouts.values() if v > now)
    
    device_expirations = [v for v in _student_device_lockouts.values() if v > now]
    max_device_remaining = max(0, int(max(device_expirations) - now)) if device_expirations else 0
    max_device_until = int(max(device_expirations) * 1000) if device_expirations else 0

    # Clean and build active locked devices list
    active_locked_items = []
    for k, meta in list(_locked_devices_meta.items()):
        if meta.get("lockout_until", 0) > now:
            rem = max(0, int(meta["lockout_until"] - now))
            active_locked_items.append({
                **meta,
                "remaining_seconds": rem,
                "lockout_until_ms": int(meta["lockout_until"] * 1000)
            })
        else:
            _locked_devices_meta.pop(k, None)

    active_locked_items.sort(key=lambda x: x.get("remaining_seconds", 0), reverse=True)

    window_reset_remaining = 0
    if ip_attempts:
        oldest = min(ip_attempts)
        window_reset_remaining = max(1, int(STUDENT_IP_WINDOW - (now - oldest)))
    else:
        window_reset_remaining = int(STUDENT_IP_WINDOW - (int(now) % int(STUDENT_IP_WINDOW)))

    return {
        "client_ip": client_ip,
        "ip_attempts_count": len(ip_attempts),
        "ip_ceiling_limit": STUDENT_IP_CEILING_LIMIT,
        "ip_window_seconds": int(STUDENT_IP_WINDOW),
        "window_reset_remaining": window_reset_remaining,
        "is_ip_locked": is_ip_locked,
        "ip_retry_after": ip_retry_after,
        "ip_lockout_until": ip_lockout_until,
        "active_device_locks": active_device_locks,
        "active_account_locks": active_account_locks,
        "max_device_remaining": max_device_remaining,
        "max_device_until": max_device_until,
        "locked_devices": active_locked_items,
        "recent_attempts": list(reversed([
            a for a in _recent_login_attempts
            if a.get("timestamp", 0) >= (
                datetime.combine((datetime.utcnow() + timedelta(hours=9)).date(), datetime.min.time()) - timedelta(hours=9)
            ).timestamp()
        ][-50:])),
        "timestamp": now
    }


# --- Student Run & Save Rate Limiting ---
STUDENT_SAVE_LIMIT = 60      # 60 saves/runs
STUDENT_SAVE_WINDOW = 60     # per 1 minute
STUDENT_SAVE_MIN_INTERVAL = 0.2  # 200ms minimum interval

_student_last_save_ts: Dict[int, float] = {}

def check_student_save_rate_limit(student_id: int):
    now = time.time()
    
    # 1. Burst interval check
    last_ts = _student_last_save_ts.get(student_id, 0)
    if now - last_ts < STUDENT_SAVE_MIN_INTERVAL:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="저장 요청 간격이 너무 짧습니다. 잠시 후 다시 시도해주세요."
        )
    _student_last_save_ts[student_id] = now
    
    # 2. Window count check
    attempts = _student_save_attempts.get(student_id, [])
    attempts = _clean_and_count(attempts, now, STUDENT_SAVE_WINDOW)
    attempts.append(now)
    _student_save_attempts[student_id] = attempts
    
    if len(attempts) > STUDENT_SAVE_LIMIT:
        oldest = min(attempts)
        retry_after = max(1, int(STUDENT_SAVE_WINDOW - (now - oldest)))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"코드 실행/저장 요청 제한(1분당 60회)을 초과했습니다. {retry_after}초 후 다시 시도해주세요.",
            headers={"Retry-After": str(retry_after)}
        )


# --- Student Grade & Solution View Rate Limiting (Anti-Console Spam) ---
STUDENT_GRADE_LIMIT = 30          # 30 grades per minute
STUDENT_GRADE_WINDOW = 60         # per 1 minute
STUDENT_GRADE_MIN_INTERVAL = 0.3  # 300ms minimum interval

_student_grade_attempts: Dict[int, List[float]] = {}
_student_last_grade_ts: Dict[int, float] = {}

def check_student_grade_rate_limit(student_id: int):
    now = time.time()
    last_ts = _student_last_grade_ts.get(student_id, 0)
    if now - last_ts < STUDENT_GRADE_MIN_INTERVAL:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="채점 요청 간격이 너무 짧습니다. 잠시 후 다시 시도해주세요."
        )
    _student_last_grade_ts[student_id] = now

    attempts = _student_grade_attempts.get(student_id, [])
    attempts = _clean_and_count(attempts, now, STUDENT_GRADE_WINDOW)
    attempts.append(now)
    _student_grade_attempts[student_id] = attempts

    if len(attempts) > STUDENT_GRADE_LIMIT:
        oldest = min(attempts)
        retry_after = max(1, int(STUDENT_GRADE_WINDOW - (now - oldest)))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"채점 요청 제한(1분당 {STUDENT_GRADE_LIMIT}회)을 초과했습니다. {retry_after}초 후 다시 시도해주세요.",
            headers={"Retry-After": str(retry_after)}
        )


# --- General Per-Client API Flood / DDoS Protection (F12 Console Loop Defense) ---
API_FLOOD_LIMIT = 150       # Max 150 API requests per 10s per unique session/device
API_FLOOD_WINDOW = 10.0     # 10 second rolling window
_api_flood_buckets: Dict[str, List[float]] = {}

def check_api_flood_limit(client_key: str) -> Optional[int]:
    """Returns retry_after seconds if client_key exceeds 150 requests in 10 seconds, else None."""
    now = time.time()
    # Periodically prune if dictionary grows large
    if len(_api_flood_buckets) > 5000:
        _api_flood_buckets.clear()
    bucket = _api_flood_buckets.get(client_key, [])
    bucket = [t for t in bucket if now - t < API_FLOOD_WINDOW]
    if len(bucket) >= API_FLOOD_LIMIT:
        _api_flood_buckets[client_key] = bucket
        oldest = min(bucket)
        return max(1, int(API_FLOOD_WINDOW - (now - oldest)))
    bucket.append(now)
    _api_flood_buckets[client_key] = bucket
    return None


# --- Admin Export Rate Limiting ---
ADMIN_EXPORT_LIMIT = 10     # 10 exports
ADMIN_EXPORT_WINDOW = 60    # per 1 minute

def check_admin_export_rate_limit(admin_id: int):
    now = time.time()
    attempts = _admin_export_attempts.get(admin_id, [])
    attempts = _clean_and_count(attempts, now, ADMIN_EXPORT_WINDOW)
    attempts.append(now)
    _admin_export_attempts[admin_id] = attempts
    
    if len(attempts) > ADMIN_EXPORT_LIMIT:
        oldest = min(attempts)
        retry_after = max(1, int(ADMIN_EXPORT_WINDOW - (now - oldest)))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"보고서 다운로드 요청 제한(1분당 10회)을 초과했습니다. {retry_after}초 후 다시 시도해주세요.",
            headers={"Retry-After": str(retry_after)}
        )


def reset_rate_limiter_state():
    """Reset all in-memory rate limiting counters (primarily for tests)."""
    _student_device_attempts.clear()
    _student_device_lockouts.clear()
    _student_account_attempts.clear()
    _student_account_lockouts.clear()
    _alerted_student_lockouts.clear()
    _admin_device_attempts.clear()
    _admin_device_lockouts.clear()
    _alerted_admin_lockouts.clear()
    _ip_student_login_attempts.clear()
    _student_save_attempts.clear()
    _admin_export_attempts.clear()
    _student_last_save_ts.clear()
    _student_grade_attempts.clear()
    _student_last_grade_ts.clear()
    _api_flood_buckets.clear()


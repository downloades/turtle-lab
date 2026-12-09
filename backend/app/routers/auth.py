import time
import json
import asyncio
from typing import Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from sqlalchemy.orm import joinedload

from ..database import get_db
from ..models import Student, StudentSession, Admin, AdminSession
from ..schemas import (
    StudentLoginRequest, AdminLoginRequest, AdminTokenResponse,
    StudentOut, StudentLoginResponse, StudentLoginApprovalRespondRequest
)
from ..pending_logins import pending_login_mgr
from ..auth import (
    verify_password, create_admin_access_token, generate_session_token,
    get_current_student, get_current_admin, get_client_ip
)
from ..rate_limiter import (
    check_admin_login_rate_limit, record_admin_login_failure, clear_admin_login_failures,
    check_student_login_rate_limit, record_student_login_failure, clear_student_login_failures,
    record_login_attempt_feed, get_device_identifier
)
from ..config import settings
from ..websocket import ws_manager

router = APIRouter(prefix="/api/auth", tags=["auth"])

@router.post("/student/login", response_model=StudentLoginResponse)
async def student_login(
    payload: StudentLoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    import re
    from sqlalchemy import func
    client_ip = get_client_ip(request)
    student_number = payload.student_number.strip()
    name = re.sub(r'\s+', ' ', payload.name.strip())
    
    # 1. Rate limiting check (Device/IP lockout: 5 failures = 1 min lockout)
    check_student_login_rate_limit(request, client_ip, student_number)
    
    # 2. Query Student (case-insensitive and trimmed for English & Korean names)
    stmt = (
        select(Student)
        .options(joinedload(Student.group))
        .where(
            func.trim(Student.student_number) == student_number,
            func.lower(func.trim(Student.name)) == func.lower(name)
        )
    )
    result = await db.execute(stmt)
    student = result.scalar_one_or_none()
    
    if not student:
        is_locked, retry_after, lockout_until = await record_student_login_failure(request, client_ip, student_number, name)
        if is_locked:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"로그인 연속 5회 실패로 기기가 1분간 잠겼습니다. {retry_after}초 후 다시 시도하거나 선생님께 문의하세요.",
                headers={
                    "Retry-After": str(retry_after),
                    "X-Lockout-Remaining": str(retry_after),
                    "X-Lockout-Until": str(int(lockout_until * 1000)),
                    "X-Lockout-Type": "device"
                }
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="학번 또는 이름을 확인해주세요."
        )
        
    if not student.active:
        is_locked, retry_after, lockout_until = await record_student_login_failure(request, client_ip, student_number, name)
        if is_locked:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"로그인 연속 5회 실패로 기기가 1분간 잠겼습니다. {retry_after}초 후 다시 시도하거나 선생님께 문의하세요.",
                headers={
                    "Retry-After": str(retry_after),
                    "X-Lockout-Remaining": str(retry_after),
                    "X-Lockout-Until": str(int(lockout_until * 1000)),
                    "X-Lockout-Type": "device"
                }
            )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ACCOUNT_DISABLED"
        )
    
    # Successful authentication -> reset failure counters
    clear_student_login_failures(request, client_ip, student_number)
    dev_key = get_device_identifier(request, client_ip)
    
    # Check if student is currently online
    is_online = ws_manager.is_student_online(student.id)
            
    if is_online and not payload.force:
        from ..event_logger import log_event_async
        name_fmt = f"[{student.student_number} {student.name}]"
        target_label = f"{student.student_number} {student.name} [🎒 학생]"

        # Record attempt feed so superadmin can see the duplicate attempt waiting for approval
        record_login_attempt_feed(
            site="student",
            success=False,
            target=target_label,
            client_ip=client_ip,
            device_id=dev_key,
            reason="⚠️ 중복 접속 감지 (기존 기기 승인 요청 대기)"
        )

        ticket = pending_login_mgr.create_ticket(
            student_id=student.id,
            student_number=student.student_number,
            student_name=student.name,
            attempt_ip=client_ip,
            attempt_uuid=dev_key,
            timeout_seconds=30.0
        )

        await log_event_async(
            event_type="duplicate_attempt",
            title=f"⚠️ {name_fmt} 중복 로그인 승인 요청 발생",
            detail=f"다른 기기에서 로그인을 시도하여 기존 기기에 승인 요청을 전송했습니다. (시도 IP: {client_ip}, UUID: {dev_key})",
            student_id=student.id,
            student_number=student.student_number,
            student_name=student.name,
            client_ip=client_ip
        )
        # Broadcast duplicate login attempt to admins in real-time
        await ws_manager.broadcast_to_admins({
            "type": "student_duplicate_attempt",
            "student_id": student.id,
            "student_number": student.student_number,
            "student_name": student.name,
            "client_ip": client_ip,
            "device_id": dev_key,
            "ticket_id": ticket.ticket_id,
            "timestamp": time.time(),
        })
        # Send interactive login approval request to student's currently active screen (PC #1)
        await ws_manager.send_to_student(student.id, {
            "type": "student_login_approval_request",
            "ticket_id": ticket.ticket_id,
            "attempt_ip": client_ip,
            "attempt_uuid": dev_key,
            "expires_at": ticket.expires_at,
            "timeout_seconds": 30.0,
            "timestamp": time.time(),
        })
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "APPROVAL_REQUIRED",
                "ticket_id": ticket.ticket_id,
                "expires_in": 30,
                "client_ip": client_ip,
                "device_id": dev_key,
                "message": "기존 접속 기기에서 승인 대기 중입니다."
            }
        )
        
    # If forced or reconnecting, disconnect other device and delete previous sessions
    is_forced = bool(is_online or payload.force)
    if is_forced:
        await ws_manager.force_logout_student(
            student.id,
            reason="새 기기에서 강제 전환 로그인하여 기존 기기의 접속이 종료되었습니다."
        )
        
    # Clear any previous sessions in DB
    await db.execute(delete(StudentSession).where(StudentSession.student_id == student.id))
    
    # Create new session token (protects against session fixation)
    session_token = generate_session_token()
    session = StudentSession(
        token=session_token,
        student_id=student.id,
        created_at=datetime.utcnow(),
        last_heartbeat=datetime.utcnow(),
    )
    # Update student device_id & memory caches
    clean_dev_id = dev_key.replace("dev:", "") if dev_key and dev_key.startswith("dev:") else dev_key
    if clean_dev_id and student.device_id != clean_dev_id:
        student.device_id = clean_dev_id
    if clean_dev_id:
        ws_manager.student_device_ids[student.id] = clean_dev_id
    if client_ip:
        ws_manager.student_ips[student.id] = client_ip

    # Ensure baseline device_info is initialized from HTTP User-Agent if empty
    from ..auth import parse_user_agent_simple
    ua_str = request.headers.get("user-agent", "")
    if not student.device_info or student.device_info in ("", "{}"):
        parsed_dev = parse_user_agent_simple(ua_str)
        parsed_dev["device_id"] = clean_dev_id or ""
        student.device_info = json.dumps(parsed_dev, ensure_ascii=False)
        ws_manager.update_student_device_info(student.id, parsed_dev)
    else:
        # Load existing device_info into memory ws_manager
        try:
            cur_info = json.loads(student.device_info)
            ws_manager.update_student_device_info(student.id, cur_info)
        except Exception:
            pass

    db.add(session)
    await db.commit()

    # Record login success in real-time attempt feed (Superadmin Security Panel)
    from ..event_logger import log_event_async
    name_fmt = f"[{student.student_number} {student.name}]"
    target_label = f"{student.student_number} {student.name} [🎒 학생]"
    reason_label = "✅ 새 기기 강제 전환 로그인 성공 (신규 세션 발급)" if is_forced else "✅ 정상 로그인 성공"
    title_label = f"🔄 {name_fmt} 새 기기 강제 전환 로그인 성공" if is_forced else f"✅ {name_fmt} 실습실 로그인 성공"
    detail_label = (
        f"기존 기기 세션을 종료하고 새 기기에서 정상 로그인 성공했습니다. (접속 IP: {client_ip})"
        if is_forced else
        f"새로운 실습 세션으로 정상 로그인했습니다. (접속 IP: {client_ip})"
    )

    record_login_attempt_feed(
        site="student",
        success=True,
        target=target_label,
        client_ip=client_ip,
        device_id=dev_key,
        reason=reason_label
    )

    # Log to event logger
    await log_event_async(
        event_type="force_login" if is_forced else "connect",
        title=title_label,
        detail=detail_label,
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        client_ip=client_ip
    )

    # Broadcast to all admins (Toast & Bell notification)
    await ws_manager.broadcast_to_admins({
        "type": "student_force_login" if is_forced else "student_connected",
        "student_id": student.id,
        "student_number": student.student_number,
        "student_name": student.name,
        "client_ip": client_ip,
        "device_id": dev_key,
        "title": title_label,
        "detail": detail_label,
        "is_forced": is_forced,
        "timestamp": time.time(),
    })
    
    # Set pure browser Session Cookie
    response.set_cookie(
        key="turtle_session",
        value=session_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/",
    )
    # Provide session token in response header for client sessionStorage fallback
    response.headers["X-Session-Token"] = session_token
    
    return StudentLoginResponse(
        student=StudentOut(
            id=student.id,
            student_number=student.student_number,
            name=student.name,
            group_id=student.group_id,
            group_name=student.group.name if student.group else None,
            active=student.active,
            created_at=student.created_at
        ),
        session_token=session_token
    )

@router.get("/student/me", response_model=StudentOut)
async def student_me(
    current_student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).options(joinedload(Student.group)).where(Student.id == current_student.id)
    res = await db.execute(stmt)
    student = res.scalar_one_or_none()
    return StudentOut(
        id=student.id,
        student_number=student.student_number,
        name=student.name,
        group_id=student.group_id,
        group_name=student.group.name if student.group else None,
        active=student.active,
        created_at=student.created_at
    )

@router.post("/student/logout")
async def student_logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    session_token = request.cookies.get("turtle_session") or request.headers.get("X-Session-Token")
    student_id = None
    student_name = ""
    student_number = ""
    if session_token:
        stmt = select(StudentSession).options(joinedload(StudentSession.student)).where(StudentSession.token == session_token)
        res = await db.execute(stmt)
        session = res.scalar_one_or_none()
        if session:
            student_id = session.student_id
            if session.student:
                student_name = session.student.name
                student_number = session.student.student_number
            await db.delete(session)
    response.delete_cookie(
        key="turtle_session",
        path="/",
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE
    )
    
    if student_id:
        if student_id in ws_manager.student_disconnect_grace_tasks:
            grace_task = ws_manager.student_disconnect_grace_tasks.pop(student_id)
            if not grace_task.done():
                grace_task.cancel()
        ws_manager.student_sockets.pop(student_id, None)
        ws_manager.student_last_seen.pop(student_id, None)
        client_ip = ws_manager.student_ips.pop(student_id, None) or get_client_ip(request)
        info = ws_manager.student_info.pop(student_id, {})
        eff_name = student_name or info.get("name", "")
        eff_num = student_number or info.get("student_number", "")
        dev_id = ws_manager.student_device_ids.pop(student_id, "") or get_device_identifier(request, client_ip)
        name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
        target_label = f"{eff_num} {eff_name}".strip() if (eff_num or eff_name) else f"학생 ID: {student_id}"

        # 1. Login Attempt Feed: 학생 직접 로그아웃
        try:
            record_login_attempt_feed(
                site="student",
                success=True,
                target=target_label,
                client_ip=client_ip,
                device_id=dev_id,
                reason="🚪 학생 직접 로그아웃"
            )
        except Exception:
            pass

        from ..event_logger import log_event_async
        await log_event_async(
            event_type="disconnect",
            title=f"🚪 {name_fmt} 학생 로그아웃",
            detail=f"학생이 직접 로그아웃하여 실습 세션이 종료되었습니다. (IP: {client_ip})",
            student_id=student_id,
            student_number=eff_num,
            student_name=eff_name,
            client_ip=client_ip
        )
        await ws_manager.broadcast_to_admins({
            "type": "student_disconnected",
            "student_id": student_id,
            "student_name": eff_name,
            "student_number": eff_num,
            "client_ip": client_ip,
            "reason": "logout",
            "timestamp": time.time(),
        })

    return {"status": "ok", "message": "로그아웃되었습니다."}

@router.get("/student/lockout-status")
async def get_student_lockout_status(
    request: Request,
    student_number: Optional[str] = None
):
    from ..rate_limiter import (
        get_device_identifier, _student_device_lockouts, _student_account_lockouts,
        _ip_student_login_attempts, STUDENT_IP_WINDOW, STUDENT_IP_CEILING_LIMIT, _clean_and_count,
        _locked_devices_meta
    )
    client_ip = get_client_ip(request)
    now = time.time()
    dev_key = get_device_identifier(request, client_ip)
    uuid_val = dev_key.replace("dev:", "") if dev_key.startswith("dev:") else ""
    
    # 1. Device lockout (Check dev_key, ip_key, and locked metadata)
    # STRICT: Must ONLY check student device lockouts, NEVER touch admin lockouts!
    dev_lockout = _student_device_lockouts.get(dev_key, 0)
    
    # Also check if device exists in active _locked_devices_meta (STRICT: type == 'device', NEVER 'admin')
    # In classroom environments where all PCs share the same external IP (NAT), do NOT match by IP alone!
    if dev_lockout <= 0 and _locked_devices_meta:
        for k, meta in _locked_devices_meta.items():
            if meta.get("type") == "device" and meta.get("lockout_until", 0) > now:
                # Match only by exact device_key or device UUID (never by shared classroom IP)
                if k == dev_key or (uuid_val and meta.get("uuid") == uuid_val):
                    dev_lockout = max(dev_lockout, meta.get("lockout_until", 0))
                elif not uuid_val and dev_key.startswith("ip:") and k == dev_key and meta.get("key") == dev_key:
                    dev_lockout = max(dev_lockout, meta.get("lockout_until", 0))

    dev_remaining = max(0, int(dev_lockout - now)) if dev_lockout > now else 0
    dev_until = int(dev_lockout * 1000) if dev_lockout > now else 0
    if dev_lockout > 0 and dev_lockout <= now:
        _student_device_lockouts.pop(dev_key, None)
        _student_device_lockouts.pop(f"ip:{client_ip}", None)
    
    # 2. Account lockout (STRICT: type == 'device' and matching student_number)
    clean_num = student_number.strip() if student_number else ""
    acc_key = f"acc:{client_ip}:{clean_num}" if clean_num else None
    acc_remaining = 0
    acc_until = 0
    if acc_key:
        acc_lockout = _student_account_lockouts.get(acc_key, 0)
        if acc_lockout <= 0 and _locked_devices_meta:
            for k, meta in _locked_devices_meta.items():
                if meta.get("type") == "device" and meta.get("lockout_until", 0) > now:
                    if meta.get("acc_key") == acc_key or (meta.get("student_number") == clean_num and meta.get("ip") == client_ip):
                        acc_lockout = max(acc_lockout, meta.get("lockout_until", 0))
        if acc_lockout > now:
            acc_remaining = max(0, int(acc_lockout - now))
            acc_until = int(acc_lockout * 1000)
        elif acc_lockout > 0 and acc_lockout <= now:
            _student_account_lockouts.pop(acc_key, None)
        
    # 3. IP ceiling
    ip_attempts = _clean_and_count(_ip_student_login_attempts.get(client_ip, []), now, STUDENT_IP_WINDOW)
    is_ip_locked = len(ip_attempts) >= STUDENT_IP_CEILING_LIMIT
    ip_remaining = 0
    ip_until = 0
    if is_ip_locked and ip_attempts:
        oldest = min(ip_attempts)
        ip_remaining = max(0, int(STUDENT_IP_WINDOW - (now - oldest)))
        ip_until = int((oldest + STUDENT_IP_WINDOW) * 1000)
        
    max_remaining = max(dev_remaining, acc_remaining, ip_remaining)
    is_locked = max_remaining > 0
    
    lockout_type = "none"
    if is_ip_locked:
        lockout_type = "ip"
    elif dev_remaining > 0:
        lockout_type = "device"
    elif acc_remaining > 0:
        lockout_type = "account"
        
    target_until = ip_until if lockout_type == "ip" else (dev_until if lockout_type == "device" else acc_until)
    
    return {
        "is_locked": is_locked,
        "remaining_seconds": max_remaining,
        "lockout_until": target_until,
        "lockout_type": lockout_type,
        "server_time": now,
        "ip_attempts_count": len(ip_attempts),
        "ip_ceiling_limit": STUDENT_IP_CEILING_LIMIT,
        "ip_window_seconds": int(STUDENT_IP_WINDOW)
    }

@router.get("/admin/lockout-status")
async def get_admin_lockout_status(request: Request):
    from ..rate_limiter import _admin_device_lockouts, _locked_devices_meta
    client_ip = get_client_ip(request)
    now = time.time()
    ip_key = f"ip:{client_ip}"

    lockout_until = _admin_device_lockouts.get(ip_key, 0)
    if lockout_until <= 0 and _locked_devices_meta:
        for k, meta in _locked_devices_meta.items():
            if meta.get("type") == "admin" and meta.get("ip") == client_ip and meta.get("lockout_until", 0) > now:
                lockout_until = max(lockout_until, meta.get("lockout_until", 0))

    if lockout_until > now:
        retry_after = max(1, int(lockout_until - now))
        return {
            "is_locked": True,
            "remaining_seconds": retry_after,
            "lockout_until": int(lockout_until * 1000),
            "client_ip": client_ip,
            "server_time": now
        }
    elif lockout_until > 0 and lockout_until <= now:
        _admin_device_lockouts.pop(ip_key, None)

    return {
        "is_locked": False,
        "remaining_seconds": 0,
        "lockout_until": 0,
        "client_ip": client_ip,
        "server_time": now
    }

@router.get("/student/login-approval-poll")
async def student_login_approval_poll(
    ticket_id: str,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    ticket = pending_login_mgr.get_ticket(ticket_id)
    if not ticket:
        return {"status": "not_found", "message": "요청을 찾을 수 없거나 이미 만료되었습니다."}
    
    if ticket.status == "pending":
        remaining = max(0, int(ticket.expires_at - time.time()))
        if remaining <= 0:
            ticket.status = "timeout"
            return {"status": "timeout", "message": "승인 대기 시간이 초과되었습니다."}
        return {"status": "pending", "remaining_seconds": remaining}

    if ticket.status == "rejected":
        return {"status": "rejected", "message": "기존 접속 기기에서 로그인을 거부했습니다."}

    if ticket.status in ("timeout", "cancelled"):
        return {"status": "timeout", "message": "승인 시간이 초과되었거나 취소되었습니다."}

    if ticket.status == "approved" and ticket.session_token:
        # Set browser Session Cookie on the response
        response.set_cookie(
            key="turtle_session",
            value=ticket.session_token,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,
            path="/",
        )
        response.headers["X-Session-Token"] = ticket.session_token
        return {
            "status": "approved",
            "session_token": ticket.session_token,
            "student": ticket.student_out_dict
        }

    return {"status": ticket.status, "message": "대기 중입니다."}

@router.post("/student/login-approval-respond")
async def student_login_approval_respond(
    payload: StudentLoginApprovalRespondRequest,
    request: Request,
    response: Response,
    current_student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    ticket = pending_login_mgr.get_ticket(payload.ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="만료되었거나 유효하지 않은 승인 요청입니다."
        )
    if ticket.student_id != current_student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="본인의 승인 요청만 처리할 수 있습니다."
        )
    if ticket.status != "pending":
        return {"status": ticket.status, "message": f"이미 {ticket.status} 처리된 요청입니다."}

    action = payload.action.strip().lower()
    from ..event_logger import log_event_async
    name_fmt = f"[{current_student.student_number} {current_student.name}]"
    target_label = f"{current_student.student_number} {current_student.name} [🎒 학생]"
    
    if action == "rejected":
        pending_login_mgr.resolve_ticket(payload.ticket_id, "rejected")
        title_label = f"🚫 {name_fmt} 중복 로그인 승인 거부 (본인 차단)"
        detail_label = f"다른 기기(시도 IP: {ticket.attempt_ip})의 로그인 요청을 본인이 직접 거부하여 차단했습니다."

        record_login_attempt_feed(
            site="student",
            success=False,
            target=target_label,
            client_ip=ticket.attempt_ip,
            device_id=ticket.attempt_uuid,
            reason="🚫 중복 로그인 기존 기기 본인 거부 (차단)"
        )

        await log_event_async(
            event_type="security_alert",
            title=title_label,
            detail=detail_label,
            student_id=current_student.id,
            student_number=current_student.student_number,
            student_name=current_student.name,
            client_ip=ticket.attempt_ip
        )
        await ws_manager.broadcast_to_admins({
            "type": "student_login_approval_rejected",
            "ticket_id": payload.ticket_id,
            "student_id": current_student.id,
            "student_number": current_student.student_number,
            "student_name": current_student.name,
            "client_ip": ticket.attempt_ip,
            "device_id": ticket.attempt_uuid,
            "title": title_label,
            "detail": detail_label,
            "timestamp": time.time()
        })
        return {"status": "rejected", "message": "로그인 요청을 거부했습니다."}

    elif action == "approved":
        # 1. Clear previous sessions for this student
        await db.execute(delete(StudentSession).where(StudentSession.student_id == current_student.id))
        
        # 2. Create new session for the new device
        new_session_token = generate_session_token()
        new_session = StudentSession(
            token=new_session_token,
            student_id=current_student.id,
            created_at=datetime.utcnow(),
            last_heartbeat=datetime.utcnow(),
        )
        db.add(new_session)
        await db.commit()

        # 3. Force logout current device (PC #1)
        await ws_manager.force_logout_student(
            current_student.id,
            reason="다른 기기 접속을 승인하여 현재 기기의 접속이 종료되었습니다."
        )

        # 4. Prepare student_out data
        stmt = select(Student).options(joinedload(Student.group)).where(Student.id == current_student.id)
        res = await db.execute(stmt)
        s = res.scalar_one_or_none()
        student_out = StudentOut(
            id=s.id,
            student_number=s.student_number,
            name=s.name,
            group_id=s.group_id,
            group_name=s.group.name if s.group else None,
            active=s.active,
            created_at=s.created_at
        ).model_dump(mode="json")

        pending_login_mgr.resolve_ticket(
            payload.ticket_id,
            "approved",
            session_token=new_session_token,
            student_out_dict=student_out
        )

        title_label = f"✅ {name_fmt} 로그인 성공 (기기 승인 전환)"
        detail_label = f"본인 승인으로 새 기기에 접속 권한을 인계하여 정상 로그인했습니다. (새 기기 IP: {ticket.attempt_ip})"

        # Record in real-time attempt feed for Super Admin Security Panel
        record_login_attempt_feed(
            site="student",
            success=True,
            target=target_label,
            client_ip=ticket.attempt_ip,
            device_id=ticket.attempt_uuid,
            reason="✅ 새 기기 본인 승인 전환 로그인 성공"
        )

        await log_event_async(
            event_type="force_login",
            title=title_label,
            detail=detail_label,
            student_id=current_student.id,
            student_number=current_student.student_number,
            student_name=current_student.name,
            client_ip=ticket.attempt_ip
        )
        await ws_manager.broadcast_to_admins({
            "type": "student_login_approval_approved",
            "ticket_id": payload.ticket_id,
            "student_id": current_student.id,
            "student_number": current_student.student_number,
            "student_name": current_student.name,
            "client_ip": ticket.attempt_ip,
            "device_id": ticket.attempt_uuid,
            "title": title_label,
            "detail": detail_label,
            "timestamp": time.time()
        })
        return {"status": "approved", "message": "새 기기 접속을 승인했습니다."}
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효하지 않은 동작입니다.")

@router.post("/student/login-approval-cancel")
async def student_login_approval_cancel(
    payload: dict
):
    tid = payload.get("ticket_id")
    if tid:
        ticket = pending_login_mgr.get_ticket(tid)
        if ticket and ticket.status == "pending":
            ticket.status = "cancelled"

            name_fmt = f"[{ticket.student_number} {ticket.student_name}]"
            target_label = f"{ticket.student_number} {ticket.student_name} [🎒 학생]"
            cancel_title = f"↩️ {name_fmt} 중복 로그인 요청 취소"
            cancel_detail = f"다른 기기(시도 IP: {ticket.attempt_ip})에서 시도했던 로그인 승인 요청을 스스로 취소했습니다."

            # 1. Immediately notify the active student (PC #1) to dismiss the approval toast
            await ws_manager.send_to_student(ticket.student_id, {
                "type": "student_login_approval_cancelled",
                "ticket_id": tid,
                "student_id": ticket.student_id,
                "student_number": ticket.student_number,
                "student_name": ticket.student_name,
                "timestamp": time.time()
            })

            # 2. Record in admin login attempt feed
            record_login_attempt_feed(
                site="student",
                success=False,
                target=target_label,
                client_ip=ticket.attempt_ip,
                device_id=ticket.attempt_uuid,
                reason="↩️ 다른 기기 로그인 승인 요청 본인 취소"
            )

            # 3. Log event for teachers
            from ..event_logger import log_event_async
            await log_event_async(
                event_type="duplicate_attempt",
                title=cancel_title,
                detail=cancel_detail,
                student_id=ticket.student_id,
                student_number=ticket.student_number,
                student_name=ticket.student_name,
                client_ip=ticket.attempt_ip
            )

            # 4. Broadcast real-time notification to all connected teachers/admins
            await ws_manager.broadcast_to_admins({
                "type": "student_login_approval_cancelled",
                "ticket_id": tid,
                "student_id": ticket.student_id,
                "student_number": ticket.student_number,
                "student_name": ticket.student_name,
                "client_ip": ticket.attempt_ip,
                "device_id": ticket.attempt_uuid,
                "title": cancel_title,
                "detail": cancel_detail,
                "timestamp": time.time()
            })

    return {"status": "ok"}

@router.post("/admin/login", response_model=AdminTokenResponse)
async def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    client_ip = get_client_ip(request)
    username = payload.username.strip()
    password = payload.password
    
    # 1. Admin rate limit check (Device/IP lockout: 3 failures = 3 min lockout)
    check_admin_login_rate_limit(request, client_ip, username)
    
    stmt = select(Admin).where(Admin.username == username)
    result = await db.execute(stmt)
    admin = result.scalar_one_or_none()
    
    if not admin or not verify_password(password, admin.password_hash):
        is_locked, retry_after, lockout_until = await record_admin_login_failure(request, client_ip, username)
        if is_locked:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"로그인 3회 실패로 해당 IP가 3분간 잠겼습니다. {retry_after}초 후 다시 시도하세요.",
                headers={
                    "Retry-After": str(retry_after),
                    "X-Lockout-Remaining": str(retry_after),
                    "X-Lockout-Until": str(int(lockout_until * 1000)),
                    "X-Lockout-Type": "admin"
                }
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="아이디 또는 비밀번호를 확인해주세요."
        )

    if not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="해당 교사 계정은 현재 비활성화(정지) 상태입니다. 최고 관리자에게 문의하세요."
        )
    
    dev_key = get_device_identifier(request, client_ip)
    
    # Check if admin/teacher is currently online (1-device limit for all devices equally)
    is_online = ws_manager.is_admin_online(admin.id)
    curr_uuid = ws_manager.admin_device_ids.get(admin.id) or ""

    if is_online and not payload.force:
        curr_ip = ws_manager.admin_ips.get(admin.id) or "기존 접속 IP"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ADMIN_ALREADY_LOGGED_IN",
                "current_ip": curr_ip,
                "current_uuid": curr_uuid or "기존 기기 UUID",
                "message": f"현재 다른 기기(IP: {curr_ip})에서 로그인 중입니다."
            }
        )

    if is_online or payload.force:
        # Clear previous admin sessions from DB & commit immediately to prevent SQLite deadlocks
        await db.execute(delete(AdminSession).where(AdminSession.admin_id == admin.id))
        await db.commit()
        # Force logout previous admin session
        await ws_manager.force_logout_admin(
            admin.id,
            reason=f"다른 기기(IP: {client_ip}, UUID: {dev_key})에서 로그인하여 기존 접속이 종료되었습니다.",
            title="다른 기기에서 로그인 감지"
        )

    admin_role = admin.role or ("SUPERADMIN" if admin.username == "admin" else "TEACHER")
    is_super = (admin_role == "SUPERADMIN") or (admin.username == "admin")
    admin_name = admin.name or ("최고 관리자" if is_super else admin.username)

    target_label = "admin [👑 최고 관리자]" if is_super else f"{admin.username} [👨‍🏫 일반 교사: {admin_name}]"
    reason_label = "👑 최고 관리자 시스템 로그인 성공" if is_super else f"👨‍🏫 일반 교사({admin_name}) 수업 지도 로그인 성공"
    title_label = "👑 최고 관리자 로그인" if is_super else f"👨‍🏫 일반 교사 ({admin_name}) 로그인"
    detail_label = f"[최고 관리자 (admin)] 시스템 총괄 로그인 (접속 IP: {client_ip})" if is_super else f"[{admin_name} ({admin.username})] 수업 지도 교사 로그인 (접속 IP: {client_ip})"

    # Reset attempts on success
    clear_admin_login_failures(request, client_ip, username)
    record_login_attempt_feed(
        site="admin",
        success=True,
        target=target_label,
        client_ip=client_ip,
        device_id=dev_key,
        reason=reason_label
    )
    access_token = create_admin_access_token(data={"sub": admin.username})

    admin_sess = AdminSession(
        token=access_token,
        admin_id=admin.id,
        client_ip=client_ip,
        created_at=datetime.utcnow(),
        last_heartbeat=datetime.utcnow(),
    )
    db.add(admin_sess)
    await db.commit()

    # Log admin login event & broadcast real-time alert (spawned as background tasks for instant response)
    try:
        from ..event_logger import log_event_async
        asyncio.create_task(log_event_async(
            event_type="admin_login",
            title=title_label,
            detail=detail_label,
            client_ip=client_ip
        ))
        asyncio.create_task(ws_manager.broadcast_to_admins({
            "type": "admin_login",
            "title": title_label,
            "detail": detail_label,
            "username": admin.username,
            "role": admin_role,
            "is_superadmin": is_super,
            "name": admin_name,
            "client_ip": client_ip,
            "timestamp": time.time(),
        }))
        asyncio.create_task(ws_manager.broadcast_to_admins({
            "type": "teacher_status_changed",
            "teacher_id": admin.id,
            "is_online": True,
            "client_ip": client_ip,
            "timestamp": time.time(),
        }))
        asyncio.create_task(ws_manager.broadcast_to_admins({
            "type": "teacher_list_updated",
            "timestamp": time.time(),
        }))
    except Exception:
        pass

    return AdminTokenResponse(
        access_token=access_token,
        username=admin.username,
        role=admin_role,
        name=admin_name,
        must_change_password=bool(admin.must_change_password)
    )

@router.get("/admin/me")
async def admin_me(
    request: Request,
    current_admin: Admin = Depends(get_current_admin)
):
    client_ip = get_client_ip(request)
    admin_role = current_admin.role or ("SUPERADMIN" if current_admin.username == "admin" else "TEACHER")
    admin_name = current_admin.name or ("최고 관리자" if current_admin.username == "admin" else current_admin.username)
    return {
        "id": current_admin.id,
        "username": current_admin.username,
        "role": admin_role,
        "name": admin_name,
        "must_change_password": bool(current_admin.must_change_password),
        "client_ip": client_ip
    }

@router.post("/admin/logout")
async def admin_logout(
    request: Request,
    current_admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.replace("Bearer ", "").strip() if auth_header else None
    if token:
        await db.execute(delete(AdminSession).where(AdminSession.token == token))
        await db.commit()
    if current_admin:
        client_ip = get_client_ip(request)
        is_super = (current_admin.role == "SUPERADMIN") or (current_admin.username == "admin") or (current_admin.id == 1)
        admin_role = "SUPERADMIN" if is_super else "TEACHER"
        admin_name = current_admin.name or ("최고 관리자" if is_super else current_admin.username)
        target_label = "admin [👑 최고 관리자]" if is_super else f"{current_admin.username} [👨‍🏫 일반 교사: {admin_name}]"
        title_label = "👑 최고 관리자 로그아웃" if is_super else f"👨‍🏫 일반 교사 [{admin_name}] 로그아웃"
        detail_label = f"{target_label} 계정이 정상적으로 로그아웃되었습니다. (IP: {client_ip})"

        # 1. Event Log
        try:
            from ..event_logger import log_event_async
            await log_event_async(
                event_type="admin_logout",
                title=title_label,
                detail=detail_label,
                client_ip=client_ip
            )
        except Exception:
            pass

        # 2. Login Attempt Feed
        try:
            record_login_attempt_feed(
                site="admin",
                success=True,
                target=target_label,
                client_ip=client_ip,
                reason="🚪 정상 로그아웃"
            )
        except Exception:
            pass

        # 3. Realtime Broadcast to All Admins
        try:
            await ws_manager.broadcast_to_admins({
                "type": "admin_logout",
                "title": title_label,
                "detail": detail_label,
                "admin_id": current_admin.id,
                "username": current_admin.username,
                "name": admin_name,
                "role": admin_role,
                "is_superadmin": is_super,
                "client_ip": client_ip,
                "timestamp": time.time(),
            })
            await ws_manager.broadcast_to_admins({
                "type": "teacher_status_changed",
                "teacher_id": current_admin.id,
                "is_online": False,
                "client_ip": None,
                "timestamp": time.time(),
            })
            await ws_manager.broadcast_to_admins({
                "type": "teacher_list_updated",
                "timestamp": time.time(),
            })
        except Exception:
            pass

        await ws_manager.disconnect_admin(current_admin.id, reason="Admin logged out")
    return {"status": "ok", "message": "관리자 로그아웃되었습니다."}

@router.post("/admin/tab-close")
async def admin_tab_close(
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """Notify server immediately when admin/teacher closes browser tab or window."""
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.replace("Bearer ", "").strip() if auth_header else None
    
    if not token:
        try:
            body = await request.json()
            if isinstance(body, dict):
                token = body.get("token")
        except Exception:
            pass

    if not token:
        return {"status": "ignored", "message": "No token provided"}

    current_admin = None
    try:
        sess_stmt = select(AdminSession).where(AdminSession.token == token)
        sess_res = await db.execute(sess_stmt)
        sess = sess_res.scalar_one_or_none()
        if sess:
            adm_stmt = select(Admin).where(Admin.id == sess.admin_id)
            adm_res = await db.execute(adm_stmt)
            current_admin = adm_res.scalar_one_or_none()
        else:
            from ..auth import decode_access_token
            payload = decode_access_token(token)
            if payload and "sub" in payload:
                admin_id = int(payload["sub"])
                adm_stmt = select(Admin).where(Admin.id == admin_id)
                adm_res = await db.execute(adm_stmt)
                current_admin = adm_res.scalar_one_or_none()
    except Exception:
        pass

    if not current_admin:
        return {"status": "ignored", "message": "Admin session not found"}

    client_ip = get_client_ip(request)
    is_super = (current_admin.role == "SUPERADMIN") or (current_admin.username == "admin") or (current_admin.id == 1)
    admin_role = "SUPERADMIN" if is_super else "TEACHER"
    admin_name = current_admin.name or ("최고 관리자" if is_super else current_admin.username)
    target_label = "admin [👑 최고 관리자]" if is_super else f"{current_admin.username} [👨‍🏫 일반 교사: {admin_name}]"
    title_label = "👑 최고 관리자 접속 종료 (탭 닫음)" if is_super else f"🚪 👨‍🏫 일반 교사 [{admin_name}] 접속 종료 (탭 닫음)"
    detail_label = (
        f"최고 관리자 [{current_admin.username}]가 브라우저 탭을 닫아 접속을 종료했습니다. (IP: {client_ip})"
        if is_super else
        f"일반 교사 [{admin_name} ({current_admin.username})]가 브라우저 탭을 닫아 접속을 종료했습니다. (IP: {client_ip})"
    )

    # 1. Login Attempt Feed (AdminSecurityPanel "실시간 로그인 시도 현황")
    try:
        dev_id = ws_manager.admin_device_ids.get(current_admin.id, "")
        record_login_attempt_feed(
            site="admin",
            success=True,
            target=target_label,
            client_ip=client_ip,
            device_id=dev_id,
            reason="🚪 브라우저 탭 닫음 (접속 종료)"
        )
    except Exception:
        pass

    # 2. Event Log
    try:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="admin_logout",
            title=title_label,
            detail=detail_label,
            client_ip=client_ip
        )
    except Exception:
        pass

    # 3. Realtime Broadcast to All Connected Admins
    try:
        await ws_manager.broadcast_to_admins({
            "type": "admin_disconnected",
            "title": title_label,
            "detail": detail_label,
            "admin_id": current_admin.id,
            "username": current_admin.username,
            "name": admin_name,
            "role": admin_role,
            "is_superadmin": is_super,
            "client_ip": client_ip,
            "reason": "tab_closed",
            "timestamp": time.time(),
        })
        await ws_manager.broadcast_to_admins({
            "type": "teacher_status_changed",
            "teacher_id": current_admin.id,
            "is_online": False,
            "client_ip": None,
            "timestamp": time.time(),
        })
        await ws_manager.broadcast_to_admins({
            "type": "teacher_list_updated",
            "timestamp": time.time(),
        })
    except Exception:
        pass

    # Cancel any pending grace disconnect task and clean up socket
    if current_admin.id in ws_manager.admin_disconnect_grace_tasks:
        task = ws_manager.admin_disconnect_grace_tasks.pop(current_admin.id)
        if not task.done():
            task.cancel()

    await ws_manager.disconnect_admin(current_admin.id, reason="Tab closed")
    return {"status": "ok", "message": "관리자 탭 닫음 알림 처리 완료"}

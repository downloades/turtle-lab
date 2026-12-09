import asyncio
import json
import time
from typing import Optional
from urllib.parse import urlparse
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from sqlalchemy import select
from sqlalchemy.orm import joinedload
import jwt

from ..database import AsyncSessionLocal
from ..models import StudentSession, Student, Admin, AdminSession, Progress, Lesson
from ..config import settings
from ..websocket import ws_manager
from ..auth import get_client_ip

router = APIRouter(tags=["websocket"])

def is_allowed_ws_origin(origin_header: Optional[str]) -> bool:
    if not origin_header:
        # If Origin header is not forwarded by Nginx reverse proxy, allow connection
        return True
    
    origin = origin_header.strip().rstrip("/")
    if origin == "null":
        return False

    # Check allowed origins configured in settings
    allowed_origins = {o.rstrip("/") for o in settings.ALLOWED_ORIGINS}
    allowed_origins.add("https://python.cdoeroom.cloud")
    allowed_origins.add("https://turtle.cdoeroom.cloud")
    if origin in allowed_origins:
        return True

    # In development mode, allow localhost and 127.0.0.1 on any port
    if settings.APP_ENV != "production":
        try:
            parsed = urlparse(origin)
            if parsed.scheme in ("http", "https"):
                hostname = parsed.hostname
                if hostname in ("localhost", "127.0.0.1"):
                    return True
        except Exception:
            return False

    return False

@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(None),
    role: str = Query("student")
):
    # 0. Origin validation
    origin = websocket.headers.get("origin")
    if not is_allowed_ws_origin(origin):
        await websocket.close(code=4008, reason="Origin not allowed")
        return

    if not token or token == "cookie":
        # Check cookies for student session
        cookies = websocket.cookies
        token = cookies.get("turtle_session")
        
    if not token or token == "cookie":
        await websocket.close(code=4001, reason="Authentication token missing")
        return
        
    authenticated_id = None
    
    async with AsyncSessionLocal() as db:
        if role == "admin":
            try:
                payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ADMIN_JWT_ALGORITHM])
                username = payload.get("sub")
                admin_role = payload.get("role")
                if not username or admin_role != "admin":
                    await websocket.close(code=4002, reason="Invalid admin token")
                    return
                admin_stmt = select(Admin).where(Admin.username == username)
                admin_res = await db.execute(admin_stmt)
                admin = admin_res.scalar_one_or_none()
                if not admin:
                    await websocket.close(code=4002, reason="Admin not found")
                    return
                # Check AdminSession in DB (rejects logged-out or invalidated tokens)
                admin_sess_stmt = select(AdminSession).where(AdminSession.token == token, AdminSession.admin_id == admin.id)
                admin_sess_res = await db.execute(admin_sess_stmt)
                if not admin_sess_res.scalar_one_or_none():
                    await websocket.close(code=4002, reason="Admin session not found or logged out")
                    return
                authenticated_id = admin.id
                admin_username = admin.username
                admin_name = admin.name or admin.username
                admin_role_val = admin.role or ("SUPERADMIN" if admin.username == "admin" else "TEACHER")
            except Exception:
                await websocket.close(code=4002, reason="Admin token validation failed")
                return
        else:
            # Student authentication
            sess_stmt = select(StudentSession).where(StudentSession.token == token)
            sess_res = await db.execute(sess_stmt)
            session = sess_res.scalar_one_or_none()
            if not session:
                await websocket.close(code=4003, reason="Invalid student session")
                return
                
            # Check expiration
            now = datetime.utcnow()
            if (now - session.created_at).total_seconds() > settings.STUDENT_SESSION_EXPIRE_HOURS * 3600:
                await websocket.close(code=4003, reason="Student session expired")
                return

            student_id = session.student_id
            authenticated_id = student_id
            
            stu_stmt = select(Student).where(Student.id == student_id, Student.active == True)
            stu_res = await db.execute(stu_stmt)
            student_obj = stu_res.scalar_one_or_none()
            if not student_obj:
                await websocket.close(code=4003, reason="Student account disabled or not found")
                return
            student_name = student_obj.name
            student_number = student_obj.student_number
            
    # Determine real client IP safely using trusted proxy verification
    client_ip = get_client_ip(websocket)
    device_id = websocket.headers.get("x-device-id") or websocket.headers.get("X-Device-Id") or websocket.cookies.get("turtle_device_id")

    if role == "admin":
        await ws_manager.connect_admin(
            websocket,
            authenticated_id,
            client_ip,
            device_id or "",
            username=admin_username,
            name=admin_name,
            role=admin_role_val
        )
    else:
        if device_id:
            ws_manager.student_device_ids[authenticated_id] = device_id
        await ws_manager.connect_student(websocket, authenticated_id, student_name, student_number, client_ip)
        
    # Start background 30s session / JWT revalidation task (runs even when no messages sent)
    async def periodic_revalidation():
        consecutive_failures = 0
        try:
            while True:
                await asyncio.sleep(30)
                try:
                    async with AsyncSessionLocal() as reval_db:
                        if role == "admin":
                            try:
                                payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ADMIN_JWT_ALGORITHM])
                                admin_user = payload.get("sub")
                                admin_chk = await reval_db.execute(select(Admin).where(Admin.username == admin_user))
                                admin_obj = admin_chk.scalar_one_or_none()
                                if not admin_obj:
                                    await websocket.close(code=4002, reason="Admin token expired or account removed")
                                    break
                                admin_sess_chk = await reval_db.execute(select(AdminSession).where(AdminSession.token == token, AdminSession.admin_id == admin_obj.id))
                                if not admin_sess_chk.scalar_one_or_none():
                                    consecutive_failures += 1
                                    if consecutive_failures >= 5:
                                        await websocket.close(code=4002, reason="Admin session logged out or expired")
                                        break
                                else:
                                    consecutive_failures = 0
                            except jwt.PyJWTError:
                                await websocket.close(code=4002, reason="Admin token expired or invalid")
                                break
                        else:
                            sess_chk = await reval_db.execute(select(StudentSession).where(StudentSession.token == token))
                            sess_obj = sess_chk.scalar_one_or_none()
                            if not sess_obj:
                                await websocket.close(code=4003, reason="Session terminated or logged out")
                                break
                            now_dt = datetime.utcnow()
                            if (now_dt - sess_obj.created_at).total_seconds() > settings.STUDENT_SESSION_EXPIRE_HOURS * 3600:
                                await reval_db.delete(sess_obj)
                                await reval_db.commit()
                                await websocket.close(code=4003, reason="Student session expired")
                                break
                except Exception:
                    pass
        except asyncio.CancelledError:
            pass
        except Exception:
            pass


    reval_task = asyncio.create_task(periodic_revalidation())

    # Per-connection WebSocket flood & event-spam protection (Blocks F12 Console ws.send() loops)
    ws_msg_timestamps: list[float] = []
    ws_last_event_ts: dict[str, float] = {}

    try:
        while True:
            data = await websocket.receive_text()
            if len(data) > 65536:
                continue

            now_ts = time.time()
            ws_msg_timestamps = [t for t in ws_msg_timestamps if now_ts - t < 5.0]
            ws_msg_timestamps.append(now_ts)
            if len(ws_msg_timestamps) > 120:
                await websocket.close(code=4009, reason="WebSocket message rate limit exceeded")
                break
            if len(ws_msg_timestamps) > 50:
                continue

            try:
                msg = json.loads(data)
                msg_type = msg.get("type")
                if role == "student":
                    ws_manager.record_student_heartbeat(authenticated_id)
                elif role == "admin":
                    ws_manager.record_admin_heartbeat(authenticated_id)

                if msg_type == "ping":
                    if role == "student":
                        if "tab_status" in msg and msg["tab_status"] in ("focused", "blurred"):
                            t_stat = msg["tab_status"]
                            changed, b_since, a_sec = ws_manager.set_student_tab_status(authenticated_id, t_stat)
                            if changed:
                                eff_name = student_name
                                eff_num = student_number
                                if not eff_name or not eff_num:
                                    info = ws_manager.student_info.get(authenticated_id, {})
                                    eff_name = info.get("name", student_name)
                                    eff_num = info.get("student_number", student_number)
                                name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
                                from ..event_logger import log_event_async

                                if t_stat == "blurred":
                                    await log_event_async(
                                        event_type="tab_blurred",
                                        title=f"🚨 {name_fmt} 실습 화면 이탈",
                                        detail=f"다른 프로그램 또는 다른 탭(인스타/유튜브 등)으로 화면을 전환했습니다. (IP: {client_ip})",
                                        student_id=authenticated_id,
                                        student_number=eff_num,
                                        student_name=eff_name,
                                        client_ip=client_ip
                                    )
                                    await ws_manager.broadcast_to_admins({
                                        "type": "student_tab_blurred",
                                        "student_id": authenticated_id,
                                        "student_number": eff_num,
                                        "student_name": eff_name,
                                        "client_ip": client_ip,
                                        "timestamp": time.time()
                                    })
                                elif t_stat == "focused":
                                    def format_dur(sec_val: float) -> str:
                                        s_total = int(max(sec_val, 0))
                                        h = s_total // 3600
                                        m = (s_total % 3600) // 60
                                        s = s_total % 60
                                        if h > 0:
                                            return f"{h}시간 {m}분 {s}초" if (m > 0 and s > 0) else (f"{h}시간 {m}분" if m > 0 else f"{h}시간")
                                        elif m > 0:
                                            return f"{m}분 {s}초" if s > 0 else f"{m}분"
                                        else:
                                            return f"{s}초"

                                    dur_formatted = format_dur(a_sec) if (a_sec and a_sec >= 1) else None
                                    title_text = f"🟢 {name_fmt} 실습 화면 복귀 ({dur_formatted} 이탈 후 복귀)" if dur_formatted else f"🟢 {name_fmt} 실습 화면 복귀"
                                    detail_text = f"Python Lab 실습 화면으로 다시 돌아왔습니다. (총 이탈 시간: {dur_formatted}, IP: {client_ip})" if dur_formatted else f"Python Lab 실습 화면으로 다시 돌아왔습니다. (IP: {client_ip})"

                                    await log_event_async(
                                        event_type="tab_focused",
                                        title=title_text,
                                        detail=detail_text,
                                        student_id=authenticated_id,
                                        student_number=eff_num,
                                        student_name=eff_name,
                                        client_ip=client_ip
                                    )
                                    await ws_manager.broadcast_to_admins({
                                        "type": "student_tab_focused",
                                        "student_id": authenticated_id,
                                        "student_number": eff_num,
                                        "student_name": eff_name,
                                        "client_ip": client_ip,
                                        "away_duration_sec": a_sec,
                                        "away_duration_formatted": dur_formatted,
                                        "timestamp": time.time()
                                    })

                                await ws_manager.broadcast_to_admins({
                                    "type": "student_tab_changed",
                                    "student_id": authenticated_id,
                                    "student_number": eff_num,
                                    "student_name": eff_name,
                                    "tab_status": t_stat,
                                    "blur_since": b_since,
                                    "timestamp": time.time()
                                })
                        if "ping_ms" in msg:
                            try:
                                ping_val = float(msg["ping_ms"])
                                ws_manager.record_student_ping(authenticated_id, ping_val)
                                # Broadcast real-time ping update to teacher admins
                                await ws_manager.broadcast_to_admins({
                                    "type": "student_ping",
                                    "student_id": authenticated_id,
                                    "ping_ms": round(ping_val, 1)
                                })
                            except Exception:
                                pass
                        if "device_info" in msg and isinstance(msg["device_info"], dict):
                            ws_manager.update_student_device_info(authenticated_id, msg["device_info"])
                    elif role == "admin":
                        ws_manager.record_admin_heartbeat(authenticated_id)
                    current_tab = ws_manager.get_student_tab_status(authenticated_id)[0] if role == "student" else "focused"
                    await websocket.send_text(json.dumps({
                        "type": "pong",
                        "tab_status": current_tab,
                        "client_ip": client_ip,
                        "timestamp": time.time()
                    }))
                elif msg_type == "ping_report":
                    if role == "student" and "ping_ms" in msg:
                        try:
                            ping_val = float(msg["ping_ms"])
                            ws_manager.record_student_ping(authenticated_id, ping_val)
                            await ws_manager.broadcast_to_admins({
                                "type": "student_ping",
                                "student_id": authenticated_id,
                                "ping_ms": round(ping_val, 1)
                            })
                        except Exception:
                            pass
                elif msg_type == "device_diagnostics":
                    if role == "student" and "device_info" in msg and isinstance(msg["device_info"], dict):
                        ws_manager.update_student_device_info(authenticated_id, msg["device_info"])
                        # Persist device environment snapshot to database
                        try:
                            async with AsyncSessionLocal() as diag_db:
                                stu_stmt = select(Student).where(Student.id == authenticated_id)
                                stu_res = await diag_db.execute(stu_stmt)
                                stu_obj = stu_res.scalar_one_or_none()
                                if stu_obj:
                                    stu_obj.device_info = json.dumps(msg["device_info"], ensure_ascii=False)
                                    dev_id_val = msg["device_info"].get("device_id") or ws_manager.student_device_ids.get(authenticated_id)
                                    if dev_id_val:
                                        stu_obj.device_id = dev_id_val
                                    await diag_db.commit()
                        except Exception:
                            pass
                elif msg_type == "tab_status":
                    if role == "student":
                        tab_status = msg.get("status", "focused")
                        changed, blur_since, away_sec = ws_manager.set_student_tab_status(authenticated_id, tab_status)
                        
                        if changed:
                            eff_name = student_name
                            eff_num = student_number
                            if not eff_name or not eff_num:
                                info = ws_manager.student_info.get(authenticated_id, {})
                                eff_name = info.get("name", student_name)
                                eff_num = info.get("student_number", student_number)

                            name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
                            from ..event_logger import log_event_async

                            if tab_status == "blurred":
                                await log_event_async(
                                    event_type="tab_blurred",
                                    title=f"🚨 {name_fmt} 실습 화면 이탈",
                                    detail=f"다른 프로그램 또는 다른 탭(인스타/유튜브 등)으로 화면을 전환했습니다. (IP: {client_ip})",
                                    student_id=authenticated_id,
                                    student_number=eff_num,
                                    student_name=eff_name,
                                    client_ip=client_ip
                                )
                                await ws_manager.broadcast_to_admins({
                                    "type": "student_tab_blurred",
                                    "student_id": authenticated_id,
                                    "student_number": eff_num,
                                    "student_name": eff_name,
                                    "client_ip": client_ip,
                                    "timestamp": time.time()
                                })
                            elif tab_status == "focused":
                                def format_dur(sec_val: float) -> str:
                                    s_total = int(max(sec_val, 0))
                                    h = s_total // 3600
                                    m = (s_total % 3600) // 60
                                    s = s_total % 60
                                    if h > 0:
                                        if m > 0 and s > 0:
                                            return f"{h}시간 {m}분 {s}초"
                                        elif m > 0:
                                            return f"{h}시간 {m}분"
                                        elif s > 0:
                                            return f"{h}시간 {s}초"
                                        else:
                                            return f"{h}시간"
                                    elif m > 0:
                                        return f"{m}분 {s}초" if s > 0 else f"{m}분"
                                    else:
                                        return f"{s}초"

                                dur_formatted = format_dur(away_sec) if (away_sec and away_sec >= 1) else None
                                title_text = f"🟢 {name_fmt} 실습 화면 복귀 ({dur_formatted} 이탈 후 복귀)" if dur_formatted else f"🟢 {name_fmt} 실습 화면 복귀"
                                detail_text = f"Python Lab 실습 화면으로 다시 돌아왔습니다. (총 이탈 시간: {dur_formatted}, IP: {client_ip})" if dur_formatted else f"Python Lab 실습 화면으로 다시 돌아왔습니다. (IP: {client_ip})"

                                await log_event_async(
                                    event_type="tab_focused",
                                    title=title_text,
                                    detail=detail_text,
                                    student_id=authenticated_id,
                                    student_number=eff_num,
                                    student_name=eff_name,
                                    client_ip=client_ip
                                )
                                await ws_manager.broadcast_to_admins({
                                    "type": "student_tab_focused",
                                    "student_id": authenticated_id,
                                    "student_number": eff_num,
                                    "student_name": eff_name,
                                    "client_ip": client_ip,
                                    "away_duration_sec": away_sec,
                                    "away_duration_formatted": dur_formatted,
                                    "timestamp": time.time()
                                })

                        await ws_manager.broadcast_to_admins({
                            "type": "student_tab_changed",
                            "student_id": authenticated_id,
                            "student_number": student_number,
                            "student_name": student_name,
                            "tab_status": tab_status,
                            "blur_since": blur_since,
                            "timestamp": time.time()
                        })
                elif msg_type == "code_paste":
                    # 에디터 내부 작성 중 복사/붙여넣기는 정상 작업이므로 교사 알림 발송 중단
                    pass
                elif msg_type == "code_paste_blocked":
                    if role == "student":
                        if now_ts - ws_last_event_ts.get("paste_blocked", 0) < 1.5:
                            continue
                        ws_last_event_ts["paste_blocked"] = now_ts
                        ws_manager.record_student_paste(authenticated_id)
                        try:
                            lines_count = max(1, min(10000, int(msg.get("lines_count", 1))))
                            chars_count = max(0, min(100000, int(msg.get("chars_count", 0))))
                        except Exception:
                            lines_count = 1
                            chars_count = 0
                        lesson_id = msg.get("lesson_id")
                        lesson_order = msg.get("lesson_order")

                        eff_name = student_name
                        eff_num = student_number
                        if not eff_name or not eff_num:
                            info = ws_manager.student_info.get(authenticated_id, {})
                            eff_name = info.get("name", student_name)
                            eff_num = info.get("student_number", student_number)

                        name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
                        step_str = f"{lesson_order}번 문제 " if lesson_order else ""

                        title_text = f"🛡️ {name_fmt} {step_str}외부 코드(OCR/웹) 붙여넣기 차단됨 ({chars_count}자)"
                        detail_text = f"외부에서 복사한 코드의 에디터 붙여넣기를 감지하여 원천 차단했습니다. 직접 타이핑하도록 안내 팝업을 표시했습니다. (차단된 글자수: {chars_count}자, IP: {client_ip})"

                        from ..event_logger import log_event_async
                        await log_event_async(
                            event_type="paste_blocked_alert",
                            title=title_text,
                            detail=detail_text,
                            student_id=authenticated_id,
                            student_number=eff_num,
                            student_name=eff_name,
                            client_ip=client_ip,
                            lesson_id=lesson_id
                        )

                        await ws_manager.broadcast_to_admins({
                            "type": "paste_blocked_alert",
                            "student_id": authenticated_id,
                            "student_number": eff_num,
                            "student_name": eff_name,
                            "lines_count": lines_count,
                            "chars_count": chars_count,
                            "lesson_id": lesson_id,
                            "lesson_order": lesson_order,
                            "title": title_text,
                            "client_ip": client_ip,
                            "timestamp": time.time()
                        })
                elif msg_type == "activity_switch":
                    act_id = msg.get("activity_id")
                    act_title = str(msg.get("activity_title") or "")[:100]
                    prev_title = str(msg.get("prev_title") or "")[:100]
                    if role == "student":
                        if now_ts - ws_last_event_ts.get("activity_switch", 0) < 1.0:
                            continue
                        ws_last_event_ts["activity_switch"] = now_ts
                        if act_id:
                            try:
                                ws_manager.set_student_current_activity(authenticated_id, int(act_id))
                            except Exception:
                                pass
                        eff_name = student_name
                        eff_num = student_number
                        if not eff_name or not eff_num:
                            info = ws_manager.student_info.get(authenticated_id, {})
                            eff_name = info.get("name", student_name)
                            eff_num = info.get("student_number", student_number)
                        name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
                        switch_text = f"[{prev_title}] ➔ [{act_title}]" if prev_title and prev_title != act_title else f"[{act_title}]"
                        title_text = f"📚 {name_fmt} 활동 전환"
                        detail_text = f"실습 활동을 {switch_text}(으)로 전환하여 열람했습니다. (IP: {client_ip})"

                        from ..event_logger import log_event_async
                        await log_event_async(
                            event_type="step_enter",
                            title=title_text,
                            detail=detail_text,
                            student_id=authenticated_id,
                            student_number=eff_num,
                            student_name=eff_name,
                            client_ip=client_ip
                        )

                        await ws_manager.broadcast_to_admins({
                            "type": "student_activity_switch",
                            "student_id": authenticated_id,
                            "student_number": eff_num,
                            "student_name": eff_name,
                            "activity_id": act_id,
                            "activity_title": act_title,
                            "prev_title": prev_title,
                            "title": title_text,
                            "detail": detail_text,
                            "client_ip": client_ip,
                            "timestamp": time.time()
                        })
                elif msg_type in ("lesson_view", "leave_lesson"):
                    lesson_id = msg.get("lesson_id")
                    is_menu = msg.get("is_menu", False) or msg_type == "leave_lesson" or not lesson_id

                    if role == "student":
                        if is_menu:
                            req_act_id = msg.get("activity_id")
                            if req_act_id:
                                try:
                                    ws_manager.set_student_current_activity(authenticated_id, int(req_act_id))
                                except Exception:
                                    pass
                            ws_manager.set_student_current_lesson(authenticated_id, None)
                            await ws_manager.broadcast_to_admins({
                                "type": "student_lesson_changed",
                                "student_id": authenticated_id,
                                "activity_id": ws_manager.get_student_current_activity(authenticated_id),
                                "lesson_id": None,
                                "lesson_order": None,
                                "lesson_title": "-",
                                "lesson_display": "-",
                                "timestamp": time.time()
                            })
                        else:
                            # Strict DB verification of lesson_id
                            valid_lesson = None
                            real_act_title = ""
                            try:
                                async with AsyncSessionLocal() as db_session:
                                    les_stmt = select(Lesson).options(joinedload(Lesson.activity)).where(Lesson.id == lesson_id)
                                    les_res = await db_session.execute(les_stmt)
                                    valid_lesson = les_res.scalar_one_or_none()
                                    if valid_lesson:
                                        real_act_id = valid_lesson.activity_id
                                        real_act_title = valid_lesson.activity.title if valid_lesson.activity else ""
                                        real_order = valid_lesson.order_index
                                        real_title = valid_lesson.title
                                        
                                        # Persist progress only for verified existing lessons
                                        prog_stmt = select(Progress).where(
                                            Progress.student_id == authenticated_id,
                                            Progress.activity_id == real_act_id
                                        )
                                        prog_res = await db_session.execute(prog_stmt)
                                        prog = prog_res.scalar_one_or_none()
                                        now = datetime.now(timezone.utc)
                                        if prog:
                                            prog.lesson_id = lesson_id
                                            prog.updated_at = now
                                        else:
                                            prog = Progress(
                                                student_id=authenticated_id,
                                                activity_id=real_act_id,
                                                lesson_id=lesson_id,
                                                updated_at=now
                                            )
                                            db_session.add(prog)
                                        await db_session.commit()
                            except Exception as e:
                                valid_lesson = None

                            # Reject unverified / non-existent lessons
                            if not valid_lesson:
                                continue

                            ws_manager.set_student_current_activity(authenticated_id, real_act_id)
                            ws_manager.set_student_current_lesson(authenticated_id, lesson_id)
                            clean_title = real_title.split("-")[0].strip() if real_title and "-" in real_title else (real_title or "")
                            lesson_display = f"{real_order}단계: {clean_title}" if real_order else clean_title
                            name_fmt = f"[{student_number} {student_name}]" if (student_number and student_name) else (f"[{student_name}]" if student_name else (f"[{student_number}]" if student_number else "[학생]"))

                            from ..event_logger import log_event_async
                            await log_event_async(
                                event_type="step_enter",
                                title=f"{name_fmt} {real_order}단계 실습 진입" if real_order else f"{name_fmt} 문제 실습 진입",
                                detail=f"[{lesson_display}] 문제 실습을 시작했습니다.",
                                student_id=authenticated_id,
                                student_number=student_number,
                                student_name=student_name,
                                activity_id=real_act_id,
                                lesson_id=lesson_id
                            )

                            await ws_manager.broadcast_to_admins({
                                "type": "student_step_enter",
                                "student_id": authenticated_id,
                                "student_number": student_number,
                                "student_name": student_name,
                                "activity_id": real_act_id,
                                "activity_title": real_act_title,
                                "lesson_id": lesson_id,
                                "lesson_order": real_order,
                                "lesson_title": clean_title,
                                "lesson_display": lesson_display,
                                "timestamp": time.time()
                            })

                            await ws_manager.broadcast_to_admins({
                                "type": "student_lesson_changed",
                                "student_id": authenticated_id,
                                "activity_id": real_act_id,
                                "activity_title": real_act_title,
                                "lesson_id": lesson_id,
                                "lesson_order": real_order,
                                "lesson_title": clean_title,
                                "lesson_display": lesson_display,
                                "timestamp": time.time()
                            })
            except json.JSONDecodeError:
                pass
            except Exception as e:
                # Catch any unexpected message processing error so it NEVER terminates the client websocket!
                pass
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        reval_task.cancel()
        try:
            await reval_task
        except asyncio.CancelledError:
            pass
        except Exception:
            pass
        await ws_manager.disconnect(websocket)

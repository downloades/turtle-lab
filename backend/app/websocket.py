import asyncio
import json
import time
from typing import Dict, Set, Optional, Any
from fastapi import WebSocket

class ConnectionManager:
    def __init__(self):
        # student_id -> Set of active WebSockets
        self.student_sockets: Dict[int, Set[WebSocket]] = {}
        # admin_id -> Set of active admin WebSockets
        self.admin_sockets: Dict[int, Set[WebSocket]] = {}
        # student_id -> last_seen unix timestamp
        self.student_last_seen: Dict[int, float] = {}
        # admin_id -> last_seen unix timestamp
        self.admin_last_seen: Dict[int, float] = {}
        # student_id -> currently active viewing lesson_id
        self.student_current_lessons: Dict[int, int] = {}
        # student_id -> client IP address
        self.student_ips: Dict[int, str] = {}
        # student_id -> device UUID string
        self.student_device_ids: Dict[int, str] = {}
        # student_id -> hardware / environment / browser diagnostics snapshot dict
        self.student_device_info: Dict[int, dict] = {}
        # student_id -> latest ping / latency in milliseconds
        self.student_pings: Dict[int, float] = {}
        # student_id -> accumulated paste count
        self.student_pastes: Dict[int, int] = {}
        # student_id -> accumulated away (blur) count
        self.student_away_counts: Dict[int, int] = {}
        # student_id -> accumulated total away duration in seconds
        self.student_total_away_seconds: Dict[int, int] = {}
        # admin_id -> client IP address
        self.admin_ips: Dict[int, str] = {}
        # admin_id -> client device UUID
        self.admin_device_ids: Dict[int, str] = {}
        # admin_id -> {"username": str, "name": str, "role": str}
        self.admin_info: Dict[int, dict] = {}
        # student_id -> {"name": str, "student_number": str}
        self.student_info: Dict[int, dict] = {}
        # student_id -> "focused" | "blurred"
        self.student_tab_status: Dict[int, str] = {}
        # student_id -> timestamp when blurred
        self.student_blur_since: Dict[int, float] = {}
        # reverse mapping websocket -> (role, identifier, ip)
        self.socket_meta: Dict[WebSocket, dict] = {}
        # admin_id -> pending disconnect grace task (prevents false tab-close on background sleep / navigation)
        self.admin_disconnect_grace_tasks: Dict[int, asyncio.Task] = {}
        # student_id -> pending disconnect grace task (prevents false offline during activity switch / page transitions / brief hiccups)
        self.student_disconnect_grace_tasks: Dict[int, asyncio.Task] = {}
        # student_id -> current activity ID
        self.student_current_activities: Dict[int, Optional[int]] = {}
        self._cleanup_task: Optional[asyncio.Task] = None

    async def start_heartbeat_monitor(self):
        if self._cleanup_task is None or self._cleanup_task.done():
            self._cleanup_task = asyncio.create_task(self._monitor_heartbeats())

    async def _monitor_heartbeats(self):
        while True:
            await asyncio.sleep(5)
            now = time.time()
            
            # 1. Clean up inactive students (>300s no heartbeat to accommodate browser background throttling)
            offline_students = []
            for student_id, last_seen in list(self.student_last_seen.items()):
                if now - last_seen > 300:
                    offline_students.append(student_id)
            
            for s_id in offline_students:
                self.student_last_seen.pop(s_id, None)
                ip = self.student_ips.pop(s_id, "unknown")
                self.student_current_lessons.pop(s_id, None)
                self.student_tab_status.pop(s_id, None)
                self.student_blur_since.pop(s_id, None)
                info = self.student_info.pop(s_id, {})
                sockets = self.student_sockets.pop(s_id, set())
                for ws in list(sockets):
                    self.socket_meta.pop(ws, None)
                try:
                    from ..database import AsyncSessionLocal
                    from ..models import StudentSession
                    from sqlalchemy import delete
                    async with AsyncSessionLocal() as db_session:
                        await db_session.execute(delete(StudentSession).where(StudentSession.student_id == s_id))
                        await db_session.commit()
                except Exception:
                    pass
                from .event_logger import log_event_async
                s_name = info.get("name", "")
                s_num = info.get("student_number", "")
                if not s_name or not s_num:
                    try:
                        from ..database import AsyncSessionLocal
                        from ..models import Student
                        from sqlalchemy import select
                        async with AsyncSessionLocal() as db_session:
                            stu_stmt = select(Student).where(Student.id == s_id)
                            stu_res = await db_session.execute(stu_stmt)
                            stu = stu_res.scalar_one_or_none()
                            if stu:
                                s_name = stu.name
                                s_num = stu.student_number
                    except Exception:
                        pass

                name_fmt = f"[{s_num} {s_name}]" if (s_num and s_name) else f"[{s_name or s_num or '학생'}]"
                target_label = f"{s_num} {s_name}".strip() if (s_num or s_name) else f"학생 ID: {s_id}"
                try:
                    from .rate_limiter import record_login_attempt_feed
                    record_login_attempt_feed(
                        site="student",
                        success=True,
                        target=target_label,
                        client_ip=ip,
                        device_id="",
                        reason="⚪ 하트비트 만료 (접속 종료)"
                    )
                except Exception:
                    pass

                await log_event_async(
                    event_type="disconnect",
                    title=f"{name_fmt} 접속 종료 (타임아웃)",
                    detail=f"하트비트 응답이 없어 세션이 만료되었습니다. (IP: {ip})",
                    student_id=s_id,
                    student_number=s_num,
                    student_name=s_name,
                    client_ip=ip
                )
                await self.broadcast_to_admins({
                    "type": "student_disconnected",
                    "student_id": s_id,
                    "student_name": s_name,
                    "student_number": s_num,
                    "client_ip": ip,
                    "reason": "heartbeat_timeout",
                    "timestamp": now,
                })

            # 2. Clean up abandoned admin records (>1800s and no active sockets)
            offline_admins = []
            for admin_id, last_seen in list(self.admin_last_seen.items()):
                active_socks = self.admin_sockets.get(admin_id, set())
                # Only clean up if admin has NO open sockets and has been inactive >1800s
                if len(active_socks) == 0 and (now - last_seen > 1800):
                    offline_admins.append(admin_id)
            for a_id in offline_admins:
                self.admin_last_seen.pop(a_id, None)
                self.admin_ips.pop(a_id, None)
                self.admin_sockets.pop(a_id, None)
                await self.broadcast_to_admins({
                    "type": "teacher_status_changed",
                    "teacher_id": a_id,
                    "is_online": False,
                    "client_ip": None,
                    "timestamp": now
                })

    async def connect_student(self, websocket: WebSocket, student_id: int, student_name: str = "", student_number: str = "", client_ip: str = "unknown"):
        await websocket.accept()

        # Cancel any pending grace disconnect task for this student (e.g. activity switch, page transition)
        had_grace_task = False
        if student_id in self.student_disconnect_grace_tasks:
            grace_task = self.student_disconnect_grace_tasks.pop(student_id)
            if not grace_task.done():
                grace_task.cancel()
            had_grace_task = True

        if student_id not in self.student_sockets:
            self.student_sockets[student_id] = set()
        
        was_offline = (len(self.student_sockets[student_id]) == 0) and (not had_grace_task)
        self.student_sockets[student_id].add(websocket)
        self.student_last_seen[student_id] = time.time()
        self.student_ips[student_id] = client_ip
        if student_id not in self.student_tab_status:
            self.student_tab_status[student_id] = "focused"
        if student_name or student_number or student_id not in self.student_info:
            self.student_info[student_id] = {
                "name": student_name,
                "student_number": student_number
            }
        self.socket_meta[websocket] = {"role": "student", "student_id": student_id, "ip": client_ip}
        
        if student_id not in self.student_current_lessons:
            try:
                from .database import AsyncSessionLocal
                from .models import Progress
                from sqlalchemy import select
                async with AsyncSessionLocal() as db_session:
                    p_res = await db_session.execute(
                        select(Progress).where(Progress.student_id == student_id).order_by(Progress.updated_at.desc()).limit(1)
                    )
                    latest_prog = p_res.scalar_one_or_none()
                    if latest_prog:
                        if student_id not in self.student_current_activities and latest_prog.activity_id:
                            self.student_current_activities[student_id] = latest_prog.activity_id
                        if latest_prog.lesson_id:
                            self.student_current_lessons[student_id] = latest_prog.lesson_id
            except Exception:
                pass

        if was_offline or had_grace_task:
            info = self.student_info.get(student_id, {})
            eff_name = info.get("name", student_name)
            eff_num = info.get("student_number", student_number)
            name_fmt = f"[{eff_num} {eff_name}]" if (eff_num and eff_name) else f"[{eff_name or eff_num or '학생'}]"
            
            if was_offline:
                from .event_logger import log_event_async
                await log_event_async(
                    event_type="connect",
                    title=f"{name_fmt} 실습 접속",
                    detail=f"새로운 실습 세션으로 연결되었습니다. (IP: {client_ip})",
                    student_id=student_id,
                    student_number=eff_num,
                    student_name=eff_name,
                    client_ip=client_ip
                )
            await self.broadcast_to_admins({
                "type": "student_connected",
                "student_id": student_id,
                "student_name": eff_name,
                "student_number": eff_num,
                "client_ip": client_ip,
                "is_reconnecting": False,
                "activity_id": self.student_current_activities.get(student_id),
                "lesson_id": self.student_current_lessons.get(student_id),
                "tab_status": self.student_tab_status.get(student_id, "focused"),
                "blur_since": self.student_blur_since.get(student_id),
                "timestamp": time.time(),
            })

    async def connect_admin(
        self,
        websocket: WebSocket,
        admin_id: int = 1,
        client_ip: str = "unknown",
        device_id: str = "",
        username: str = "admin",
        name: str = "최고 관리자",
        role: str = "SUPERADMIN"
    ):
        await websocket.accept()
        # Cancel any pending grace disconnect task for this admin
        if admin_id in self.admin_disconnect_grace_tasks:
            grace_task = self.admin_disconnect_grace_tasks.pop(admin_id)
            if not grace_task.done():
                grace_task.cancel()

        if admin_id not in self.admin_sockets:
            self.admin_sockets[admin_id] = set()
        self.admin_sockets[admin_id].add(websocket)
        self.admin_last_seen[admin_id] = time.time()
        self.admin_ips[admin_id] = client_ip
        if device_id:
            self.admin_device_ids[admin_id] = device_id
        self.admin_info[admin_id] = {
            "username": username,
            "name": name,
            "role": role
        }
        self.socket_meta[websocket] = {"role": "admin", "admin_id": admin_id, "ip": client_ip, "device_id": device_id}

        await self.broadcast_to_admins({
            "type": "teacher_status_changed",
            "teacher_id": admin_id,
            "is_online": True,
            "client_ip": client_ip,
            "timestamp": time.time()
        }, exclude_socket=websocket)

    async def disconnect_admin(self, admin_id: int, reason: str = "logout"):
        if admin_id in self.admin_disconnect_grace_tasks:
            grace_task = self.admin_disconnect_grace_tasks.pop(admin_id)
            if not grace_task.done():
                grace_task.cancel()
        sockets = self.admin_sockets.pop(admin_id, set())
        self.admin_last_seen.pop(admin_id, None)
        self.admin_ips.pop(admin_id, None)
        self.admin_device_ids.pop(admin_id, None)
        for ws in list(sockets):
            self.socket_meta.pop(ws, None)
            try:
                await ws.close(code=4002, reason=f"Admin session terminated: {reason}")
            except Exception:
                pass

    async def disconnect(self, websocket: WebSocket):
        meta = self.socket_meta.pop(websocket, None)
        if not meta:
            return
        
        role = meta.get("role")
        if role == "student":
            student_id = meta.get("student_id")
            client_ip = meta.get("ip", "unknown")
            if student_id in self.student_sockets:
                self.student_sockets[student_id].discard(websocket)
                if len(self.student_sockets[student_id]) == 0:
                    # Do not immediately disconnect or mark offline!
                    # Start a brief 3-second grace task to allow page refresh (F5) without false-offline flickering
                    if student_id in self.student_disconnect_grace_tasks:
                        old_task = self.student_disconnect_grace_tasks.pop(student_id)
                        if not old_task.done():
                            old_task.cancel()

                    # Broadcast grace period status immediately to teachers
                    s_info = self.student_info.get(student_id, {})
                    await self.broadcast_to_admins({
                        "type": "student_grace_period",
                        "student_id": student_id,
                        "student_name": s_info.get("name", ""),
                        "student_number": s_info.get("student_number", ""),
                        "client_ip": client_ip,
                        "is_reconnecting": True,
                        "grace_seconds": 3,
                        "timestamp": time.time()
                    })

                    async def student_grace_disconnect(s_id: int, ip: str):
                        try:
                            await asyncio.sleep(3)
                            # Verify if student is still disconnected after grace period
                            if s_id in self.student_sockets and len(self.student_sockets[s_id]) == 0:
                                self.student_sockets.pop(s_id, None)
                                self.student_last_seen.pop(s_id, None)
                                self.student_ips.pop(s_id, None)
                                self.student_current_lessons.pop(s_id, None)
                                self.student_current_activities.pop(s_id, None)
                                self.student_tab_status.pop(s_id, None)
                                self.student_blur_since.pop(s_id, None)
                                info = self.student_info.pop(s_id, {})
                                dev_id = self.student_device_ids.pop(s_id, "")

                                s_name = info.get("name", "")
                                s_num = info.get("student_number", "")
                                if not s_name or not s_num:
                                    try:
                                        from ..database import AsyncSessionLocal
                                        from ..models import Student
                                        from sqlalchemy import select
                                        async with AsyncSessionLocal() as db_session:
                                            stu_stmt = select(Student).where(Student.id == s_id)
                                            stu_res = await db_session.execute(stu_stmt)
                                            stu = stu_res.scalar_one_or_none()
                                            if stu:
                                                s_name = stu.name
                                                s_num = stu.student_number
                                    except Exception:
                                        pass

                                name_fmt = f"[{s_num} {s_name}]" if (s_num and s_name) else f"[{s_name or s_num or '학생'}]"
                                target_label = f"{s_num} {s_name}".strip() if (s_num or s_name) else f"학생 ID: {s_id}"

                                # 1. Login Attempt Feed: 브라우저 탭 닫음 (접속 종료)
                                try:
                                    from .rate_limiter import record_login_attempt_feed
                                    record_login_attempt_feed(
                                        site="student",
                                        success=True,
                                        target=target_label,
                                        client_ip=ip,
                                        device_id=dev_id,
                                        reason="🚪 브라우저 탭 닫음 (접속 종료)"
                                    )
                                except Exception:
                                    pass
                                
                                from .event_logger import log_event_async
                                await log_event_async(
                                    event_type="disconnect",
                                    title=f"{name_fmt} 접속 종료 (탭 닫음)",
                                    detail=f"브라우저 창을 닫아 세션이 종료되었습니다. (IP: {ip})",
                                    student_id=s_id,
                                    student_number=s_num,
                                    student_name=s_name,
                                    client_ip=ip
                                )
                                await self.broadcast_to_admins({
                                    "type": "student_disconnected",
                                    "student_id": s_id,
                                    "student_name": s_name,
                                    "student_number": s_num,
                                    "client_ip": ip,
                                    "is_reconnecting": False,
                                    "reason": "tab_closed",
                                    "timestamp": time.time(),
                                })
                        except asyncio.CancelledError:
                            pass
                        finally:
                            self.student_disconnect_grace_tasks.pop(s_id, None)

                    self.student_disconnect_grace_tasks[student_id] = asyncio.create_task(student_grace_disconnect(student_id, client_ip))
        elif role == "admin":
            admin_id = meta.get("admin_id", 1)
            client_ip = meta.get("ip", "unknown")
            if admin_id in self.admin_sockets:
                self.admin_sockets[admin_id].discard(websocket)
                if len(self.admin_sockets[admin_id]) == 0:
                    # Start a 5-second grace task to allow page transitions / reloads (F5) without false alarms
                    if admin_id in self.admin_disconnect_grace_tasks:
                        old_task = self.admin_disconnect_grace_tasks.pop(admin_id)
                        if not old_task.done():
                            old_task.cancel()

                    async def admin_grace_disconnect(a_id: int, ip: str):
                        try:
                            await asyncio.sleep(4)
                            # Verify if admin is still disconnected after grace period
                            active_socks = self.admin_sockets.get(a_id)
                            if active_socks is not None and len(active_socks) == 0:
                                self.admin_sockets.pop(a_id, None)
                                self.admin_last_seen.pop(a_id, None)
                                self.admin_ips.pop(a_id, None)
                                info = self.admin_info.pop(a_id, {})
                                u_name = info.get("username", "")
                                name = info.get("name", "")
                                admin_role = info.get("role", "")

                                if not u_name:
                                    try:
                                        from ..database import AsyncSessionLocal
                                        from ..models import Admin
                                        from sqlalchemy import select
                                        async with AsyncSessionLocal() as db_session:
                                            adm_stmt = select(Admin).where(Admin.id == a_id)
                                            adm_res = await db_session.execute(adm_stmt)
                                            adm = adm_res.scalar_one_or_none()
                                            if adm:
                                                u_name = adm.username
                                                name = adm.name or adm.username
                                                admin_role = adm.role or ("SUPERADMIN" if adm.username == "admin" else "TEACHER")
                                    except Exception:
                                        pass

                                is_super = (admin_role == "SUPERADMIN") or (u_name == "admin") or (a_id == 1)
                                teacher_name = name or u_name or ("최고 관리자" if is_super else "교사")
                                title_label = "👑 최고 관리자 접속 종료 (탭 닫음)" if is_super else f"🚪 👨‍🏫 일반 교사 [{teacher_name}] 접속 종료 (탭 닫음)"
                                detail_label = (
                                    f"최고 관리자 [{u_name or 'admin'}]가 브라우저 탭을 닫아 접속을 종료했습니다. (IP: {ip})"
                                    if is_super else
                                    f"일반 교사 [{teacher_name} ({u_name})]가 브라우저 탭을 닫아 접속을 종료했습니다. (IP: {ip})"
                                )

                                target_lbl = "admin [👑 최고 관리자]" if is_super else f"{u_name} [👨‍🏫 일반 교사: {teacher_name}]"
                                try:
                                    from .rate_limiter import record_login_attempt_feed
                                    record_login_attempt_feed(
                                        site="admin",
                                        success=True,
                                        target=target_lbl,
                                        client_ip=ip,
                                        device_id=self.admin_device_ids.get(a_id, ""),
                                        reason="🚪 브라우저 탭 닫음 (접속 종료)"
                                    )
                                except Exception:
                                    pass

                                try:
                                    from .event_logger import log_event_async
                                    await log_event_async(
                                        event_type="admin_logout",
                                        title=title_label,
                                        detail=detail_label,
                                        client_ip=ip
                                    )
                                except Exception:
                                    pass

                                await self.broadcast_to_admins({
                                    "type": "admin_disconnected",
                                    "title": title_label,
                                    "detail": detail_label,
                                    "admin_id": a_id,
                                    "username": u_name,
                                    "name": teacher_name,
                                    "role": admin_role,
                                    "is_superadmin": is_super,
                                    "client_ip": ip,
                                    "reason": "tab_closed",
                                    "timestamp": time.time()
                                })

                                await self.broadcast_to_admins({
                                    "type": "teacher_status_changed",
                                    "teacher_id": a_id,
                                    "is_online": False,
                                    "client_ip": None,
                                    "timestamp": time.time()
                                })
                        except asyncio.CancelledError:
                            # Reconnected within grace period!
                            pass
                        finally:
                            self.admin_disconnect_grace_tasks.pop(a_id, None)

                    self.admin_disconnect_grace_tasks[admin_id] = asyncio.create_task(admin_grace_disconnect(admin_id, client_ip))

    def record_student_heartbeat(self, student_id: int):
        self.student_last_seen[student_id] = time.time()

    def record_admin_heartbeat(self, admin_id: int):
        self.admin_last_seen[admin_id] = time.time()

    def set_student_tab_status(self, student_id: int, status: str) -> tuple:
        prev_status = self.student_tab_status.get(student_id, "focused")
        changed = (prev_status != status)
        self.student_tab_status[student_id] = status
        now = time.time()
        if status == "blurred":
            if changed:
                self.student_away_counts[student_id] = self.student_away_counts.get(student_id, 0) + 1
            if changed or student_id not in self.student_blur_since:
                self.student_blur_since[student_id] = now
            return changed, self.student_blur_since.get(student_id, now), 0
        else:
            prev_blur = self.student_blur_since.pop(student_id, None)
            away_sec = (now - prev_blur) if prev_blur else 0
            if away_sec > 0:
                self.student_total_away_seconds[student_id] = self.student_total_away_seconds.get(student_id, 0) + int(away_sec)
            return changed, None, away_sec

    def get_student_tab_status(self, student_id: int) -> tuple:
        status = self.student_tab_status.get(student_id, "focused")
        blur_since = self.student_blur_since.get(student_id)
        return status, blur_since

    def update_student_device_info(self, student_id: int, info: dict):
        if not info:
            return
        current = self.student_device_info.get(student_id, {})
        current.update(info)
        self.student_device_info[student_id] = current
        if "device_id" in info and info["device_id"]:
            self.student_device_ids[student_id] = info["device_id"]
        if "paste_count" in info:
            self.student_pastes[student_id] = info["paste_count"]
        if "ping_ms" in info:
            self.student_pings[student_id] = info["ping_ms"]

    def record_student_ping(self, student_id: int, ping_ms: float):
        if ping_ms is not None and ping_ms > 0:
            self.student_pings[student_id] = round(ping_ms, 1)

    def record_student_paste(self, student_id: int, count: int = 1):
        self.student_pastes[student_id] = self.student_pastes.get(student_id, 0) + count

    def get_student_device_id(self, student_id: int) -> Optional[str]:
        return self.student_device_ids.get(student_id)

    def set_student_current_lesson(self, student_id: int, lesson_id: Optional[int]):
        if lesson_id is None:
            self.student_current_lessons.pop(student_id, None)
        else:
            self.student_current_lessons[student_id] = lesson_id

    def get_student_current_lesson(self, student_id: int) -> Optional[int]:
        return self.student_current_lessons.get(student_id)

    def set_student_current_activity(self, student_id: int, activity_id: Optional[int]):
        if activity_id is None:
            self.student_current_activities.pop(student_id, None)
        else:
            self.student_current_activities[student_id] = activity_id

    def get_student_current_activity(self, student_id: int) -> Optional[int]:
        return self.student_current_activities.get(student_id)

    def get_student_ip(self, student_id: int) -> Optional[str]:
        return self.student_ips.get(student_id)

    def get_admin_ip(self, admin_id: int = 1) -> Optional[str]:
        if self.is_admin_online(admin_id):
            return self.admin_ips.get(admin_id)
        return None

    def is_student_online(self, student_id: int) -> bool:
        if student_id in self.student_sockets and len(self.student_sockets[student_id]) > 0:
            last_seen = self.student_last_seen.get(student_id, 0)
            return (time.time() - last_seen) <= 120
        if student_id in self.student_disconnect_grace_tasks:
            return True
        return False

    def is_student_reconnecting(self, student_id: int) -> bool:
        return student_id in self.student_disconnect_grace_tasks

    def is_admin_online(self, admin_id: int = 1) -> bool:
        if admin_id in self.admin_sockets and len(self.admin_sockets[admin_id]) > 0:
            return True
        if admin_id in self.admin_disconnect_grace_tasks:
            return True
        return False

    def get_online_student_ids(self) -> Set[int]:
        now = time.time()
        active = {
            s_id for s_id, sockets in self.student_sockets.items()
            if len(sockets) > 0 and (now - self.student_last_seen.get(s_id, 0)) <= 120
        }
        for s_id in self.student_disconnect_grace_tasks:
            active.add(s_id)
        return active

    async def force_logout_student(self, student_id: int, reason: str = "선생님에 의해 로그아웃되었습니다."):
        if student_id in self.student_disconnect_grace_tasks:
            grace_task = self.student_disconnect_grace_tasks.pop(student_id)
            if not grace_task.done():
                grace_task.cancel()
        client_ip = self.student_ips.get(student_id, "unknown")
        dev_id = self.student_device_ids.get(student_id, "")
        info = self.student_info.get(student_id, {})
        num = info.get("student_number", "")
        name = info.get("name", "")
        target = f"{num} {name}".strip() or f"학생 ID: {student_id}"

        # Record in real-time login attempt feed so admins see the kick-out live
        try:
            from .rate_limiter import record_login_attempt_feed
            record_login_attempt_feed(
                site="student",
                success=False,
                target=f"{target} [🎒 학생]",
                client_ip=client_ip,
                device_id=dev_id,
                reason=f"🔄 세션 강제 종료 (튕김): {reason}"
            )
        except Exception:
            pass

        try:
            from .event_logger import log_event_async
            await log_event_async(
                event_type="disconnect",
                title=f"🚨 [{target}] 강제 로그아웃 (세션 종료)",
                detail=f"선생님/관리자에 의해 접속이 강제 종료되었습니다. ({reason}) (IP: {client_ip})",
                student_id=student_id,
                student_number=num,
                student_name=name,
                client_ip=client_ip
            )
        except Exception:
            pass

        await self.broadcast_to_admins({
            "type": "student_force_logout",
            "title": f"🚨 [{target}] 강제 로그아웃",
            "detail": f"세션이 강제 종료되었습니다. ({reason})",
            "student_id": student_id,
            "student_number": num,
            "student_name": name,
            "client_ip": client_ip,
            "timestamp": time.time()
        })

        payload = json.dumps({
            "type": "force_logout",
            "student_id": student_id,
            "reason": reason
        })
        old_sockets = list(self.student_sockets.pop(student_id, set()))
        for ws in old_sockets:
            try:
                await ws.send_text(payload)
                await ws.close(code=4001, reason="force_logout")
            except Exception:
                pass
            self.socket_meta.pop(ws, None)
        self.student_last_seen.pop(student_id, None)
        self.student_ips.pop(student_id, None)
        self.student_device_ids.pop(student_id, None)

    async def force_logout_admin(self, admin_id: int = 1, reason: str = "다른 기기 또는 브라우저에서 관리자(교사)로 로그인하여 접속이 종료되었습니다.", title: str = "접속 종료 안내 (강제 로그아웃)", suspended: bool = False):
        if admin_id in self.admin_sockets:
            client_ip = self.admin_ips.get(admin_id, "unknown")
            dev_id = self.admin_device_ids.get(admin_id, "")
            info = self.admin_info.get(admin_id, {})
            u_name = info.get("username", "admin")
            name = info.get("name", "관리자")
            role = info.get("role", "SUPERADMIN" if admin_id == 1 else "TEACHER")
            is_super = (role == "SUPERADMIN") or (u_name == "admin") or (admin_id == 1)

            target_label = "admin [👑 최고 관리자]" if is_super else f"{u_name} [👨‍🏫 일반 교사: {name}]"

            # Record in real-time login attempt feed so admins see the kick-out live
            try:
                from .rate_limiter import record_login_attempt_feed
                record_login_attempt_feed(
                    site="admin",
                    success=False,
                    target=target_label,
                    client_ip=client_ip,
                    device_id=dev_id,
                    reason=f"🔄 세션 강제 종료 (튕김): {reason}"
                )
            except Exception:
                pass

            # Log to event history so it appears in Bell history and DB (background task to avoid SQLite transaction locks)
            try:
                from .event_logger import log_event_async
                asyncio.create_task(log_event_async(
                    event_type="admin_logout",
                    title=f"🚨 {target_label} 강제 로그아웃 (세션 종료)",
                    detail=f"{reason} (IP: {client_ip})",
                    client_ip=client_ip
                ))
            except Exception:
                pass

            # Broadcast to all admins (shows toast popup & bell entry in real time)
            try:
                asyncio.create_task(self.broadcast_to_admins({
                    "type": "admin_force_logout",
                    "title": f"🚨 {target_label} 강제 로그아웃",
                    "detail": reason,
                    "admin_id": admin_id,
                    "username": u_name,
                    "name": name,
                    "role": role,
                    "is_superadmin": is_super,
                    "client_ip": client_ip,
                    "suspended": suspended,
                    "timestamp": time.time()
                }))
            except Exception:
                pass

            payload = json.dumps({
                "type": "force_logout",
                "admin_id": admin_id,
                "reason": reason,
                "title": title,
                "suspended": suspended
            })
            dead = []
            for ws in list(self.admin_sockets[admin_id]):
                try:
                    await ws.send_text(payload)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                self.admin_sockets[admin_id].discard(ws)
                self.socket_meta.pop(ws, None)
            self.admin_sockets.pop(admin_id, None)
            self.admin_last_seen.pop(admin_id, None)
            self.admin_ips.pop(admin_id, None)
            self.admin_device_ids.pop(admin_id, None)

            await self.broadcast_to_admins({
                "type": "teacher_status_changed",
                "teacher_id": admin_id,
                "is_online": False,
                "client_ip": None,
                "timestamp": time.time()
            })

    async def force_logout_all(self, reason: str = "선생님에 의해 전체 학생이 로그아웃되었습니다."):
        try:
            from .rate_limiter import record_login_attempt_feed
            record_login_attempt_feed(
                site="student",
                success=False,
                target="전체 학생 일괄 [🎒 학생]",
                client_ip="서버 일괄 명령",
                reason=f"🔄 전체 학생 세션 강제 종료 (일괄 튕김): {reason}"
            )
        except Exception:
            pass

        try:
            from .event_logger import log_event_async
            await log_event_async(
                event_type="disconnect",
                title="🚨 전체 학생 일괄 강제 로그아웃",
                detail=f"선생님/관리자에 의해 전체 학생의 실습 세션이 일괄 종료되었습니다. ({reason})",
                client_ip="서버 일괄 명령"
            )
        except Exception:
            pass

        await self.broadcast_to_admins({
            "type": "student_force_logout",
            "title": "🚨 전체 학생 일괄 강제 로그아웃",
            "detail": f"전체 학생의 세션이 일괄 종료되었습니다. ({reason})",
            "all": True,
            "timestamp": time.time()
        })

        await self.broadcast_to_students({
            "type": "force_logout",
            "all": True,
            "reason": reason
        })

    async def broadcast(self, message: dict):
        """Broadcasts to both connected students and admin staff."""
        await self.broadcast_to_students(message)
        await self.broadcast_to_admins(message)

    async def broadcast_to_admins(self, message: dict, exclude_socket: Optional[WebSocket] = None, exclude_admin_id: Optional[int] = None):
        if not self.admin_sockets:
            return
        payload = json.dumps(message)
        for admin_id, sockets in list(self.admin_sockets.items()):
            if exclude_admin_id is not None and admin_id == exclude_admin_id:
                continue
            dead = []
            for ws in list(sockets):
                if exclude_socket is not None and ws == exclude_socket:
                    continue
                try:
                    await ws.send_text(payload)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                sockets.discard(ws)
                self.socket_meta.pop(ws, None)

    async def broadcast_to_students(self, message: dict):
        payload = json.dumps(message)
        for student_id, sockets in list(self.student_sockets.items()):
            dead = []
            for ws in list(sockets):
                try:
                    await ws.send_text(payload)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                sockets.discard(ws)
                self.socket_meta.pop(ws, None)

    async def send_to_student(self, student_id: int, message: dict):
        if student_id not in self.student_sockets:
            return
        payload = json.dumps(message)
        dead = []
        for ws in list(self.student_sockets[student_id]):
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.student_sockets[student_id].discard(ws)
            self.socket_meta.pop(ws, None)

ws_manager = ConnectionManager()

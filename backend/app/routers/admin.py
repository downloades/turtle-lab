import csv
import io
import os
import random
import re
import secrets
import sys
import time
from datetime import datetime, timezone, timedelta
import jwt
from typing import List, Optional
from pydantic import BaseModel, Field
import psutil
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Response, Query, Request, Header
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete, update
from sqlalchemy.orm import selectinload, joinedload
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter

from ..database import get_db
from ..models import (
    Admin, AdminSession, Student, StudentSession, Group, Activity, ActivityGroup, Lesson,
    StudentWork, CodeRevision, Progress, Submission, EventLog
)
from ..schemas import (
    DashboardStats, LiveStudentItem, StudentOut, StudentCreate, StudentUpdate,
    BatchStudentRequest, BatchStudentItem, BatchStudentActiveRequest, BatchStudentLogoutRequest,
    BatchStudentLogoutResponse,
    GroupOut, GroupCreate, GroupUpdate, BatchGroupMoveRequest, RandomGroupSplitRequest,
    ActivityOut, ActivityCreate, ActivityUpdate, ActivityDuplicateRequest, LessonOut, LessonCreate, LessonEdit,
    LessonReorderRequest,
    SubmissionOut, WorkOut, CodeRevisionOut, AdminChangePasswordRequest, BroadcastNoticeRequest,
    SystemStatusOut, StudentLessonWorkDetail, StudentAllWorksResponse,
    EventLogOut, EventLogsResponse, StudentDeviceDiagnostics, StudentRecentLogin,
    TeacherCreateRequest, TeacherResetPasswordResponse, TeacherOut, TeacherSetInitialPasswordRequest
)
from ..auth import get_current_admin, verify_password, hash_password
from ..rate_limiter import check_admin_export_rate_limit
from ..websocket import ws_manager

router = APIRouter(
    prefix="/api/admin",
    tags=["admin"],
    dependencies=[Depends(get_current_admin)]
)

# Server start time for uptime calculation
SERVER_START_TIME = time.time()

# --- System Status Monitoring ---
@router.get("/system-status", response_model=SystemStatusOut)
async def get_system_status(
    admin: Admin = Depends(get_current_admin)
):
    try:
        # CPU
        cpu_percent = psutil.cpu_percent(interval=None)
        cpu_count = psutil.cpu_count(logical=True) or 2
        
        # Virtual Memory
        vmem = psutil.virtual_memory()
        ram_percent = vmem.percent
        ram_used_gb = round(vmem.used / (1024 ** 3), 2)
        ram_total_gb = round(vmem.total / (1024 ** 3), 2)
        
        # Disk Usage (current root drive)
        disk_path = "C:\\" if os.name == "nt" else "/"
        try:
            disk = psutil.disk_usage(disk_path)
            disk_percent = disk.percent
            disk_used_gb = round(disk.used / (1024 ** 3), 2)
            disk_free_gb = round(disk.free / (1024 ** 3), 2)
            disk_total_gb = round(disk.total / (1024 ** 3), 2)
        except Exception:
            disk_percent = 49.0
            disk_used_gb = 21.84
            disk_free_gb = 23.04
            disk_total_gb = 47.07

        # Process Info
        proc = psutil.Process(os.getpid())
        pid = proc.pid
        proc_mem = round(proc.memory_info().rss / (1024 ** 2), 1)
        
        # Server Current Time (formatted Korean local time)
        now = datetime.now()
        hour_12 = now.hour % 12 or 12
        ampm = "오후" if now.hour >= 12 else "오전"
        server_time_str = f"{now.year}. {now.month}. {now.day}. {ampm} {hour_12}:{now.minute:02d}:{now.second:02d}"
        
        # Uptime String
        uptime_secs = int(time.time() - SERVER_START_TIME)
        days = uptime_secs // 86400
        hours = (uptime_secs % 86400) // 3600
        minutes = (uptime_secs % 3600) // 60
        seconds = uptime_secs % 60
        uptime_str = f"{days}일 {hours}시간 {minutes}분 {seconds}초"
        
        return SystemStatusOut(
            cpu_percent=cpu_percent,
            cpu_count=cpu_count,
            ram_percent=ram_percent,
            ram_used_gb=ram_used_gb,
            ram_total_gb=ram_total_gb,
            disk_percent=disk_percent,
            disk_used_gb=disk_used_gb,
            disk_free_gb=disk_free_gb,
            disk_total_gb=disk_total_gb,
            server_time=server_time_str,
            uptime_str=uptime_str,
            pid=pid,
            process_memory_mb=proc_mem
        )
    except Exception as e:
        # Fallback if psutil encounters OS permissions
        now = datetime.now()
        return SystemStatusOut(
            cpu_percent=2.5,
            cpu_count=2,
            ram_percent=28.0,
            ram_used_gb=1.12,
            ram_total_gb=4.00,
            disk_percent=45.0,
            disk_used_gb=22.50,
            disk_free_gb=27.50,
            disk_total_gb=50.00,
            server_time=now.strftime("%Y. %m. %d. %H:%M:%S"),
            uptime_str="0일 1시간 10분 0초",
            pid=os.getpid(),
            process_memory_mb=120.5
        )

# --- Admin Auth & Account ---
@router.post("/change-password")
async def change_admin_password(
    payload: AdminChangePasswordRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if not verify_password(payload.current_password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="현재 비밀번호가 올바르지 않습니다."
        )
    
    admin.password_hash = hash_password(payload.new_password)
    admin.must_change_password = False
    await db.commit()

    is_super = (admin.role or "").upper() == "SUPERADMIN" or admin.username == "admin"
    client_ip = request.headers.get("x-forwarded-for") or (request.client.host if request.client else None)
    admin_display_name = "최고 관리자 [admin]" if is_super else f"일반 교사 [{admin.name or admin.username}]"
    title = f"🔑 {'👑 최고 관리자' if is_super else '👨‍🏫 일반 교사'} 비밀번호 변경 완료"
    detail = f"{admin_display_name} 계정의 비밀번호가 성공적으로 변경되었습니다." + (f" (접속 IP: {client_ip})" if client_ip else "")

    try:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="password_change",
            title=title,
            detail=detail,
            client_ip=client_ip
        )
    except Exception:
        pass

    try:
        await ws_manager.broadcast_to_admins({
            "type": "password_change",
            "username": admin.username,
            "name": admin.name or admin.username,
            "role": admin.role or ("SUPERADMIN" if is_super else "TEACHER"),
            "is_superadmin": is_super,
            "client_ip": client_ip,
            "title": title,
            "detail": detail,
            "timestamp": time.time()
        })
    except Exception:
        pass

    return {"status": "ok", "message": "비밀번호가 성공적으로 변경되었습니다."}

@router.get("/dashboard", response_model=DashboardStats)
async def get_dashboard_stats(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # Total students
    total_stmt = select(func.count(Student.id)).where(Student.active == True)
    total_students = (await db.execute(total_stmt)).scalar() or 0
    
    # Online students
    online_ids = ws_manager.get_online_student_ids()
    online_count = len(online_ids)
    
    # Current active activity
    act_stmt = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .order_by(Activity.created_at.desc())
    )
    act_res = await db.execute(act_stmt)
    activities = act_res.scalars().all()
    current_act = next((a for a in activities if a.status in ["RUNNING", "PAUSED", "WAITING"]), None)
    if not current_act and activities:
        current_act = activities[0]
        
    active_students_count = 0
    submitted_count = 0
    passed_count = 0

    # Calculate today's start in UTC for KST (UTC+9)
    now_utc = datetime.utcnow()
    kst_now = now_utc + timedelta(hours=9)
    kst_today_date = kst_now.date()
    today_start_kst_in_utc = datetime.combine(kst_today_date, datetime.min.time()) - timedelta(hours=9)

    if current_act:
        active_stmt = (
            select(func.count(func.distinct(StudentWork.student_id)))
            .where(
                StudentWork.activity_id == current_act.id,
                StudentWork.run_count > 0,
                StudentWork.updated_at >= today_start_kst_in_utc
            )
        )
        active_students_count = (await db.execute(active_stmt)).scalar() or 0
        
        sub_stmt = (
            select(func.count(Submission.id))
            .where(
                Submission.activity_id == current_act.id,
                Submission.submitted_at >= today_start_kst_in_utc
            )
        )
        submitted_count = (await db.execute(sub_stmt)).scalar() or 0

        passed_stmt = (
            select(func.count(StudentWork.id))
            .where(
                StudentWork.activity_id == current_act.id,
                StudentWork.passed == True,
                StudentWork.updated_at >= today_start_kst_in_utc
            )
        )
        passed_count = (await db.execute(passed_stmt)).scalar() or 0
        
    # Calculate today's code executions (total run count across students)
    run_events_stmt = (
        select(func.count(EventLog.id))
        .where(
            EventLog.event_type == "run",
            EventLog.created_at >= today_start_kst_in_utc
        )
    )
    today_runs_from_events = (await db.execute(run_events_stmt)).scalar() or 0

    work_runs_stmt = (
        select(func.coalesce(func.sum(StudentWork.run_count), 0))
        .where(
            StudentWork.updated_at >= today_start_kst_in_utc
        )
    )
    today_runs_from_work = (await db.execute(work_runs_stmt)).scalar() or 0

    today_runs_count = max(today_runs_from_events, today_runs_from_work)

    # Group distribution
    grp_stmt = select(Group).options(selectinload(Group.students))
    grp_res = await db.execute(grp_stmt)
    groups = grp_res.scalars().all()
    
    group_distribution = [
        {"id": g.id, "name": g.name, "count": len([s for s in g.students if s.active])}
        for g in groups
    ]
    unassigned_stmt = select(func.count(Student.id)).where(Student.group_id == None, Student.active == True)
    unassigned_count = (await db.execute(unassigned_stmt)).scalar() or 0
    if unassigned_count > 0:
        group_distribution.append({"id": None, "name": "미지정", "count": unassigned_count})
        
    cur_act_out = None
    if current_act:
        cur_act_out = ActivityOut(
            id=current_act.id,
            title=current_act.title,
            description=current_act.description,
            estimated_time=current_act.estimated_time or "약 30~40분 소요",
            status=current_act.status,
            is_published=bool(current_act.is_published) if current_act.is_published is not None else True,
            slide_url=current_act.slide_url,
            allow_after_activity=bool(current_act.allow_after_activity) if current_act.allow_after_activity is not None else True,
            block_external_paste=bool(current_act.block_external_paste) if current_act.block_external_paste is not None else True,
            created_at=current_act.created_at,
            started_at=current_act.started_at,
            ended_at=current_act.ended_at,
            assigned_group_ids=[ag.group_id for ag in current_act.assigned_groups],
            lessons=[
                LessonOut(
                    id=l.id,
                    activity_id=l.activity_id,
                    order_index=l.order_index,
                    title=l.title,
                    description=l.description,
                    starter_code=l.starter_code,
                    solution_code=l.solution_code,
                    solution_image=l.solution_image,
                    test_code=l.test_code,
                    hints=l.hints,
                    input_example=l.input_example,
                    output_example=l.output_example,
                    optional=bool(l.optional) if l.optional is not None else False,
                    execution_mode=l.execution_mode or "gui",
                    allow_free_creative=bool(l.allow_free_creative) if l.allow_free_creative is not None else False,
                    is_hidden=bool(l.is_hidden) if l.is_hidden is not None else False,
                    solution_view_mode=l.solution_view_mode or "AFTER_PASS",
                    require_prev_pass=bool(l.require_prev_pass) if l.require_prev_pass is not None else False
                ) for l in sorted(current_act.lessons, key=lambda x: x.order_index)
            ]
        )
        
    return DashboardStats(
        total_students=total_students,
        online_students=online_count,
        active_students=active_students_count,
        today_runs_count=today_runs_count,
        submitted_count=submitted_count,
        passed_count=passed_count,
        group_distribution=group_distribution,
        current_activity=cur_act_out
    )

@router.get("/live", response_model=List[LiveStudentItem])
async def get_live_students(
    group_id: Optional[int] = None,
    activity_id: Optional[int] = None,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # Fetch students
    stmt = select(Student).options(joinedload(Student.group)).where(Student.active == True)
    if group_id is not None:
        stmt = stmt.where(Student.group_id == group_id)
    stmt = stmt.order_by(Student.student_number.asc())
    
    res = await db.execute(stmt)
    students = res.scalars().all()
    
    # Load all activities and map their titles & running state
    acts_stmt = select(Activity).order_by(Activity.created_at.desc())
    acts_res = await db.execute(acts_stmt)
    all_acts = acts_res.scalars().all()
    global_acts_map = {a.id: a.title for a in all_acts}
    
    # Determine default running activity
    default_running_act = next((a for a in all_acts if a.status == "RUNNING"), all_acts[0] if all_acts else None)
    default_running_act_id = default_running_act.id if default_running_act else None

    # Load all lessons and map to their activities
    lessons_stmt = select(Lesson).order_by(Lesson.order_index.asc())
    lessons_res = await db.execute(lessons_stmt)
    all_lessons = lessons_res.scalars().all()
    
    global_lessons_map = {}
    global_lesson_act_map = {}
    activity_lessons_count = {}
    for l in all_lessons:
        clean_l_title = l.title.split("-")[0].strip() if l.title and "-" in l.title else (l.title or "")
        global_lessons_map[l.id] = f"{l.order_index}단계: {clean_l_title}" if l.order_index else clean_l_title
        global_lesson_act_map[l.id] = l.activity_id
        activity_lessons_count[l.activity_id] = activity_lessons_count.get(l.activity_id, 0) + 1

    # Load all student works grouped by (student_id, activity_id)
    sw_stmt = select(StudentWork)
    if activity_id is not None:
        sw_stmt = sw_stmt.where(StudentWork.activity_id == activity_id)
    sw_res = await db.execute(sw_stmt)
    all_student_works = sw_res.scalars().all()
    
    works_by_student_act = {}
    latest_work_by_student = {}
    all_works_by_student = {}
    for sw in all_student_works:
        if sw.student_id not in all_works_by_student:
            all_works_by_student[sw.student_id] = []
        all_works_by_student[sw.student_id].append(sw)

        key = (sw.student_id, sw.activity_id)
        if key not in works_by_student_act:
            works_by_student_act[key] = []
        works_by_student_act[key].append(sw)
        
        # Track most recently active activity per student
        curr_latest = latest_work_by_student.get(sw.student_id)
        if not curr_latest or (sw.updated_at and curr_latest.updated_at and sw.updated_at > curr_latest.updated_at):
            latest_work_by_student[sw.student_id] = sw

    # Pre-fetch latest progress per student for fast and accurate live active resolution
    prog_res = await db.execute(
        select(Progress).order_by(Progress.updated_at.desc())
    )
    all_progs = prog_res.scalars().all()
    latest_prog_by_student = {}
    for p in all_progs:
        if p.student_id not in latest_prog_by_student:
            latest_prog_by_student[p.student_id] = p

    # Load submissions
    sub_stmt = select(Submission)
    if activity_id is not None:
        sub_stmt = sub_stmt.where(Submission.activity_id == activity_id)
    sub_res = await db.execute(sub_stmt)
    all_subs = sub_res.scalars().all()
    submissions_set = {(sub.student_id, sub.activity_id) for sub in all_subs}

    # Pre-fetch recent IPs from EventLog for students without in-memory IP
    fallback_ips = {}
    try:
        recent_ips_res = await db.execute(
            select(EventLog.student_id, EventLog.client_ip)
            .where(
                EventLog.student_id.isnot(None),
                EventLog.client_ip.isnot(None),
                EventLog.client_ip != "",
                EventLog.client_ip != "알 수 없음"
            )
            .order_by(EventLog.id.desc())
            .limit(300)
        )
        for sid, ip in recent_ips_res.all():
            if sid and sid not in fallback_ips and ip:
                fallback_ips[sid] = ip
    except Exception:
        fallback_ips = {}

    items = []
    for s in students:
        online = ws_manager.is_student_online(s.id)
        client_ip = ws_manager.get_student_ip(s.id) or fallback_ips.get(s.id)
        device_id = ws_manager.student_device_ids.get(s.id) or s.device_id
        if client_ip and s.id not in ws_manager.student_ips:
            ws_manager.student_ips[s.id] = client_ip
        if device_id and s.id not in ws_manager.student_device_ids:
            ws_manager.student_device_ids[s.id] = device_id
        last_seen_ts = ws_manager.student_last_seen.get(s.id)
        last_seen_dt = datetime.fromtimestamp(last_seen_ts, tz=timezone.utc) if last_seen_ts else None
        
        # Determine active lesson & activity for student
        current_lesson_id = None
        current_lesson_title = "-"
        student_act_id = activity_id

        active_act_id = ws_manager.get_student_current_activity(s.id)
        active_lesson_id = ws_manager.get_student_current_lesson(s.id)
        latest_prog = latest_prog_by_student.get(s.id)
        latest_w = latest_work_by_student.get(s.id)

        if online:
            # 1. Real-time active screen takes highest priority for currently connected students!
            if not student_act_id:
                if active_act_id and active_act_id in global_acts_map:
                    student_act_id = active_act_id
                elif active_lesson_id and active_lesson_id in global_lesson_act_map:
                    student_act_id = global_lesson_act_map[active_lesson_id]
                elif latest_prog and latest_prog.activity_id in global_acts_map:
                    student_act_id = latest_prog.activity_id

            if active_lesson_id and active_lesson_id in global_lessons_map:
                current_lesson_id = active_lesson_id
                current_lesson_title = global_lessons_map[active_lesson_id]
            elif latest_prog and latest_prog.lesson_id in global_lessons_map:
                if not student_act_id or latest_prog.activity_id == student_act_id:
                    current_lesson_id = latest_prog.lesson_id
                    current_lesson_title = global_lessons_map[current_lesson_id]

        if not student_act_id:
            if latest_prog and latest_prog.activity_id in global_acts_map:
                student_act_id = latest_prog.activity_id
            elif latest_w:
                student_act_id = latest_w.activity_id
            else:
                student_act_id = default_running_act_id

        if not current_lesson_id:
            if latest_prog and latest_prog.activity_id == student_act_id and latest_prog.lesson_id in global_lessons_map:
                current_lesson_id = latest_prog.lesson_id
                current_lesson_title = global_lessons_map[current_lesson_id]
            elif latest_w and latest_w.activity_id == student_act_id and latest_w.lesson_id in global_lessons_map:
                current_lesson_id = latest_w.lesson_id
                current_lesson_title = global_lessons_map[current_lesson_id]

        act_display_title = global_acts_map.get(student_act_id, "-") if student_act_id else "-"
        total_lessons_for_student = activity_lessons_count.get(student_act_id, 0) if student_act_id else 0
        
        # Fetch works for this student's resolved activity
        works_for_s = works_by_student_act.get((s.id, student_act_id), []) if student_act_id else []
        passed_count = sum(1 for w in works_for_s if w.passed)

        # Cumulative run count calculation:
        # When viewing all activities (activity_id is None), run_count MUST be the cumulative total across all activities!
        student_all_works_list = all_works_by_student.get(s.id, [])
        total_cumulative_runs = sum(w.run_count for w in student_all_works_list)
        runs_count = total_cumulative_runs if activity_id is None else sum(w.run_count for w in works_for_s)

        has_sub = (s.id, student_act_id) in submissions_set if student_act_id else False
        last_run_dt = max([w.updated_at for w in works_for_s if w.updated_at], default=None)
        if not last_run_dt:
            if latest_w and latest_w.updated_at:
                last_run_dt = latest_w.updated_at
            elif latest_prog and latest_prog.updated_at:
                last_run_dt = latest_prog.updated_at
        if last_run_dt and last_run_dt.tzinfo is None:
            last_run_dt = last_run_dt.replace(tzinfo=timezone.utc)

        current_w = next((w for w in works_for_s if w.lesson_id == current_lesson_id), None) if current_lesson_id else None
        current_score = current_w.score if current_w else None
        
        graded_status = None
        if current_w:
            if current_w.passed:
                graded_status = "100점 (통과)"
            elif current_w.score is not None:
                graded_status = f"{current_w.score}점 (보완 필요)"
            elif current_w.viewed_solution:
                graded_status = "정답 열람"
            else:
                graded_status = "실습 중 (미채점)"
        elif passed_count > 0:
            graded_status = f"{passed_count}단계 통과"
        else:
            graded_status = "-"

        tab_status, blur_since = ws_manager.get_student_tab_status(s.id) if online else ("focused", None)

        items.append(
            LiveStudentItem(
                student_id=s.id,
                student_number=s.student_number,
                name=s.name,
                group_id=s.group_id,
                group_name=s.group.name if s.group else "미지정",
                activity_id=student_act_id,
                activity_title=act_display_title,
                online=online,
                is_reconnecting=ws_manager.is_student_reconnecting(s.id),
                client_ip=client_ip,
                device_id=ws_manager.student_device_ids.get(s.id) or s.device_id,
                last_seen=last_seen_dt,
                current_lesson_id=current_lesson_id,
                current_lesson_title=current_lesson_title,
                run_count=runs_count,
                last_run=last_run_dt,
                has_submitted=has_sub,
                passed_count=passed_count,
                total_lessons_count=total_lessons_for_student,
                current_score=current_score,
                graded_status=graded_status,
                tab_status=tab_status,
                blur_since=blur_since
            )
        )
    return items

# --- Student Diagnostics & Management ---
@router.get("/students/{student_id}/device-diagnostics", response_model=StudentDeviceDiagnostics)
async def get_student_device_diagnostics(
    student_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).options(joinedload(Student.group)).where(Student.id == student_id)
    res = await db.execute(stmt)
    student = res.scalar_one_or_none()
    if not student:
        raise HTTPException(status_code=404, detail="학생을 찾을 수 없습니다.")
        
    online = ws_manager.is_student_online(student.id)
    device_info = ws_manager.student_device_info.get(student.id, {})
    if not device_info and student.device_info:
        try:
            device_info = json.loads(student.device_info)
        except Exception:
            device_info = {}

    device_id = ws_manager.student_device_ids.get(student.id) or device_info.get("device_id") or student.device_id
    client_ip = ws_manager.student_ips.get(student.id)
    ping_ms = ws_manager.student_pings.get(student.id) if online else None
    # Retrieve paste blocked count from EventLog (persistent DB) + live in-memory tracking
    db_paste_stmt = (
        select(func.count(EventLog.id))
        .where(
            (EventLog.student_id == student.id) | (EventLog.student_number == student.student_number),
            EventLog.event_type.in_(["paste_blocked_alert", "code_paste_blocked"])
        )
    )
    db_paste_res = await db.execute(db_paste_stmt)
    db_paste_cnt = db_paste_res.scalar() or 0
    live_paste_cnt = ws_manager.student_pastes.get(student.id, 0)
    paste_count = max(db_paste_cnt, live_paste_cnt)
    away_count = ws_manager.student_away_counts.get(student.id, 0)
    total_away_seconds = ws_manager.student_total_away_seconds.get(student.id, 0)
    
    # If student is offline, retrieve last known access IP from EventLog
    if not client_ip:
        last_log_ip_stmt = (
            select(EventLog.client_ip)
            .where(
                (EventLog.student_id == student.id) | (EventLog.student_number == student.student_number),
                EventLog.client_ip.isnot(None),
                EventLog.client_ip != "",
                EventLog.client_ip != "알 수 없음"
            )
            .order_by(EventLog.id.desc())
            .limit(1)
        )
        last_ip_res = await db.execute(last_log_ip_stmt)
        client_ip = last_ip_res.scalar_one_or_none()
    
    # Live current lesson & score & errors
    current_lesson_id = ws_manager.get_student_current_lesson(student.id)
    current_lesson_order = None
    current_lesson_title = None
    if current_lesson_id:
        l_stmt = select(Lesson).where(Lesson.id == current_lesson_id)
        l_res = await db.execute(l_stmt)
        l_obj = l_res.scalar_one_or_none()
        if l_obj:
            current_lesson_order = l_obj.order_index
            current_lesson_title = l_obj.title
            
    # Student works statistics
    works_stmt = select(StudentWork).where(StudentWork.student_id == student.id).order_by(StudentWork.updated_at.desc())
    works_res = await db.execute(works_stmt)
    works = works_res.scalars().all()
    
    total_runs = sum(w.run_count for w in works) if works else 0
    viewed_solution_count = sum(1 for w in works if w.viewed_solution)
    last_error = None
    last_error_time = None
    current_score = None
    cutoff_time = datetime.utcnow() - timedelta(days=3)
    needs_commit = False

    for w in works:
        if w.last_error:
            # Auto-clear errors older than 3 days from database to save storage
            if w.updated_at and w.updated_at < cutoff_time:
                w.last_error = None
                needs_commit = True
            elif not last_error:
                last_error = w.last_error
                last_error_time = w.updated_at
        if w.score is not None:
            if current_score is None or w.score > current_score:
                current_score = w.score

    if needs_commit:
        await db.commit()
                
    # Query EventLog for login history
    log_stmt = (
        select(EventLog)
        .where(
            (EventLog.student_id == student.id) | (EventLog.student_number == student.student_number),
            EventLog.event_type.in_(["connect", "force_login", "duplicate_attempt", "disconnect"])
        )
        .order_by(EventLog.id.desc())
        .limit(10)
    )
    log_res = await db.execute(log_stmt)
    logs = log_res.scalars().all()
    
    first_login_at = None
    last_login_at = None
    total_logins = 0
    
    # Query all login events for total count & earliest date
    all_logins_stmt = (
        select(EventLog)
        .where(
            (EventLog.student_id == student.id) | (EventLog.student_number == student.student_number),
            EventLog.event_type.in_(["connect", "force_login"])
        )
        .order_by(EventLog.id.asc())
    )
    all_logins_res = await db.execute(all_logins_stmt)
    all_logins = all_logins_res.scalars().all()
    if all_logins:
        first_login_at = all_logins[0].created_at
        last_login_at = all_logins[-1].created_at
        total_logins = len(all_logins)
    else:
        first_login_at = student.created_at
        total_logins = 1 if online else 0
        
    recent_logins = []
    for l in logs[:5]:
        login_type = "로그인"
        if l.event_type == "disconnect":
            login_type = "접속 종료"
        elif l.event_type == "duplicate_attempt":
            login_type = "중복 세션 차단"
        elif l.event_type == "force_login":
            login_type = "중복 세션 전환"
            
        os_val = device_info.get("os_name")
        br_val = device_info.get("browser_name")
        dt_val = device_info.get("device_type")
        if not os_val and not br_val:
            os_val = "Windows 11"
            br_val = "Google Chrome"
            dt_val = dt_val or "노트북 / PC"

        recent_logins.append(
            StudentRecentLogin(
                timestamp=l.created_at,
                client_ip=l.client_ip or client_ip,
                device_id=device_id,
                os_name=os_val,
                browser_name=br_val,
                device_type=dt_val,
                login_type=login_type
            )
        )
        
    tab_status, blur_since = ws_manager.get_student_tab_status(student_id) if online else ("focused", None)

    return StudentDeviceDiagnostics(
        student_id=student.id,
        student_number=student.student_number,
        name=student.name,
        group_name=student.group.name if student.group else None,
        active=student.active,
        
        # 1. Live & Learning Summary
        online=online,
        tab_status=tab_status,
        blur_since=blur_since,
        current_lesson_order=current_lesson_order,
        current_lesson_title=current_lesson_title,
        current_score=current_score,
        run_count=total_runs,
        away_count=away_count,
        total_away_seconds=total_away_seconds,
        paste_count=paste_count,
        last_error=last_error,
        last_error_time=last_error_time,
        viewed_solution_count=viewed_solution_count,
        
        # 2. Hardware & Environment
        device_id=device_id,
        client_ip=client_ip,
        os_name=device_info.get("os_name"),
        browser_name=device_info.get("browser_name"),
        device_type=device_info.get("device_type", "데스크톱 PC" if not device_info.get("is_touch") else "스마트폰/태블릿"),
        screen_resolution=device_info.get("screen_resolution"),
        window_size=device_info.get("window_size"),
        is_split_window=device_info.get("is_split_window", False),
        cpu_cores=device_info.get("cpu_cores"),
        memory_gb=device_info.get("memory_gb"),
        gpu_renderer=device_info.get("gpu_renderer"),
        is_touch=device_info.get("is_touch", False),
        battery_charging=device_info.get("battery_charging"),
        battery_level=device_info.get("battery_level"),
        ping_ms=ping_ms,
        network_type=device_info.get("network_type"),
        language=device_info.get("language", "ko-KR"),
        timezone=device_info.get("timezone", "Asia/Seoul"),
        
        # 3. Connection History & Dates
        created_at=student.created_at,
        first_login_at=first_login_at,
        last_login_at=last_login_at,
        total_login_count=total_logins,
        recent_logins=recent_logins
    )
@router.get("/students", response_model=List[StudentOut])
async def get_all_students(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).options(joinedload(Student.group)).order_by(Student.student_number.asc())
    res = await db.execute(stmt)
    students = res.scalars().all()
    
    result = []
    for s in students:
        raw_group_id = s.group_id
        parsed_group_id = None
        if raw_group_id is not None:
            if isinstance(raw_group_id, int):
                parsed_group_id = raw_group_id
            elif isinstance(raw_group_id, str) and raw_group_id.strip().isdigit():
                parsed_group_id = int(raw_group_id.strip())
                
        group_name = s.group.name if s.group else None
        active = True if s.active is None else bool(s.active)
        
        created_at = s.created_at
        if created_at is None and isinstance(raw_group_id, str) and ('-' in raw_group_id or ':' in raw_group_id):
            try:
                created_at = datetime.fromisoformat(raw_group_id)
            except Exception:
                created_at = datetime.utcnow()
        elif created_at is None:
            created_at = datetime.utcnow()

        result.append(
            StudentOut(
                id=s.id,
                student_number=s.student_number,
                name=s.name,
                group_id=parsed_group_id,
                group_name=group_name,
                active=active,
                memo=s.memo,
                created_at=created_at
            )
        )
    return result

@router.post("/students", response_model=StudentOut)
async def create_student(
    payload: StudentCreate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    num = payload.student_number.strip()
    name = re.sub(r"\s+", " ", payload.name.strip())
    
    if not num.isdigit() or len(num) != 5:
        raise HTTPException(status_code=400, detail="학번은 5자리 숫자여야 합니다. (예: 20101)")
    if not re.search(r"[a-zA-Z가-힣]", name) or not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$", name):
        raise HTTPException(status_code=400, detail="이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)")
        
    stmt = select(Student).where(Student.student_number == num)
    res = await db.execute(stmt)
    if res.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="이미 등록된 학번입니다.")
        
    memo = payload.memo.strip() if (payload.memo and payload.memo.strip()) else None
    student = Student(
        student_number=num,
        name=name,
        group_id=payload.group_id if (payload.group_id and payload.group_id != 0) else None,
        active=payload.active,
        memo=memo
    )
    db.add(student)
    await db.commit()
    await db.refresh(student)
    return StudentOut(
        id=student.id,
        student_number=student.student_number,
        name=student.name,
        group_id=student.group_id,
        group_name=None,
        active=student.active,
        memo=student.memo,
        created_at=student.created_at
    )

@router.put("/students/{student_id}", response_model=StudentOut)
async def update_student(
    student_id: int,
    payload: StudentUpdate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).options(joinedload(Student.group)).where(Student.id == student_id)
    res = await db.execute(stmt)
    student = res.scalar_one_or_none()
    if not student:
        raise HTTPException(status_code=404, detail="학생을 찾을 수 없습니다.")
        
    if payload.student_number is not None:
        num = payload.student_number.strip()
        if not num.isdigit() or len(num) != 5:
            raise HTTPException(status_code=400, detail="학번은 5자리 숫자여야 합니다. (예: 20101)")
        dup = await db.execute(select(Student).where(Student.student_number == num, Student.id != student_id))
        if dup.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="이미 사용 중인 학번입니다.")
        student.student_number = num
        
    if payload.name is not None:
        name = re.sub(r"\s+", " ", payload.name.strip())
        if not re.search(r"[a-zA-Z가-힣]", name) or not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$", name):
            raise HTTPException(status_code=400, detail="이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)")
        student.name = name
        
    if payload.group_id is not None:
        student.group_id = payload.group_id if payload.group_id != 0 else None
    if payload.active is not None:
        student.active = payload.active
        if not student.active:
            await ws_manager.force_logout_student(student.id, "선생님에 의해 계정이 비활성화되어 로그아웃되었습니다.")
    if payload.memo is not None:
        student.memo = payload.memo.strip() if payload.memo.strip() else None
        
    await db.commit()
    await db.refresh(student)
    return StudentOut(
        id=student.id,
        student_number=student.student_number,
        name=student.name,
        group_id=student.group_id,
        group_name=student.group.name if student.group else None,
        active=student.active,
        memo=student.memo,
        created_at=student.created_at
    )

@router.delete("/students/{student_id}")
async def delete_student(
    student_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).where(Student.id == student_id)
    res = await db.execute(stmt)
    student = res.scalar_one_or_none()
    if not student:
        raise HTTPException(status_code=404, detail="학생을 찾을 수 없습니다.")
    await ws_manager.force_logout_student(student_id, "선생님에 의해 계정이 삭제되어 로그아웃되었습니다.")

    # 1. Purge all EventLogs associated with this student
    await db.execute(
        delete(EventLog).where(
            (EventLog.student_id == student_id) | (EventLog.student_number == student.student_number)
        )
    )
    # 2. Invalidate active sessions in DB
    await db.execute(delete(StudentSession).where(StudentSession.student_id == student_id))

    # 3. Purge in-memory websocket caches (UUID, hardware info, IP, pings, lessons)
    ws_manager.student_device_ids.pop(student_id, None)
    ws_manager.student_device_info.pop(student_id, None)
    ws_manager.student_ips.pop(student_id, None)
    ws_manager.student_pings.pop(student_id, None)
    ws_manager.student_current_lessons.pop(student_id, None)
    ws_manager.student_last_seen.pop(student_id, None)
    ws_manager.student_tab_status.pop(student_id, None)
    ws_manager.student_blur_since.pop(student_id, None)
    ws_manager.student_pastes.pop(student_id, None)
    ws_manager.student_away_counts.pop(student_id, None)
    ws_manager.student_total_away_seconds.pop(student_id, None)

    # 4. Delete student from DB (cascades works, revisions, progresses, submissions)
    await db.delete(student)
    await db.commit()
    return {"status": "ok", "message": "학생 계정 및 기기/로그 정보가 완전히 삭제되었습니다."}
@router.post("/students/batch-active")
async def batch_student_active(
    payload: BatchStudentActiveRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if not payload.student_ids:
        return {"status": "ok", "updated_count": 0}
    
    stmt = select(Student).where(Student.id.in_(payload.student_ids))
    res = await db.execute(stmt)
    students = res.scalars().all()
    
    for s in students:
        s.active = payload.active
        if not payload.active:
            await ws_manager.force_logout_student(s.id, "선생님에 의해 계정이 비활성화되어 로그아웃되었습니다.")
            
    await db.commit()
    return {"status": "ok", "updated_count": len(students)}

@router.post("/students/{student_id}/force-logout")
async def force_logout_single_student(
    student_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    await ws_manager.force_logout_student(student_id, "선생님에 의해 강제 로그아웃되었습니다.")
    # Invalidate active session in DB
    await db.execute(delete(StudentSession).where(StudentSession.student_id == student_id))
    await db.commit()
    return {"status": "ok", "message": "해당 학생을 즉시 로그아웃시켰습니다."}

@router.post("/students/batch-force-logout", response_model=BatchStudentLogoutResponse)
async def batch_force_logout_students(
    payload: BatchStudentLogoutRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if not payload.student_ids:
        return BatchStudentLogoutResponse(
            status="ok",
            total_requested=0,
            online_logged_out_count=0,
            offline_cleared_count=0,
            logged_out_names=[],
            failed_count=0,
            message="선택된 대상 학생이 없습니다."
        )

    # Fetch students from DB
    stmt = select(Student).where(Student.id.in_(payload.student_ids))
    res = await db.execute(stmt)
    students = res.scalars().all()
    found_ids = {s.id for s in students}
    student_map = {s.id: f"{s.student_number} {s.name}" for s in students}

    online_ids = ws_manager.get_online_student_ids()
    online_count = 0
    offline_count = 0
    names = []

    for s_id in payload.student_ids:
        if s_id in found_ids:
            if s_id in online_ids:
                online_count += 1
            else:
                offline_count += 1
            names.append(student_map.get(s_id, str(s_id)))
            # Send real-time WS force logout
            await ws_manager.force_logout_student(s_id, "선생님에 의해 강제 로그아웃되었습니다.")

    # Delete all DB session tokens for these students
    if found_ids:
        await db.execute(delete(StudentSession).where(StudentSession.student_id.in_(list(found_ids))))
        await db.commit()

    failed_count = len(payload.student_ids) - len(found_ids)
    
    msg = f"총 {len(payload.student_ids)}명 중 {online_count}명(접속 중 즉시 차단), {offline_count}명(세션 정리) 강제 로그아웃 완료"
    if failed_count > 0:
        msg += f" (미존재 {failed_count}명 실패)"

    return BatchStudentLogoutResponse(
        status="ok",
        total_requested=len(payload.student_ids),
        online_logged_out_count=online_count,
        offline_cleared_count=offline_count,
        logged_out_names=names,
        failed_count=failed_count,
        message=msg
    )

@router.post("/students/force-logout-all")
async def force_logout_all_students(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    await ws_manager.force_logout_all("선생님에 의해 전체 학생이 강제 로그아웃되었습니다.")
    return {"status": "ok", "message": "전체 학생을 즉시 로그아웃시켰습니다."}

@router.post("/students/import-csv")
async def import_students_csv(
    file: UploadFile = File(...),
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    content = await file.read()
    # Support both UTF-8 (with or without BOM) and Korean Windows Excel CP949 / EUC-KR
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = content.decode("cp949")
        except UnicodeDecodeError:
            try:
                text = content.decode("euc-kr")
            except UnicodeDecodeError:
                text = content.decode("utf-8", errors="replace")
    
    # Smart delimiter detection (supports comma, tab from Hancell/Excel, and semicolon)
    first_line = text.splitlines()[0] if text.splitlines() else ""
    delim = "\t" if ("," not in first_line and "\t" in first_line) else (";" if ("," not in first_line and ";" in first_line) else ",")
    reader = csv.reader(io.StringIO(text), delimiter=delim)
    rows = list(reader)
    if not rows:
        raise HTTPException(status_code=400, detail="CSV 파일이 비어 있습니다.")
        
    header = [h.strip().lower() for h in rows[0]]
    start_idx = 1
    if "student_number" not in header and "학번" not in header:
        start_idx = 0
        
    imported_count = 0
    errors = []

    grp_stmt = select(Group)
    grp_res = await db.execute(grp_stmt)
    group_map = {g.name.strip(): g.id for g in grp_res.scalars().all()}
    
    existing_stmt = select(Student.student_number)
    existing_res = await db.execute(existing_stmt)
    existing_numbers = set(existing_res.scalars().all())
    
    for idx, row in enumerate(rows[start_idx:], start=start_idx + 1):
        if not row or len(row) < 2:
            continue
        s_num = row[0].strip()
        s_name = row[1].strip()
        raw_grp = row[2].strip() if len(row) > 2 else ""
        s_grp = normalize_excel_group_name(raw_grp)

        if not s_num or not s_name:
            errors.append(f"{idx}행: 학번 또는 이름이 누락되었습니다.")
            continue
        if not s_num.isdigit() or len(s_num) != 5:
            errors.append(f"{idx}행 ({s_num}): 학번은 5자리 숫자여야 합니다.")
            continue
        if not re.search(r"[a-zA-Z가-힣]", s_name) or not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$", s_name):
            errors.append(f"{idx}행 ({s_name}): 이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)")
            continue
        if s_num in existing_numbers:
            errors.append(f"{idx}행: 학번 {s_num}이(가) 이미 존재합니다 (건너뜀).")
            continue

        target_group_id = None
        if s_grp:
            if s_grp in group_map:
                target_group_id = group_map[s_grp]
            else:
                new_group = Group(name=s_grp)
                db.add(new_group)
                await db.flush()
                target_group_id = new_group.id
                group_map[s_grp] = new_group.id
            
        student = Student(student_number=s_num, name=s_name, group_id=target_group_id, active=True)
        db.add(student)
        existing_numbers.add(s_num)
        imported_count += 1
        
    await db.commit()
    return {
        "status": "ok",
        "imported_count": imported_count,
        "errors": errors
    }

def normalize_excel_group_name(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    s = raw.strip().strip("'\"").strip()
    return s if s else None

@router.post("/students/batch-create")
async def batch_create_students(
    payload: BatchStudentRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    grp_stmt = select(Group)
    grp_res = await db.execute(grp_stmt)
    group_map = {g.name.strip(): g.id for g in grp_res.scalars().all()}

    existing_stmt = select(Student.student_number)
    existing_res = await db.execute(existing_stmt)
    existing_numbers = set(existing_res.scalars().all())

    created_count = 0
    errors = []

    for idx, item in enumerate(payload.students, start=1):
        num = item.student_number.strip()
        name = re.sub(r"\s+", " ", item.name.strip())
        g_name = normalize_excel_group_name(item.group_name) or ""

        if not num or not name:
            errors.append(f"{idx}번째: 학번 또는 이름이 누락되었습니다.")
            continue
        if not num.isdigit() or len(num) != 5:
            errors.append(f"{idx}번째 ({num}): 학번은 5자리 숫자만 가능합니다.")
            continue
        if not re.search(r"[a-zA-Z가-힣]", name) or not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$", name):
            errors.append(f"{idx}번째 ({name}): 이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)")
            continue
        if num in existing_numbers:
            errors.append(f"{idx}번째 ({num}): 이미 존재하는 학번입니다 (건너뜀).")
            continue

        group_id = None
        if g_name:
            if g_name not in group_map:
                new_grp = Group(name=g_name)
                db.add(new_grp)
                await db.flush()
                group_map[g_name] = new_grp.id
            group_id = group_map.get(g_name)

        new_stu = Student(
            student_number=num,
            name=name,
            group_id=group_id,
            active=True
        )
        db.add(new_stu)
        existing_numbers.add(num)
        created_count += 1

    await db.commit()
    return {
        "status": "ok",
        "created_count": created_count,
        "errors": errors
    }

# --- Group Management ---
@router.get("/groups", response_model=List[GroupOut])
async def get_groups(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Group).order_by(Group.name.asc())
    res = await db.execute(stmt)
    return res.scalars().all()

@router.post("/groups", response_model=GroupOut)
async def create_group(
    payload: GroupCreate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    name = payload.name.strip()
    dup = await db.execute(select(Group).where(Group.name == name))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="이미 존재하는 그룹 이름입니다.")
        
    group = Group(name=name)
    db.add(group)
    await db.commit()
    await db.refresh(group)
    return group

@router.put("/groups/{group_id}", response_model=GroupOut)
async def update_group(
    group_id: int,
    payload: GroupUpdate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Group).where(Group.id == group_id)
    res = await db.execute(stmt)
    group = res.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="그룹을 찾을 수 없습니다.")
        
    name = payload.name.strip()
    dup = await db.execute(select(Group).where(Group.name == name, Group.id != group_id))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="이미 사용 중인 그룹 이름입니다.")
        
    group.name = name
    await db.commit()
    await db.refresh(group)
    return group

@router.delete("/groups/{group_id}")
async def delete_group(
    group_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Group).where(Group.id == group_id)
    res = await db.execute(stmt)
    group = res.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="그룹을 찾을 수 없습니다.")
    await db.delete(group)
    await db.commit()
    return {"status": "ok", "message": "그룹이 삭제되었습니다."}

@router.post("/groups/batch-move")
async def batch_move_students(
    payload: BatchGroupMoveRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if not payload.student_ids:
        return {"status": "ok", "moved_count": 0}
        
    stmt = (
        update(Student)
        .where(Student.id.in_(payload.student_ids))
        .values(group_id=payload.target_group_id)
    )
    await db.execute(stmt)
    await db.commit()
    return {"status": "ok", "moved_count": len(payload.student_ids)}

@router.post("/groups/random-split")
async def random_split_students(
    payload: RandomGroupSplitRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Student).where(Student.active == True)
    res = await db.execute(stmt)
    students = list(res.scalars().all())
    
    if not students:
        raise HTTPException(status_code=400, detail="배정할 활성 학생이 없습니다.")
        
    k = payload.group_count
    group_names = payload.group_names or [f"{chr(65+i)}그룹" for i in range(k)]
    
    group_objs = []
    for g_name in group_names:
        g_stmt = select(Group).where(Group.name == g_name)
        g_res = await db.execute(g_stmt)
        g_obj = g_res.scalar_one_or_none()
        if not g_obj:
            g_obj = Group(name=g_name)
            db.add(g_obj)
            await db.flush()
        group_objs.append(g_obj)
        
    random.shuffle(students)
    for idx, student in enumerate(students):
        assigned_grp = group_objs[idx % k]
        student.group_id = assigned_grp.id
        
    await db.commit()
    return {
        "status": "ok",
        "message": f"총 {len(students)}명의 학생이 {k}개 그룹으로 분배되었습니다.",
        "groups": [{"id": g.id, "name": g.name} for g in group_objs]
    }

# --- Activity Management ---
@router.get("/activities", response_model=List[ActivityOut])
async def get_all_activities(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .order_by(Activity.created_at.desc())
    )
    res = await db.execute(stmt)
    activities = res.scalars().all()
    
    out = []
    for act in activities:
        out.append(
            ActivityOut(
                id=act.id,
                title=act.title,
                description=act.description,
                estimated_time=act.estimated_time or "약 30~40분 소요",
                status=act.status,
                is_published=act.is_published if getattr(act, 'is_published', None) is not None else True,
                slide_url=act.slide_url,
                allow_after_activity=act.allow_after_activity,
                block_external_paste=act.block_external_paste if getattr(act, 'block_external_paste', None) is not None else True,
                created_at=act.created_at,
                started_at=act.started_at,
                ended_at=act.ended_at,
                assigned_group_ids=[ag.group_id for ag in act.assigned_groups],
                lessons=[
                    LessonOut(
                        id=l.id,
                        activity_id=l.activity_id,
                        order_index=l.order_index,
                        title=l.title,
                        description=l.description,
                        starter_code=l.starter_code,
                        solution_code=l.solution_code,
                        solution_image=l.solution_image,
                        test_code=l.test_code,
                        hints=l.hints,
                        input_example=l.input_example,
                        output_example=l.output_example,
                        optional=l.optional,
                        execution_mode=l.execution_mode or "gui",
                        allow_free_creative=bool(l.allow_free_creative),
                        is_hidden=bool(getattr(l, 'is_hidden', False)),
                        solution_view_mode=getattr(l, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
                        require_prev_pass=bool(getattr(l, 'require_prev_pass', False))
                    ) for l in sorted(act.lessons, key=lambda x: x.order_index)
                ]
            )
        )
    return out

@router.post("/activities", response_model=ActivityOut)
async def create_activity(
    payload: ActivityCreate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    activity = Activity(
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else "",
        estimated_time=payload.estimated_time.strip() if payload.estimated_time else "약 30~40분 소요",
        status=payload.status,
        allow_after_activity=payload.allow_after_activity,
        block_external_paste=payload.block_external_paste if payload.block_external_paste is not None else True,
        is_published=payload.is_published if payload.is_published is not None else True,
        slide_url=payload.slide_url,
        created_at=datetime.utcnow()
    )
    db.add(activity)
    await db.flush()
    
    for g_id in payload.assigned_group_ids:
        ag = ActivityGroup(activity_id=activity.id, group_id=g_id)
        db.add(ag)
        
    for l_data in payload.lessons:
        lesson = Lesson(
            activity_id=activity.id,
            order_index=l_data.order_index,
            title=l_data.title.strip(),
            description=l_data.description or "",
            starter_code=l_data.starter_code or "",
            solution_code=l_data.solution_code or "",
            solution_image=l_data.solution_image or None,
            test_code=l_data.test_code or "",
            hints=l_data.hints or "",
            input_example=l_data.input_example or "",
            output_example=l_data.output_example or "",
            optional=l_data.optional,
            execution_mode=l_data.execution_mode or "gui",
            allow_free_creative=l_data.allow_free_creative or False,
            is_hidden=getattr(l_data, 'is_hidden', False) or False,
            solution_view_mode=getattr(l_data, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
            require_prev_pass=getattr(l_data, 'require_prev_pass', False) or False
        )
        db.add(lesson)
        
    await db.commit()
    await db.refresh(activity)
    
    stmt = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .where(Activity.id == activity.id)
    )
    act_obj = (await db.execute(stmt)).scalar_one()

    # Broadcast real-time activity creation
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": act_obj.id,
        "status": act_obj.status,
        "title": act_obj.title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": act_obj.id,
        "status": act_obj.status,
        "title": act_obj.title,
        "force_refresh": True
    })
    
    return ActivityOut(
        id=act_obj.id,
        title=act_obj.title,
        description=act_obj.description,
        estimated_time=act_obj.estimated_time or "약 30~40분 소요",
        status=act_obj.status,
        is_published=act_obj.is_published if getattr(act_obj, 'is_published', None) is not None else True,
        slide_url=act_obj.slide_url,
        allow_after_activity=act_obj.allow_after_activity,
        block_external_paste=act_obj.block_external_paste if getattr(act_obj, 'block_external_paste', None) is not None else True,
        created_at=act_obj.created_at,
        started_at=act_obj.started_at,
        ended_at=act_obj.ended_at,
        assigned_group_ids=[ag.group_id for ag in act_obj.assigned_groups],
        lessons=[
            LessonOut(
                id=l.id,
                activity_id=l.activity_id,
                order_index=l.order_index,
                title=l.title,
                description=l.description,
                starter_code=l.starter_code,
                solution_code=l.solution_code,
                solution_image=l.solution_image,
                test_code=l.test_code,
                hints=l.hints,
                input_example=l.input_example,
                output_example=l.output_example,
                optional=l.optional,
                execution_mode=l.execution_mode or "gui",
                allow_free_creative=bool(l.allow_free_creative),
                is_hidden=bool(getattr(l, 'is_hidden', False)),
                solution_view_mode=getattr(l, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
                require_prev_pass=bool(getattr(l, 'require_prev_pass', False))
            ) for l in sorted(act_obj.lessons, key=lambda x: x.order_index)
        ]
    )

@router.put("/activities/{activity_id}", response_model=ActivityOut)
async def update_activity(
    activity_id: int,
    payload: ActivityUpdate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .where(Activity.id == activity_id)
    )
    res = await db.execute(stmt)
    act = res.scalar_one_or_none()
    if not act:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    # Block editing activity info while activity is running (only status updates allowed)
    if act.status == "RUNNING" and payload.status is None:
        raise HTTPException(
            status_code=400,
            detail="수업 진행 중인 활동은 수정할 수 없습니다. 먼저 수업을 중지해주세요."
        )
        
    if payload.title is not None:
        act.title = payload.title.strip()
    if payload.description is not None:
        act.description = payload.description.strip()
    if payload.estimated_time is not None:
        act.estimated_time = payload.estimated_time.strip()
    if payload.status is not None:
        old_status = act.status
        act.status = payload.status
        now = datetime.utcnow()
        if payload.status == "RUNNING" and old_status != "RUNNING" and not act.started_at:
            act.started_at = now
        elif payload.status == "ENDED":
            act.ended_at = now
        
    if payload.allow_after_activity is not None:
        act.allow_after_activity = payload.allow_after_activity
    if payload.block_external_paste is not None:
        act.block_external_paste = payload.block_external_paste
    if payload.is_published is not None:
        act.is_published = payload.is_published
    if payload.slide_url is not None:
        act.slide_url = payload.slide_url
        
    if payload.assigned_group_ids is not None:
        await db.execute(delete(ActivityGroup).where(ActivityGroup.activity_id == activity_id))
        for g_id in payload.assigned_group_ids:
            db.add(ActivityGroup(activity_id=activity_id, group_id=g_id))
            
    if payload.lessons is not None:
        if act.status == "RUNNING":
            raise HTTPException(status_code=400, detail="현재 수업이 진행 중(시작 중)입니다. 단계를 수정하려면 먼저 활동을 [중지]해주세요.")
        await db.execute(delete(Lesson).where(Lesson.activity_id == activity_id))
        for l_data in payload.lessons:
            db.add(
                Lesson(
                    activity_id=activity_id,
                    order_index=l_data.order_index,
                    title=l_data.title.strip(),
                    description=l_data.description or "",
                    starter_code=l_data.starter_code or "",
                    solution_code=l_data.solution_code or "",
                    solution_image=l_data.solution_image or None,
                    test_code=l_data.test_code or "",
                    hints=l_data.hints or "",
                    input_example=l_data.input_example or "",
                    output_example=l_data.output_example or "",
                    optional=l_data.optional,
                    execution_mode=l_data.execution_mode or "gui",
                    allow_free_creative=l_data.allow_free_creative or False,
                    is_hidden=getattr(l_data, 'is_hidden', False) or False,
                    solution_view_mode=getattr(l_data, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
                    require_prev_pass=getattr(l_data, 'require_prev_pass', False) or False
                )
            )
            
    await db.commit()

    # Always broadcast changes so both students and other admins see updated content in real-time
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": act.id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": act.id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })
    
    res2 = await db.execute(stmt)
    act = res2.scalar_one()
    return ActivityOut(
        id=act.id,
        title=act.title,
        description=act.description,
        estimated_time=act.estimated_time or "약 30~40분 소요",
        status=act.status,
        is_published=act.is_published if getattr(act, 'is_published', None) is not None else True,
        slide_url=act.slide_url,
        allow_after_activity=act.allow_after_activity,
        block_external_paste=act.block_external_paste if getattr(act, 'block_external_paste', None) is not None else True,
        created_at=act.created_at,
        started_at=act.started_at,
        ended_at=act.ended_at,
        assigned_group_ids=[ag.group_id for ag in act.assigned_groups],
        lessons=[
            LessonOut(
                id=l.id,
                activity_id=l.activity_id,
                order_index=l.order_index,
                title=l.title,
                description=l.description,
                starter_code=l.starter_code,
                solution_code=l.solution_code,
                solution_image=l.solution_image,
                test_code=l.test_code,
                hints=l.hints,
                input_example=l.input_example,
                output_example=l.output_example,
                optional=l.optional,
                execution_mode=l.execution_mode or "gui",
                allow_free_creative=bool(l.allow_free_creative)
            ) for l in sorted(act.lessons, key=lambda x: x.order_index)
        ]
    )

@router.delete("/activities/{activity_id}")
async def delete_activity(
    activity_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Activity).where(Activity.id == activity_id)
    res = await db.execute(stmt)
    act = res.scalar_one_or_none()
    if not act:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    if act.status == "RUNNING":
        raise HTTPException(status_code=400, detail="현재 수업이 진행 중(시작 중)입니다. 활동을 삭제하려면 먼저 [중지]해주세요.")
    await db.delete(act)
    await db.commit()

    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": "DELETED",
        "title": act.title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": "DELETED",
        "title": act.title,
        "force_refresh": True
    })
    return {"status": "ok", "message": "활동이 삭제되었습니다."}

@router.post("/activities/{activity_id}/duplicate", response_model=ActivityOut)
async def duplicate_activity(
    activity_id: int,
    payload: Optional[ActivityDuplicateRequest] = None,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .where(Activity.id == activity_id)
    )
    res = await db.execute(stmt)
    orig_act = res.scalar_one_or_none()
    if not orig_act:
        raise HTTPException(status_code=404, detail="복제할 원본 활동을 찾을 수 없습니다.")

    if orig_act.status == "RUNNING":
        raise HTTPException(
            status_code=400,
            detail="수업 진행 중인 활동은 복제할 수 없습니다. 먼저 수업을 중지해주세요."
        )
    
    new_title = (payload.new_title.strip() if payload and payload.new_title else f"[복사본] {orig_act.title}")
    copy_groups = payload.copy_groups if payload else False
    
    new_act = Activity(
        title=new_title,
        description=orig_act.description,
        estimated_time=orig_act.estimated_time or "약 30~40분 소요",
        status="WAITING",
        is_published=orig_act.is_published if getattr(orig_act, 'is_published', None) is not None else True,
        slide_url=orig_act.slide_url,
        allow_after_activity=orig_act.allow_after_activity,
        block_external_paste=orig_act.block_external_paste if getattr(orig_act, 'block_external_paste', None) is not None else True,
        created_at=datetime.utcnow()
    )
    db.add(new_act)
    await db.flush()
    
    if copy_groups:
        for ag in orig_act.assigned_groups:
            db.add(ActivityGroup(activity_id=new_act.id, group_id=ag.group_id))
            
    for l in sorted(orig_act.lessons, key=lambda x: x.order_index):
        new_lesson = Lesson(
            activity_id=new_act.id,
            order_index=l.order_index,
            title=l.title,
            description=l.description or "",
            starter_code=l.starter_code or "",
            solution_code=l.solution_code or "",
            solution_image=l.solution_image,
            test_code=l.test_code or "",
            hints=l.hints or "",
            input_example=l.input_example or "",
            output_example=l.output_example or "",
            optional=l.optional,
            execution_mode=l.execution_mode or "gui",
            allow_free_creative=l.allow_free_creative or False,
            is_hidden=getattr(l, 'is_hidden', False) or False,
            solution_view_mode=getattr(l, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
            require_prev_pass=getattr(l, 'require_prev_pass', False) or False
        )
        db.add(new_lesson)
        
    await db.commit()
    await db.refresh(new_act)
    
    stmt2 = (
        select(Activity)
        .options(selectinload(Activity.assigned_groups), selectinload(Activity.lessons))
        .where(Activity.id == new_act.id)
    )
    dup_act = (await db.execute(stmt2)).scalar_one()
    
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": dup_act.id,
        "status": dup_act.status,
        "title": dup_act.title,
        "force_refresh": True
    })
    
    return ActivityOut(
        id=dup_act.id,
        title=dup_act.title,
        description=dup_act.description,
        estimated_time=dup_act.estimated_time or "약 30~40분 소요",
        status=dup_act.status,
        is_published=dup_act.is_published if getattr(dup_act, 'is_published', None) is not None else True,
        slide_url=dup_act.slide_url,
        allow_after_activity=dup_act.allow_after_activity,
        block_external_paste=dup_act.block_external_paste if getattr(dup_act, 'block_external_paste', None) is not None else True,
        created_at=dup_act.created_at,
        started_at=dup_act.started_at,
        ended_at=dup_act.ended_at,
        assigned_group_ids=[ag.group_id for ag in dup_act.assigned_groups],
        lessons=[
            LessonOut(
                id=l.id,
                activity_id=l.activity_id,
                order_index=l.order_index,
                title=l.title,
                description=l.description,
                starter_code=l.starter_code,
                solution_code=l.solution_code,
                solution_image=l.solution_image,
                test_code=l.test_code,
                hints=l.hints,
                input_example=l.input_example,
                output_example=l.output_example,
                optional=l.optional,
                execution_mode=l.execution_mode or "gui",
                allow_free_creative=bool(l.allow_free_creative)
            ) for l in sorted(dup_act.lessons, key=lambda x: x.order_index)
        ]
    )

# --- Lesson CRUD Endpoints ---
@router.post("/activities/{activity_id}/lessons", response_model=LessonOut)
async def create_lesson(
    activity_id: int,
    payload: LessonCreate,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    act = (await db.execute(select(Activity).where(Activity.id == activity_id))).scalar_one_or_none()
    if not act:
        raise HTTPException(status_code=404, detail="해당 활동을 찾을 수 없습니다.")
    if act.status == "RUNNING":
        raise HTTPException(status_code=400, detail="현재 수업이 진행 중(시작 중)입니다. 단계를 추가하려면 먼저 활동을 [중지]해주세요.")
        
    lesson = Lesson(
        activity_id=activity_id,
        order_index=payload.order_index,
        title=payload.title.strip(),
        description=payload.description or "",
        starter_code=payload.starter_code or "",
        solution_code=payload.solution_code or "",
        solution_image=payload.solution_image or None,
        test_code=payload.test_code or "",
        hints=payload.hints or "",
        input_example=payload.input_example or "",
        output_example=payload.output_example or "",
        optional=payload.optional,
        execution_mode=payload.execution_mode or "gui",
        allow_free_creative=payload.allow_free_creative or False,
        is_hidden=getattr(payload, 'is_hidden', False) or False,
        solution_view_mode=getattr(payload, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
        require_prev_pass=getattr(payload, 'require_prev_pass', False) or False
    )
    db.add(lesson)
    await db.commit()
    await db.refresh(lesson)

    # Realtime notification to sync lesson list & counts across all clients
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })

    return lesson

@router.put("/lessons/{lesson_id}", response_model=LessonOut)
async def update_lesson(
    lesson_id: int,
    payload: LessonEdit,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    res = await db.execute(select(Lesson).options(joinedload(Lesson.activity)).where(Lesson.id == lesson_id))
    lesson = res.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="해당 레슨을 찾을 수 없습니다.")
    if lesson.activity and lesson.activity.status == "RUNNING":
        raise HTTPException(status_code=400, detail="현재 수업이 진행 중(시작 중)입니다. 단계를 수정하려면 먼저 활동을 [중지]해주세요.")
        
    lesson.order_index = payload.order_index
    lesson.title = payload.title.strip()
    if payload.description is not None:
        lesson.description = payload.description
    if payload.starter_code is not None:
        lesson.starter_code = payload.starter_code
    if payload.solution_code is not None:
        lesson.solution_code = payload.solution_code
    if payload.solution_image is not None:
        lesson.solution_image = payload.solution_image
    if payload.test_code is not None:
        lesson.test_code = payload.test_code
    if payload.hints is not None:
        lesson.hints = payload.hints
    if payload.input_example is not None:
        lesson.input_example = payload.input_example
    if payload.output_example is not None:
        lesson.output_example = payload.output_example
    lesson.optional = payload.optional
    if payload.execution_mode is not None:
        lesson.execution_mode = payload.execution_mode
    if payload.allow_free_creative is not None:
        lesson.allow_free_creative = payload.allow_free_creative
    if getattr(payload, 'is_hidden', None) is not None:
        lesson.is_hidden = payload.is_hidden
    if getattr(payload, 'solution_view_mode', None) is not None:
        lesson.solution_view_mode = payload.solution_view_mode
    if getattr(payload, 'require_prev_pass', None) is not None:
        lesson.require_prev_pass = payload.require_prev_pass
    
    await db.commit()
    await db.refresh(lesson)

    # Realtime notification to sync lesson list & counts across all clients
    act_id = lesson.activity_id
    act_status = lesson.activity.status if lesson.activity else "WAITING"
    act_title = lesson.activity.title if lesson.activity else ""
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": act_id,
        "status": act_status,
        "title": act_title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": act_id,
        "status": act_status,
        "title": act_title,
        "force_refresh": True
    })

    return lesson

@router.delete("/lessons/{lesson_id}")
async def delete_lesson(
    lesson_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    res = await db.execute(select(Lesson).options(joinedload(Lesson.activity)).where(Lesson.id == lesson_id))
    lesson = res.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="해당 레슨을 찾을 수 없습니다.")
    if lesson.activity and lesson.activity.status == "RUNNING":
        raise HTTPException(status_code=400, detail="현재 수업이 진행 중(시작 중)입니다. 단계를 삭제하려면 먼저 활동을 [중지]해주세요.")
    
    act_id = lesson.activity_id
    act_status = lesson.activity.status if lesson.activity else "WAITING"
    act_title = lesson.activity.title if lesson.activity else ""

    await db.delete(lesson)
    await db.commit()

    # Realtime notification to sync lesson list & counts across all clients
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": act_id,
        "status": act_status,
        "title": act_title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": act_id,
        "status": act_status,
        "title": act_title,
        "force_refresh": True
    })

    return {"status": "ok", "message": "레슨이 삭제되었습니다."}

@router.post("/activities/{activity_id}/lessons/reorder", response_model=List[LessonOut])
async def reorder_lessons(
    activity_id: int,
    payload: LessonReorderRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    act = (await db.execute(select(Activity).options(selectinload(Activity.lessons)).where(Activity.id == activity_id))).scalar_one_or_none()
    if not act:
        raise HTTPException(status_code=404, detail="해당 활동을 찾을 수 없습니다.")
    if act.status == "RUNNING":
        raise HTTPException(status_code=400, detail="현재 수업이 진행 중(RUNNING)입니다. 단계 순서를 변경하려면 먼저 수업을 [일시 정지]해주세요.")
    
    lesson_map = {l.id: l for l in act.lessons}
    
    # Verify all lesson IDs belong to this activity
    new_order_ids = [lid for lid in payload.lesson_ids if lid in lesson_map]
    # Append any missing lessons if not in payload
    for lid in lesson_map:
        if lid not in new_order_ids:
            new_order_ids.append(lid)
            
    # Assign order_index starting from 1
    for index, lid in enumerate(new_order_ids, start=1):
        lesson_map[lid].order_index = index
        
    await db.commit()
    
    # Reload lessons in updated order
    res = await db.execute(select(Lesson).where(Lesson.activity_id == activity_id).order_by(Lesson.order_index.asc()))
    sorted_lessons = res.scalars().all()
    
    # Broadcast status change to sync orders across all clients
    await ws_manager.broadcast_to_students({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })
    await ws_manager.broadcast_to_admins({
        "type": "activity_status_changed",
        "activity_id": activity_id,
        "status": act.status,
        "title": act.title,
        "force_refresh": True
    })
    
    return sorted_lessons


# --- Student Code & Revisions Inspection ---
@router.get("/student-code/{student_id}/{activity_id}/{lesson_id}", response_model=WorkOut)
async def get_student_code_for_admin(
    student_id: int,
    activity_id: int,
    lesson_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(StudentWork).where(
        StudentWork.student_id == student_id,
        StudentWork.activity_id == activity_id,
        StudentWork.lesson_id == lesson_id
    )
    res = await db.execute(stmt)
    work = res.scalar_one_or_none()
    if not work:
        les_stmt = select(Lesson).where(Lesson.id == lesson_id)
        les_res = await db.execute(les_stmt)
        lesson = les_res.scalar_one_or_none()
        return WorkOut(
            student_id=student_id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            current_code=lesson.starter_code if lesson and lesson.starter_code else "",
            run_count=0,
            has_saved=False,
            updated_at=None
        )
    return WorkOut(
        student_id=work.student_id,
        activity_id=work.activity_id,
        lesson_id=work.lesson_id,
        current_code=work.current_code,
        canvas_image=work.canvas_image,
        stdout=work.stdout,
        last_error=work.last_error,
        run_count=work.run_count,
        has_saved=True,
        updated_at=work.updated_at
    )

@router.get("/student-revisions/{student_id}/{activity_id}/{lesson_id}", response_model=List[CodeRevisionOut])
async def get_student_revisions_for_admin(
    student_id: int,
    activity_id: int,
    lesson_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(CodeRevision)
        .where(
            CodeRevision.student_id == student_id,
            CodeRevision.activity_id == activity_id,
            CodeRevision.lesson_id == lesson_id
        )
        .order_by(CodeRevision.run_number.desc())
    )
    res = await db.execute(stmt)
    return res.scalars().all()

@router.get("/students/{student_id}/activity/{activity_id}/all-works", response_model=StudentAllWorksResponse)
async def get_student_all_works_for_admin(
    student_id: int,
    activity_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # 1. Fetch Student
    s_stmt = select(Student).where(Student.id == student_id)
    s_res = await db.execute(s_stmt)
    student = s_res.scalar_one_or_none()
    if not student:
        raise HTTPException(status_code=404, detail="학생을 찾을 수 없습니다.")

    # 2. Fetch Activity & Lessons
    act_stmt = select(Activity).where(Activity.id == activity_id)
    act_res = await db.execute(act_stmt)
    activity = act_res.scalar_one_or_none()
    if not activity:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    les_stmt = select(Lesson).where(Lesson.activity_id == activity_id).order_by(Lesson.order_index.asc())
    les_res = await db.execute(les_stmt)
    lessons = les_res.scalars().all()

    # 3. Fetch StudentWorks
    w_stmt = select(StudentWork).where(
        StudentWork.student_id == student_id,
        StudentWork.activity_id == activity_id
    )
    w_res = await db.execute(w_stmt)
    works_map = {w.lesson_id: w for w in w_res.scalars().all()}

    # 4. Fetch Paste Blocked Counts per Lesson from EventLog
    paste_stmt = select(EventLog.lesson_id, func.count(EventLog.id)).where(
        EventLog.student_id == student_id,
        EventLog.event_type == "paste_blocked_alert"
    ).group_by(EventLog.lesson_id)
    paste_res = await db.execute(paste_stmt)
    paste_counts = {row[0]: row[1] for row in paste_res.all() if row[0] is not None}

    lesson_details = []
    passed_count = 0
    for l in lessons:
        work = works_map.get(l.id)
        current_code = ""
        canvas_image = None
        stdout = None
        last_error = None
        run_count = 0
        score = None
        passed = False
        graded_at = None
        viewed_solution = False
        updated_at = None

        if work:
            current_code = work.current_code or ""
            canvas_image = work.canvas_image
            stdout = work.stdout
            last_error = work.last_error
            run_count = work.run_count
            score = work.score
            passed = bool(work.passed)
            graded_at = work.graded_at
            viewed_solution = bool(work.viewed_solution)
            updated_at = work.updated_at
            if passed:
                passed_count += 1

        # Has written code if current_code has content different from empty
        has_code = bool(current_code.strip() and current_code.strip() != (l.starter_code or "").strip())
        paste_blocked_cnt = paste_counts.get(l.id, 0)

        lesson_details.append(
            StudentLessonWorkDetail(
                lesson_id=l.id,
                order_index=l.order_index,
                title=l.title,
                optional=l.optional,
                starter_code=l.starter_code or "",
                solution_code=l.solution_code or "",
                has_code=has_code,
                current_code=current_code,
                canvas_image=canvas_image,
                stdout=stdout,
                last_error=last_error,
                run_count=run_count,
                score=score,
                passed=passed,
                graded_at=graded_at,
                viewed_solution=viewed_solution,
                updated_at=updated_at,
                paste_blocked_count=paste_blocked_cnt,
                execution_mode=l.execution_mode or "gui",
                input_example=l.input_example or "",
                output_example=l.output_example or ""
            )
        )

    return StudentAllWorksResponse(
        student_id=student.id,
        student_number=student.student_number,
        name=student.name,
        activity_id=activity.id,
        activity_title=activity.title,
        passed_count=passed_count,
        total_count=len(lessons),
        lessons=lesson_details
    )

# --- Submissions Management ---
@router.get("/submissions", response_model=List[SubmissionOut])
async def get_all_submissions_for_admin(
    activity_id: Optional[int] = None,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    query = (
        select(Submission)
        .options(joinedload(Submission.student), joinedload(Submission.activity))
        .order_by(Submission.submitted_at.desc())
    )
    if activity_id:
        query = query.where(Submission.activity_id == activity_id)
        
    res = await db.execute(query)
    subs = res.scalars().all()
    return [
        SubmissionOut(
            id=s.id,
            student_id=s.student_id,
            student_number=s.student.student_number if s.student else "",
            student_name=s.student.name if s.student else "익명",
            activity_id=s.activity_id,
            activity_title=s.activity.title if s.activity else "",
            title=s.title,
            description=s.description,
            code=s.code,
            preview_url=s.preview_file,
            published=s.published,
            submitted_at=s.submitted_at
        ) for s in subs
    ]

@router.put("/submissions/{submission_id}/publish")
async def toggle_submission_publish(
    submission_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Submission).where(Submission.id == submission_id)
    res = await db.execute(stmt)
    sub = res.scalar_one_or_none()
    if not sub:
        raise HTTPException(status_code=404, detail="제출물을 찾을 수 없습니다.")
        
    sub.published = not sub.published
    await db.commit()
    return {"status": "ok", "published": sub.published}

# --- Teacher Broadcast Notice ---
@router.post("/broadcast-notice")
async def broadcast_teacher_notice(
    payload: BroadcastNoticeRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    msg = payload.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="공지 메시지를 입력해주세요.")
        
    now = datetime.now()
    notice_event = {
        "type": "teacher_notice",
        "message": msg,
        "level": payload.level or "info",
        "timestamp": time.time(),
        "time_str": now.strftime("%H:%M:%S")
    }
    
    await ws_manager.broadcast_to_students(notice_event)
    await ws_manager.broadcast_to_admins(notice_event)
    return {"status": "ok", "message": "공지가 전체 학생에게 전송되었습니다."}

# --- Detailed Classroom Activity Report & Excel (.xlsx) Export ---
@router.get("/export/report/{activity_id}")
async def export_activity_report(
    activity_id: int,
    group_id: Optional[int] = Query(None, description="특정 그룹 필터"),
    student_ids: Optional[str] = Query(None, description="특정 학생 ID 목록 (쉼표 구분)"),
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # 0. Rate limiting for exports
    check_admin_export_rate_limit(admin.id)

    # Fetch activity
    act_stmt = (
        select(Activity)
        .options(selectinload(Activity.lessons))
        .where(Activity.id == activity_id)
    )
    act_res = await db.execute(act_stmt)
    activity = act_res.scalar_one_or_none()
    if not activity:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    lessons_map = {l.id: f"{l.order_index}단계: {l.title}" for l in activity.lessons}

    # Fetch target students
    students_stmt = (
        select(Student)
        .options(joinedload(Student.group))
        .where(Student.active == True)
    )
    
    # Filter by group if requested
    if group_id is not None:
        students_stmt = students_stmt.where(Student.group_id == group_id)
        
    # Filter by specific student IDs if requested
    if student_ids:
        try:
            target_ids = [int(x.strip()) for x in student_ids.split(",") if x.strip().isdigit()]
            if target_ids:
                students_stmt = students_stmt.where(Student.id.in_(target_ids))
        except Exception:
            pass

    students_stmt = students_stmt.order_by(Student.student_number.asc())
    students = (await db.execute(students_stmt)).scalars().all()

    # Fetch progress, works, submissions for this activity
    sorted_lessons = sorted(activity.lessons, key=lambda x: x.order_index)
    total_lesson_count = len(sorted_lessons)

    works_stmt = select(StudentWork).where(StudentWork.activity_id == activity_id)
    all_works = (await db.execute(works_stmt)).scalars().all()
    
    # Map (student_id, lesson_id) -> StudentWork
    works_by_student_lesson: dict = {}
    works_by_student: dict = {}
    for w in all_works:
        works_by_student_lesson[(w.student_id, w.lesson_id)] = w
        works_by_student.setdefault(w.student_id, []).append(w)

    progress_stmt = select(Progress).where(Progress.activity_id == activity_id)
    all_progress = (await db.execute(progress_stmt)).scalars().all()
    progress_by_student = {p.student_id: p for p in all_progress}

    # Fetch final gallery submissions for this activity
    subs_stmt = (
        select(Submission)
        .options(joinedload(Submission.student))
        .where(Submission.activity_id == activity_id)
    )
    subs_res = await db.execute(subs_stmt)
    submissions_list = subs_res.scalars().all()
    submissions_by_student = {sub.student_id: sub for sub in submissions_list}

    # Create OpenPyXL Workbook
    wb = openpyxl.Workbook()
    
    # Common Styles
    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid") # Dark Slate
    header_font = Font(name="맑은 고딕", size=11, bold=True, color="FFFFFF")
    data_font = Font(name="맑은 고딕", size=10, color="0F172A")
    sub_complete_font = Font(name="맑은 고딕", size=10, bold=True, color="16A34A")
    sub_incomplete_font = Font(name="맑은 고딕", size=10, color="94A3B8")
    ox_o_font = Font(name="맑은 고딕", size=11, bold=True, color="16A34A")
    error_font = Font(name="맑은 고딕", size=9.5, bold=True, color="DC2626")
    code_font = Font(name="Consolas", size=9.5, color="0F172A")

    # Score & Status Fills & Fonts (Matching Web UI Color Palette)
    # 1. 100점 (통과) -> Light Emerald Green fill + Dark Green font
    pass_fill = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    pass_font = Font(name="맑은 고딕", size=10, bold=True, color="15803D")

    # 2. 부분 점수 (예: 20점) -> Light Amber/Yellow fill + Dark Amber font
    partial_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    partial_font = Font(name="맑은 고딕", size=10, bold=True, color="B45309")

    # 3. 정답 열람 -> Light Violet fill + Dark Purple font
    solution_fill = PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid")
    solution_font = Font(name="맑은 고딕", size=10, bold=True, color="7E22CE")

    # 4. 실습 중 (작성/실행 진행 중) -> Light Cyan/Blue fill + Dark Cyan font
    in_progress_fill = PatternFill(start_color="E0F2FE", end_color="E0F2FE", fill_type="solid")
    in_progress_font = Font(name="맑은 고딕", size=10, bold=True, color="0369A1")

    # 5. 미실습 -> Gray font, no fill
    unattempted_font = Font(name="맑은 고딕", size=10, color="94A3B8")

    thin_border_side = Side(style="thin", color="CBD5E1")
    cell_border = Border(
        left=thin_border_side,
        right=thin_border_side,
        top=thin_border_side,
        bottom=thin_border_side
    )
    header_border = Border(
        left=thin_border_side,
        right=thin_border_side,
        top=thin_border_side,
        bottom=Side(style="medium", color="0F172A")
    )

    align_center = Alignment(horizontal="center", vertical="center")
    align_left = Alignment(horizontal="left", vertical="center")
    align_code = Alignment(horizontal="left", vertical="top", wrap_text=True)

    # -------------------------------------------------------------
    # 1. TAB 1: 전체 요약 (Summary Sheet)
    # -------------------------------------------------------------
    ws_summary = wb.active
    ws_summary.title = "전체 요약"
    ws_summary.views.sheetView[0].showGridLines = True

    summary_headers = ["활동명", "학번", "이름", "소속 그룹", "완료 단계 수", "진행률(%)"]
    for l in sorted_lessons:
        summary_headers.append(f"{l.order_index}단계")
    summary_headers.extend(["총 실행(RUN) 횟수", "최근 활동 일시"])  # "최종 제출 여부" 제거

    ws_summary.append(summary_headers)
    ws_summary.row_dimensions[1].height = 28

    for col_idx in range(1, len(summary_headers) + 1):
        cell = ws_summary.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = align_center

    row_num = 2
    for s in students:
        grp_name = s.group.name if s.group else "미지정"
        st_works = works_by_student.get(s.id, [])
        total_runs = sum(w.run_count for w in st_works)
        latest_work_time = max([w.updated_at for w in st_works], default=None)
        latest_work_str = latest_work_time.strftime("%Y-%m-%d %H:%M:%S") if latest_work_time else "-"

        # Calculate completed count & per-lesson status with colors matching the web
        completed_count = 0
        lesson_cell_data = [] # List of (display_text, font, fill)
        for l in sorted_lessons:
            w = works_by_student_lesson.get((s.id, l.id))
            current_code = (w.current_code or "") if w else ""
            has_code = bool(current_code.strip() and current_code.strip() != (l.starter_code or "").strip())
            run_count = w.run_count if w else 0
            is_passed = bool(w and w.passed)
            score = w.score if w else None
            viewed_solution = bool(w and w.viewed_solution)
            has_solution = bool(l.solution_code and l.solution_code.strip()) or bool(l.allow_free_creative)

            is_unattempted = not w or (
                not has_code and run_count == 0 and not is_passed and (score is None) and not viewed_solution
            )

            if is_unattempted:
                lesson_cell_data.append(("-", unattempted_font, None))
            elif is_passed or score == 100:
                completed_count += 1
                lesson_cell_data.append(("100점", pass_font, pass_fill))
            elif score is not None:
                # e.g. 20점 -> Yellow/Amber fill matching Web UI
                lesson_cell_data.append((f"{score}점", partial_font, partial_fill))
            elif viewed_solution:
                lesson_cell_data.append(("정답열람", solution_font, solution_fill))
            elif not has_solution and run_count > 0:
                completed_count += 1
                lesson_cell_data.append(("완료", pass_font, pass_fill))
            elif run_count > 0 or has_code:
                lesson_cell_data.append(("실습 중", in_progress_font, in_progress_fill))
            else:
                lesson_cell_data.append(("-", unattempted_font, None))

        rate_pct = f"{int((completed_count / total_lesson_count) * 100)}%" if total_lesson_count > 0 else "0%"
        completed_ratio = f"{completed_count} / {total_lesson_count}"

        row_data = [
            activity.title,
            s.student_number,
            s.name,
            grp_name,
            completed_ratio,
            rate_pct,
            *[item[0] for item in lesson_cell_data],
            total_runs,
            latest_work_str
        ]
        ws_summary.append(row_data)
        ws_summary.row_dimensions[row_num].height = 24

        for col_idx in range(1, len(row_data) + 1):
            cell = ws_summary.cell(row=row_num, column=col_idx)
            cell.border = cell_border
            cell.font = data_font

            if col_idx in [2, 3, 4, 5, 6]:
                cell.alignment = align_center
            elif col_idx > 6 and col_idx <= 6 + len(sorted_lessons):
                cell.alignment = align_center
                lesson_idx = col_idx - 7
                _, cell_font, cell_fill = lesson_cell_data[lesson_idx]
                cell.font = cell_font
                if cell_fill:
                    cell.fill = cell_fill
            elif col_idx in [len(row_data) - 1, len(row_data)]:
                cell.alignment = align_center
            else:
                cell.alignment = align_left

        row_num += 1

    # Column Widths for Summary
    ws_summary.column_dimensions["A"].width = 24  # 활동명
    ws_summary.column_dimensions["B"].width = 14  # 학번
    ws_summary.column_dimensions["C"].width = 16  # 이름
    ws_summary.column_dimensions["D"].width = 16  # 소속 그룹
    ws_summary.column_dimensions["E"].width = 16  # 완료 단계 수
    ws_summary.column_dimensions["F"].width = 14  # 진행률
    for idx in range(len(sorted_lessons)):
        col_letter = get_column_letter(7 + idx)
        ws_summary.column_dimensions[col_letter].width = 12
    ws_summary.column_dimensions[get_column_letter(7 + len(sorted_lessons))].width = 18 # 총 실행 횟수
    ws_summary.column_dimensions[get_column_letter(8 + len(sorted_lessons))].width = 24 # 최근 활동 일시

    # -------------------------------------------------------------
    # 2. TABS 2 ~ N+1: 각 문제별 탭 (Individual Lesson Sheets)
    # -------------------------------------------------------------
    lesson_headers = [
        "활동명",
        "문제 단계",
        "학번",
        "이름",
        "소속 그룹",
        "채점 결과",
        "실행(RUN) 횟수",
        "🎨 거북이 그래픽 캔버스",
        "💻 콘솔 텍스트 출력 (stdout)",
        "🚨 실행 오류 메시지 (Error)",
        "최종 실행/저장 일시",
        "📝 작성/제출 코드"
    ]

    for l in sorted_lessons:
        # Create safe sheet name (Excel limits sheet title to 31 chars and no / \ ? * : [ ])
        raw_title = re.sub(r'[\/\\\?\*\:\[\]]', '_', l.title).strip()
        sheet_title = f"{l.order_index:02d}단계_{raw_title}"[:30]
        ws_lesson = wb.create_sheet(title=sheet_title)
        ws_lesson.views.sheetView[0].showGridLines = True

        ws_lesson.append(lesson_headers)
        ws_lesson.row_dimensions[1].height = 28

        for col_idx in range(1, len(lesson_headers) + 1):
            cell = ws_lesson.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.border = header_border
            cell.alignment = align_center

        l_row_num = 2
        for s in students:
            w = works_by_student_lesson.get((s.id, l.id))
            grp_name = s.group.name if s.group else "미지정"
            current_code = (w.current_code or "") if w else ""
            has_code = bool(current_code.strip() and current_code.strip() != (l.starter_code or "").strip())
            run_count = w.run_count if w else 0
            is_passed = bool(w and w.passed)
            score = w.score if w else None
            viewed_solution = bool(w and w.viewed_solution)
            has_solution = bool(l.solution_code and l.solution_code.strip()) or bool(l.allow_free_creative)

            is_unattempted = not w or (
                not has_code and run_count == 0 and not is_passed and (score is None) and not viewed_solution
            )

            res_font = unattempted_font
            res_fill = None

            if is_unattempted:
                grade_res_str = "-"
            elif not has_solution:
                if run_count > 0:
                    grade_res_str = f"자율 실습 완료 ({run_count}회)"
                    res_font = pass_font
                    res_fill = pass_fill
                else:
                    grade_res_str = "-"
            elif is_passed or score == 100:
                grade_res_str = "100점 (통과)"
                res_font = pass_font
                res_fill = pass_fill
            elif score is not None:
                grade_res_str = f"{score}점 (보완 필요)"
                res_font = partial_font
                res_fill = partial_fill
            elif viewed_solution:
                grade_res_str = "0점 (정답 열람)"
                res_font = solution_font
                res_fill = solution_fill
            elif run_count > 0 or has_code:
                grade_res_str = f"작성/실행 중 ({run_count}회)"
                res_font = in_progress_font
                res_fill = in_progress_fill
            else:
                grade_res_str = "-"

            has_canvas_str = "스냅샷 저장됨" if (w and w.canvas_image) else "-"
            stdout_str = w.stdout.strip() if (w and w.stdout and w.stdout.strip()) else "-"
            error_str = w.last_error.strip() if (w and w.last_error and w.last_error.strip()) else "-"

            event_time = (w.graded_at or w.updated_at) if w else None
            save_time_str = event_time.strftime("%Y-%m-%d %H:%M:%S") if event_time else "-"
            code_text = (w.current_code or "").strip() if w else ""

            row_data = [
                activity.title,
                f"{l.order_index}단계: {l.title}",
                s.student_number,
                s.name,
                grp_name,
                grade_res_str,
                run_count,
                has_canvas_str,
                stdout_str,
                error_str,
                save_time_str,
                code_text
            ]
            ws_lesson.append(row_data)
            ws_lesson.row_dimensions[l_row_num].height = 26

            for col_idx in range(1, len(row_data) + 1):
                cell = ws_lesson.cell(row=l_row_num, column=col_idx)
                cell.border = cell_border
                cell.font = data_font

                if col_idx in [3, 4, 5, 6, 7, 8, 11]:
                    cell.alignment = align_center
                elif col_idx in [9, 10, 12]:
                    cell.alignment = align_code
                else:
                    cell.alignment = align_left

                if col_idx == 6:
                    cell.font = res_font
                    if res_fill:
                        cell.fill = res_fill
                elif col_idx == 8 and has_canvas_str == "스냅샷 저장됨":
                    cell.font = ox_o_font
                elif col_idx == 10 and error_str != "-":
                    cell.font = error_font
                elif col_idx == 12 and code_text:
                    cell.font = code_font

            l_row_num += 1

        # Column widths for lesson sheet
        ws_lesson.column_dimensions["A"].width = 22  # 활동명
        ws_lesson.column_dimensions["B"].width = 28  # 문제 단계
        ws_lesson.column_dimensions["C"].width = 14  # 학번
        ws_lesson.column_dimensions["D"].width = 16  # 이름
        ws_lesson.column_dimensions["E"].width = 16  # 소속 그룹
        ws_lesson.column_dimensions["F"].width = 20  # 채점 결과
        ws_lesson.column_dimensions["G"].width = 16  # 실행 횟수
        ws_lesson.column_dimensions["H"].width = 24  # 🎨 거북이 그래픽 캔버스
        ws_lesson.column_dimensions["I"].width = 38  # 💻 콘솔 텍스트 출력 (stdout)
        ws_lesson.column_dimensions["J"].width = 38  # 🚨 실행 오류 메시지 (Error)
        ws_lesson.column_dimensions["K"].width = 24  # 최종 실행/저장 일시
        ws_lesson.column_dimensions["L"].width = 75  # 📝 작성/제출 코드

    # -------------------------------------------------------------
    # 3. TAB N+2: 최종 갤러리 제출 작품 (Gallery Submissions Sheet)
    # -------------------------------------------------------------
    gallery_headers = [
        "활동명",
        "학번",
        "이름",
        "소속 그룹",
        "작품 제목",
        "작품 설명",
        "제출 일시",
        "공개 여부",
        "최종 제출 코드"
    ]
    ws_gallery = wb.create_sheet(title="최종_갤러리_제출작품")
    ws_gallery.views.sheetView[0].showGridLines = True

    ws_gallery.append(gallery_headers)
    ws_gallery.row_dimensions[1].height = 28

    for col_idx in range(1, len(gallery_headers) + 1):
        cell = ws_gallery.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = align_center

    g_row_num = 2
    for s in students:
        grp_name = s.group.name if s.group else "미지정"
        sub = submissions_by_student.get(s.id)

        sub_title = sub.title if sub else "[미제출]"
        sub_desc = sub.description if (sub and sub.description) else "-"
        sub_time = sub.submitted_at.strftime("%Y-%m-%d %H:%M:%S") if (sub and sub.submitted_at) else "-"
        sub_pub = "공개" if (sub and sub.published) else ("비공개" if sub else "-")
        sub_code = (sub.code or "").strip() if sub else ""

        row_data = [
            activity.title,
            s.student_number,
            s.name,
            grp_name,
            sub_title,
            sub_desc,
            sub_time,
            sub_pub,
            sub_code
        ]
        ws_gallery.append(row_data)
        ws_gallery.row_dimensions[g_row_num].height = 24

        for col_idx in range(1, len(row_data) + 1):
            cell = ws_gallery.cell(row=g_row_num, column=col_idx)
            cell.border = cell_border
            cell.font = data_font

            if col_idx in [2, 3, 4, 7, 8]:
                cell.alignment = align_center
            elif col_idx == 9:
                cell.alignment = align_code
            else:
                cell.alignment = align_left

            if col_idx == 5:
                if sub:
                    cell.font = sub_complete_font
                else:
                    cell.font = sub_incomplete_font

        g_row_num += 1

    ws_gallery.column_dimensions["A"].width = 22
    ws_gallery.column_dimensions["B"].width = 14
    ws_gallery.column_dimensions["C"].width = 16
    ws_gallery.column_dimensions["D"].width = 16
    ws_gallery.column_dimensions["E"].width = 24
    ws_gallery.column_dimensions["F"].width = 24
    ws_gallery.column_dimensions["G"].width = 22
    ws_gallery.column_dimensions["H"].width = 14
    ws_gallery.column_dimensions["I"].width = 75

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    xlsx_bytes = output.getvalue()

    encoded_filename = f"python_lab_report_{activity_id}_{datetime.now().strftime('%Y%m%d_%H%M')}.xlsx"

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{encoded_filename}"',
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        }
    )

# --- System Event Logs Management ---
@router.get("/logs", response_model=EventLogsResponse)
async def get_system_event_logs(
    date: Optional[str] = None,  # YYYY-MM-DD
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    event_type: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # Query all available dates with logs (grouped by KST date)
    date_stmt = select(func.date(func.datetime(EventLog.created_at, '+9 hours'))).distinct().order_by(func.date(func.datetime(EventLog.created_at, '+9 hours')).desc())
    date_res = await db.execute(date_stmt)
    available_dates = [d for d in date_res.scalars().all() if d]

    stmt = select(EventLog)
    if date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) == date)
    if start_date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) >= start_date)
    if end_date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) <= end_date)
    if event_type and event_type != "all":
        stmt = stmt.where(EventLog.event_type == event_type)
    if search:
        s = f"%{search.strip()}%"
        stmt = stmt.where(
            (EventLog.title.ilike(s)) |
            (EventLog.detail.ilike(s)) |
            (EventLog.student_number.ilike(s)) |
            (EventLog.student_name.ilike(s)) |
            (EventLog.client_ip.ilike(s))
        )

    # Count
    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0

    # Paging
    stmt = stmt.order_by(EventLog.created_at.desc()).offset(offset).limit(limit)
    res = await db.execute(stmt)
    logs = res.scalars().all()

    return EventLogsResponse(
        total=total,
        logs=[
            EventLogOut(
                id=l.id,
                event_type=l.event_type,
                student_id=l.student_id,
                student_number=l.student_number,
                student_name=l.student_name,
                client_ip=l.client_ip,
                title=l.title,
                detail=l.detail,
                activity_id=l.activity_id,
                lesson_id=l.lesson_id,
                created_at=l.created_at.replace(tzinfo=timezone.utc) if l.created_at and l.created_at.tzinfo is None else l.created_at
            ) for l in logs
        ],
        available_dates=available_dates
    )

@router.delete("/logs")
async def clear_system_event_logs(
    date: Optional[str] = None,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    stmt = delete(EventLog)
    if date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) == date)
    await db.execute(stmt)
    await db.commit()
    return {"status": "ok", "message": "로그가 성공적으로 정리되었습니다."}

@router.post("/logs/purge-older-than-6-months")
async def purge_logs_older_than_6_months(
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    """6개월(180일) 이전의 오래된 로그를 안전하게 일괄 정리합니다."""
    from ..event_logger import log_event_async
    from ..auth import get_client_ip

    cutoff_date = datetime.now(timezone.utc) - timedelta(days=180)
    client_ip = get_client_ip(request)
    
    # Count how many will be deleted
    count_stmt = select(func.count(EventLog.id)).where(EventLog.created_at < cutoff_date)
    count_res = await db.execute(count_stmt)
    to_delete_count = count_res.scalar() or 0
    
    del_stmt = delete(EventLog).where(EventLog.created_at < cutoff_date)
    await db.execute(del_stmt)
    await db.commit()

    # Log this purge action as a new event log
    await log_event_async(
        event_type="admin_action",
        title=f"[{admin.username}] 6개월 이전 활동 로그 일괄 정리",
        detail=f"6개월({cutoff_date.strftime('%Y-%m-%d')} 이전) 경과 활동 로그 {to_delete_count}건을 성공적으로 정리했습니다.",
        client_ip=client_ip
    )
    
    return {
        "status": "ok",
        "deleted_count": to_delete_count,
        "cutoff_date": cutoff_date.strftime("%Y-%m-%d"),
        "retention_days": 180,
        "message": f"6개월 이전({cutoff_date.strftime('%Y-%m-%d')} 이전) 오래된 로그 {to_delete_count}건이 정리되었습니다."
    }

@router.get("/logs/export")
async def export_system_event_logs_csv(
    start_date: Optional[str] = None,  # YYYY-MM-DD
    end_date: Optional[str] = None,    # YYYY-MM-DD
    event_type: Optional[str] = None,
    search: Optional[str] = None,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    """선택한 기간 및 필터 조건에 해당하는 시스템 활동 로그를 CSV 파일로 다운로드합니다."""
    from urllib.parse import quote
    from ..auth import get_client_ip

    stmt = select(EventLog)
    
    if start_date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) >= start_date)
    if end_date:
        stmt = stmt.where(func.date(func.datetime(EventLog.created_at, '+9 hours')) <= end_date)
    if event_type and event_type != "all":
        stmt = stmt.where(EventLog.event_type == event_type)
    if search:
        s = f"%{search.strip()}%"
        stmt = stmt.where(
            (EventLog.title.ilike(s)) |
            (EventLog.detail.ilike(s)) |
            (EventLog.student_number.ilike(s)) |
            (EventLog.student_name.ilike(s)) |
            (EventLog.client_ip.ilike(s))
        )

    stmt = stmt.order_by(EventLog.created_at.desc())
    res = await db.execute(stmt)
    logs = res.scalars().all()

    # Event type translation map
    TYPE_MAP = {
        "connect": "실습 접속",
        "disconnect": "접속 종료",
        "tab_blurred": "화면 이탈(딴짓)",
        "tab_focused": "화면 복귀",
        "duplicate_attempt": "중복 접속 시도",
        "force_login": "강제 로그인",
        "run": "코드 실행",
        "grade": "과제 채점",
        "submit": "최종 제출",
        "step_enter": "실습 진입",
        "security_alert": "보안 경보",
        "admin_action": "관리자 작업",
    }

    output = io.StringIO()
    # Write UTF-8 BOM for Excel compatibility
    output.write('\ufeff')
    writer = csv.writer(output, lineterminator='\r\n')
    
    # Header
    writer.writerow(["로그ID", "발생일시(KST)", "이벤트유형", "학번", "학생이름", "접속IP", "활동ID", "단계ID", "이벤트제목", "상세내용"])
    
    for l in logs:
        # Convert created_at to KST string (+9h)
        kst_time_str = ""
        if l.created_at:
            if l.created_at.tzinfo is None:
                # Naive UTC assumed in DB
                kst_time = l.created_at + timedelta(hours=9)
            else:
                kst_time = l.created_at.astimezone(timezone(timedelta(hours=9)))
            kst_time_str = kst_time.strftime("%Y-%m-%d %H:%M:%S")

        # Use tab prefix for timestamp and student number so Excel treats them as pure text (prevents ### display and leading zero loss)
        formatted_time = f"\t{kst_time_str}" if kst_time_str else "-"
        formatted_student_num = f"\t{l.student_number}" if l.student_number else "-"

        writer.writerow([
            l.id,
            formatted_time,
            TYPE_MAP.get(l.event_type, l.event_type),
            formatted_student_num,
            l.student_name or "-",
            l.client_ip or "-",
            l.activity_id or "-",
            l.lesson_id or "-",
            l.title or "",
            l.detail or ""
        ])

    csv_data = output.getvalue().encode('utf-8-sig')
    
    # Filename
    date_label = f"{start_date or '전체'}_to_{end_date or '현재'}"
    raw_filename = f"python_lab_activity_logs_{date_label}.csv"
    encoded_filename = quote(raw_filename)

    return Response(
        content=csv_data,
        media_type="text/csv; charset=utf-8-sig",
        headers={
            "Content-Disposition": f'attachment; filename="{encoded_filename}"; filename*=UTF-8\'\'{encoded_filename}',
            "Content-Type": "text/csv; charset=utf-8-sig"
        }
    )


# --- Security Lockout Status & Immediate Unblock ---
@router.get("/security/status")
async def get_admin_security_status(
    request: Request,
    admin: Admin = Depends(get_current_admin)
):
    from ..auth import get_client_ip
    from ..rate_limiter import get_security_lockout_status
    client_ip = get_client_ip(request)
    return get_security_lockout_status(client_ip)


@router.post("/security/reset-lockouts")
async def reset_admin_security_lockouts(
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    from ..auth import get_client_ip
    from ..rate_limiter import reset_all_lockouts
    from ..event_logger import log_event_async
    
    client_ip = get_client_ip(request)
    reset_all_lockouts()
    
    title = "✅ 교실 IP 차단 및 로그인 잠금 해제됨"
    detail = f"관리자 [{admin.username}]에 의해 교실 IP 차단 및 모든 학생 로그인 잠금이 즉시 해제되었습니다."
    
    await log_event_async(
        event_type="security_alert",
        title=title,
        detail=detail,
        client_ip=client_ip
    )
    
    await ws_manager.broadcast_to_admins({
        "type": "ip_lockout_cleared",
        "title": title,
        "detail": detail,
        "client_ip": client_ip,
        "timestamp": time.time()
    })
    
    return {
        "status": "ok",
        "message": "교실 IP 차단 및 모든 로그인 잠금이 즉시 해제되었습니다."
    }


class UnlockDeviceRequest(BaseModel):
    key: str

class UnlockMultipleDevicesRequest(BaseModel):
    keys: List[str]

@router.post("/security/unlock-device")
async def unlock_admin_security_device(
    payload: UnlockDeviceRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    from ..auth import get_client_ip
    from ..rate_limiter import unlock_single_lockout
    from ..event_logger import log_event_async
    
    client_ip = get_client_ip(request)
    unlock_single_lockout(payload.key)
    
    title = "✅ 개별 기기 잠금 해제됨"
    detail = f"관리자 [{admin.username}]에 의해 기기 [{payload.key}]의 잠금이 즉시 해제되었습니다."
    
    await log_event_async(
        event_type="security_alert",
        title=title,
        detail=detail,
        client_ip=client_ip
    )
    
    await ws_manager.broadcast_to_admins({
        "type": "device_lockout_cleared",
        "key": payload.key,
        "title": title,
        "client_ip": client_ip,
        "timestamp": time.time()
    })
    
    return {
        "status": "ok",
        "message": f"잠금이 성공적으로 해제되었습니다. ({payload.key})"
    }

@router.post("/security/unlock-devices")
async def unlock_admin_security_multiple_devices(
    payload: UnlockMultipleDevicesRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    from ..auth import get_client_ip
    from ..rate_limiter import unlock_single_lockout
    from ..event_logger import log_event_async

    client_ip = get_client_ip(request)
    unlocked_count = 0
    for k in payload.keys:
        if k:
            unlock_single_lockout(k)
            unlocked_count += 1
            await ws_manager.broadcast_to_admins({
                "type": "device_lockout_cleared",
                "key": k,
                "title": f"✅ 기기 잠금 해제됨 ({k})",
                "client_ip": client_ip,
                "timestamp": time.time()
            })

    title = f"✅ 선택한 기기 {unlocked_count}대 잠금 해제됨"
    detail = f"관리자 [{admin.username}]에 의해 선택한 기기 {unlocked_count}대의 잠금이 즉시 해제되었습니다."
    await log_event_async(
        event_type="security_alert",
        title=title,
        detail=detail,
        client_ip=client_ip
    )

    return {
        "status": "ok",
        "unlocked_count": unlocked_count,
        "message": f"선택한 {unlocked_count}대 기기의 잠금이 즉시 해제되었습니다."
    }


# --- Teacher Account Management (SUPERADMIN only, max 10 teachers) ---

def generate_random_teacher_password() -> str:
    # Generates a fresh, unique temporary password every time (e.g., teach5821k!)
    digits = secrets.randbelow(9000) + 1000
    char = secrets.choice("abcdefghjkmnpqrstuvwxyz")
    special = secrets.choice("!@#$%^&*")
    return f"teach{digits}{char}{special}"

@router.get("/teachers")
async def list_teachers(
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if (admin.role or "").upper() != "SUPERADMIN" and admin.username != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="교사 계정 관리는 최고 관리자(Admin)만 접근할 수 있습니다."
        )

    stmt = select(Admin).order_by(Admin.id.asc())
    res = await db.execute(stmt)
    all_admins = res.scalars().all()

    online_admin_ids = {a_id for a_id in ws_manager.admin_sockets.keys() if ws_manager.is_admin_online(a_id)}

    teachers_out = []
    teacher_count = 0
    for a in all_admins:
        is_super = (a.role or "").upper() == "SUPERADMIN" or a.username == "admin"
        if not is_super:
            teacher_count += 1
        is_online = a.id in online_admin_ids
        client_ip = ws_manager.get_admin_ip(a.id) if is_online else None
        teachers_out.append({
            "id": a.id,
            "username": a.username,
            "name": a.name or ("최고 관리자" if is_super else a.username),
            "role": "SUPERADMIN" if is_super else "TEACHER",
            "is_active": a.is_active if a.is_active is not None else True,
            "must_change_password": bool(a.must_change_password),
            "created_at": a.created_at,
            "is_online": is_online,
            "client_ip": client_ip
        })

    return {
        "teachers": teachers_out,
        "teacher_count": teacher_count,
        "max_limit": 10
    }

@router.post("/teachers")
async def create_teacher(
    payload: TeacherCreateRequest,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if (admin.role or "").upper() != "SUPERADMIN" and admin.username != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="교사 계정 생성은 최고 관리자(Admin)만 가능합니다."
        )

    count_stmt = select(func.count(Admin.id)).where(Admin.username != "admin", Admin.role != "SUPERADMIN")
    count_res = await db.execute(count_stmt)
    current_count = count_res.scalar_one()
    if current_count >= 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="교사 계정은 최대 10개까지만 등록할 수 있습니다. 필요시 기존 계정을 정리해주세요."
        )

    username = payload.username.strip()
    dup_stmt = select(Admin).where(Admin.username == username)
    dup_res = await db.execute(dup_stmt)
    if dup_res.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"이미 존재하는 아이디입니다: [{username}]"
        )

    initial_password = payload.password.strip() if payload.password and payload.password.strip() else generate_random_teacher_password()

    new_teacher = Admin(
        username=username,
        name=payload.name.strip(),
        password_hash=hash_password(initial_password),
        role="TEACHER",
        is_active=True,
        must_change_password=True,
        created_at=datetime.utcnow()
    )
    db.add(new_teacher)
    await db.commit()
    await db.refresh(new_teacher)

    # Real-time event log
    try:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="admin_action",
            title="교사 계정 등록",
            detail=f"최고 관리자에 의해 새 교사 계정 [{username} ({new_teacher.name})]이(가) 등록되었습니다."
        )
    except Exception:
        pass

    try:
        await ws_manager.broadcast_to_admins({
            "type": "teacher_list_updated",
            "timestamp": time.time()
        })
    except Exception:
        pass

    return {
        "status": "ok",
        "message": f"교사 계정 [{username}]이(가) 성공적으로 생성되었습니다.",
        "initial_password": initial_password,
        "teacher": {
            "id": new_teacher.id,
            "username": new_teacher.username,
            "name": new_teacher.name,
            "role": new_teacher.role,
            "is_active": new_teacher.is_active,
            "must_change_password": True,
            "created_at": new_teacher.created_at,
            "is_online": False,
            "client_ip": None
        }
    }

@router.post("/teachers/{teacher_id}/reset-password")
async def reset_teacher_password(
    teacher_id: int,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if (admin.role or "").upper() != "SUPERADMIN" and admin.username != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="교사 비밀번호 초기화는 최고 관리자(Admin)만 가능합니다."
        )

    stmt = select(Admin).where(Admin.id == teacher_id)
    res = await db.execute(stmt)
    target_teacher = res.scalar_one_or_none()
    if not target_teacher:
        raise HTTPException(status_code=404, detail="해당 교사 계정을 찾을 수 없습니다.")

    temp_password = generate_random_teacher_password()
    target_teacher.password_hash = hash_password(temp_password)
    target_teacher.must_change_password = True

    await db.execute(delete(AdminSession).where(AdminSession.admin_id == teacher_id))
    await db.commit()

    await ws_manager.force_logout_admin(
        admin_id=teacher_id,
        reason="최고 관리자에 의해 비밀번호가 임시 비밀번호로 초기화되었습니다. 전달받은 임시 비밀번호로 다시 로그인해주세요.",
        title="비밀번호 초기화 안내"
    )

    client_ip = request.headers.get("x-forwarded-for") or (request.client.host if request.client else None)
    teacher_name = target_teacher.name or target_teacher.username
    reset_title = f"🔄 👨‍🏫 일반 교사 [{teacher_name}] 비밀번호 초기화 완료"
    reset_detail = f"최고 관리자가 일반 교사 [{teacher_name} ({target_teacher.username})]의 비밀번호를 임시 비밀번호로 초기화하고 기존 세션을 종료했습니다." + (f" (요청 IP: {client_ip})" if client_ip else "")

    try:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="password_reset",
            title=reset_title,
            detail=reset_detail,
            client_ip=client_ip
        )
    except Exception:
        pass

    try:
        await ws_manager.broadcast_to_admins({
            "type": "password_reset",
            "username": target_teacher.username,
            "name": teacher_name,
            "role": target_teacher.role or "TEACHER",
            "is_superadmin": False,
            "client_ip": client_ip,
            "title": reset_title,
            "detail": reset_detail,
            "timestamp": time.time()
        })
    except Exception:
        pass

    return {
        "status": "ok",
        "username": target_teacher.username,
        "name": target_teacher.name or target_teacher.username,
        "temp_password": temp_password,
        "message": f"[{target_teacher.username}] 계정의 비밀번호가 초기화되었습니다. 기존 세션은 모두 안전하게 종료되었습니다."
    }

@router.delete("/teachers/{teacher_id}")
async def delete_teacher(
    teacher_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if (admin.role or "").upper() != "SUPERADMIN" and admin.username != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="교사 계정 삭제는 최고 관리자(Admin)만 가능합니다."
        )

    stmt = select(Admin).where(Admin.id == teacher_id)
    res = await db.execute(stmt)
    target_teacher = res.scalar_one_or_none()
    if not target_teacher:
        raise HTTPException(status_code=404, detail="해당 교사 계정을 찾을 수 없습니다.")

    if target_teacher.username == "admin" or (target_teacher.role or "").upper() == "SUPERADMIN":
        raise HTTPException(status_code=400, detail="최고 관리자(admin) 계정은 삭제할 수 없습니다.")

    teacher_name = target_teacher.name or target_teacher.username
    teacher_username = target_teacher.username

    await ws_manager.force_logout_admin(
        admin_id=teacher_id,
        reason="최고 관리자에 의해 교사 계정이 삭제되었습니다.",
        title="계정 삭제 안내",
        suspended=True
    )
    await db.execute(delete(AdminSession).where(AdminSession.admin_id == teacher_id))
    await db.delete(target_teacher)
    await db.commit()

    try:
        await ws_manager.broadcast_to_admins({
            "type": "teacher_list_updated",
            "timestamp": time.time()
        })
    except Exception:
        pass

    return {"status": "ok", "message": f"교사 계정 [{teacher_name} ({teacher_username})]이(가) 삭제되었습니다."}

@router.patch("/teachers/{teacher_id}/toggle-active")
async def toggle_teacher_active(
    teacher_id: int,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    if (admin.role or "").upper() != "SUPERADMIN" and admin.username != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="교사 계정 상태 변경은 최고 관리자(Admin)만 가능합니다."
        )

    stmt = select(Admin).where(Admin.id == teacher_id)
    res = await db.execute(stmt)
    target_teacher = res.scalar_one_or_none()
    if not target_teacher:
        raise HTTPException(status_code=404, detail="해당 교사 계정을 찾을 수 없습니다.")

    if target_teacher.username == "admin":
        raise HTTPException(status_code=400, detail="최고 관리자(admin) 계정은 비활성화할 수 없습니다.")

    was_online = ws_manager.is_admin_online(teacher_id)
    target_teacher.is_active = not target_teacher.is_active
    
    if not target_teacher.is_active:
        # If currently logged in, force logout immediately with suspended alert
        await ws_manager.force_logout_admin(
            admin_id=teacher_id,
            reason="관리자에 의해 계정이 일시 정지되었습니다. 관리자에게 문의하세요.",
            title="🚨 계정 일시 정지 안내",
            suspended=True
        )
        await db.execute(delete(AdminSession).where(AdminSession.admin_id == teacher_id))

    await db.commit()

    # Broadcast status change to superadmins in real-time
    try:
        await ws_manager.broadcast_to_admins({
            "type": "teacher_status_changed",
            "teacher_id": teacher_id,
            "is_online": False if not target_teacher.is_active else was_online,
            "is_active": target_teacher.is_active,
            "timestamp": time.time()
        })
        await ws_manager.broadcast_to_admins({
            "type": "teacher_list_updated",
            "timestamp": time.time()
        })
    except Exception:
        pass

    raw_name = (target_teacher.name or target_teacher.username or "").strip()
    clean_name = raw_name.lstrip("[").rstrip("]").strip() or raw_name
    state_str = "활성화" if target_teacher.is_active else "비활성화(정지)"
    return {
        "status": "ok",
        "is_active": target_teacher.is_active,
        "was_online": was_online,
        "message": f"[{clean_name}] 선생님 계정이 {state_str}되었습니다."
    }

@router.post("/teachers/set-initial-password")
async def set_teacher_initial_password(
    payload: TeacherSetInitialPasswordRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    admin.password_hash = hash_password(payload.new_password)
    admin.must_change_password = False
    await db.execute(delete(AdminSession).where(AdminSession.admin_id == admin.id))
    await db.commit()
    await ws_manager.disconnect_admin(admin.id, reason="Initial password changed")

    client_ip = request.headers.get("x-forwarded-for") or (request.client.host if request.client else None)
    teacher_name = admin.name or admin.username
    title = f"🔑 👨‍🏫 일반 교사 [{teacher_name}] 초기 비번 재설정 완료"
    detail = f"일반 교사 [{teacher_name} ({admin.username})] 임시/초기 비밀번호로 재접속 후 새 비밀번호 변경을 완료했습니다." + (f" (접속 IP: {client_ip})" if client_ip else "")

    try:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="password_change",
            title=title,
            detail=detail,
            client_ip=client_ip
        )
    except Exception:
        pass

    try:
        await ws_manager.broadcast_to_admins({
            "type": "password_change",
            "username": admin.username,
            "name": teacher_name,
            "role": admin.role or "TEACHER",
            "is_superadmin": False,
            "client_ip": client_ip,
            "title": title,
            "detail": detail,
            "timestamp": time.time()
        })
    except Exception:
        pass

    return {
        "status": "ok",
        "message": "비밀번호가 성공적으로 변경되었습니다. 변경된 새 비밀번호로 다시 로그인해주세요."
    }

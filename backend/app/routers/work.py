import time
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, update, func

from ..database import get_db
from ..models import Student, Activity, Lesson, StudentWork, CodeRevision, Progress
from ..schemas import SaveWorkRequest, SaveWorkResponse, WorkOut, CodeRevisionOut, ViewSolutionRequest
from ..auth import get_current_student
from ..config import settings
from ..rate_limiter import check_student_save_rate_limit
from ..websocket import ws_manager

router = APIRouter(prefix="/api/work", tags=["work"])

@router.post("/save", response_model=SaveWorkResponse)
async def save_student_work(
    payload: SaveWorkRequest,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    activity_id = payload.activity_id
    lesson_id = payload.lesson_id
    code = payload.code

    # 0. Rate Limiting Protection (Max 60 saves/min per student, 0.2s burst interval)
    check_student_save_rate_limit(student.id)

    # Payload Size Limitation (64 KiB)
    if len(code.encode("utf-8")) > settings.MAX_CODE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"코드 크기가 제한({settings.MAX_CODE_SIZE // 1024}KB)을 초과했습니다."
        )
    
    # 1. Check activity status
    act_stmt = select(Activity).where(Activity.id == activity_id)
    act_res = await db.execute(act_stmt)
    activity = act_res.scalar_one_or_none()
    
    if not activity:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    
    if activity.status == "PAUSED":
        raise HTTPException(status_code=403, detail="현재 활동이 일시 정지된 상태입니다.")
    elif activity.status == "ENDED" and not activity.allow_after_activity:
        raise HTTPException(status_code=403, detail="활동이 종료되었습니다. 새로운 저장이 불가능합니다.")
    elif activity.status == "WAITING":
        raise HTTPException(status_code=403, detail="아직 활동이 시작되지 않았습니다.")
    
    # 2. Check lesson exists
    les_stmt = select(Lesson).where(Lesson.id == lesson_id, Lesson.activity_id == activity_id)
    les_res = await db.execute(les_stmt)
    lesson = les_res.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="해당 레슨을 찾을 수 없습니다.")
    if getattr(lesson, "is_hidden", False):
        raise HTTPException(status_code=403, detail="비공개된 실습 단계입니다.")
    
    # 3. Upsert StudentWork
    work_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == activity_id,
        StudentWork.lesson_id == lesson_id
    )
    work_res = await db.execute(work_stmt)
    work = work_res.scalar_one_or_none()
    
    now = datetime.utcnow()
    is_run = payload.is_run

    if work:
        work.current_code = code
        if is_run:
            work.run_count += 1
            if payload.canvas_image:
                work.canvas_image = payload.canvas_image
            if payload.stdout is not None:
                work.stdout = payload.stdout
            if payload.last_error is not None:
                work.last_error = payload.last_error.strip() if payload.last_error.strip() else None
            elif payload.canvas_image or payload.stdout is not None:
                # Successful run clears the previous error
                work.last_error = None
        else:
            # If updating image or output silently without a new run increment
            if payload.canvas_image:
                work.canvas_image = payload.canvas_image
            if payload.stdout is not None:
                work.stdout = payload.stdout
            if payload.last_error is not None:
                work.last_error = payload.last_error.strip() if payload.last_error.strip() else None
        work.updated_at = now
    else:
        initial_error = payload.last_error.strip() if (payload.last_error and payload.last_error.strip()) else None
        work = StudentWork(
            student_id=student.id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            current_code=code,
            canvas_image=payload.canvas_image,
            stdout=payload.stdout,
            last_error=initial_error,
            run_count=1 if is_run else 0,
            updated_at=now,
        )
        db.add(work)
        
    await db.flush()

    # Auto-purge any stale errors older than 3 days for this student to save database storage
    cutoff = now - timedelta(days=3)
    await db.execute(
        update(StudentWork)
        .where(
            StudentWork.student_id == student.id,
            StudentWork.last_error.isnot(None),
            StudentWork.updated_at < cutoff
        )
        .values(last_error=None)
    )
    
    # 4. Save CodeRevision (Only for actual user runs)
    if is_run:
        revision = CodeRevision(
            student_id=student.id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            run_number=work.run_count,
            code=code,
            canvas_image=payload.canvas_image,
            stdout=payload.stdout,
            created_at=now,
        )
        db.add(revision)
    
    # 5. Update Progress (current lesson pointer)
    prog_stmt = select(Progress).where(
        Progress.student_id == student.id,
        Progress.activity_id == activity_id
    )
    prog_res = await db.execute(prog_stmt)
    prog = prog_res.scalar_one_or_none()
    if prog:
        prog.lesson_id = lesson_id
        prog.updated_at = now
    else:
        prog = Progress(
            student_id=student.id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            updated_at=now,
        )
        db.add(prog)
    
    await db.commit()
    
    # 6. Broadcast WebSocket event to Admin (For both runs and saves)
    clean_title = lesson.title.split("-")[0].strip() if lesson.title and "-" in lesson.title else (lesson.title or "")
    lesson_display = f"{lesson.order_index}단계: {clean_title}" if lesson.order_index else clean_title
    name_fmt = f"[{student.student_number} {student.name}]"
    iso_time = now.replace(tzinfo=timezone.utc).isoformat() if now.tzinfo is None else now.isoformat()

    if is_run:
        from ..event_logger import log_event_async
        await log_event_async(
            event_type="run",
            title=f"{name_fmt} 코드 실행",
            detail=f"[{lesson_display}] {work.run_count}회차 코드를 실행했습니다.",
            student_id=student.id,
            student_number=student.student_number,
            student_name=student.name,
            activity_id=activity_id,
            lesson_id=lesson_id
        )

        # Calculate cumulative runs across ALL activities for this student
        cumulative_runs_stmt = select(func.coalesce(func.sum(StudentWork.run_count), 0)).where(
            StudentWork.student_id == student.id
        )
        cumulative_runs = (await db.execute(cumulative_runs_stmt)).scalar() or work.run_count

        # Calculate total runs across all lessons for this student in this activity
        total_runs_stmt = select(func.coalesce(func.sum(StudentWork.run_count), 0)).where(
            StudentWork.student_id == student.id,
            StudentWork.activity_id == activity_id
        )
        total_runs = (await db.execute(total_runs_stmt)).scalar() or work.run_count

        await ws_manager.broadcast_to_admins({
            "type": "student_run",
            "student_id": student.id,
            "student_number": student.student_number,
            "student_name": student.name,
            "activity_id": activity_id,
            "activity_title": activity.title if activity else "",
            "lesson_id": lesson_id,
            "lesson_order": lesson.order_index,
            "lesson_title": clean_title,
            "lesson_display": lesson_display,
            "code": code,
            "canvas_image": payload.canvas_image,
            "stdout": payload.stdout,
            "last_error": payload.last_error.strip() if (payload.last_error and payload.last_error.strip()) else None,
            "run_count": cumulative_runs,
            "total_run_count": cumulative_runs,
            "activity_run_count": total_runs,
            "lesson_run_count": work.run_count,
            "last_run": iso_time,
            "timestamp": time.time(),
            "formatted_time": now.strftime("%Y-%m-%d %H:%M:%S")
        })
    else:
        # Broadcast save event so teacher's live monitoring table updates immediately
        # (Note: Save is NOT a run, so do NOT overwrite or reduce total activity run count!)
        await ws_manager.broadcast_to_admins({
            "type": "student_save",
            "student_id": student.id,
            "student_number": student.student_number,
            "student_name": student.name,
            "activity_id": activity_id,
            "activity_title": activity.title if activity else "",
            "lesson_id": lesson_id,
            "lesson_order": lesson.order_index,
            "lesson_title": clean_title,
            "lesson_display": lesson_display,
            "code": code,
            "canvas_image": payload.canvas_image,
            "stdout": payload.stdout,
            "last_error": payload.last_error.strip() if (payload.last_error and payload.last_error.strip()) else None,
            "lesson_run_count": work.run_count,
            "last_run": iso_time,
            "timestamp": time.time(),
            "formatted_time": now.strftime("%Y-%m-%d %H:%M:%S")
        })
    
    return SaveWorkResponse(
        status="ok",
        message="저장되었습니다.",
        run_count=work.run_count,
        saved_at=work.updated_at
    )

@router.post("/view-solution")
async def record_view_solution(
    payload: ViewSolutionRequest,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    from ..rate_limiter import check_student_grade_rate_limit
    check_student_grade_rate_limit(student.id)

    activity_id = payload.activity_id
    lesson_id = payload.lesson_id

    # 1. Fetch lesson
    les_stmt = select(Lesson).where(Lesson.id == lesson_id, Lesson.activity_id == activity_id)
    les_res = await db.execute(les_stmt)
    lesson = les_res.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="해당 문제를 찾을 수 없습니다.")
    if getattr(lesson, "is_hidden", False):
        raise HTTPException(status_code=403, detail="비공개된 실습 단계입니다.")

    sol_mode = getattr(lesson, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS'
    if sol_mode == "NEVER":
        raise HTTPException(status_code=403, detail="본 실습 단계는 보안 정책에 따라 모범 답안이 공개되지 않습니다.")

    # 2. Upsert StudentWork with viewed_solution=True, score=0, passed=False
    work_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == activity_id,
        StudentWork.lesson_id == lesson_id
    )
    work_res = await db.execute(work_stmt)
    work = work_res.scalar_one_or_none()

    now = datetime.utcnow()
    already_passed = bool(work and work.passed)

    if already_passed:
        # Student already successfully solved the problem! Comparing/viewing solution is a legitimate learning activity.
        # DO NOT wipe out score, DO NOT mark passed=False!
        if work:
            work.updated_at = now
            await db.commit()
        return {
            "status": "ok",
            "message": "성공 완료된 문제의 모범 정답을 열람합니다. (점수 유지)",
            "score": work.score if work else 100,
            "passed": True,
            "penalized": False,
            "solution_code": lesson.solution_code or ""
        }

    is_penalty = (sol_mode == "PENALTY") or (sol_mode == "AFTER_PASS" and not already_passed)

    if work:
        work.viewed_solution = True
        if is_penalty:
            work.score = 0
            work.passed = False
            work.graded_at = now
        work.updated_at = now
    else:
        work = StudentWork(
            student_id=student.id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            current_code=lesson.starter_code or "",
            viewed_solution=True,
            score=0 if is_penalty else None,
            passed=False,
            run_count=0,
            graded_at=now if is_penalty else None,
            updated_at=now
        )
        db.add(work)

    await db.commit()

    # 3. Log event and broadcast to admins
    clean_title = lesson.title.split("-")[0].strip() if lesson.title and "-" in lesson.title else (lesson.title or "")
    lesson_display = f"{lesson.order_index}단계: {clean_title}" if lesson.order_index else clean_title
    name_fmt = f"[{student.student_number} {student.name}]"

    from ..event_logger import log_event_async
    await log_event_async(
        event_type="grade",
        title=f"{name_fmt} 정답 열람" + (" (0점 감점)" if is_penalty else ""),
        detail=f"[{lesson_display}] 모범 정답을 열람했습니다." + (" (미해결 정답 열람으로 0점 처리)" if is_penalty else ""),
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        activity_id=activity_id,
        lesson_id=lesson_id
    )

    if is_penalty:
        await ws_manager.broadcast_to_admins({
            "type": "student_graded",
            "student_id": student.id,
            "student_number": student.student_number,
            "student_name": student.name,
            "activity_id": activity_id,
            "lesson_id": lesson_id,
            "lesson_order": lesson.order_index,
            "lesson_title": clean_title,
            "lesson_display": lesson_display,
            "passed": False,
            "score": 0,
            "viewed_solution": True,
            "run_count": work.run_count,
            "timestamp": time.time(),
        })

    return {
        "status": "ok",
        "message": "모범 정답이 열람되었습니다." + (" (0점 처리)" if is_penalty else ""),
        "viewed_solution": True,
        "score": work.score,
        "passed": bool(work.passed),
        "solution_code": lesson.solution_code or ""
    }

@router.get("/{activity_id}/{lesson_id}", response_model=WorkOut)
async def get_student_work(
    activity_id: int,
    lesson_id: int,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == activity_id,
        StudentWork.lesson_id == lesson_id
    )
    res = await db.execute(stmt)
    work = res.scalar_one_or_none()
    
    if not work:
        # Fetch starter code from lesson
        les_stmt = select(Lesson).where(Lesson.id == lesson_id)
        les_res = await db.execute(les_stmt)
        lesson = les_res.scalar_one_or_none()
        starter = lesson.starter_code if lesson and lesson.starter_code else ""
        return WorkOut(
            student_id=student.id,
            activity_id=activity_id,
            lesson_id=lesson_id,
            current_code=starter,
            run_count=0,
            score=None,
            passed=False,
            viewed_solution=False,
            updated_at=datetime.utcnow()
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
        score=work.score,
        passed=bool(work.passed),
        viewed_solution=bool(work.viewed_solution),
        updated_at=work.updated_at
    )

@router.get("/{activity_id}/{lesson_id}/revisions", response_model=List[CodeRevisionOut])
async def get_my_revisions(
    activity_id: int,
    lesson_id: int,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(CodeRevision)
        .where(
            CodeRevision.student_id == student.id,
            CodeRevision.activity_id == activity_id,
            CodeRevision.lesson_id == lesson_id
        )
        .order_by(CodeRevision.run_number.desc())
    )
    res = await db.execute(stmt)
    return res.scalars().all()

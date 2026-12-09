import base64
import os
import uuid
import time
from pathlib import Path
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload, joinedload

from ..database import get_db
from ..models import Student, Activity, Submission
from ..schemas import SubmissionCreate, SubmissionOut
from ..auth import get_current_student
from ..config import settings
from ..websocket import ws_manager

router = APIRouter(prefix="/api/gallery", tags=["gallery"])

def save_base64_image(base64_str: str) -> Optional[str]:
    """Validate base64 image data (size limit, PNG/JPEG magic bytes, safe UUID path) and save securely."""
    if not base64_str:
        return None
    try:
        # Strip data URL prefix if present (e.g. data:image/png;base64,...)
        if "," in base64_str:
            base64_str = base64_str.split(",", 1)[1]
            
        image_data = base64.b64decode(base64_str)
        
        # 1. Size limitation: Max 5 MiB
        if len(image_data) > settings.MAX_PREVIEW_SIZE:
            raise ValueError(f"업로드 이미지 크기가 제한({settings.MAX_PREVIEW_SIZE // (1024*1024)}MB)을 초과했습니다.")
            
        # 2. Magic byte file signature validation
        # PNG: \x89PNG\r\n\x1a\n
        # JPEG: \xff\xd8\xff
        is_png = image_data.startswith(b"\x89PNG\r\n\x1a\n")
        is_jpeg = image_data.startswith(b"\xff\xd8\xff")
        if not (is_png or is_jpeg):
            raise ValueError("허용되지 않은 파일 형식입니다. (PNG 및 JPEG 이미지만 업로드 가능)")
            
        ext = "png" if is_png else "jpg"
        
        # 3. Path Traversal Proof: Server-generated UUID filename and strict relative_to check
        base_dir = Path(settings.UPLOAD_DIR).resolve()
        preview_dir = (base_dir / "previews").resolve()
        preview_dir.mkdir(parents=True, exist_ok=True)
        
        filename = f"{uuid.uuid4().hex}.{ext}"
        filepath = (preview_dir / filename).resolve()
        
        if not filepath.is_relative_to(base_dir):
            raise ValueError("비정상적인 파일 경로입니다.")
            
        with open(filepath, "wb") as f:
            f.write(image_data)
            
        return f"/uploads/previews/{filename}"
    except Exception as e:
        print(f"Failed to save image securely: {e}")
        return None

@router.post("/submit", response_model=SubmissionOut)
async def submit_work(
    payload: SubmissionCreate,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    # 0. Rate Limiting Protection (Blocks F12 Console submission spam & disk exhaustion)
    from ..rate_limiter import check_student_save_rate_limit
    check_student_save_rate_limit(student.id)

    # Code size validation (64 KiB)
    if len(payload.code.encode("utf-8")) > settings.MAX_CODE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"제출 코드 크기가 제한({settings.MAX_CODE_SIZE // 1024}KB)을 초과했습니다."
        )

    # Check activity
    act_stmt = select(Activity).where(Activity.id == payload.activity_id)
    act_res = await db.execute(act_stmt)
    activity = act_res.scalar_one_or_none()
    if not activity:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
        
    if activity.status == "PAUSED":
        raise HTTPException(status_code=403, detail="현재 수업이 일시 정지된 상태입니다. 수업이 재개된 후 제출해주세요.")
    elif activity.status == "ENDED" and not activity.allow_after_activity:
        raise HTTPException(status_code=403, detail="활동이 종료되어 제출할 수 없습니다.")
    elif activity.status == "WAITING":
        raise HTTPException(status_code=403, detail="아직 활동이 시작되지 않았습니다.")

    preview_url = save_base64_image(payload.preview_image_base64) if payload.preview_image_base64 else None
    
    # Check if student already submitted for this activity
    stmt = select(Submission).where(
        Submission.student_id == student.id,
        Submission.activity_id == payload.activity_id
    )
    res = await db.execute(stmt)
    sub = res.scalar_one_or_none()
    
    now = datetime.utcnow()
    if sub:
        sub.title = payload.title.strip()
        sub.description = payload.description.strip() if payload.description else ""
        sub.code = payload.code
        if preview_url:
            # Clean up previous preview image file on disk to prevent disk exhaustion
            old_preview = sub.preview_file
            if old_preview and old_preview.startswith("/uploads/previews/"):
                try:
                    old_filename = os.path.basename(old_preview)
                    base_dir = Path(settings.UPLOAD_DIR).resolve()
                    old_path = (base_dir / "previews" / old_filename).resolve()
                    if old_path.is_relative_to(base_dir) and old_path.is_file():
                        old_path.unlink(missing_ok=True)
                except Exception:
                    pass
            sub.preview_file = preview_url
        sub.submitted_at = now
    else:
        sub = Submission(
            student_id=student.id,
            activity_id=payload.activity_id,
            title=payload.title.strip(),
            description=payload.description.strip() if payload.description else "",
            code=payload.code,
            preview_file=preview_url,
            published=False,
            submitted_at=now,
        )
        db.add(sub)
        
    await db.commit()
    await db.refresh(sub)
    
    # Broadcast to admin
    from ..event_logger import log_event_async
    name_fmt = f"[{student.student_number} {student.name}]"
    await log_event_async(
        event_type="submit",
        title=f"{name_fmt} 최종 과제 제출",
        detail=f"[{activity.title}] '{sub.title}' 작품을 제출했습니다.",
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        activity_id=payload.activity_id
    )

    await ws_manager.broadcast_to_admins({
        "type": "student_submitted",
        "student_id": student.id,
        "student_number": student.student_number,
        "student_name": student.name,
        "activity_id": payload.activity_id,
        "title": sub.title,
        "timestamp": time.time(),
    })
    
    return SubmissionOut(
        id=sub.id,
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        activity_id=sub.activity_id,
        activity_title=activity.title,
        title=sub.title,
        description=sub.description,
        code=sub.code,
        preview_url=sub.preview_file,
        published=sub.published,
        submitted_at=sub.submitted_at
    )

@router.get("/my/{activity_id}", response_model=Optional[SubmissionOut])
async def get_my_submission(
    activity_id: int,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Submission)
        .options(joinedload(Submission.activity))
        .where(
            Submission.student_id == student.id,
            Submission.activity_id == activity_id
        )
    )
    res = await db.execute(stmt)
    sub = res.scalar_one_or_none()
    if not sub:
        return None
        
    return SubmissionOut(
        id=sub.id,
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        activity_id=sub.activity_id,
        activity_title=sub.activity.title if sub.activity else None,
        title=sub.title,
        description=sub.description,
        code=sub.code,
        preview_url=sub.preview_file,
        published=sub.published,
        submitted_at=sub.submitted_at
    )

@router.get("", response_model=List[SubmissionOut])
async def get_public_gallery(
    activity_id: Optional[int] = None,
    db: AsyncSession = Depends(get_db)
):
    query = (
        select(Submission)
        .options(
            joinedload(Submission.student),
            joinedload(Submission.activity)
        )
        .where(Submission.published == True)
        .order_by(Submission.submitted_at.desc())
    )
    if activity_id:
        query = query.where(Submission.activity_id == activity_id)
        
    res = await db.execute(query)
    subs = res.scalars().all()
    
    out = []
    for s in subs:
        out.append(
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
            )
        )
    return out

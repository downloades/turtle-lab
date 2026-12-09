import datetime
import asyncio
from typing import Optional
from .database import AsyncSessionLocal
from .models import EventLog

async def log_event_async(
    event_type: str,
    title: str,
    detail: Optional[str] = None,
    student_id: Optional[int] = None,
    student_number: Optional[str] = None,
    student_name: Optional[str] = None,
    client_ip: Optional[str] = None,
    activity_id: Optional[int] = None,
    lesson_id: Optional[int] = None
):
    try:
        async with AsyncSessionLocal() as session:
            entry = EventLog(
                event_type=event_type,
                title=title,
                detail=detail or "",
                student_id=student_id,
                student_number=student_number,
                student_name=student_name,
                client_ip=client_ip,
                activity_id=activity_id,
                lesson_id=lesson_id,
                created_at=datetime.datetime.utcnow()
            )
            session.add(entry)
            await session.commit()
    except Exception as e:
        print(f"[EventLogger] Error logging event ({event_type}): {e}")

def log_event_background(
    event_type: str,
    title: str,
    detail: Optional[str] = None,
    student_id: Optional[int] = None,
    student_number: Optional[str] = None,
    student_name: Optional[str] = None,
    client_ip: Optional[str] = None,
    activity_id: Optional[int] = None,
    lesson_id: Optional[int] = None
):
    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            loop.create_task(
                log_event_async(
                    event_type=event_type,
                    title=title,
                    detail=detail,
                    student_id=student_id,
                    student_number=student_number,
                    student_name=student_name,
                    client_ip=client_ip,
                    activity_id=activity_id,
                    lesson_id=lesson_id
                )
            )
    except Exception as e:
        print(f"[EventLogger] Background task spawn warning: {e}")

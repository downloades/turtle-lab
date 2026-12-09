from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Text, Boolean, DateTime, ForeignKey, UniqueConstraint, Index
)
from sqlalchemy.orm import relationship
from .database import Base

class Admin(Base):
    __tablename__ = "admins"
    
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), default="TEACHER", nullable=False)  # SUPERADMIN, TEACHER
    name = Column(String(50), nullable=True)  # 선생님 이름/담당
    is_active = Column(Boolean, default=True, nullable=False)
    must_change_password = Column(Boolean, default=False, nullable=False)
    slide_sync_key = Column(String(64), unique=True, index=True, nullable=True)  # Chrome Extension Sync Key
    created_at = Column(DateTime, default=datetime.utcnow)

    sessions = relationship("AdminSession", back_populates="admin", cascade="all, delete-orphan")


class AdminSession(Base):
    __tablename__ = "admin_sessions"
    
    token = Column(String(500), primary_key=True, index=True)
    admin_id = Column(Integer, ForeignKey("admins.id", ondelete="CASCADE"), nullable=False)
    client_ip = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_heartbeat = Column(DateTime, default=datetime.utcnow)
    
    admin = relationship("Admin", back_populates="sessions")


class Group(Base):
    __tablename__ = "groups"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), unique=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    students = relationship("Student", back_populates="group")
    activity_assignments = relationship("ActivityGroup", back_populates="group", cascade="all, delete-orphan")


class Student(Base):
    __tablename__ = "students"
    
    id = Column(Integer, primary_key=True, index=True)
    student_number = Column(String(20), unique=True, index=True, nullable=False)
    name = Column(String(50), nullable=False)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="SET NULL"), nullable=True)
    active = Column(Boolean, default=True)
    memo = Column(Text, nullable=True)  # 선생님 특이사항 / 지도 메모 (최대 600자)
    device_id = Column(String(100), nullable=True)
    device_info = Column(Text, nullable=True)  # JSON-encoded hardware & environment snapshot
    created_at = Column(DateTime, default=datetime.utcnow)
    
    group = relationship("Group", back_populates="students")
    sessions = relationship("StudentSession", back_populates="student", cascade="all, delete-orphan")
    works = relationship("StudentWork", back_populates="student", cascade="all, delete-orphan")
    revisions = relationship("CodeRevision", back_populates="student", cascade="all, delete-orphan")
    progresses = relationship("Progress", back_populates="student", cascade="all, delete-orphan")
    submissions = relationship("Submission", back_populates="student", cascade="all, delete-orphan")


class StudentSession(Base):
    __tablename__ = "student_sessions"
    
    token = Column(String(64), primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_heartbeat = Column(DateTime, default=datetime.utcnow)
    
    student = relationship("Student", back_populates="sessions")


class Activity(Base):
    __tablename__ = "activities"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    estimated_time = Column(String(50), nullable=True, default="약 30~40분 소요")
    status = Column(String(20), default="WAITING", nullable=False)  # DRAFT, WAITING, RUNNING, PAUSED, ENDED
    is_published = Column(Boolean, default=True, nullable=False)  # 학생 화면에 공개 여부 (초안/비공개 지원)
    slide_url = Column(Text, nullable=True)  # 수업 구글 슬라이드/PPT 링크
    allow_after_activity = Column(Boolean, default=True)
    block_external_paste = Column(Boolean, default=True, nullable=False)  # 외부 코드(OCR/웹) 붙여넣기 원천 차단 (내부 복붙은 허용)
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)
    ended_at = Column(DateTime, nullable=True)
    
    assigned_groups = relationship("ActivityGroup", back_populates="activity", cascade="all, delete-orphan")
    lessons = relationship("Lesson", back_populates="activity", cascade="all, delete-orphan", order_by="Lesson.order_index")
    submissions = relationship("Submission", back_populates="activity", cascade="all, delete-orphan")


class ActivityGroup(Base):
    __tablename__ = "activity_groups"
    
    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    
    activity = relationship("Activity", back_populates="assigned_groups")
    group = relationship("Group", back_populates="activity_assignments")
    
    __table_args__ = (UniqueConstraint("activity_id", "group_id", name="uq_activity_group"),)


class Lesson(Base):
    __tablename__ = "lessons"
    
    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    order_index = Column(Integer, nullable=False, default=1)
    title = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    starter_code = Column(Text, nullable=True, default="")
    solution_code = Column(Text, nullable=True, default="")
    solution_image = Column(Text, nullable=True)  # Base64 or URL path to solution target snapshot
    test_code = Column(Text, nullable=True, default="")
    hints = Column(Text, nullable=True, default="")
    input_example = Column(Text, nullable=True, default="")
    output_example = Column(Text, nullable=True, default="")
    optional = Column(Boolean, default=False)
    execution_mode = Column(String(20), default="gui", nullable=True)  # "gui" or "text"
    allow_free_creative = Column(Boolean, default=False, nullable=True)  # Free creative allowance
    is_hidden = Column(Boolean, default=False, nullable=False)  # 학생 화면에서 단계 숨김
    solution_view_mode = Column(String(30), default="AFTER_PASS", nullable=False)  # AFTER_PASS, ALWAYS, PENALTY, NEVER
    require_prev_pass = Column(Boolean, default=False, nullable=False)  # 앞 단계 통과 필수 (순차 잠금)
    
    activity = relationship("Activity", back_populates="lessons")
    
    __table_args__ = (Index("idx_lesson_activity_order", "activity_id", "order_index"),)


class StudentWork(Base):
    __tablename__ = "student_work"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    current_code = Column(Text, nullable=False, default="")
    canvas_image = Column(Text, nullable=True)  # Base64 dataUrl or image snapshot
    stdout = Column(Text, nullable=True)
    last_error = Column(Text, nullable=True)
    run_count = Column(Integer, default=0)
    score = Column(Integer, nullable=True)
    passed = Column(Boolean, nullable=True, default=False)
    graded_at = Column(DateTime, nullable=True)
    viewed_solution = Column(Boolean, default=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    student = relationship("Student", back_populates="works")
    
    __table_args__ = (
        UniqueConstraint("student_id", "activity_id", "lesson_id", name="uq_student_activity_lesson_work"),
    )


class CodeRevision(Base):
    __tablename__ = "code_revisions"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    run_number = Column(Integer, nullable=False, default=1)
    code = Column(Text, nullable=False)
    canvas_image = Column(Text, nullable=True)
    stdout = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    student = relationship("Student", back_populates="revisions")
    
    __table_args__ = (
        Index("idx_revision_student_lesson", "student_id", "activity_id", "lesson_id"),
    )


class Progress(Base):
    __tablename__ = "progress"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    student = relationship("Student", back_populates="progresses")
    
    __table_args__ = (
        UniqueConstraint("student_id", "activity_id", name="uq_student_activity_progress"),
    )


class Submission(Base):
    __tablename__ = "submissions"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    code = Column(Text, nullable=False)
    preview_file = Column(String(255), nullable=True)  # File path to canvas PNG snapshot
    published = Column(Boolean, default=False)
    submitted_at = Column(DateTime, default=datetime.utcnow)
    
    student = relationship("Student", back_populates="submissions")
    activity = relationship("Activity", back_populates="submissions")


class EventLog(Base):
    __tablename__ = "event_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String(50), index=True, nullable=False)  # connect, disconnect, duplicate_attempt, force_login, run, grade, submit, activity
    student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"), nullable=True, index=True)
    student_number = Column(String(20), nullable=True, index=True)
    student_name = Column(String(50), nullable=True)
    client_ip = Column(String(100), nullable=True)
    title = Column(String(200), nullable=False)
    detail = Column(Text, nullable=True)
    activity_id = Column(Integer, nullable=True)
    lesson_id = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)

    __table_args__ = (
        Index("idx_event_log_created", "created_at"),
        Index("idx_event_log_type_created", "event_type", "created_at"),
    )


class AdminSlideSetting(Base):
    __tablename__ = "admin_slide_settings"
    
    id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(Integer, ForeignKey("admins.id", ondelete="CASCADE"), unique=True, index=True, nullable=False)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="SET NULL"), nullable=True)
    slide_url = Column(Text, nullable=True)
    current_page = Column(Integer, default=1, nullable=False)
    max_page = Column(Integer, default=15, nullable=False)
    is_locked = Column(Boolean, default=False, nullable=False)
    lock_message = Column(Text, default="선생님의 설명에 집중해주세요. 이후 정답 슬라이드는 잠겨 있습니다.", nullable=True)
    is_open = Column(Boolean, default=False, nullable=False)
    # Chrome Extension live sync tracking
    extension_connected = Column(Boolean, default=False, nullable=False)
    extension_last_seen = Column(DateTime, nullable=True)
    extension_slide_title = Column(Text, nullable=True)
    extension_slide_url = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    admin = relationship("Admin", backref="slide_setting")
    activity = relationship("Activity")


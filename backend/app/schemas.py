from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, field_validator
import re

# --- Auth Schemas ---
class StudentLoginRequest(BaseModel):
    student_number: str = Field(..., description="학번 (5자리 숫자, 예: 20101)")
    name: str = Field(..., description="이름 (한글/영문, 예: 김민수)")
    force: bool = Field(False, description="이미 로그인 중일 때 기존 접속 강제 종료 여부")

    @field_validator("student_number")
    @classmethod
    def validate_student_number(cls, v: str) -> str:
        v = v.strip()
        if not v.isdigit() or len(v) != 5:
            raise ValueError("학번은 5자리 숫자여야 합니다. (예: 20101)")
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        v = v.strip()
        if not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ\s]+$", v):
            raise ValueError("이름은 한글 및 영문만 입력 가능합니다.")
        return v

class StudentLoginApprovalRespondRequest(BaseModel):
    ticket_id: str
    action: str = Field(..., description="'approved' 또는 'rejected'")

class AdminLoginRequest(BaseModel):
    username: str = Field(..., description="관리자 아이디")
    password: str = Field(..., description="관리자 비밀번호")
    force: bool = Field(False, description="이미 로그인 중일 때 기존 접속 강제 종료 여부")

class AdminChangePasswordRequest(BaseModel):
    current_password: str = Field(..., description="현재 비밀번호")
    new_password: str = Field(..., min_length=4, description="새 비밀번호")

class TeacherSetInitialPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=4, description="새 비밀번호")

class AdminTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str = "TEACHER"
    name: Optional[str] = None
    must_change_password: bool = False

class TeacherCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=30, description="교사 아이디")
    name: str = Field(..., min_length=1, max_length=50, description="선생님 성함/담당")
    password: Optional[str] = Field(None, min_length=4, description="초기 비밀번호 (비워두면 자동 생성)")

class TeacherResetPasswordResponse(BaseModel):
    status: str = "ok"
    username: str
    temp_password: str
    message: str

class TeacherOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    name: Optional[str] = None
    role: str = "TEACHER"
    is_active: bool = True
    must_change_password: bool = False
    created_at: datetime
    is_online: bool = False
    client_ip: Optional[str] = None

class GroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str

class StudentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    student_number: str
    name: str
    group_id: Optional[int] = None
    group_name: Optional[str] = None
    active: bool = True
    memo: Optional[str] = None
    created_at: Optional[datetime] = None

    @field_validator("group_id", mode="before")
    @classmethod
    def parse_group_id(cls, v):
        if v is None or v == "" or v == 0:
            return None
        if isinstance(v, str):
            if not v.strip().isdigit():
                return None
            return int(v.strip())
        if isinstance(v, (int, float)):
            return int(v)
        return None

    @field_validator("active", mode="before")
    @classmethod
    def parse_active(cls, v):
        if v is None:
            return True
        return bool(v)

    @field_validator("created_at", mode="before")
    @classmethod
    def parse_created_at(cls, v):
        if v is None:
            return datetime.utcnow()
        if isinstance(v, str):
            try:
                return datetime.fromisoformat(v)
            except Exception:
                try:
                    return datetime.strptime(v, "%Y-%m-%d %H:%M:%S.%f")
                except Exception:
                    try:
                        return datetime.strptime(v, "%Y-%m-%d %H:%M:%S")
                    except Exception:
                        return datetime.utcnow()
        return v

class StudentLoginResponse(BaseModel):
    student: StudentOut
    session_token: str

class BatchStudentItem(BaseModel):
    student_number: str
    name: str
    group_name: Optional[str] = None

class BatchStudentRequest(BaseModel):
    students: List[BatchStudentItem]

class BatchStudentActiveRequest(BaseModel):
    student_ids: List[int]
    active: bool

class BatchStudentLogoutRequest(BaseModel):
    student_ids: List[int]

class BatchStudentLogoutResponse(BaseModel):
    status: str
    total_requested: int
    online_logged_out_count: int
    offline_cleared_count: int
    logged_out_names: List[str] = []
    failed_count: int = 0
    message: str

# --- Activity & Lesson Schemas ---
class LessonOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    activity_id: int
    order_index: int
    title: str
    description: Optional[str] = None
    starter_code: Optional[str] = None
    solution_code: Optional[str] = None
    solution_image: Optional[str] = None
    test_code: Optional[str] = None
    hints: Optional[str] = None
    input_example: Optional[str] = None
    output_example: Optional[str] = None
    optional: bool = False
    execution_mode: Optional[str] = "gui"
    allow_free_creative: Optional[bool] = False
    is_hidden: Optional[bool] = False
    solution_view_mode: Optional[str] = "AFTER_PASS"
    require_prev_pass: Optional[bool] = False
    has_solution: Optional[bool] = False

    @field_validator("optional", "allow_free_creative", "is_hidden", "require_prev_pass", mode="before")
    @classmethod
    def parse_lesson_bools(cls, v):
        if v is None:
            return False
        return bool(v)

    @field_validator("execution_mode", mode="before")
    @classmethod
    def parse_execution_mode(cls, v):
        if not v:
            return "gui"
        return str(v)

    @field_validator("solution_view_mode", mode="before")
    @classmethod
    def parse_solution_view_mode(cls, v):
        if not v:
            return "AFTER_PASS"
        return str(v)

class LessonCreate(BaseModel):
    order_index: int
    title: str
    description: Optional[str] = None
    starter_code: Optional[str] = None
    solution_code: Optional[str] = None
    solution_image: Optional[str] = None
    test_code: Optional[str] = None
    hints: Optional[str] = None
    input_example: Optional[str] = None
    output_example: Optional[str] = None
    optional: bool = False
    execution_mode: Optional[str] = "gui"
    allow_free_creative: Optional[bool] = False
    is_hidden: Optional[bool] = False
    solution_view_mode: Optional[str] = "AFTER_PASS"
    require_prev_pass: Optional[bool] = False

class LessonEdit(BaseModel):
    id: Optional[int] = None
    order_index: int
    title: str
    description: Optional[str] = None
    starter_code: Optional[str] = None
    solution_code: Optional[str] = None
    solution_image: Optional[str] = None
    test_code: Optional[str] = None
    hints: Optional[str] = None
    input_example: Optional[str] = None
    output_example: Optional[str] = None
    optional: bool = False
    execution_mode: Optional[str] = "gui"
    allow_free_creative: Optional[bool] = False
    is_hidden: Optional[bool] = False
    solution_view_mode: Optional[str] = "AFTER_PASS"
    require_prev_pass: Optional[bool] = False

class LessonReorderRequest(BaseModel):
    lesson_ids: List[int]


class ActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: Optional[str] = None
    estimated_time: Optional[str] = "약 30~40분 소요"
    status: str
    is_published: bool = True
    slide_url: Optional[str] = None
    allow_after_activity: bool = True
    block_external_paste: bool = True
    created_at: datetime
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    assigned_group_ids: List[int] = []
    lessons: List[LessonOut] = []

    @field_validator("allow_after_activity", "is_published", "block_external_paste", mode="before")
    @classmethod
    def parse_activity_bools(cls, v):
        if v is None:
            return True
        return bool(v)

class ActivityCreate(BaseModel):
    title: str
    description: Optional[str] = None
    estimated_time: Optional[str] = "약 30~40분 소요"
    status: str = "WAITING"
    is_published: bool = True
    slide_url: Optional[str] = None
    allow_after_activity: bool = True
    block_external_paste: bool = True
    assigned_group_ids: List[int] = []
    lessons: List[LessonEdit] = []

class ActivityUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    estimated_time: Optional[str] = None
    status: Optional[str] = None
    is_published: Optional[bool] = None
    slide_url: Optional[str] = None
    allow_after_activity: Optional[bool] = None
    block_external_paste: Optional[bool] = None
    assigned_group_ids: Optional[List[int]] = None
    lessons: Optional[List[LessonEdit]] = None

class ActivityDuplicateRequest(BaseModel):
    new_title: Optional[str] = Field(None, max_length=100)
    copy_groups: bool = False

# --- Work & Revision Schemas ---
class SaveWorkRequest(BaseModel):
    activity_id: int
    lesson_id: int
    code: str = Field(..., max_length=65536)
    canvas_image: Optional[str] = Field(None, max_length=7000000)
    stdout: Optional[str] = Field(None, max_length=32768)
    last_error: Optional[str] = Field(None, max_length=16384)
    is_run: bool = False

class SaveWorkResponse(BaseModel):
    status: str = "ok"
    message: str = "저장되었습니다."
    run_count: int
    saved_at: datetime

class WorkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    student_id: int
    activity_id: int
    lesson_id: int
    current_code: str
    canvas_image: Optional[str] = None
    stdout: Optional[str] = None
    last_error: Optional[str] = None
    run_count: int
    score: Optional[int] = None
    passed: bool = False
    viewed_solution: bool = False
    has_saved: bool = True
    updated_at: Optional[datetime] = None

class CodeRevisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    run_number: int
    code: str
    canvas_image: Optional[str] = None
    stdout: Optional[str] = None
    created_at: datetime

class ProgressUpdate(BaseModel):
    activity_id: int
    lesson_id: int

class ViewSolutionRequest(BaseModel):
    activity_id: int
    lesson_id: int

# --- Submission Schemas ---
class SubmissionCreate(BaseModel):
    activity_id: int
    title: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=2000)
    code: str = Field(..., max_length=65536)
    preview_image_base64: Optional[str] = Field(None, max_length=7000000)

class SubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    student_id: int
    student_number: Optional[str] = None
    student_name: Optional[str] = None
    activity_id: int
    activity_title: Optional[str] = None
    title: str
    description: Optional[str] = None
    code: str
    preview_url: Optional[str] = None
    published: bool
    submitted_at: datetime

# --- Admin Management Schemas ---
class StudentCreate(BaseModel):
    student_number: str
    name: str
    group_id: Optional[int] = None
    active: bool = True
    memo: Optional[str] = Field(None, max_length=600)

    @field_validator("student_number")
    @classmethod
    def validate_student_number(cls, v: str) -> str:
        v = v.strip()
        if not v.isdigit() or len(v) != 5:
            raise ValueError("학번은 5자리 숫자여야 합니다. (예: 20101)")
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        v = v.strip()
        if not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ\s]+$", v):
            raise ValueError("이름은 한글 및 영문만 입력 가능합니다.")
        return v

class StudentUpdate(BaseModel):
    student_number: Optional[str] = None
    name: Optional[str] = None
    group_id: Optional[int] = None
    active: Optional[bool] = None
    memo: Optional[str] = Field(None, max_length=600)

    @field_validator("student_number")
    @classmethod
    def validate_student_number(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v.isdigit() or len(v) != 5:
                raise ValueError("학번은 5자리 숫자여야 합니다. (예: 20101)")
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not re.match(r"^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ\s]+$", v):
                raise ValueError("이름은 한글 및 영문만 입력 가능합니다.")
        return v

class BatchGroupMoveRequest(BaseModel):
    student_ids: List[int]
    target_group_id: Optional[int] = None

class RandomGroupSplitRequest(BaseModel):
    group_count: int = Field(2, ge=2, le=10)
    group_names: Optional[List[str]] = None

class GroupCreate(BaseModel):
    name: str

class GroupUpdate(BaseModel):
    name: str

class LiveStudentItem(BaseModel):
    student_id: int
    student_number: str
    name: str
    group_id: Optional[int] = None
    group_name: Optional[str] = None
    activity_id: Optional[int] = None
    activity_title: Optional[str] = None
    online: bool = False
    client_ip: Optional[str] = None
    device_id: Optional[str] = None
    last_seen: Optional[datetime] = None
    current_lesson_id: Optional[int] = None
    current_lesson_title: Optional[str] = None
    run_count: int = 0
    last_run: Optional[datetime] = None
    has_submitted: bool = False
    passed_count: int = 0
    total_lessons_count: int = 0
    current_score: Optional[int] = None
    graded_status: Optional[str] = None
    is_reconnecting: bool = False
    tab_status: Optional[str] = "focused"
    blur_since: Optional[float] = None

class StudentRecentLogin(BaseModel):
    timestamp: datetime
    client_ip: Optional[str] = None
    device_id: Optional[str] = None
    os_name: Optional[str] = None
    browser_name: Optional[str] = None
    device_type: Optional[str] = None
    login_type: str

class StudentDeviceDiagnostics(BaseModel):
    student_id: int
    student_number: str
    name: str
    group_name: Optional[str] = None
    active: bool = True
    
    # 1. Live & Learning Summary
    online: bool = False
    tab_status: Optional[str] = "focused"
    blur_since: Optional[float] = None
    current_lesson_order: Optional[int] = None
    current_lesson_title: Optional[str] = None
    current_score: Optional[int] = None
    run_count: int = 0
    away_count: int = 0
    total_away_seconds: int = 0
    paste_count: int = 0
    last_error: Optional[str] = None
    last_error_time: Optional[datetime] = None
    viewed_solution_count: int = 0
    
    # 2. Hardware & Environment
    device_id: Optional[str] = None
    client_ip: Optional[str] = None
    os_name: Optional[str] = None
    browser_name: Optional[str] = None
    device_type: Optional[str] = None
    screen_resolution: Optional[str] = None
    window_size: Optional[str] = None
    is_split_window: bool = False
    cpu_cores: Optional[int] = None
    memory_gb: Optional[float] = None
    gpu_renderer: Optional[str] = None
    is_touch: bool = False
    battery_charging: Optional[bool] = None
    battery_level: Optional[int] = None
    ping_ms: Optional[float] = None
    network_type: Optional[str] = None
    language: Optional[str] = None
    timezone: Optional[str] = None
    
    # 3. Connection History & Dates
    created_at: Optional[datetime] = None
    first_login_at: Optional[datetime] = None
    last_login_at: Optional[datetime] = None
    total_login_count: int = 0
    recent_logins: List[StudentRecentLogin] = []

class StudentLessonWorkDetail(BaseModel):
    lesson_id: int
    order_index: int
    title: str
    optional: bool
    starter_code: str
    solution_code: str
    has_code: bool
    current_code: str
    canvas_image: Optional[str] = None
    stdout: Optional[str] = None
    last_error: Optional[str] = None
    run_count: int
    score: Optional[int] = None
    passed: bool = False
    graded_at: Optional[datetime] = None
    viewed_solution: bool = False
    updated_at: Optional[datetime] = None
    paste_blocked_count: int = 0
    execution_mode: Optional[str] = "gui"
    input_example: Optional[str] = None
    output_example: Optional[str] = None

class StudentAllWorksResponse(BaseModel):
    student_id: int
    student_number: str
    name: str
    activity_id: int
    activity_title: str
    passed_count: int
    total_count: int
    lessons: List[StudentLessonWorkDetail]

class DashboardStats(BaseModel):
    total_students: int
    online_students: int
    active_students: int
    today_runs_count: int = 0
    submitted_count: int = 0
    passed_count: int = 0
    group_distribution: List[dict]
    current_activity: Optional[ActivityOut] = None

class BroadcastNoticeRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=500)
    level: str = Field("info", description="info | warning | urgent")

# --- System Status Schemas ---
class SystemStatusOut(BaseModel):
    cpu_percent: float
    cpu_count: int
    ram_percent: float
    ram_used_gb: float
    ram_total_gb: float
    disk_percent: float
    disk_used_gb: float
    disk_free_gb: float
    disk_total_gb: float
    server_time: str
    uptime_str: str
    pid: int
    process_memory_mb: float

# --- Grading Schemas ---
class GradeCheckRequest(BaseModel):
    activity_id: int
    lesson_id: int
    student_code: str = Field(..., max_length=65536)
    student_output: Optional[str] = Field(None, max_length=32768)
    canvas_data_url: Optional[str] = Field(None, max_length=7000000)
    is_free_creative: bool = False

class GradeCheckResponse(BaseModel):
    passed: bool
    score: int
    message: str
    details: Optional[str] = None

# --- Event Log Schemas ---
class EventLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_type: str
    student_id: Optional[int] = None
    student_number: Optional[str] = None
    student_name: Optional[str] = None
    client_ip: Optional[str] = None
    title: str
    detail: Optional[str] = None
    activity_id: Optional[int] = None
    lesson_id: Optional[int] = None
    created_at: datetime

class EventLogsResponse(BaseModel):
    total: int
    logs: List[EventLogOut]
    available_dates: List[str]


import ast
import re
import sys
import subprocess
import time
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from ..config import settings
from ..database import get_db
from ..models import Student, Activity, ActivityGroup, Lesson, Progress, StudentWork
from ..schemas import ActivityOut, LessonOut, GradeCheckRequest, GradeCheckResponse
from ..auth import get_current_student
from ..websocket import ws_manager

router = APIRouter(prefix="/api/student", tags=["student"])

def get_accessible_solution_code(lesson: Lesson, work: Optional[StudentWork]) -> Optional[str]:
    """Only disclose solution code if student has passed, agreed to penalty, or lesson is ALWAYS public."""
    mode = getattr(lesson, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS'
    if mode == 'ALWAYS':
        return lesson.solution_code
    if mode == 'NEVER':
        return None
    # For AFTER_PASS and PENALTY modes
    if work and (work.passed or work.viewed_solution):
        return lesson.solution_code
    return None

@router.get("/activities", response_model=List[ActivityOut])
async def get_accessible_activities_for_student(
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Activity)
        .options(
            selectinload(Activity.assigned_groups),
            selectinload(Activity.lessons)
        )
        .order_by(Activity.created_at.desc())
    )
    res = await db.execute(stmt)
    activities = res.scalars().all()
    
    # Query student works to verify which solutions the student has earned or unlocked
    work_stmt = select(StudentWork).where(StudentWork.student_id == student.id)
    work_res = await db.execute(work_stmt)
    student_works = {w.lesson_id: w for w in work_res.scalars().all()}

    accessible: List[ActivityOut] = []
    for act in activities:
        # Check published status
        is_pub = act.is_published if getattr(act, 'is_published', None) is not None else True
        if not is_pub or act.status == "DRAFT":
            continue

        assigned_group_ids = [ag.group_id for ag in act.assigned_groups]
        if not assigned_group_ids or (student.group_id and student.group_id in assigned_group_ids):
            # Filter visible lessons only
            visible_lessons = [
                l for l in sorted(act.lessons, key=lambda x: x.order_index)
                if not getattr(l, 'is_hidden', False)
            ]
            accessible.append(
                ActivityOut(
                    id=act.id,
                    title=act.title,
                    description=act.description,
                    estimated_time=act.estimated_time or "약 30~40분 소요",
                    status=act.status,
                    is_published=is_pub,
                    slide_url=act.slide_url,
                    allow_after_activity=act.allow_after_activity,
                    created_at=act.created_at,
                    started_at=act.started_at,
                    ended_at=act.ended_at,
                    assigned_group_ids=assigned_group_ids,
                    lessons=[
                        LessonOut(
                            id=l.id,
                            activity_id=l.activity_id,
                            order_index=l.order_index,
                            title=l.title,
                            description=l.description,
                            starter_code=l.starter_code,
                            has_solution=bool((l.solution_code and l.solution_code.strip()) or (l.execution_mode == "text" and l.output_example and l.output_example.strip())),
                            solution_code=get_accessible_solution_code(l, student_works.get(l.id)),
                            solution_image=l.solution_image,
                            test_code=None,  # Keep test assertions masked from student clients
                            hints=l.hints,
                            input_example=l.input_example,
                            output_example=l.output_example,
                            optional=l.optional,
                            execution_mode=l.execution_mode or "gui",
                            allow_free_creative=bool(l.allow_free_creative),
                            is_hidden=bool(getattr(l, 'is_hidden', False)),
                            solution_view_mode=getattr(l, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
                            require_prev_pass=bool(getattr(l, 'require_prev_pass', False))
                        ) for l in visible_lessons
                    ]
                )
            )

    # Filter stopped activities if any running/waiting activities exist
    # User requirement: "중지됨 이면 그냥 노출하지 말아줘. 그러나 문제가 활동이 하나밖에 없을 경우 중지되었다고 만 띄워도 될듯?"
    running_or_waiting = [a for a in accessible if a.status in ["RUNNING", "WAITING"]]
    if running_or_waiting:
        return running_or_waiting
    return accessible[:1] if accessible else []

@router.get("/activity/current", response_model=Optional[ActivityOut])
async def get_current_activity_for_student(
    activity_id: Optional[int] = None,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Activity)
        .options(
            selectinload(Activity.assigned_groups),
            selectinload(Activity.lessons)
        )
        .order_by(Activity.created_at.desc())
    )
    res = await db.execute(stmt)
    activities = res.scalars().all()
    
    matched_activity = None
    if activity_id:
        for act in activities:
            is_pub = act.is_published if getattr(act, 'is_published', None) is not None else True
            if (not is_pub or act.status == "DRAFT"):
                continue
            if act.id == activity_id:
                assigned_group_ids = [ag.group_id for ag in act.assigned_groups]
                if not assigned_group_ids or (student.group_id and student.group_id in assigned_group_ids):
                    matched_activity = act
                    break

        # If requested activity is stopped/paused but another active activity is RUNNING/WAITING,
        # fallback to the running activity so student is not locked on a stopped screen!
        if matched_activity and matched_activity.status not in ["RUNNING", "WAITING"]:
            for act in activities:
                is_pub = act.is_published if getattr(act, 'is_published', None) is not None else True
                if (not is_pub or act.status == "DRAFT"):
                    continue
                assigned_group_ids = [ag.group_id for ag in act.assigned_groups]
                if not assigned_group_ids or (student.group_id and student.group_id in assigned_group_ids):
                    if act.status in ["RUNNING", "WAITING"]:
                        matched_activity = act
                        break

    if not matched_activity:
        for act in activities:
            is_pub = act.is_published if getattr(act, 'is_published', None) is not None else True
            if (not is_pub or act.status == "DRAFT"):
                continue
            assigned_group_ids = [ag.group_id for ag in act.assigned_groups]
            if not assigned_group_ids or (student.group_id and student.group_id in assigned_group_ids):
                if act.status in ["RUNNING", "WAITING", "PAUSED"] or (act.status == "ENDED" and act.allow_after_activity):
                    matched_activity = act
                    break
    
    if not matched_activity and activities:
        for act in activities:
            is_pub = act.is_published if getattr(act, 'is_published', None) is not None else True
            if is_pub and act.status != "DRAFT":
                matched_activity = act
                break
        
    if not matched_activity:
        return None

    # Query student works to verify which solutions the student has earned or unlocked
    work_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == matched_activity.id
    )
    work_res = await db.execute(work_stmt)
    student_works = {w.lesson_id: w for w in work_res.scalars().all()}
        
    visible_lessons = [
        l for l in sorted(matched_activity.lessons, key=lambda x: x.order_index)
        if not getattr(l, 'is_hidden', False)
    ]

    return ActivityOut(
        id=matched_activity.id,
        title=matched_activity.title,
        description=matched_activity.description,
        estimated_time=matched_activity.estimated_time or "약 30~40분 소요",
        status=matched_activity.status,
        is_published=matched_activity.is_published if getattr(matched_activity, 'is_published', None) is not None else True,
        slide_url=matched_activity.slide_url,
        allow_after_activity=matched_activity.allow_after_activity,
        block_external_paste=matched_activity.block_external_paste if getattr(matched_activity, 'block_external_paste', None) is not None else True,
        created_at=matched_activity.created_at,
        started_at=matched_activity.started_at,
        ended_at=matched_activity.ended_at,
        assigned_group_ids=[ag.group_id for ag in matched_activity.assigned_groups],
        lessons=[
            LessonOut(
                id=l.id,
                activity_id=l.activity_id,
                order_index=l.order_index,
                title=l.title,
                description=l.description,
                starter_code=l.starter_code,
                has_solution=bool((l.solution_code and l.solution_code.strip()) or (l.execution_mode == "text" and l.output_example and l.output_example.strip())),
                solution_code=get_accessible_solution_code(l, student_works.get(l.id)),
                solution_image=l.solution_image,
                test_code=None,  # Keep test assertions masked from student clients
                hints=l.hints,
                input_example=l.input_example,
                output_example=l.output_example,
                optional=l.optional,
                execution_mode=l.execution_mode or "gui",
                allow_free_creative=bool(l.allow_free_creative),
                is_hidden=bool(getattr(l, 'is_hidden', False)),
                solution_view_mode=getattr(l, 'solution_view_mode', 'AFTER_PASS') or 'AFTER_PASS',
                require_prev_pass=bool(getattr(l, 'require_prev_pass', False))
            ) for l in visible_lessons
        ]
    )

@router.get("/progress/{activity_id}")
async def get_student_progress(
    activity_id: int,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Progress).where(
        Progress.student_id == student.id,
        Progress.activity_id == activity_id
    )
    res = await db.execute(stmt)
    prog = res.scalar_one_or_none()
    
    works_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == activity_id
    )
    works_res = await db.execute(works_stmt)
    works = works_res.scalars().all()
    
    completed_lessons = [w.lesson_id for w in works if w.passed and not w.viewed_solution]
    viewed_solution_lessons = [w.lesson_id for w in works if w.viewed_solution]
    
    return {
        "current_lesson_id": prog.lesson_id if prog else None,
        "completed_lesson_ids": completed_lessons,
        "viewed_solution_lesson_ids": viewed_solution_lessons,
        "works_count": len(works)
    }

import ast

TURTLE_ALIASES = {
    "fd": "forward",
    "bk": "backward",
    "back": "backward",
    "rt": "right",
    "lt": "left",
    "pu": "penup",
    "up": "penup",
    "pd": "pendown",
    "down": "pendown",
    "width": "pensize",
    "ht": "hideturtle",
    "st": "showturtle",
}

def strip_python_comments(source: str) -> str:
    """Safely strip Python comments (#) while strictly preserving '#' inside string literals (e.g. hex colors '#2563eb')."""
    if not source:
        return ""
    try:
        import io, tokenize
        io_obj = io.StringIO(source)
        tokens = tokenize.generate_tokens(io_obj.readline)
        out = []
        for tok in tokens:
            if tok.type == tokenize.COMMENT:
                continue
            out.append(tok)
        return tokenize.untokenize(out)
    except Exception:
        return re.sub(r"""(?<!['"])(#[^"'\n]*)$""", "", source, flags=re.MULTILINE)

def normalize_python_code(code: str) -> str:
    """Strip comments, standardize quotes, normalize turtle aliases, extra whitespaces, and empty lines."""
    if not code:
        return ""
    # Standardize single quotes to double quotes for string literals
    code = re.sub(r"'([^'\\]*(?:\\.[^'\\]*)*)'", r'"\1"', code)
    # Strip actual Python comments while preserving '#' inside strings
    code = strip_python_comments(code)
    lines = code.replace("\r\n", "\n").split("\n")
    cleaned = []
    for line in lines:
        line_clean = line.strip()
        if line_clean:
            # Normalize whitespace around parentheses, commas, and operators
            line_clean = re.sub(r"\s*([(),=+\-*/])\s*", r"\1", line_clean)
            # Replace common turtle aliases
            for alias, standard in TURTLE_ALIASES.items():
                line_clean = re.sub(rf"\b{alias}\b", standard, line_clean)
            cleaned.append(line_clean)
    return "\n".join(cleaned)

def safely_extract_stdout(code: str, timeout_sec: float = 2.0) -> str:
    """Safely extracts expected stdout for teacher solutions. Strictly rejects any unsafe system modules."""
    if not code or not code.strip():
        return ""
    # Strict sandbox block using word boundaries
    forbidden_pattern = r"\b(os|sys|subprocess|shutil|socket|urllib|requests|http|open|eval|exec|compile|__import__|importlib|builtins|pty|ctypes|posix|nt|signal|globals|locals|getattr|setattr|delattr|__subclasses__|__bases__|__mro__)\b"
    code_lower = code.lower()
    if re.search(forbidden_pattern, code_lower):
        return ""
    if "turtle" in code_lower or "tkinter" in code_lower or "pygame" in code_lower:
        return ""
    try:
        res = subprocess.run(
            [sys.executable, "-c", code],
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            input=""
        )
        return res.stdout.strip() if res.returncode == 0 else ""
    except Exception:
        return ""


def evaluate_static_print_output(code: str) -> Optional[str]:
    """
    Pure static AST analyzer (zero code execution, 100% RCE-proof).
    If the student code consists only of literal print(...) statements (no loops, variables, or expressions),
    returns the exact string output those print statements produce so F12 Console output spoofing is caught.
    Returns None if the code contains dynamic logic (loops, variables, arithmetic, functions, input).
    """
    try:
        tree = ast.parse(code)
    except Exception:
        return None

    out_lines: list[str] = []
    for stmt in tree.body:
        if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
            func = stmt.value.func
            if isinstance(func, ast.Name) and func.id == "print" and not stmt.value.keywords:
                parts: list[str] = []
                for arg in stmt.value.args:
                    if isinstance(arg, ast.Constant) and isinstance(arg.value, (str, int, float, bool)):
                        parts.append(str(arg.value))
                    else:
                        return None
                out_lines.append(" ".join(parts))
            else:
                return None
        elif isinstance(stmt, ast.Pass):
            continue
        else:
            return None
    return "\n".join(out_lines)

def normalize_output_lines(text: str) -> list[str]:
    """Normalize output into stripped lines with multiple whitespaces collapsed."""
    if not text:
        return []
    lines = []
    for line in text.replace("\r\n", "\n").splitlines():
        trimmed = re.sub(r"[ \t]+", " ", line.strip())
        if trimmed:
            lines.append(trimmed)
    return lines

def extract_ast_features(code: str):
    """Extract AST features such as loops, function calls, definitions, numbers, and pass statements."""
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        return None, f"문법 오류 ({e.lineno}번째 줄): {e.msg}"
    
    calls = set()
    has_for_loop = False
    has_while_loop = False
    func_defs = set()
    numbers = set()
    strings = set()
    has_pass = False
    
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Attribute):
                calls.add(node.func.attr)
            elif isinstance(node.func, ast.Name):
                calls.add(node.func.id)
        elif isinstance(node, ast.For):
            has_for_loop = True
        elif isinstance(node, ast.While):
            has_while_loop = True
        elif isinstance(node, ast.FunctionDef):
            func_defs.add(node.name)
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, (int, float)):
                numbers.add(node.value)
            elif isinstance(node.value, str):
                strings.add(node.value.strip().lower())
        elif isinstance(node, ast.Pass):
            has_pass = True
            
    # Normalize call aliases
    norm_calls = set()
    for c in calls:
        norm_calls.add(TURTLE_ALIASES.get(c, c))
        
    return {
        "calls": norm_calls,
        "has_for_loop": has_for_loop,
        "has_while_loop": has_while_loop,
        "has_loop": has_for_loop or has_while_loop,
        "func_defs": func_defs,
        "numbers": numbers,
        "strings": strings,
        "has_pass": has_pass
    }, None

@router.post("/grade", response_model=GradeCheckResponse)
async def grade_student_solution(
    payload: GradeCheckRequest,
    student: Student = Depends(get_current_student),
    db: AsyncSession = Depends(get_db)
):
    # 0. Rate Limiting Protection (Blocks F12 Console grading spam)
    from ..rate_limiter import check_student_grade_rate_limit
    check_student_grade_rate_limit(student.id)

    # 0.1 Verify activity status
    act_stmt = select(Activity).where(Activity.id == payload.activity_id)
    act_res = await db.execute(act_stmt)
    activity = act_res.scalar_one_or_none()
    if not activity:
        raise HTTPException(status_code=404, detail="해당 활동을 찾을 수 없습니다.")
    if activity.status == "PAUSED":
        raise HTTPException(status_code=403, detail="현재 활동이 일시 정지된 상태입니다.")
    elif activity.status == "ENDED" and not activity.allow_after_activity:
        raise HTTPException(status_code=403, detail="활동이 마감되어 채점할 수 없습니다.")
    elif activity.status == "WAITING":
        raise HTTPException(status_code=403, detail="아직 활동이 시작되지 않았습니다.")

    # Fetch target lesson
    stmt = select(Lesson).where(
        Lesson.id == payload.lesson_id,
        Lesson.activity_id == payload.activity_id
    )
    res = await db.execute(stmt)
    lesson = res.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="해당 실습 단계를 찾을 수 없습니다.")
    if getattr(lesson, "is_hidden", False):
        raise HTTPException(status_code=403, detail="비공개된 실습 단계입니다.")

    student_code = payload.student_code or ""
    if len(student_code.encode("utf-8")) > settings.MAX_CODE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"채점 코드 크기가 제한({settings.MAX_CODE_SIZE // 1024}KB)을 초과했습니다."
        )

    solution_code = lesson.solution_code or ""
    starter_code = lesson.starter_code or ""

    if not student_code.strip():
        return GradeCheckResponse(
            passed=False,
            score=0,
            message="작성된 코드가 없습니다. 코드를 작성하고 실행한 후 채점해보세요."
        )

    # 0. Check if student already viewed the solution for this lesson
    w_check_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == payload.activity_id,
        StudentWork.lesson_id == payload.lesson_id
    )
    w_check_res = await db.execute(w_check_stmt)
    existing_work = w_check_res.scalar_one_or_none()
    has_viewed_solution = bool(existing_work and existing_work.viewed_solution)

    # 1. Syntax Check
    student_ast, syntax_err = extract_ast_features(student_code)
    if syntax_err:
        return GradeCheckResponse(
            passed=False,
            score=0,
            message=f"코드에 문법 오류가 있습니다.\n{syntax_err}\n오류를 수정한 후 다시 실행/채점해보세요.",
            details="Syntax Error"
        )

    norm_student = normalize_python_code(student_code)
    norm_solution = normalize_python_code(solution_code)
    norm_starter = normalize_python_code(starter_code)

    # 1.5 Starter Code Unchanged Check
    if norm_starter and norm_student == norm_starter:
        return GradeCheckResponse(
            passed=False,
            score=0,
            message="아직 시작 코드에서 문제를 풀지 않았습니다. 미션과 힌트를 참고하여 코드를 완성해보세요.",
            details="시작 코드 미수정 (0점)"
        )

    if student_ast.get("has_pass") and len(norm_student.splitlines()) <= len(norm_starter.splitlines()):
        return GradeCheckResponse(
            passed=False,
            score=10,
            message="시작 코드의 pass 부분을 지우고 실제 코드를 작성해주세요.",
            details="미완성 코드 (10점)"
        )

    # 2. Distinguish Turtle graphic (GUI) mode vs Terminal text (CLI) mode
    is_cli_mode = (lesson.execution_mode == "text")
    is_turtle_mode = not is_cli_mode

    # In CLI mode, if solution_code contains leftover turtle template code, ignore it
    if is_cli_mode and "turtle" in (solution_code or "").lower():
        solution_code = ""
        norm_solution = ""

    expected_out = (lesson.output_example or "").strip()
    if not expected_out and is_cli_mode and solution_code and "print" in solution_code:
        expected_out = safely_extract_stdout(solution_code)

    # Student output must originate strictly from the client-side sandbox execution
    student_out = (payload.student_output or "").strip()

    passed = False
    score = 0
    message = ""
    details = ""

    if is_cli_mode:
        # CLI Text output matching (with pure static AST anti-Console output spoofing validation)
        output_matched = False
        has_output_call = bool(student_ast["calls"].intersection({"print", "write"}))
        if expected_out and student_out and has_output_call:
            # Pure static AST check: if student code only contains literal print(...) calls,
            # use the static AST literal output so F12 Console spoofing of student_output is caught without server RCE risk.
            static_literal_out = evaluate_static_print_output(student_code)
            effective_out = static_literal_out if static_literal_out is not None else student_out

            exp_lines = normalize_output_lines(expected_out)
            stu_lines = normalize_output_lines(effective_out)
            if exp_lines and stu_lines:
                if exp_lines == stu_lines:
                    output_matched = True
                elif [l.lower() for l in exp_lines] == [l.lower() for l in stu_lines]:
                    output_matched = True
                elif "".join(exp_lines) == "".join(stu_lines):
                    output_matched = True
                elif [l.strip() for l in exp_lines] == [l.strip() for l in stu_lines]:
                    output_matched = True
                elif expected_out.strip() == effective_out.strip():
                    output_matched = True

        if norm_solution and norm_student == norm_solution:
            passed = True
            score = 100
            message = "🎉 완벽합니다 (100점 만점)! 모범 정답 코드와 100% 일치합니다!"
            details = "모범 답안 완전 일치 (100점 만점)"
        elif output_matched:
            passed = True
            score = 100
            message = "🎉 완벽합니다 (100점 만점)! 문제에서 요구한 콘솔 출력 결과를 성공적으로 달성했습니다!"
            details = "출력 결과 일치 (100점 만점 통과)"
        elif expected_out:
            if not student_out:
                passed = False
                score = 20
                message = f"콘솔 출력 결과가 없습니다. [▶ 실행] 버튼을 눌러 정답과 동일한 출력이 나오도록 완성해보세요.\n\n[정답 예상 출력]:\n{expected_out[:120]}"
                details = "콘솔 출력 없음 (20점)"
            else:
                exp_lines = normalize_output_lines(expected_out)
                stu_lines = normalize_output_lines(student_out)
                matched_lines = sum(1 for s in stu_lines if s in exp_lines)
                line_ratio = matched_lines / max(1, len(exp_lines))
                score = max(30, min(80, int(30 + line_ratio * 50)))
                passed = False
                message = f"출력 결과가 정답과 다릅니다. (일치율: {int(line_ratio * 100)}%)\n\n[내 코드 출력]:\n{student_out[:100]}\n\n[정답 예상 출력]:\n{expected_out[:100]}\n\n공백, 줄바꿈, 대소문자를 확인하고 다시 도전해보세요!"
                details = f"콘솔 출력 불일치 ({score}점)"
        elif lesson.allow_free_creative or not solution_code.strip():
            if len(student_code.strip().splitlines()) >= 1 and not syntax_err:
                passed = True
                score = 100
                message = "🎉 자유 실습 과제 완료! 콘솔 프로그램을 성공적으로 작성 및 실행했습니다!"
                details = "자유 콘솔 실습 인정 (100점 통과)"
            else:
                passed = False
                score = 40
                message = "자유 실습 모드입니다. 파이썬 명령어를 작성하고 실행하여 나만의 프로그램을 만들어보세요!"
                details = "콘솔 코드 내용 보완 필요"
        else:
            sol_tokens = set(re.findall(r"\b[a-zA-Z_]\w*\b", norm_solution))
            student_tokens = set(re.findall(r"\b[a-zA-Z_]\w*\b", norm_student))
            common_tokens = sol_tokens.intersection(student_tokens)
            token_ratio = len(common_tokens) / len(sol_tokens) if sol_tokens else 1.0
            if token_ratio >= 0.8:
                passed = True
                score = 100
                message = "🎉 정답 인정! 모범 답안의 주요 로직을 올바르게 충족했습니다!"
                details = f"로직 일치도: {int(token_ratio * 100)}%"
            else:
                passed = False
                score = max(20, int(token_ratio * 70))
                message = "아직 모범 답안과 차이가 있습니다. 힌트와 미션을 참고하여 코드를 수정해보세요."
                details = f"로직 일치도: {int(token_ratio * 100)}% ({score}점)"
    else:
        # Turtle Graphic Mode (or Free Creative)
        is_free_creative_mode = bool(lesson.allow_free_creative) or bool(payload.is_free_creative) or not solution_code.strip()
        if norm_solution and norm_student == norm_solution:
            passed = True
            score = 100
            message = "🎉 완벽합니다 (100점 만점)! 모범 정답 코드와 100% 일치합니다!"
            details = "모범 답안 완전 일치 (100점 만점)"
        elif is_free_creative_mode:
            turtle_calls = student_ast["calls"].intersection({"forward", "backward", "right", "left", "penup", "pendown", "color", "fillcolor", "pencolor", "pensize", "circle", "begin_fill", "end_fill", "goto", "speed", "bgcolor"})
            if len(turtle_calls) >= 1 or student_ast.get("has_loop") or len(student_ast["calls"]) >= 1 or len(student_code.strip().splitlines()) >= 2:
                passed = True
                score = 100
                message = "🎉 자유 창작 과제 완료! 나만의 독창적인 코드를 성공적으로 완성했습니다!"
                details = "자유 창작 인정 (100점 통과)"
            else:
                passed = False
                score = 40
                message = "자유 창작 모드입니다. 명령어를 작성하고 실행하여 나만의 작품을 만들어보세요!"
                details = "창작 코드 내용 보완 필요"
        else:
            solution_ast, _ = extract_ast_features(solution_code)

            # Key turtle calls
            turtle_interest_calls = {"forward", "backward", "right", "left", "penup", "pendown", "color", "fillcolor", "pencolor", "pensize", "circle", "begin_fill", "end_fill", "goto", "speed", "bgcolor"}
            sol_calls = solution_ast["calls"].intersection(turtle_interest_calls) if solution_ast else set()
            student_calls = student_ast["calls"].intersection(turtle_interest_calls) if student_ast else set()

            matched_calls = sol_calls.intersection(student_calls)
            calls_matched_ratio = len(matched_calls) / len(sol_calls) if sol_calls else 1.0

            # Loop requirement
            sol_has_loop = solution_ast.get("has_loop", False) if solution_ast else False
            student_has_loop = student_ast.get("has_loop", False) if student_ast else False
            loop_ok = (not sol_has_loop) or student_has_loop

            # Number literals match (angles, loop ranges, sizes)
            sol_numbers = solution_ast.get("numbers", set()) if solution_ast else set()
            student_numbers = student_ast.get("numbers", set()) if student_ast else set()
            matched_numbers = sol_numbers.intersection(student_numbers)
            num_ratio = len(matched_numbers) / len(sol_numbers) if sol_numbers else 1.0

            # Token overlap
            sol_tokens = set(re.findall(r"\b[a-zA-Z_]\w*\b", norm_solution))
            student_tokens = set(re.findall(r"\b[a-zA-Z_]\w*\b", norm_student))
            common_tokens = sol_tokens.intersection(student_tokens)
            token_ratio = len(common_tokens) / len(sol_tokens) if sol_tokens else 1.0

            # Flexible passing criteria: allows alternative creative coding styles ("답안과 달라도 인정")
            is_passed = loop_ok and (
                (calls_matched_ratio >= 0.75 and (num_ratio >= 0.50 or not sol_numbers) and token_ratio >= 0.40)
                or (calls_matched_ratio >= 0.85 and (num_ratio >= 0.40 or not sol_numbers))
                or (calls_matched_ratio >= 0.95)
                or (not sol_calls and token_ratio >= 0.60)
            )

            if is_passed:
                passed = True
                if calls_matched_ratio >= 0.90 and (num_ratio >= 0.75 or not sol_numbers):
                    score = 100
                    message = "🎉 완벽합니다 (100점 만점)! 필수 조건과 목표 동작을 완벽하게 완성했습니다!"
                    details = f"명령어 충족: {int(calls_matched_ratio * 100)}% | 수치 충족: {int(num_ratio * 100)}% (만점 인정)"
                else:
                    score = 95
                    message = "🎉 미션 통과 (95점)! 필수 명령어와 조건을 성공적으로 충족했습니다.\n모범 답안 코드를 참고하여 100점 만점에 도전해보세요!"
                    details = f"명령어 충족: {int(calls_matched_ratio * 100)}% | 수치 충족: {int(num_ratio * 100)}% (나만의 풀이 방식으로 95점 부여)"
            else:
                passed = False
                raw_score = 20 + (calls_matched_ratio * 0.40 + num_ratio * 0.35 + token_ratio * 0.25) * 65
                if not loop_ok and sol_has_loop:
                    raw_score *= 0.6
                score = max(15, min(85, int(raw_score)))

                missing_calls = sol_calls - student_calls
                hint_parts = []
                if sol_has_loop and not student_has_loop:
                    hint_parts.append("반복문(for/while)")
                if missing_calls:
                    hint_parts.append(f"명령어 ({', '.join(list(missing_calls)[:3])})")
                if num_ratio < 0.55 and sol_numbers:
                    hint_parts.append("각도/크기/반복 수치")

                hint_text = f" (확인 필요: {', '.join(hint_parts)})" if hint_parts else ""
                message = f"아직 정답과 차이가 있습니다. 문제 목표와 힌트를 참고하여 코드를 완성해보세요.{hint_text}"
                details = f"명령어 충족: {int(calls_matched_ratio * 100)}% | 수치 충족: {int(num_ratio * 100)}% (현재 {score}점)"

    # Enforce 0-point penalty if student already viewed solution prior to passing (unless lesson is ALWAYS public)
    sol_mode = getattr(lesson, "solution_view_mode", "AFTER_PASS") or "AFTER_PASS"
    if has_viewed_solution and sol_mode != "ALWAYS":
        score = 0
        passed = False
        message = f"💡 코드 검증은 완료되었으나, 본 실습 단계는 이전에 모범 답안을 열람하여 0점(정답 열람)으로 기록이 유지됩니다.\n\n[검증 상세]: {details or message}"
        details = "모범 답안 열람 단계 (0점 고정)"

    # Save grading result to StudentWork in DB
    w_stmt = select(StudentWork).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == payload.activity_id,
        StudentWork.lesson_id == payload.lesson_id
    )
    w_res = await db.execute(w_stmt)
    work = w_res.scalar_one_or_none()
    if work:
        work.current_code = student_code
        work.score = score
        work.passed = passed
        if has_viewed_solution and sol_mode != "ALWAYS":
            work.viewed_solution = True
        elif passed:
            work.viewed_solution = False
        if payload.canvas_data_url:
            work.canvas_image = payload.canvas_data_url
        if payload.student_output is not None:
            work.stdout = payload.student_output
        work.graded_at = datetime.now(timezone.utc)
    else:
        work = StudentWork(
            student_id=student.id,
            activity_id=payload.activity_id,
            lesson_id=payload.lesson_id,
            current_code=student_code,
            canvas_image=payload.canvas_data_url,
            stdout=payload.student_output,
            score=score,
            passed=passed,
            viewed_solution=False,
            run_count=1,
            graded_at=datetime.now(timezone.utc)
        )
        db.add(work)
    await db.commit()

    # Broadcast grading result to admins in real-time
    clean_title = lesson.title.split("-")[0].strip() if lesson.title and "-" in lesson.title else (lesson.title or "")
    lesson_display = f"{lesson.order_index}단계: {clean_title}" if lesson.order_index else clean_title
    grade_desc = f"🎉 {score}점 (통과 완료!)" if passed else f"⚠️ {score}점 (보완 필요)"
    name_fmt = f"[{student.student_number} {student.name}]"
    actual_run_count = getattr(work, 'run_count', 1) or 1

    from ..event_logger import log_event_async
    await log_event_async(
        event_type="grade",
        title=f"{name_fmt} 과제 채점",
        detail=f"[{lesson_display}] {actual_run_count}회차 채점: {grade_desc}",
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.name,
        activity_id=payload.activity_id,
        lesson_id=payload.lesson_id
    )

    cumulative_runs_stmt = select(func.coalesce(func.sum(StudentWork.run_count), 0)).where(
        StudentWork.student_id == student.id
    )
    cumulative_runs = (await db.execute(cumulative_runs_stmt)).scalar() or actual_run_count

    total_runs_stmt = select(func.coalesce(func.sum(StudentWork.run_count), 0)).where(
        StudentWork.student_id == student.id,
        StudentWork.activity_id == payload.activity_id
    )
    total_runs = (await db.execute(total_runs_stmt)).scalar() or actual_run_count

    await ws_manager.broadcast_to_admins({
        "type": "student_graded",
        "student_id": student.id,
        "student_number": student.student_number,
        "student_name": student.name,
        "activity_id": payload.activity_id,
        "lesson_id": payload.lesson_id,
        "lesson_order": lesson.order_index,
        "lesson_title": clean_title,
        "lesson_display": lesson_display,
        "passed": passed,
        "score": score,
        "run_count": cumulative_runs,
        "total_run_count": cumulative_runs,
        "activity_run_count": total_runs,
        "lesson_run_count": actual_run_count,
        "last_run": datetime.now(timezone.utc).isoformat(),
        "timestamp": time.time(),
    })

    return GradeCheckResponse(
        passed=passed,
        score=score,
        message=message,
        details=details
    )


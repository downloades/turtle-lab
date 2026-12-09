# -*- coding: utf-8 -*-
import asyncio
import base64
from datetime import datetime, timezone
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select

from backend.app.main import app
from backend.app.config import settings
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.models import Student, Activity, Lesson, StudentWork, CodeRevision, Admin, EventLog
from backend.app.seed import seed_database
from backend.app.auth import hash_password
from backend.app.rate_limiter import reset_rate_limiter_state

async def ensure_db_ready():
    reset_rate_limiter_state()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_database()

# TEST 1: Production Swagger / OpenAPI Disabled
@pytest.mark.asyncio
async def test_01_production_openapi_disabled():
    await ensure_db_ready()
    # In production mode (default)
    settings.APP_ENV = "production"
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res_docs = await client.get("/docs")
        assert res_docs.status_code == 404
        
        res_redoc = await client.get("/redoc")
        assert res_redoc.status_code == 404
        
        res_openapi = await client.get("/openapi.json")
        assert res_openapi.status_code == 404

# TEST 2: Unauthenticated Access to Admin API -> 401
@pytest.mark.asyncio
async def test_02_unauthenticated_admin_api():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/admin/dashboard")
        assert res.status_code == 401
        
        res2 = await client.get("/api/admin/students")
        assert res2.status_code == 401
        
        res3 = await client.post("/api/admin/broadcast-notice", json={"message": "test", "level": "info"})
        assert res3.status_code == 401

# TEST 3: Authenticated Student accessing Admin API -> 403 Forbidden
@pytest.mark.asyncio
async def test_03_student_accessing_admin_api_forbidden():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Login as student
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        assert login_res.status_code == 200
        token = login_res.json()["session_token"]
        headers = {"X-Session-Token": token}
        
        # Student attempting GET /api/admin/dashboard
        res = await client.get("/api/admin/dashboard", headers=headers)
        assert res.status_code == 403
        
        # Student attempting POST /api/admin/broadcast-notice
        res2 = await client.post("/api/admin/broadcast-notice", json={"message": "hacked", "level": "urgent"}, headers=headers)
        assert res2.status_code == 403

# TEST 4: Valid Admin accessing Admin API -> 200 OK
@pytest.mark.asyncio
async def test_04_valid_admin_access():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Login as admin
        admin_login = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert admin_login.status_code == 200
        jwt_token = admin_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {jwt_token}"}
        
        res = await client.get("/api/admin/dashboard", headers=headers)
        assert res.status_code == 200
        
        res2 = await client.get("/api/admin/system-status", headers=headers)
        assert res2.status_code == 200

# TEST 5: IDOR Protection (Student A accessing Student B data)
@pytest.mark.asyncio
async def test_05_idor_protection():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Create student A and student B
        async with AsyncSessionLocal() as session:
            for s_num, s_name in [("28801", "StudentAlpha"), ("28802", "StudentBeta")]:
                res = await session.execute(select(Student).where(Student.student_number == s_num))
                stu = res.scalar_one_or_none()
                if not stu:
                    session.add(Student(student_number=s_num, name=s_name, active=True, created_at=datetime.now(timezone.utc)))
                else:
                    stu.name = s_name
                    stu.active = True
            await session.commit()
            
        login_a = await client.post("/api/auth/student/login", json={"student_number": "28801", "name": "StudentAlpha"})
        assert login_a.status_code == 200
        token_a = login_a.json()["session_token"]

        login_b = await client.post("/api/auth/student/login", json={"student_number": "28802", "name": "StudentBeta"})
        assert login_b.status_code == 200
        token_b = login_b.json()["session_token"]
        
        # Student B saves secret code
        act_res = await client.get("/api/student/activity/current", headers={"X-Session-Token": token_b})
        act_id = act_res.json()["id"]
        lesson_id = act_res.json()["lessons"][0]["id"]
        
        secret_code = "# SECRET OF STUDENT B\nsecret = 99999\n"
        await client.post(
            "/api/work/save",
            json={"activity_id": act_id, "lesson_id": lesson_id, "code": secret_code, "is_run": True},
            headers={"X-Session-Token": token_b}
        )
        
        # Student A queries work -> receives own work (starter code), NEVER student B's secret code
        work_a = await client.get(f"/api/work/{act_id}/{lesson_id}", headers={"X-Session-Token": token_a})
        assert work_a.status_code == 200
        assert "SECRET OF STUDENT B" not in work_a.json()["current_code"]

# TEST 6: Path Traversal defense on preview files
@pytest.mark.asyncio
async def test_06_path_traversal_defense():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        headers = {"X-Session-Token": login_res.json()["session_token"]}
        
        act_res = await client.get("/api/student/activity/current", headers=headers)
        act_id = act_res.json()["id"]
        
        # Submission with valid PNG base64
        valid_png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
        b64_png = "data:image/png;base64," + base64.b64encode(valid_png_bytes).decode()
        
        sub_res = await client.post(
            "/api/gallery/submit",
            json={
                "activity_id": act_id,
                "title": "안전한 작품",
                "code": "print('hello')",
                "preview_image_base64": b64_png
            },
            headers=headers
        )
        assert sub_res.status_code == 200
        preview_url = sub_res.json()["preview_url"]
        assert preview_url.startswith("/uploads/previews/")
        assert ".." not in preview_url

# TEST 7: Stored XSS prevention
@pytest.mark.asyncio
async def test_07_xss_stored_plain_text():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        headers = {"X-Session-Token": login_res.json()["session_token"]}
        
        act_res = await client.get("/api/student/activity/current", headers=headers)
        act_id = act_res.json()["id"]
        
        xss_title = '<script>alert("xss")</script>'
        xss_code = 'print("<script>alert(1)</script>")'
        
        sub_res = await client.post(
            "/api/gallery/submit",
            json={
                "activity_id": act_id,
                "title": xss_title,
                "description": "<img src=x onerror=alert(1)>",
                "code": xss_code
            },
            headers=headers
        )
        assert sub_res.status_code == 200
        data = sub_res.json()
        assert data["title"] == xss_title
        assert data["code"] == xss_code

# TEST 8: Code Size limit (>64 KiB rejected with 413 or 422)
@pytest.mark.asyncio
async def test_08_code_size_limit():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        headers = {"X-Session-Token": login_res.json()["session_token"]}
        
        act_res = await client.get("/api/student/activity/current", headers=headers)
        act_id = act_res.json()["id"]
        lesson_id = act_res.json()["lessons"][0]["id"]
        
        giant_code = "a" * (70 * 1024)  # 70 KiB
        res = await client.post(
            "/api/work/save",
            json={"activity_id": act_id, "lesson_id": lesson_id, "code": giant_code},
            headers=headers
        )
        assert res.status_code in [413, 422]

# TEST 9 & 10: Preview size and invalid file signatures (.exe, .html, .svg)
@pytest.mark.asyncio
async def test_09_10_preview_file_validation():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Use student 28801 who has not submitted a preview yet
        async with AsyncSessionLocal() as session:
            s_res = await session.execute(select(Student).where(Student.student_number == "28801"))
            if not s_res.scalar_one_or_none():
                session.add(Student(student_number="28801", name="StudentAlpha", active=True, created_at=datetime.now(timezone.utc)))
                await session.commit()
        login_res = await client.post("/api/auth/student/login", json={"student_number": "28801", "name": "StudentAlpha"})
        headers = {"X-Session-Token": login_res.json()["session_token"]}
        
        act_res = await client.get("/api/student/activity/current", headers=headers)
        act_id = act_res.json()["id"]
        
        # 1. Fake SVG payload pretending to be an image
        fake_svg = "<svg onload=alert(1)>".encode()
        b64_svg = "data:image/svg+xml;base64," + base64.b64encode(fake_svg).decode()
        
        sub_res = await client.post(
            "/api/gallery/submit",
            json={"activity_id": act_id, "title": "SVG Test", "code": "pass", "preview_image_base64": b64_svg},
            headers=headers
        )
        assert sub_res.status_code == 200
        # Invalid image signature should be rejected and preview_url should be None
        assert sub_res.json()["preview_url"] is None

# TEST 11: Admin Login rate limit (3 attempts -> 3 min lockout)
@pytest.mark.asyncio
async def test_11_admin_login_rate_limit():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # First 2 attempts return 401
        for i in range(2):
            res = await client.post(
                "/api/auth/admin/login",
                json={"username": "admin", "password": f"wrong_{i}"},
                headers={"X-Forwarded-For": "10.0.0.1"}
            )
            assert res.status_code == 401
            
        # 3rd attempt triggers lockout (429)
        res_3 = await client.post(
            "/api/auth/admin/login",
            json={"username": "admin", "password": "wrong_3"},
            headers={"X-Forwarded-For": "10.0.0.1"}
        )
        assert res_3.status_code == 429

# TEST 12: 35 concurrent students on same NAT IP can all log in successfully
@pytest.mark.asyncio
async def test_12_35_students_same_nat_ip():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Seed 35 distinct students
        async with AsyncSessionLocal() as session:
            for i in range(1, 36):
                s_num = f"27{i:03d}"
                s_name = f"StudentClassroom{chr(65 + (i % 26))}{chr(65 + (i // 26))}"
                res = await session.execute(select(Student).where(Student.student_number == s_num))
                stu = res.scalar_one_or_none()
                if not stu:
                    session.add(Student(student_number=s_num, name=s_name, active=True, created_at=datetime.now(timezone.utc)))
                else:
                    stu.name = s_name
                    stu.active = True
            await session.commit()

        # Concurrently log in 35 students from the same school IP
        school_ip = "211.234.120.5"
        async def login_one(idx):
            s_num = f"27{idx:03d}"
            s_name = f"StudentClassroom{chr(65 + (idx % 26))}{chr(65 + (idx // 26))}"
            r = await client.post(
                "/api/auth/student/login",
                json={"student_number": s_num, "name": s_name},
                headers={"X-Forwarded-For": school_ip}
            )
            return r.status_code

        results = await asyncio.gather(*[login_one(i) for i in range(1, 36)])
        # All 35 must succeed with 200 OK
        assert all(code == 200 for code in results)

# TEST 13: Brute force attack on single student number rate limited
@pytest.mark.asyncio
async def test_13_student_brute_force_rate_limited():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        attacker_ip = "192.168.1.50"
        target_num = "20000"
        
        status_codes = []
        for i in range(12):
            res = await client.post(
                "/api/auth/student/login",
                json={"student_number": target_num, "name": "WrongStudentName"},
                headers={"X-Forwarded-For": attacker_ip}
            )
            status_codes.append(res.status_code)
            
        # First attempts are 401, subsequent attempts become 429
        assert 429 in status_codes

# TEST 14: Save spam rate limited
@pytest.mark.asyncio
async def test_14_save_spam_rate_limited():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        headers = {"X-Session-Token": login_res.json()["session_token"]}
        
        act_res = await client.get("/api/student/activity/current", headers=headers)
        act_id = act_res.json()["id"]
        lesson_id = act_res.json()["lessons"][0]["id"]
        
        # Fire 2 saves instantly without delay (< 0.2s)
        res1 = await client.post(
            "/api/work/save",
            json={"activity_id": act_id, "lesson_id": lesson_id, "code": "pass"},
            headers=headers
        )
        res2 = await client.post(
            "/api/work/save",
            json={"activity_id": act_id, "lesson_id": lesson_id, "code": "pass"},
            headers=headers
        )
        assert res1.status_code == 200
        assert res2.status_code == 429

# TEST 15 & 16: Security Alert Event on 5+ Consecutive Failed Logins
@pytest.mark.asyncio
async def test_15_security_alert_logged_on_repeated_failure():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        test_ip = "10.99.88.77"
        target_num = "25555"
        
        # Create student 25555
        async with AsyncSessionLocal() as session:
            res = await session.execute(select(Student).where(Student.student_number == target_num))
            if not res.scalar_one_or_none():
                session.add(Student(student_number=target_num, name="ValidTargetStudent", active=True, created_at=datetime.now(timezone.utc)))
                await session.commit()
                
        # Fail 5 times
        for i in range(5):
            await client.post(
                "/api/auth/student/login",
                json={"student_number": target_num, "name": "WrongStudentName"},
                headers={"X-Forwarded-For": test_ip}
            )
            
        # Check that a security alert event log was created in DB
        async with AsyncSessionLocal() as session:
            stmt = select(EventLog).where(
                EventLog.event_type == "security_alert",
                EventLog.student_number == target_num
            )
            res = await session.execute(stmt)
            logs = res.scalars().all()
            assert len(logs) >= 1
            assert test_ip in logs[0].detail

# TEST 17: Student 5-failure lockout (1 minute) per device/IP
@pytest.mark.asyncio
async def test_17_student_5_fail_device_lockout():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        dev_id = "test-device-student-uuid-12345"
        ip = "192.168.10.101"
        
        # 4 consecutive failures return 401
        for i in range(4):
            r = await client.post(
                "/api/auth/student/login",
                json={"student_number": "20000", "name": f"WrongNameAlpha{chr(65+i)}"},
                headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
            )
            assert r.status_code == 401
            
        # 5th attempt (failure) triggers 429 lockout
        r5 = await client.post(
            "/api/auth/student/login",
            json={"student_number": "20000", "name": "WrongNameAlphaE"},
            headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
        )
        assert r5.status_code == 429

        # 6th attempt (even with correct credentials) is locked (429)
        r6 = await client.post(
            "/api/auth/student/login",
            json={"student_number": "20000", "name": "김치동"},
            headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
        )
        assert r6.status_code == 429
        assert "Retry-After" in r6.headers
        assert int(r6.headers["Retry-After"]) <= 60

# TEST 18: Admin 3-failure lockout (3 minutes) per device/IP
@pytest.mark.asyncio
async def test_18_admin_3_fail_device_lockout():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        dev_id = "test-device-admin-uuid-99999"
        ip = "192.168.20.202"
        
        # 2 consecutive failures return 401
        for i in range(2):
            r = await client.post(
                "/api/auth/admin/login",
                json={"username": "admin", "password": "wrong_password"},
                headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
            )
            assert r.status_code == 401
            
        # 3rd attempt (failure) triggers 429 lockout
        r3 = await client.post(
            "/api/auth/admin/login",
            json={"username": "admin", "password": "wrong_password"},
            headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
        )
        assert r3.status_code == 429

        # 4th attempt (even with correct credentials) is locked (429)
        r4 = await client.post(
            "/api/auth/admin/login",
            json={"username": "admin", "password": "admin1234!@"},
            headers={"X-Forwarded-For": ip, "X-Device-Id": dev_id}
        )
        assert r4.status_code == 429
        assert "Retry-After" in r4.headers
        assert int(r4.headers["Retry-After"]) <= 180


# TEST 19: F12 Console Output Spoofing Blocked in CLI Grading
@pytest.mark.asyncio
async def test_19_console_output_spoofing_blocked():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Admin creates CLI lesson expecting "SECRET_ANSWER_42"
        admin_res = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@", "force": True})
        admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
        act_res = await client.post("/api/admin/activities", json={
            "title": "콘솔 조작 방어 활동",
            "status": "RUNNING",
            "is_published": True,
            "lessons": [{
                "order_index": 1,
                "title": "CLI 출력 검증",
                "execution_mode": "text",
                "starter_code": "# 코드 작성",
                "solution_code": "print('SECRET_ANSWER_42')",
                "output_example": "SECRET_ANSWER_42"
            }]
        }, headers=admin_headers)
        assert act_res.status_code == 200
        act_id = act_res.json()["id"]
        lesson_id = act_res.json()["lessons"][0]["id"]

        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        s_headers = {"X-Session-Token": login_res.json()["session_token"]}

        # Case A: Student writes no print statement ("x = 1") but spoofs student_output in F12 Console
        r_no_print = await client.post("/api/student/grade", json={
            "activity_id": act_id,
            "lesson_id": lesson_id,
            "student_code": "x = 1\ny = 2",
            "student_output": "SECRET_ANSWER_42"
        }, headers=s_headers)
        assert r_no_print.status_code == 200
        assert r_no_print.json()["passed"] is False

        import asyncio
        await asyncio.sleep(0.35)

        # Case B: Student writes print('wrong') but spoofs student_output="SECRET_ANSWER_42" in F12 Console
        r_fake_out = await client.post("/api/student/grade", json={
            "activity_id": act_id,
            "lesson_id": lesson_id,
            "student_code": "print('wrong_output')",
            "student_output": "SECRET_ANSWER_42"
        }, headers=s_headers)
        assert r_fake_out.status_code == 200
        assert r_fake_out.json()["passed"] is False

        await client.delete(f"/api/admin/activities/{act_id}", headers=admin_headers)


# TEST 20 & 21: F12 Console Solution Theft (NEVER/Hidden) & 0-Point Penalty Bypass Blocked
@pytest.mark.asyncio
async def test_20_21_console_solution_theft_and_penalty_bypass_blocked():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        admin_res = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@", "force": True})
        admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
        act_res = await client.post("/api/admin/activities", json={
            "title": "정답 탈취 방어 테스트",
            "status": "RUNNING",
            "is_published": True,
            "lessons": [
                {
                    "order_index": 1,
                    "title": "비공개 정답 단계",
                    "execution_mode": "text",
                    "starter_code": "# 1",
                    "solution_code": "print('TOP_SECRET_1')",
                    "output_example": "TOP_SECRET_1",
                    "solution_view_mode": "NEVER",
                    "is_hidden": False
                },
                {
                    "order_index": 2,
                    "title": "숨김 단계",
                    "execution_mode": "text",
                    "starter_code": "# 2",
                    "solution_code": "print('TOP_SECRET_2')",
                    "output_example": "TOP_SECRET_2",
                    "solution_view_mode": "AFTER_PASS",
                    "is_hidden": True
                },
                {
                    "order_index": 3,
                    "title": "감점 정책 단계",
                    "execution_mode": "text",
                    "starter_code": "# 3",
                    "solution_code": "print('PENALTY_SOL')",
                    "output_example": "PENALTY_SOL",
                    "solution_view_mode": "PENALTY",
                    "is_hidden": False
                }
            ]
        }, headers=admin_headers)
        assert act_res.status_code == 200
        act_data = act_res.json()
        act_id = act_data["id"]
        never_lesson_id = act_data["lessons"][0]["id"]
        hidden_lesson_id = act_data["lessons"][1]["id"]
        penalty_lesson_id = act_data["lessons"][2]["id"]

        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        s_headers = {"X-Session-Token": login_res.json()["session_token"]}

        # 1. Calling /api/work/view-solution on NEVER lesson from F12 Console must return 403
        r_never = await client.post("/api/work/view-solution", json={
            "activity_id": act_id,
            "lesson_id": never_lesson_id
        }, headers=s_headers)
        assert r_never.status_code == 403

        import asyncio
        await asyncio.sleep(0.35)

        # 2. Calling /api/work/view-solution on Hidden lesson from F12 Console must return 403
        r_hidden = await client.post("/api/work/view-solution", json={
            "activity_id": act_id,
            "lesson_id": hidden_lesson_id
        }, headers=s_headers)
        assert r_hidden.status_code == 403

        await asyncio.sleep(0.35)

        # 3. Student views solution on PENALTY lesson -> 0 points recorded
        r_pen_view = await client.post("/api/work/view-solution", json={
            "activity_id": act_id,
            "lesson_id": penalty_lesson_id
        }, headers=s_headers)
        assert r_pen_view.status_code == 200
        assert r_pen_view.json()["score"] == 0

        await asyncio.sleep(0.35)

        # 4. Student tries to bypass 0-point penalty by calling /api/student/grade with the solution
        r_pen_grade = await client.post("/api/student/grade", json={
            "activity_id": act_id,
            "lesson_id": penalty_lesson_id,
            "student_code": "print('PENALTY_SOL')",
            "student_output": "PENALTY_SOL"
        }, headers=s_headers)
        assert r_pen_grade.status_code == 200
        assert r_pen_grade.json()["score"] == 0
        assert r_pen_grade.json()["passed"] is False

        await client.delete(f"/api/admin/activities/{act_id}", headers=admin_headers)


# TEST 22 & 23: API Flood / DDoS Loop Defense & 8MB Payload Bomb Blocked
@pytest.mark.asyncio
async def test_22_23_api_flood_ddos_and_payload_bomb_blocked():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Payload Bomb (> 8MB Content-Length) rejected immediately with 413
        bomb_res = await client.post(
            "/api/work/save",
            content=b"x",
            headers={"Content-Length": str(10 * 1024 * 1024), "Content-Type": "application/json"}
        )
        assert bomb_res.status_code == 413

        # 2. Console while(true) fetch() DDoS flood from Student A blocked at 150 reqs/10s,
        #    while Student B on the same classroom IP continues unaffected!
        login_a = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        tok_a = login_a.json()["session_token"]

        async with AsyncSessionLocal() as session:
            res = await session.execute(select(Student).where(Student.student_number == "20001"))
            if not res.scalar_one_or_none():
                session.add(Student(student_number="20001", name="이영희", active=True))
                await session.commit()
        login_b = await client.post("/api/auth/student/login", json={"student_number": "20001", "name": "이영희"})
        tok_b = login_b.json()["session_token"]

        flood_statuses = []
        for _ in range(155):
            r = await client.get("/api/student/activities", headers={"X-Session-Token": tok_a})
            flood_statuses.append(r.status_code)

        # Student A's console loop hits 429 Too Many Requests
        assert 429 in flood_statuses

        # Student B on the same IP is 100% unaffected (200 OK)
        r_b = await client.get("/api/student/activities", headers={"X-Session-Token": tok_b})
        assert r_b.status_code == 200



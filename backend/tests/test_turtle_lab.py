# -*- coding: utf-8 -*-
import asyncio
from datetime import datetime, timezone
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select

from backend.app.main import app
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.models import Student, Activity, Lesson, StudentWork, CodeRevision, Group, Admin
from backend.app.seed import seed_database
from backend.app.auth import hash_password

async def ensure_db_ready():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_database()

@pytest.mark.asyncio
async def test_01_student_login():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Valid login with seeded student
        res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        assert res.status_code == 200
        data = res.json()
        assert data["student"]["student_number"] == "20000"
        assert data["student"]["name"] == "김치동"
        assert data["session_token"] is not None

        # Invalid name login
        res_fail = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "박민수"})
        assert res_fail.status_code == 401

@pytest.mark.asyncio
async def test_02_work_save_and_revisions():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Login with student 20000
        login_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        session_token = login_res.json()["session_token"]
        headers = {"X-Session-Token": session_token}

        # Get current activity
        act_res = await client.get("/api/student/activity/current", headers=headers)
        assert act_res.status_code == 200
        act = act_res.json()
        assert act is not None
        lesson = act["lessons"][0]

        # Save Work RUN #1
        code_1 = "import turtle\nt = turtle.Turtle()\nt.forward(100)\n"
        save_res_1 = await client.post(
            "/api/work/save",
            json={"activity_id": act["id"], "lesson_id": lesson["id"], "code": code_1, "is_run": True},
            headers=headers
        )
        assert save_res_1.status_code == 200
        init_run = save_res_1.json()["run_count"]
        assert init_run >= 1
        assert save_res_1.json()["message"] == "저장되었습니다."

        # Wait for rate limiter
        await asyncio.sleep(1.2)

        # Save Work RUN #2
        code_2 = "import turtle\nt = turtle.Turtle()\nt.forward(200)\n"
        save_res_2 = await client.post(
            "/api/work/save",
            json={"activity_id": act["id"], "lesson_id": lesson["id"], "code": code_2, "is_run": True},
            headers=headers
        )
        assert save_res_2.status_code == 200
        assert save_res_2.json()["run_count"] == init_run + 1

        # Fetch revisions
        rev_res = await client.get(f"/api/work/{act['id']}/{lesson['id']}/revisions", headers=headers)
        assert rev_res.status_code == 200
        revs = rev_res.json()
        assert len(revs) >= 2
        assert revs[0]["run_number"] == init_run + 1
        assert revs[0]["code"] == code_2

@pytest.mark.asyncio
async def test_03_idor_protection():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Create test students with 5-digit student numbers
        async with AsyncSessionLocal() as session:
            for s_num, s_name in [("29901", "김철수"), ("29902", "이영희")]:
                res = await session.execute(select(Student).where(Student.student_number == s_num))
                existing = res.scalar_one_or_none()
                if not existing:
                    session.add(Student(student_number=s_num, name=s_name, active=True, created_at=datetime.now(timezone.utc)))
                else:
                    existing.name = s_name
            await session.commit()

        login_1 = await client.post("/api/auth/student/login", json={"student_number": "29901", "name": "김철수"})
        assert login_1.status_code == 200
        token_1 = login_1.json()["session_token"]

        login_2 = await client.post("/api/auth/student/login", json={"student_number": "29902", "name": "이영희"})
        assert login_2.status_code == 200
        token_2 = login_2.json()["session_token"]

        # Student 2 saves secret work
        await client.post(
            "/api/work/save",
            json={"activity_id": 1, "lesson_id": 1, "code": "# Secret Code 29902"},
            headers={"X-Session-Token": token_2}
        )

        # Student 1 queries work -> only gets 29901's own work
        res = await client.get("/api/work/1/1", headers={"X-Session-Token": token_1})
        assert res.status_code == 200
        if res.json().get("current_code"):
            assert "# Secret Code 29902" not in res.json()["current_code"]

@pytest.mark.asyncio
async def test_04_admin_authorization():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Unauthorized access
        res_unauth = await client.get("/api/admin/dashboard")
        assert res_unauth.status_code == 401

        # Admin login
        admin_login = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["access_token"]

        # Authorized admin dashboard
        res_admin = await client.get("/api/admin/dashboard", headers={"Authorization": f"Bearer {admin_token}"})
        assert res_admin.status_code == 200
        assert "total_students" in res_admin.json()

@pytest.mark.asyncio
async def test_05_concurrent_students_save():
    """Simulates concurrent student saves to verify SQLite WAL mode & no locking errors."""
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Create 10 concurrent students with 5-digit student numbers and valid Korean names
        student_names = ["강동원", "이병헌", "송중기", "공유", "박보검", "현빈", "정우성", "조인성", "유아인", "이정재"]
        async with AsyncSessionLocal() as session:
            for i, s_name in enumerate(student_names, 1):
                s_num = f"288{i:02d}"
                res = await session.execute(select(Student).where(Student.student_number == s_num))
                existing = res.scalar_one_or_none()
                if not existing:
                    session.add(Student(student_number=s_num, name=s_name, active=True, created_at=datetime.now(timezone.utc)))
                else:
                    existing.name = s_name
            await session.commit()

        tokens = []
        for i, s_name in enumerate(student_names, 1):
            s_num = f"288{i:02d}"
            login_res = await client.post("/api/auth/student/login", json={"student_number": s_num, "name": s_name})
            assert login_res.status_code == 200
            token = login_res.json()["session_token"]
            tokens.append((s_num, token))

        # Concurrent save requests
        async def save_for_student(s_info):
            s_num, token = s_info
            code_str = f"import turtle\n# Student {s_num}\nt = turtle.Turtle()\nt.forward(100)\n"
            res = await client.post(
                "/api/work/save",
                json={"activity_id": 1, "lesson_id": 1, "code": code_str},
                headers={"X-Session-Token": token}
            )
            return res.status_code, res.json()

        tasks = [save_for_student(s) for s in tokens]
        results = await asyncio.gather(*tasks)

        for status_code, data in results:
            assert status_code == 200
            assert data["status"] == "ok"
            assert data["message"] == "저장되었습니다."

@pytest.mark.asyncio
async def test_06_activity_duplicate():
    """Verifies that an activity and all its lessons (including solution images) are deep-copied."""
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        admin_login = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {admin_token}"}

        # 1. Get existing activity
        acts_res = await client.get("/api/admin/activities", headers=headers)
        assert acts_res.status_code == 200
        acts = acts_res.json()
        assert len(acts) > 0
        orig_act = acts[0]

        # 1-1. Verify that duplicating a RUNNING activity is blocked
        if orig_act["status"] == "RUNNING":
            blocked_res = await client.post(
                f"/api/admin/activities/{orig_act['id']}/duplicate",
                json={"new_title": "복제 테스트 활동", "copy_groups": False},
                headers=headers
            )
            assert blocked_res.status_code == 400

            # Pause activity to allow duplication
            await client.put(f"/api/admin/activities/{orig_act['id']}", json={"status": "PAUSED"}, headers=headers)

        # 2. Duplicate activity
        dup_res = await client.post(
            f"/api/admin/activities/{orig_act['id']}/duplicate",
            json={"new_title": "복제 테스트 활동", "copy_groups": False},
            headers=headers
        )
        assert dup_res.status_code == 200
        dup_data = dup_res.json()
        assert dup_data["title"] == "복제 테스트 활동"
        assert dup_data["status"] == "WAITING"
        assert len(dup_data["lessons"]) == len(orig_act["lessons"])
        if orig_act["lessons"]:
            assert dup_data["lessons"][0]["title"] == orig_act["lessons"][0]["title"]
            assert dup_data["lessons"][0]["solution_code"] == orig_act["lessons"][0]["solution_code"]
            assert dup_data["lessons"][0]["solution_image"] == orig_act["lessons"][0]["solution_image"]

        # Restore original activity status if it was RUNNING
        if orig_act["status"] == "RUNNING":
            await client.put(f"/api/admin/activities/{orig_act['id']}", json={"status": "RUNNING"}, headers=headers)

        # 3. Clean up duplicated activity
        del_res = await client.delete(f"/api/admin/activities/{dup_data['id']}", headers=headers)
        assert del_res.status_code == 200

@pytest.mark.asyncio
async def test_07_activity_lesson_reorder():
    """Tests lesson reordering and security: RUNNING check + unauthorized student access."""
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Admin login
        admin_login = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert admin_login.status_code == 200
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

        # Student login
        stu_login = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        assert stu_login.status_code == 200
        stu_headers = {"X-Session-Token": stu_login.json()["session_token"]}

        acts_res = await client.get("/api/admin/activities", headers=admin_headers)
        orig_act = acts_res.json()[0]
        act_id = orig_act["id"]
        lessons = orig_act["lessons"]
        assert len(lessons) >= 2

        rev_order = [l["id"] for l in reversed(lessons)]

        # 1. Student attempt -> 403 Forbidden
        stu_reorder = await client.post(
            f"/api/admin/activities/{act_id}/lessons/reorder",
            json={"lesson_ids": rev_order},
            headers=stu_headers
        )
        assert stu_reorder.status_code == 403

        # 2. Set activity to WAITING -> Admin reorders successfully
        await client.put(f"/api/admin/activities/{act_id}", json={"status": "WAITING"}, headers=admin_headers)
        admin_reorder = await client.post(
            f"/api/admin/activities/{act_id}/lessons/reorder",
            json={"lesson_ids": rev_order},
            headers=admin_headers
        )
        assert admin_reorder.status_code == 200
        updated_lessons = admin_reorder.json()
        assert updated_lessons[0]["id"] == rev_order[0]
        assert updated_lessons[0]["order_index"] == 1

        # 3. Set activity to RUNNING -> Attempt reorder -> 400 Bad Request
        await client.put(f"/api/admin/activities/{act_id}", json={"status": "RUNNING"}, headers=admin_headers)
        running_reorder = await client.post(
            f"/api/admin/activities/{act_id}/lessons/reorder",
            json={"lesson_ids": [l["id"] for l in lessons]},
            headers=admin_headers
        )
        assert running_reorder.status_code == 400
        assert "일시 정지" in running_reorder.json()["detail"] or "RUNNING" in running_reorder.json()["detail"]

        # Restore original order & running state
        await client.put(f"/api/admin/activities/{act_id}", json={"status": "WAITING"}, headers=admin_headers)
        await client.post(
            f"/api/admin/activities/{act_id}/lessons/reorder",
            json={"lesson_ids": [l["id"] for l in lessons]},
            headers=admin_headers
        )
        await client.put(f"/api/admin/activities/{act_id}", json={"status": "RUNNING"}, headers=admin_headers)



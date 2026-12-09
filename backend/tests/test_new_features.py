import time
import pytest
from httpx import AsyncClient, ASGITransport
from backend.app.main import app
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.seed import seed_database
from sqlalchemy import select
from backend.app.models import Admin, Activity, Lesson

async def ensure_db_ready():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_database()

@pytest.mark.asyncio
async def test_superadmin_and_teacher_management():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Login as default superadmin (admin / admin1234!@)
        res = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert res.status_code == 200
        admin_data = res.json()
        assert admin_data["role"] == "SUPERADMIN"
        admin_token = admin_data["access_token"]
        headers = {"Authorization": f"Bearer {admin_token}"}

        # 2. Get teachers list
        t_list_res = await client.get("/api/admin/teachers", headers=headers)
        assert t_list_res.status_code == 200
        teachers = t_list_res.json()
        assert isinstance(teachers["teachers"], list)
        assert "teacher_count" in teachers

        # 3. Create a teacher account
        t_username = f"t_lee_{int(time.time() * 1000) % 1000000}"
        create_res = await client.post("/api/admin/teachers", json={"name": "이선생", "username": t_username}, headers=headers)
        assert create_res.status_code == 200, f"Error: {create_res.text}"
        created = create_res.json()
        assert created["teacher"]["username"] == t_username
        assert "initial_password" in created
        temp_pw = created["initial_password"]
        teacher_id = created["teacher"]["id"]

        # 4. Login as newly created teacher
        t_login_res = await client.post("/api/auth/admin/login", json={"username": t_username, "password": temp_pw})
        assert t_login_res.status_code == 200
        t_data = t_login_res.json()
        assert t_data["role"] == "TEACHER"
        t_headers = {"Authorization": f"Bearer {t_data['access_token']}"}

        # 5. Teacher (not SUPERADMIN) cannot access /api/admin/teachers
        forbidden_res = await client.get("/api/admin/teachers", headers=t_headers)
        assert forbidden_res.status_code == 403

        # 6. Superadmin resets teacher password
        reset_res = await client.post(f"/api/admin/teachers/{teacher_id}/reset-password", headers=headers)
        assert reset_res.status_code == 200
        reset_data = reset_res.json()
        assert "temp_password" in reset_data
        new_temp_pw = reset_data["temp_password"]
        assert new_temp_pw != temp_pw

        # Old password fails
        old_login = await client.post("/api/auth/admin/login", json={"username": t_username, "password": temp_pw})
        assert old_login.status_code == 401

        # New temp password succeeds
        new_login = await client.post("/api/auth/admin/login", json={"username": t_username, "password": new_temp_pw})
        assert new_login.status_code == 200

        # Clean up
        del_res = await client.delete(f"/api/admin/teachers/{teacher_id}", headers=headers)
        assert del_res.status_code == 200

@pytest.mark.asyncio
async def test_problem_hiding_and_solution_policy():
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Superadmin login
        res = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        headers = {"Authorization": f"Bearer {res.json()['access_token']}"}

        # Create activity with 1 visible lesson and 1 hidden lesson
        act_res = await client.post("/api/admin/activities", json={
            "title": "비공개 테스트 활동",
            "description": "설명",
            "is_published": True,
            "lessons": [
                {
                    "order_index": 1,
                    "title": "공개 단계",
                    "starter_code": "print('1')",
                    "solution_code": "print('1')",
                    "is_hidden": False,
                    "solution_view_mode": "AFTER_PASS"
                },
                {
                    "order_index": 2,
                    "title": "비밀 숨김 단계",
                    "starter_code": "print('2')",
                    "solution_code": "print('2')",
                    "is_hidden": True,
                    "solution_view_mode": "NEVER"
                }
            ]
        }, headers=headers)
        assert act_res.status_code == 200
        act_id = act_res.json()["id"]

        # Student login
        s_res = await client.post("/api/auth/student/login", json={"student_number": "20000", "name": "김치동"})
        assert s_res.status_code == 200
        s_headers = {"X-Session-Token": s_res.json()["session_token"]}

        # Student fetches activity -> Hidden lesson must NOT be returned!
        s_act_res = await client.get(f"/api/student/activity/current?activity_id={act_id}", headers=s_headers)
        assert s_act_res.status_code == 200
        s_lessons = s_act_res.json()["lessons"]
        assert len(s_lessons) == 1
        assert s_lessons[0]["title"] == "공개 단계"

        # Cleanup
        del_res = await client.delete(f"/api/admin/activities/{act_id}", headers=headers)
        assert del_res.status_code == 200

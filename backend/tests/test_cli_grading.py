import pytest
from httpx import AsyncClient, ASGITransport
from backend.app.main import app
from backend.app.database import AsyncSessionLocal
from backend.app.models import Activity, Lesson, Student
from backend.app.routers.student import normalize_output_lines

@pytest.mark.asyncio
async def test_cli_grading_logic():
    # 1. Test normalize_output_lines
    exp = "  hello   world \r\n 123 "
    norm = normalize_output_lines(exp)
    assert norm == ["hello world", "123"]

    # 2. Test CLI grading endpoint with actual student login
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        async with AsyncSessionLocal() as db:
            from sqlalchemy import select
            res = await db.execute(select(Activity).limit(1))
            act = res.scalar_one_or_none()
            if not act:
                act = Activity(title="CLI Test Act", status="RUNNING")
                db.add(act)
                await db.commit()
                await db.refresh(act)

            # Create CLI lesson with residual template turtle code in solution_code
            lesson = Lesson(
                activity_id=act.id,
                order_index=99,
                title="CLI Test Step",
                execution_mode="text",
                starter_code="# 텍스트 콘솔 입출력 과제\n# print() 문 등을 활용하여 코드를 작성하세요\n",
                solution_code="import turtle\n\nt = turtle.Turtle()\nt.forward(100)\n",
                output_example="hello"
            )
            db.add(lesson)

            # Create CLI creative lesson without solution_code or output_example
            creative_lesson = Lesson(
                activity_id=act.id,
                order_index=100,
                title="CLI Creative Step",
                execution_mode="text",
                starter_code="# 자유 콘솔 실습\n",
                solution_code="",
                output_example="",
                allow_free_creative=True
            )
            db.add(creative_lesson)
            await db.commit()
            await db.refresh(lesson)
            await db.refresh(creative_lesson)

            # Get or create student
            s_res = await db.execute(select(Student).limit(1))
            student = s_res.scalar_one_or_none()
            if not student:
                student = Student(student_number="99999", name="Test Student")
                db.add(student)
                await db.commit()
                await db.refresh(student)

        # Student login
        login_res = await client.post("/api/auth/student/login", json={
            "student_number": student.student_number,
            "name": student.name
        })
        assert login_res.status_code == 200
        session_token = login_res.json()["session_token"]
        headers = {"X-Session-Token": session_token}

        # Verify has_solution is True for CLI lesson with output_example
        curr_act_res = await client.get(f"/api/student/activity/current?activity_id={act.id}", headers=headers)
        assert curr_act_res.status_code == 200
        lessons = curr_act_res.json()["lessons"]
        cli_l = next((l for l in lessons if l["id"] == lesson.id), None)
        assert cli_l is not None
        assert cli_l["has_solution"] is True

        # Call /api/student/grade with matching stdout (should be 100점 despite turtle in solution_code)
        grade_res = await client.post(
            "/api/student/grade",
            headers=headers,
            json={
                "activity_id": act.id,
                "lesson_id": lesson.id,
                "student_code": "# 텍스트 콘솔 과제\nprint('hello')",
                "student_output": "hello\n",
                "is_free_creative": False
            }
        )
        assert grade_res.status_code == 200
        data = grade_res.json()
        assert data["passed"] is True
        assert data["score"] == 100
        assert "완벽합니다" in data["message"]

        import asyncio
        await asyncio.sleep(0.35)

        # Call with mismatched output
        bad_grade_res = await client.post(
            "/api/student/grade",
            headers=headers,
            json={
                "activity_id": act.id,
                "lesson_id": lesson.id,
                "student_code": "print('wrong')",
                "student_output": "wrong\n",
                "is_free_creative": False
            }
        )
        assert bad_grade_res.status_code == 200
        bad_data = bad_grade_res.json()
        assert bad_data["passed"] is False
        assert "다릅니다" in bad_data["message"]

        await asyncio.sleep(0.35)

        # Call creative lesson with valid code
        creative_res = await client.post(
            "/api/student/grade",
            headers=headers,
            json={
                "activity_id": act.id,
                "lesson_id": creative_lesson.id,
                "student_code": "print('my creative project')",
                "student_output": "my creative project\n",
                "is_free_creative": True
            }
        )
        assert creative_res.status_code == 200
        c_data = creative_res.json()
        assert c_data["passed"] is True
        assert c_data["score"] == 100

        # Save CLI work with stdout and verify Admin Live Inspection receives CLI fields
        save_res = await client.post(
            "/api/work/save",
            headers=headers,
            json={
                "activity_id": act.id,
                "lesson_id": lesson.id,
                "code": "print('hello')",
                "stdout": "hello\n",
                "is_run": True
            }
        )
        assert save_res.status_code == 200

        # Login as Admin and inspect student work
        admin_login = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@", "force": True})
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        work_detail_res = await client.get(
            f"/api/admin/students/{student.id}/activity/{act.id}/all-works",
            headers=admin_headers
        )
        assert work_detail_res.status_code == 200
        works_list = work_detail_res.json()["lessons"]
        cli_work_item = next((w for w in works_list if w["lesson_id"] == lesson.id), None)
        assert cli_work_item is not None
        assert cli_work_item["execution_mode"] == "text"
        assert cli_work_item["output_example"] == "hello"
        assert cli_work_item["stdout"] == "hello\n"

        # Verify auto_migrate_db runs cleanly without error
        from backend.app.migrate import auto_migrate_db
        await auto_migrate_db()

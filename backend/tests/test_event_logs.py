import pytest
from sqlalchemy import select
from httpx import AsyncClient, ASGITransport
from backend.app.main import app
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.event_logger import log_event_async
from backend.app.models import Admin, EventLog
from backend.app.auth import create_admin_access_token, hash_password

@pytest.mark.asyncio
async def test_event_logger_and_api():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Seed an admin and an event
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(Admin).where(Admin.username == "testadmin"))
        admin = res.scalar_one_or_none()
        if not admin:
            admin = Admin(
                username="testadmin",
                password_hash=hash_password("password123")
            )
            db.add(admin)
            await db.commit()

        # Log some events
        await log_event_async(
            event_type="connect",
            title="[2101 홍길동] 실습 접속",
            detail="새로운 실습 세션으로 연결되었습니다.",
            student_id=1,
            student_number="2101",
            student_name="홍길동",
            client_ip="127.0.0.1"
        )
        await log_event_async(
            event_type="run",
            title="[2101 홍길동] 코드 실행",
            detail="[1단계] 1회차 코드를 실행했습니다.",
            student_id=1,
            student_number="2101",
            student_name="홍길동",
            client_ip="127.0.0.1"
        )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Test Admin Logs API with auth
        login_res = await client.post("/api/auth/admin/login", json={"username": "testadmin", "password": "password123"})
        assert login_res.status_code == 200
        token = login_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        res = await client.get("/api/admin/logs", headers=headers)
        assert res.status_code == 200
        data = res.json()
        assert "logs" in data
        assert "total" in data
        assert "available_dates" in data
        assert data["total"] >= 2

        # Test filter by event_type
        res_filtered = await client.get("/api/admin/logs?event_type=run", headers=headers)
        assert res_filtered.status_code == 200
        assert all(l["event_type"] == "run" for l in res_filtered.json()["logs"])

        # Test CSV Export
        res_csv = await client.get("/api/admin/logs/export", headers=headers)
        assert res_csv.status_code == 200
        assert "text/csv" in res_csv.headers.get("content-type", "")
        csv_content = res_csv.content.decode("utf-8-sig")
        assert "로그ID" in csv_content or "이벤트유형" in csv_content

        # Test 6-month purge endpoint
        res_purge = await client.post("/api/admin/logs/purge-older-than-6-months", headers=headers)
        assert res_purge.status_code == 200
        purge_data = res_purge.json()
        assert purge_data["status"] == "ok"
        assert "deleted_count" in purge_data
        assert purge_data["retention_days"] == 180

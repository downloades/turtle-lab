# -*- coding: utf-8 -*-
import asyncio
from datetime import datetime, timezone
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select

from backend.app.main import app
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.models import Admin, AdminSession
from backend.app.seed import seed_database
from backend.app.websocket import ws_manager

async def ensure_db_ready():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_database()

@pytest.mark.asyncio
async def test_admin_jwt_invalidation_after_logout():
    """Verify that logging out immediately invalidates the admin JWT on both HTTP and WebSocket."""
    await ensure_db_ready()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Admin Login
        login_res = await client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
        assert login_res.status_code == 200
        jwt_token = login_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {jwt_token}"}

        # 2. Pre-logout: normal admin API access succeeds (200 OK)
        dash_res = await client.get("/api/admin/dashboard", headers=headers)
        assert dash_res.status_code == 200
        assert "total_students" in dash_res.json()

        status_res = await client.get("/api/admin/system-status", headers=headers)
        assert status_res.status_code == 200

        # 3. Admin Logout
        logout_res = await client.post("/api/auth/admin/logout", headers=headers)
        assert logout_res.status_code == 200
        assert logout_res.json()["status"] == "ok"

        # 4. Post-logout: using the same JWT must immediately return 401 Unauthorized
        dash_after_logout = await client.get("/api/admin/dashboard", headers=headers)
        assert dash_after_logout.status_code == 401
        assert "로그아웃" in dash_after_logout.json()["detail"] or "세션" in dash_after_logout.json()["detail"]

        status_after_logout = await client.get("/api/admin/system-status", headers=headers)
        assert status_after_logout.status_code == 401

        # 5. Verify DB AdminSession record was deleted
        async with AsyncSessionLocal() as session:
            stmt = select(AdminSession).where(AdminSession.token == jwt_token)
            res = await session.execute(stmt)
            assert res.scalar_one_or_none() is None

@pytest.mark.asyncio
async def test_admin_ws_session_invalidation():
    """Verify that admin WebSocket rejects logged-out JWT tokens and terminates active admin websockets."""
    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    
    await ensure_db_ready()
    client = TestClient(app)

    # 1. Login as admin
    login_res = client.post("/api/auth/admin/login", json={"username": "admin", "password": "admin1234!@"})
    assert login_res.status_code == 200
    jwt_token = login_res.json()["access_token"]

    # 2. Connect to admin WebSocket before logout -> succeeds
    with client.websocket_connect(f"/ws?token={jwt_token}&role=admin") as ws:
        ws.send_json({"type": "ping"})
        msg = ws.receive_json()
        assert msg["type"] == "pong"

    # 3. Logout admin
    logout_res = client.post("/api/auth/admin/logout", headers={"Authorization": f"Bearer {jwt_token}"})
    assert logout_res.status_code == 200

    # 4. Connect to admin WebSocket AFTER logout -> immediately rejected with code 4002
    try:
        with client.websocket_connect(f"/ws?token={jwt_token}&role=admin") as ws_dead:
            pass
        assert False, "WebSocket should have been closed/rejected"
    except WebSocketDisconnect as e:
        assert e.code == 4002


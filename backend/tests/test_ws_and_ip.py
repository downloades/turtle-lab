# -*- coding: utf-8 -*-
import asyncio
import time
from datetime import datetime, timezone
import pytest
from unittest.mock import MagicMock
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select, delete

from backend.app.main import app
from backend.app.config import settings
from backend.app.database import engine, Base, AsyncSessionLocal
from backend.app.models import Student, StudentSession, Admin
from backend.app.seed import seed_database
from backend.app.auth import get_client_ip
from backend.app.routers.ws import is_allowed_ws_origin
from backend.app.websocket import ws_manager

async def ensure_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_database()

# 1. WebSocket Origin Tests
def test_ws_origin_validation_production():
    original_env = settings.APP_ENV
    try:
        settings.APP_ENV = "production"
        
        # Valid production origins
        assert is_allowed_ws_origin("https://python.cdoeroom.cloud") is True
        assert is_allowed_ws_origin("https://python.cdoeroom.cloud/") is True
        assert is_allowed_ws_origin("https://turtle.cdoeroom.cloud") is True
        assert is_allowed_ws_origin("https://turtle.cdoeroom.cloud/") is True
        
        # Invalid origins in production
        assert is_allowed_ws_origin("http://turtle.cdoeroom.cloud") is False
        assert is_allowed_ws_origin("https://attacker.cdoeroom.cloud") is False
        assert is_allowed_ws_origin("https://cdoeroom.cloud") is False
        assert is_allowed_ws_origin("http://localhost:5173") is False
        assert is_allowed_ws_origin("http://127.0.0.1:8012") is False
        assert is_allowed_ws_origin("null") is False
        assert is_allowed_ws_origin(None) is True
        assert is_allowed_ws_origin("") is True
        assert is_allowed_ws_origin("https://malicious-site.com") is False
    finally:
        settings.APP_ENV = original_env

def test_ws_origin_validation_development():
    original_env = settings.APP_ENV
    try:
        settings.APP_ENV = "development"
        
        # Production origin allowed
        assert is_allowed_ws_origin("https://turtle.cdoeroom.cloud") is True
        
        # Local development origins allowed
        assert is_allowed_ws_origin("http://localhost:5173") is True
        assert is_allowed_ws_origin("http://localhost:8012") is True
        assert is_allowed_ws_origin("http://127.0.0.1:5173") is True
        assert is_allowed_ws_origin("http://127.0.0.1:8012") is True
        assert is_allowed_ws_origin("https://localhost:3000") is True
        assert is_allowed_ws_origin(None) is True
        
        # Malicious origins blocked even in dev
        assert is_allowed_ws_origin("null") is False
        assert is_allowed_ws_origin("https://evil.com") is False
        assert is_allowed_ws_origin("http://hacker.org:8080") is False
    finally:
        settings.APP_ENV = original_env

# 2. IP Determination Unit Tests
def test_get_client_ip_trusted_nginx_no_cloudflare():
    mock_req = MagicMock()
    mock_req.client.host = "127.0.0.1"
    mock_req.headers = {
        "x-real-ip": "211.200.10.5",
        "x-forwarded-for": "1.2.3.4, 211.200.10.5",
        "cf-connecting-ip": "9.9.9.9" # Spoofed header
    }
    # Should use Nginx stamped X-Real-IP and reject spoofed CF-Connecting-IP
    assert get_client_ip(mock_req) == "211.200.10.5"

def test_get_client_ip_trusted_nginx_with_real_cloudflare():
    mock_req = MagicMock()
    mock_req.client.host = "127.0.0.1"
    # X-Real-IP is in Cloudflare CIDR (172.64.0.0/13)
    mock_req.headers = {
        "x-real-ip": "172.64.10.20",
        "cf-connecting-ip": "211.200.10.5",
        "x-forwarded-for": "211.200.10.5"
    }
    assert get_client_ip(mock_req) == "211.200.10.5"

def test_get_client_ip_cloudflare_via_x_forwarded_for_when_cf_ip_missing():
    mock_req = MagicMock()
    mock_req.client.host = "127.0.0.1"
    # X-Real-IP is Cloudflare Edge IP (e.g. 172.69.65.192 in 172.64.0.0/13)
    # Nginx did not forward cf-connecting-ip, but passes X-Forwarded-For
    mock_req.headers = {
        "x-real-ip": "172.69.65.192",
        "x-forwarded-for": "211.234.56.78, 172.69.65.192"
    }
    # Must extract the real user IP: 211.234.56.78
    assert get_client_ip(mock_req) == "211.234.56.78"

def test_get_client_ip_direct_untrusted_connection():
    mock_req = MagicMock()
    # Direct external connection (e.g. 203.0.113.88) attempting header injection
    mock_req.client.host = "203.0.113.88"
    mock_req.headers = {
        "x-real-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2",
        "cf-connecting-ip": "3.3.3.3"
    }
    # Ignores all spoofed headers and uses socket IP directly
    assert get_client_ip(mock_req) == "203.0.113.88"

def test_get_client_ip_no_headers_fallback():
    mock_req = MagicMock()
    mock_req.client.host = "127.0.0.1"
    mock_req.headers = {}
    assert get_client_ip(mock_req) == "127.0.0.1"

# 3. Production Configuration Security Tests
def test_production_secret_key_enforcement():
    from backend.app.config import _get_secret_key
    import os
    
    orig_secret = os.environ.get("SECRET_KEY")
    try:
        # In production with insecure/default secret key -> raises RuntimeError
        os.environ["SECRET_KEY"] = "turtle-lab-secret-key-change-in-production-2026"
        with pytest.raises(RuntimeError) as exc_info:
            _get_secret_key("production")
        assert "SECRET_KEY" in str(exc_info.value)
        
        # In production with empty secret key -> raises RuntimeError
        os.environ["SECRET_KEY"] = ""
        with pytest.raises(RuntimeError):
            _get_secret_key("production")

        # In production with secure custom key -> succeeds
        secure_key = "a" * 64
        os.environ["SECRET_KEY"] = secure_key
        assert _get_secret_key("production") == secure_key

        # In development without key -> falls back to dev key without error
        os.environ.pop("SECRET_KEY", None)
        dev_key = _get_secret_key("development")
        assert len(dev_key) > 0
    finally:
        if orig_secret is not None:
            os.environ["SECRET_KEY"] = orig_secret
        else:
            os.environ.pop("SECRET_KEY", None)

def test_cookie_secure_and_cors_configuration():
    from backend.app.config import _get_cookie_secure, _get_allowed_origins
    import os
    
    orig_cookie = os.environ.get("COOKIE_SECURE")
    orig_cors = os.environ.get("ALLOWED_ORIGINS")
    try:
        os.environ.pop("COOKIE_SECURE", None)
        os.environ.pop("ALLOWED_ORIGINS", None)
        
        # In production
        assert _get_cookie_secure("production") is True
        prod_origins = _get_allowed_origins("production")
        assert "https://python.cdoeroom.cloud" in prod_origins
        assert "https://turtle.cdoeroom.cloud" in prod_origins
        
        # In development
        assert _get_cookie_secure("development") is False
        dev_origins = _get_allowed_origins("development")
        assert "http://localhost:5173" in dev_origins
        assert "https://python.cdoeroom.cloud" in dev_origins
        assert "https://turtle.cdoeroom.cloud" in dev_origins
    finally:
        if orig_cookie is not None:
            os.environ["COOKIE_SECURE"] = orig_cookie
        if orig_cors is not None:
            os.environ["ALLOWED_ORIGINS"] = orig_cors


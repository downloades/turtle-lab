import pytest
from fastapi import HTTPException
from backend.app.rate_limiter import (
    check_admin_login_rate_limit, record_admin_login_failure, clear_admin_login_failures,
    check_student_login_rate_limit, record_student_login_failure, clear_student_login_failures,
    reset_rate_limiter_state
)

@pytest.fixture(autouse=True)
def clean_state():
    reset_rate_limiter_state()
    yield
    reset_rate_limiter_state()

@pytest.mark.asyncio
async def test_admin_lockout_strictly_by_ip():
    ip = "203.0.113.50"
    
    # 2 failures -> should not be locked yet
    await record_admin_login_failure(None, ip, "admin")
    await record_admin_login_failure(None, ip, "admin")
    check_admin_login_rate_limit(None, ip, "admin")  # no exception
    
    # 3rd failure -> locked out
    await record_admin_login_failure(None, ip, "admin")
    with pytest.raises(HTTPException) as exc_info:
        check_admin_login_rate_limit(None, ip, "admin")
    assert exc_info.value.status_code == 429
    assert "3분간 로그인이 제한됩니다" in exc_info.value.detail

@pytest.mark.asyncio
async def test_student_cross_browser_bypass_prevention():
    school_ip = "198.51.100.10"
    
    # Student 10301 fails 5 times on Chrome (dev:chrome_guid)
    class FakeRequest:
        def __init__(self, dev_id):
            self.headers = {"X-Device-Id": dev_id}
            self.cookies = {}
            
    chrome_req = FakeRequest("device-chrome-12345678")
    for _ in range(5):
        await record_student_login_failure(chrome_req, school_ip, "10301", "홍길동")
        
    # Chrome should be locked
    with pytest.raises(HTTPException) as exc_info:
        check_student_login_rate_limit(chrome_req, school_ip, "10301")
    assert exc_info.value.status_code == 429
    
    # Student switches to Edge (different dev_id) trying the SAME student number
    edge_req = FakeRequest("device-edge-87654321")
    with pytest.raises(HTTPException) as exc_info2:
        check_student_login_rate_limit(edge_req, school_ip, "10301")
    assert exc_info2.value.status_code == 429
    assert "해당 학번은 5회 연속 로그인 실패로 인해 1분간 로그인이 제한됩니다" in exc_info2.value.detail
    
    # Innocent student 10302 on the SAME school IP can still log in normally!
    innocent_req = FakeRequest("device-innocent-99999999")
    check_student_login_rate_limit(innocent_req, school_ip, "10302")  # Should NOT raise!

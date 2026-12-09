import os
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-pytest-suite-runs-only-32bytes")

import pytest
try:
    from backend.app.rate_limiter import reset_rate_limiter_state
except ModuleNotFoundError:
    from app.rate_limiter import reset_rate_limiter_state

@pytest.fixture(autouse=True)
def reset_rate_limits():
    reset_rate_limiter_state()
    yield
    reset_rate_limiter_state()

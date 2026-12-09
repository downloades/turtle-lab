import os
from pydantic import BaseModel

KNOWN_INSECURE_SECRET_KEYS = {
    "turtle-lab-secret-key-change-in-production-2026",
    "secret",
    "changeme",
    "default",
    ""
}

def _load_env_file():
    """Load .env file from project root into os.environ if present."""
    env_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
    if os.path.isfile(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, val = line.split("=", 1)
                    key = key.strip()
                    val = val.strip().strip("'\"")
                    if key and key not in os.environ:
                        os.environ[key] = val
        except Exception:
            pass

_load_env_file()

def _get_app_env() -> str:
    return os.getenv("APP_ENV", "production").strip().lower()

def _get_secret_key(app_env: str) -> str:
    secret = os.getenv("SECRET_KEY", "").strip()
    if app_env == "production":
        if not secret or secret in KNOWN_INSECURE_SECRET_KEYS:
            raise RuntimeError(
                "🚨 [보안 오류] 운영 환경(APP_ENV=production)에서는 기본 또는 빈 SECRET_KEY를 사용할 수 없습니다.\n"
                "Ubuntu 서버에서 .env 파일에 고유한 비밀키를 설정해주세요.\n"
                "생성 방법 예시: python3 -c \"import secrets; print('SECRET_KEY=' + secrets.token_hex(32))\" > .env\n"
                "권한 설정: chmod 600 .env"
            )
        return secret
    else:
        # Development / Testing fallback
        return secret if secret else "dev-secret-key-for-local-testing-only-turtle-lab"

def _get_cookie_secure(app_env: str) -> bool:
    if app_env == "production":
        # In production mode, unconditionally enforce Secure cookie
        return True
    env_val = os.getenv("COOKIE_SECURE")
    if env_val is not None:
        return env_val.strip().lower() == "true"
    return False

def _get_allowed_origins(app_env: str) -> list[str]:
    env_val = os.getenv("ALLOWED_ORIGINS")
    if env_val:
        if env_val.startswith("[") and env_val.endswith("]"):
            try:
                import json
                return json.loads(env_val)
            except Exception:
                pass
        return [o.strip() for o in env_val.split(",") if o.strip()]
    
    if app_env == "production":
        return [
            "https://python.cdoeroom.cloud",
            "https://turtle.cdoeroom.cloud",
            "https://docs.google.com",
            "https://slides.google.com",
            "https://drive.google.com"
        ]
    else:
        return [
            "https://python.cdoeroom.cloud",
            "https://turtle.cdoeroom.cloud",
            "https://docs.google.com",
            "https://slides.google.com",
            "https://drive.google.com",
            "http://localhost:5173",
            "http://localhost:8012",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:8012",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]

class Settings(BaseModel):
    APP_NAME: str = "Python Lab"
    VERSION: str = "1.0.0"
    DEBUG: bool = False
    
    # Environment mode: 'production' or 'development'
    APP_ENV: str = _get_app_env()
    
    SECRET_KEY: str = _get_secret_key(_get_app_env())
    ADMIN_JWT_ALGORITHM: str = "HS256"
    ADMIN_TOKEN_EXPIRE_MINUTES: int = 60 * 6  # 6 hours
    
    STUDENT_SESSION_EXPIRE_HOURS: int = 8
    
    # Payload and Upload Size Limits
    MAX_CODE_SIZE: int = int(os.getenv("MAX_CODE_SIZE", 64 * 1024))  # 64 KiB
    MAX_PREVIEW_SIZE: int = int(os.getenv("MAX_PREVIEW_SIZE", 5 * 1024 * 1024))  # 5 MiB
    
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./turtle_lab.db")
    
    # Upload directory for student canvas screenshots / gallery submissions
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", "./uploads")
    
    # Cookie settings
    COOKIE_SECURE: bool = _get_cookie_secure(_get_app_env())
    COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "lax")
    
    # CORS (Restricted to official origin in production)
    ALLOWED_ORIGINS: list[str] = _get_allowed_origins(_get_app_env())

settings = Settings()

import os
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
import jwt

from .config import settings
from .database import engine, Base
from .websocket import ws_manager
from .db_check import verify_and_repair_sqlite_db
from .migrate import auto_migrate_db
from .seed import seed_database
from .routers import auth, student, work, gallery, admin, ws

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 0. Check SQLite DB integrity and auto-repair if corrupted
    try:
        verify_and_repair_sqlite_db()
    except Exception as e:
        logging.warning(f"DB integrity check warning: {e}")

    # Setup upload directories
    os.makedirs(os.path.join(settings.UPLOAD_DIR, "previews"), exist_ok=True)
    
    # Auto-migrate SQLite schema (adds missing columns without data loss)
    try:
        await auto_migrate_db()
    except Exception as e:
        logging.warning(f"Auto-migrate database warning: {e}")

    # Auto-seed database if needed
    try:
        await seed_database()
    except Exception as e:
        logging.warning(f"Seed database warning: {e}")
        
    # Start WebSocket heartbeat monitor
    await ws_manager.start_heartbeat_monitor()
    
    yield
    
    # Shutdown
    await engine.dispose()

is_production = settings.APP_ENV.lower() == "production"

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
    docs_url=None if is_production else "/docs",
    redoc_url=None if is_production else "/redoc",
    openapi_url=None if is_production else "/openapi.json",
)

# Global unhandled exception handler to sanitize error messages in production
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    if isinstance(exc, HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=getattr(exc, "headers", None)
        )
    logging.exception(f"Unhandled server error at {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "서버 처리 중 오류가 발생했습니다."}
    )

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[
        "X-Session-Token",
        "Retry-After",
        "X-Lockout-Remaining",
        "X-Lockout-Until",
        "X-Lockout-Type"
    ]
)

# Standard Security Headers & Anti-DDoS / Payload Bomb Middleware
MAX_HTTP_BODY_BYTES = 8 * 1024 * 1024  # 8 MiB hard ceiling on any HTTP body

@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    # 1. Payload Bomb Protection: reject oversized Content-Length before reading body
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_HTTP_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "요청 데이터 크기가 허용 한도(8MB)를 초과하여 차단되었습니다."}
                )
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "잘못된 Content-Length 헤더입니다."})

    # 2. Per-Session / Per-Device API Flood Defense (Blocks F12 Console while(true) fetch() DDoS)
    path = request.url.path
    if path.startswith(("/api/student", "/api/work", "/api/gallery")):
        from .rate_limiter import check_api_flood_limit
        from .auth import get_client_ip
        sess_tok = (
            request.headers.get("X-Session-Token")
            or request.headers.get("x-session-token")
            or request.cookies.get("turtle_session")
            or request.headers.get("X-Device-Id")
            or request.headers.get("x-device-id")
        )
        client_key = f"tok:{sess_tok[:64]}" if sess_tok else f"ip:{get_client_ip(request)}"
        retry_after = check_api_flood_limit(client_key)
        if retry_after is not None:
            return JSONResponse(
                status_code=429,
                content={"detail": f"비정상적인 대량 API 요청(DDoS/콘솔 루프)이 감지되어 일시 차단되었습니다. ({retry_after}초 후 재시도)"},
                headers={"Retry-After": str(retry_after)}
            )

    response = await call_next(request)
    
    # Standard OWASP Security Headers
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    return response

# Mount API Routers
app.include_router(auth.router)
app.include_router(student.router)
app.include_router(work.router)
app.include_router(gallery.router)
app.include_router(admin.router)
app.include_router(ws.router)

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "app": settings.APP_NAME, "version": settings.VERSION}

# Ensure upload directory exists before mounting
os.makedirs(os.path.join(settings.UPLOAD_DIR, "previews"), exist_ok=True)

# Mount static uploads
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Frontend static serving (production build if exists)
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
assets_dist = os.path.join(frontend_dist, "assets")
if os.path.isdir(frontend_dist):
    if os.path.isdir(assets_dist):
        app.mount("/assets", StaticFiles(directory=assets_dist), name="assets")
    
    @app.get("/{full_path:path}")
    async def serve_spa(request: Request, full_path: str):
        # Don't intercept API or WS or uploads routes or disabled docs in production
        if (
            full_path.startswith("api/") or 
            full_path.startswith("ws") or 
            full_path.startswith("uploads/") or
            full_path in ("docs", "redoc", "openapi.json")
        ):
            raise HTTPException(status_code=404, detail="Not Found")

        # Prevent Path Traversal attacks (CWE-22)
        try:
            safe_path = os.path.abspath(os.path.join(frontend_dist, full_path))
            if os.path.commonpath([frontend_dist, safe_path]) != frontend_dist:
                raise HTTPException(status_code=404, detail="Not Found")
        except Exception:
            raise HTTPException(status_code=404, detail="Not Found")

        if os.path.exists(safe_path) and os.path.isfile(safe_path):
            return FileResponse(safe_path)
        return FileResponse(
            os.path.join(frontend_dist, "index.html"),
            headers={
                "Cache-Control": "no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0"
            }
        )

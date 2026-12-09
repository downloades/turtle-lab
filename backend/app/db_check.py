import os
import shutil
import sqlite3
import datetime
import subprocess
from .config import settings

def get_sqlite_file_path() -> str:
    db_url = settings.DATABASE_URL
    if "sqlite" in db_url:
        # e.g., sqlite+aiosqlite:///./turtle_lab.db
        parts = db_url.split(":///")
        if len(parts) > 1:
            return parts[1]
    return "turtle_lab.db"

def sanitize_sqlite_data():
    db_path = get_sqlite_file_path()
    if not os.path.exists(db_path):
        return
    try:
        conn = sqlite3.connect(db_path, timeout=5.0)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='students'")
        if cur.fetchone():
            cur.execute("PRAGMA table_info(students)")
            cols = [r[1] for r in cur.fetchall()]
            if "group_id" in cols and "created_at" in cols:
                cur.execute("""
                    UPDATE students
                    SET created_at = group_id,
                        group_id = NULL
                    WHERE typeof(group_id) == 'text' AND (group_id LIKE '%-%' OR group_id LIKE '%:%')
                """)
            if "active" in cols:
                cur.execute("UPDATE students SET active = 1 WHERE active IS NULL")
            if "created_at" in cols:
                cur.execute("UPDATE students SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL")
            conn.commit()
        conn.close()
    except Exception as e:
        print(f"[DB Sanitize] Notice: {e}")

def cleanup_old_bak_files():
    db_path = get_sqlite_file_path()
    db_dir = os.path.dirname(os.path.abspath(db_path)) or "."
    try:
        for f in os.listdir(db_dir):
            if f.endswith(".bak") and ("corrupted" in f or "bak" in f):
                full_path = os.path.join(db_dir, f)
                if os.path.isfile(full_path):
                    try:
                        os.remove(full_path)
                        print(f"[DB Check] 🧹 Cleaned up legacy backup file: {f}")
                    except Exception as e:
                        print(f"[DB Check] Could not remove {f}: {e}")
    except Exception as e:
        print(f"[DB Check] Cleanup scan warning: {e}")

def verify_and_repair_sqlite_db():
    db_path = get_sqlite_file_path()
    if not os.path.exists(db_path):
        return

    sanitize_sqlite_data()

    is_corrupted = False
    try:
        conn = sqlite3.connect(db_path, timeout=5.0)
        cursor = conn.cursor()
        cursor.execute("PRAGMA quick_check")
        rows = cursor.fetchall()
        conn.close()
        if not rows or rows[0][0] != "ok":
            is_corrupted = True
            print(f"[DB Check] Quick check returned: {rows}")
    except Exception as e:
        is_corrupted = True
        print(f"[DB Check] Quick check exception: {e}")

    if not is_corrupted:
        cleanup_old_bak_files()
        return

    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    corrupt_backup = f"{db_path}.corrupted_{ts}.bak"
    print(f"[DB Check] ⚠️ SQLite database is malformed! Backing up to {corrupt_backup}...")

    try:
        shutil.copy2(db_path, corrupt_backup)
        for ext in ["-wal", "-shm"]:
            wal_f = db_path + ext
            if os.path.exists(wal_f):
                shutil.copy2(wal_f, f"{wal_f}.corrupted_{ts}.bak")
    except Exception as e:
        print(f"[DB Check] Backup warning: {e}")

    # Attempt recovery using sqlite3 .recover or .dump
    recovered_path = f"{db_path}.recovered"
    try:
        if os.path.exists(recovered_path):
            os.remove(recovered_path)
        
        # Try .recover
        subprocess.run(
            f'sqlite3 "{db_path}" ".recover" | sqlite3 "{recovered_path}"',
            shell=True,
            capture_output=True
        )
        if os.path.exists(recovered_path) and os.path.getsize(recovered_path) > 0:
            # Check recovered db integrity
            test_conn = sqlite3.connect(recovered_path)
            test_cur = test_conn.cursor()
            test_cur.execute("PRAGMA quick_check")
            t_res = test_cur.fetchone()
            test_conn.close()
            if t_res and t_res[0] == "ok":
                shutil.move(recovered_path, db_path)
                for ext in ["-wal", "-shm"]:
                    wal_f = db_path + ext
                    if os.path.exists(wal_f):
                        try:
                            os.remove(wal_f)
                        except Exception:
                            pass
                print(f"[DB Check] ✅ Database recovered successfully!")
                return
    except Exception as e:
        print(f"[DB Check] Recovery failed: {e}")

    # If recovery wasn't successful, remove corrupted DB so auto-seed can recreate a healthy DB
    try:
        if os.path.exists(db_path):
            os.remove(db_path)
        for ext in ["-wal", "-shm"]:
            wal_f = db_path + ext
            if os.path.exists(wal_f):
                try:
                    os.remove(wal_f)
                except Exception:
                    pass
        print(f"[DB Check] ⚠️ Corrupted DB removed. Fresh DB will be initialized automatically.")
    except Exception as e:
        print(f"[DB Check] Cleanup warning: {e}")

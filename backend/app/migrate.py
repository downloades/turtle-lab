import asyncio
from .database import engine, Base

TABLE_COLUMNS = {
    "admins": [
        ("role", "VARCHAR(20) DEFAULT 'TEACHER'"),
        ("name", "VARCHAR(50)"),
        ("is_active", "BOOLEAN DEFAULT 1"),
        ("must_change_password", "BOOLEAN DEFAULT 0"),
        ("slide_sync_key", "VARCHAR(64)"),
    ],
    "students": [
        ("group_id", "INTEGER"),
        ("active", "BOOLEAN DEFAULT 1"),
        ("device_id", "VARCHAR(100)"),
        ("device_info", "TEXT"),
        ("memo", "TEXT"),
        ("created_at", "DATETIME"),
    ],
    "admin_sessions": [
        ("client_ip", "VARCHAR(50)"),
    ],
    "activities": [
        ("estimated_time", "VARCHAR(50) DEFAULT '약 30~40분 소요'"),
        ("is_published", "BOOLEAN DEFAULT 1"),
        ("slide_url", "TEXT"),
        ("allow_after_activity", "BOOLEAN DEFAULT 1"),
        ("block_external_paste", "BOOLEAN DEFAULT 1"),
    ],
    "lessons": [
        ("solution_image", "TEXT"),
        ("test_code", "TEXT"),
        ("hints", "TEXT"),
        ("input_example", "TEXT"),
        ("output_example", "TEXT"),
        ("optional", "BOOLEAN DEFAULT 0"),
        ("execution_mode", "VARCHAR(20) DEFAULT 'gui'"),
        ("allow_free_creative", "BOOLEAN DEFAULT 0"),
        ("is_hidden", "BOOLEAN DEFAULT 0"),
        ("solution_view_mode", "VARCHAR(30) DEFAULT 'AFTER_PASS'"),
        ("require_prev_pass", "BOOLEAN DEFAULT 0"),
    ],
    "student_work": [
        ("canvas_image", "TEXT"),
        ("stdout", "TEXT"),
        ("last_error", "TEXT"),
        ("score", "INTEGER"),
        ("passed", "BOOLEAN DEFAULT 0"),
        ("graded_at", "DATETIME"),
        ("viewed_solution", "BOOLEAN DEFAULT 0"),
    ],
    "code_revisions": [
        ("canvas_image", "TEXT"),
        ("stdout", "TEXT"),
    ],
    "submissions": [
        ("preview_file", "VARCHAR(255)"),
        ("published", "BOOLEAN DEFAULT 0"),
    ],
    "admin_slide_settings": [
        ("activity_id", "INTEGER"),
        ("slide_url", "TEXT"),
        ("current_page", "INTEGER DEFAULT 1"),
        ("max_page", "INTEGER DEFAULT 15"),
        ("is_locked", "BOOLEAN DEFAULT 0"),
        ("lock_message", "TEXT"),
        ("is_open", "BOOLEAN DEFAULT 0"),
        ("extension_connected", "BOOLEAN DEFAULT 0"),
        ("extension_last_seen", "DATETIME"),
        ("extension_slide_title", "TEXT"),
        ("extension_slide_url", "TEXT"),
        ("updated_at", "DATETIME"),
    ],
}

async def auto_migrate_db():
    async with engine.begin() as conn:
        # 1. Create tables that don't exist yet
        await conn.run_sync(Base.metadata.create_all)
        
        # 2. Check each table for missing columns in existing SQLite DB and alter table
        def sync_alter(connection):
            for table_name, columns in TABLE_COLUMNS.items():
                try:
                    res = connection.exec_driver_sql(f"PRAGMA table_info({table_name})")
                    rows = res.fetchall()
                    existing_cols = {row[1] for row in rows}
                    if not existing_cols:
                        continue
                    for col_name, col_type in columns:
                        if col_name not in existing_cols:
                            print(f"[AutoMigrate] Adding missing column: {table_name}.{col_name} ({col_type})")
                            connection.exec_driver_sql(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}")
                except Exception as e:
                    print(f"[AutoMigrate] Notice on table {table_name}: {e}")
            
            # 3. Data Repair: Repair corrupted students table where group_id contains timestamp strings
            try:
                connection.exec_driver_sql("""
                    UPDATE students
                    SET created_at = group_id,
                        group_id = NULL
                    WHERE typeof(group_id) == 'text' AND (group_id LIKE '%-%' OR group_id LIKE '%:%');
                """)
                connection.exec_driver_sql("""
                    UPDATE students
                    SET active = 1
                    WHERE active IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE students
                    SET created_at = CURRENT_TIMESTAMP
                    WHERE created_at IS NULL;
                """)
            except Exception as e:
                print(f"[AutoMigrate] Notice on students data repair: {e}")

            # 4. Ensure default 'admin' account has SUPERADMIN role
            try:
                connection.exec_driver_sql("""
                    UPDATE admins
                    SET role = 'SUPERADMIN',
                        name = '최고 관리자'
                    WHERE username = 'admin';
                """)
            except Exception as e:
                print(f"[AutoMigrate] Notice on admin role update: {e}")

            # 5. Repair activities boolean columns
            try:
                connection.exec_driver_sql("""
                    UPDATE activities
                    SET allow_after_activity = 1
                    WHERE allow_after_activity IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE activities
                    SET is_published = 1
                    WHERE is_published IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE activities
                    SET block_external_paste = 1
                    WHERE block_external_paste IS NULL;
                """)
            except Exception as e:
                print(f"[AutoMigrate] Notice on activities repair: {e}")

            # 6. Repair lessons and student_work nullable columns for older server DBs
            try:
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET execution_mode = 'gui'
                    WHERE execution_mode IS NULL OR TRIM(execution_mode) = '';
                """)
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET is_hidden = 0
                    WHERE is_hidden IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET solution_view_mode = 'AFTER_PASS'
                    WHERE solution_view_mode IS NULL OR TRIM(solution_view_mode) = '';
                """)
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET require_prev_pass = 0
                    WHERE require_prev_pass IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET allow_free_creative = 0
                    WHERE allow_free_creative IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE lessons
                    SET optional = 0
                    WHERE optional IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE student_work
                    SET passed = 0
                    WHERE passed IS NULL;
                """)
                connection.exec_driver_sql("""
                    UPDATE student_work
                    SET viewed_solution = 0
                    WHERE viewed_solution IS NULL;
                """)
            except Exception as e:
                print(f"[AutoMigrate] Notice on lessons/student_work repair: {e}")
            
        await conn.run_sync(sync_alter)

if __name__ == "__main__":
    asyncio.run(auto_migrate_db())

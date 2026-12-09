export interface Student {
  id: number;
  student_number: string;
  name: string;
  group_id?: number | null;
  group_name?: string | null;
  active: boolean;
  memo?: string | null;
  created_at: string;
}

export interface AdminUser {
  id: number;
  username: string;
  name?: string | null;
  role: string;
  must_change_password?: boolean;
  client_ip?: string | null;
}

export interface Teacher {
  id: number;
  username: string;
  name?: string | null;
  role: string;
  is_active: boolean;
  must_change_password?: boolean;
  created_at: string;
  is_online: boolean;
  client_ip?: string | null;
}

export interface Group {
  id: number;
  name: string;
}

export interface Lesson {
  id: number;
  activity_id: number;
  order_index: number;
  title: string;
  description: string;
  starter_code: string;
  solution_code?: string | null;
  solution_image?: string | null;
  test_code?: string | null;
  hints?: string | null;
  input_example?: string | null;
  output_example?: string | null;
  optional: boolean;
  execution_mode?: 'gui' | 'text';
  allow_free_creative?: boolean;
  is_hidden?: boolean;
  solution_view_mode?: 'AFTER_PASS' | 'ALWAYS' | 'PENALTY' | 'NEVER';
  require_prev_pass?: boolean;
  has_solution?: boolean;
}

export interface Activity {
  id: number;
  title: string;
  description?: string;
  estimated_time?: string;
  status: 'DRAFT' | 'WAITING' | 'RUNNING' | 'PAUSED' | 'ENDED';
  is_published?: boolean;
  slide_url?: string | null;
  allow_after_activity: boolean;
  block_external_paste?: boolean;
  created_at: string;
  started_at?: string | null;
  ended_at?: string | null;
  assigned_group_ids: number[];
  lessons: Lesson[];
}

export interface StudentWork {
  student_id: number;
  activity_id: number;
  lesson_id: number;
  current_code: string;
  canvas_image?: string | null;
  stdout?: string | null;
  last_error?: string | null;
  run_count: number;
  has_saved?: boolean;
  score?: number | null;
  passed?: boolean;
  viewed_solution?: boolean;
  updated_at?: string | null;
}

export interface CodeRevision {
  id: number;
  run_number: number;
  code: string;
  canvas_image?: string | null;
  stdout?: string | null;
  created_at: string;
}

export interface Submission {
  id: number;
  student_id: number;
  student_number?: string;
  student_name?: string;
  activity_id: number;
  activity_title?: string;
  title: string;
  description?: string;
  code: string;
  preview_url?: string | null;
  published: boolean;
  submitted_at: string;
}

export interface LiveStudentItem {
  student_id: number;
  student_number: string;
  name: string;
  group_id?: number | null;
  group_name?: string | null;
  activity_id?: number | null;
  activity_title?: string | null;
  online: boolean;
  client_ip?: string | null;
  device_id?: string | null;
  last_seen?: string | null;
  current_lesson_id?: number | null;
  current_lesson_title?: string | null;
  run_count: number;
  last_run?: string | null;
  has_submitted: boolean;
  passed_count?: number;
  total_lessons_count?: number;
  current_score?: number | null;
  graded_status?: string | null;
  tab_status?: 'focused' | 'blurred';
  blur_since?: number | null;
  is_reconnecting?: boolean;
}

export interface StudentRecentLogin {
  timestamp: string;
  client_ip?: string | null;
  device_id?: string | null;
  os_name?: string | null;
  browser_name?: string | null;
  device_type?: string | null;
  login_type: string;
}

export interface StudentDeviceDiagnostics {
  student_id: number;
  student_number: string;
  name: string;
  group_name?: string | null;
  active: boolean;
  
  // 1. Live & Learning Summary
  online: boolean;
  tab_status?: 'focused' | 'blurred';
  blur_since?: number | null;
  is_reconnecting?: boolean;
  current_lesson_order?: number | null;
  current_lesson_title?: string | null;
  current_score?: number | null;
  run_count: number;
  away_count: number;
  total_away_seconds: number;
  paste_count: number;
  last_error?: string | null;
  last_error_time?: string | null;
  viewed_solution_count: number;
  
  // 2. Hardware & Environment
  device_id?: string | null;
  client_ip?: string | null;
  os_name?: string | null;
  browser_name?: string | null;
  device_type?: string | null;
  screen_resolution?: string | null;
  window_size?: string | null;
  is_split_window: boolean;
  cpu_cores?: number | null;
  memory_gb?: number | null;
  gpu_renderer?: string | null;
  is_touch: boolean;
  battery_charging?: boolean | null;
  battery_level?: number | null;
  ping_ms?: number | null;
  network_type?: string | null;
  language?: string | null;
  timezone?: string | null;
  
  // 3. Connection History & Dates
  created_at?: string | null;
  first_login_at?: string | null;
  last_login_at?: string | null;
  total_login_count: number;
  recent_logins: StudentRecentLogin[];
}

export interface StudentLessonWorkDetail {
  lesson_id: number;
  order_index: number;
  title: string;
  optional: boolean;
  starter_code: string;
  solution_code: string;
  has_code: boolean;
  current_code: string;
  canvas_image?: string | null;
  stdout?: string | null;
  last_error?: string | null;
  run_count: number;
  score?: number | null;
  passed: boolean;
  graded_at?: string | null;
  viewed_solution: boolean;
  updated_at?: string | null;
  paste_blocked_count?: number;
  execution_mode?: 'gui' | 'text';
  input_example?: string | null;
  output_example?: string | null;
}

export interface StudentAllWorksResponse {
  student_id: number;
  student_number: string;
  name: string;
  activity_id: number;
  activity_title: string;
  passed_count: number;
  total_count: number;
  lessons: StudentLessonWorkDetail[];
}

export interface DashboardStats {
  total_students: number;
  online_students: number;
  active_students: number;
  today_runs_count?: number;
  submitted_count: number;
  passed_count?: number;
  group_distribution: Array<{ id: number | null; name: string; count: number }>;
  current_activity?: Activity | null;
}

export interface SystemStatus {
  cpu_percent: number;
  cpu_count: number;
  ram_percent: number;
  ram_used_gb: number;
  ram_total_gb: number;
  disk_percent: number;
  disk_used_gb: number;
  disk_free_gb: number;
  disk_total_gb: number;
  server_time: string;
  uptime_str: string;
  pid: number;
  process_memory_mb: number;
}

export interface GradeResponse {
  passed: boolean;
  score: number;
  message: string;
  details?: string;
}

export interface DbEventLog {
  id: number;
  event_type: string;
  student_id?: number | null;
  student_number?: string | null;
  student_name?: string | null;
  client_ip?: string | null;
  title: string;
  detail?: string | null;
  activity_id?: number | null;
  lesson_id?: number | null;
  created_at: string;
}

export interface EventLogsResponse {
  total: number;
  logs: DbEventLog[];
  available_dates: string[];
}

export interface LockedDeviceItem {
  key: string;
  type: 'device' | 'account' | 'admin';
  ip: string;
  uuid: string;
  student_number: string;
  name: string;
  failed_count: number;
  lockout_until: number;
  lockout_duration: number;
  remaining_seconds: number;
  lockout_until_ms: number;
  created_at: number;
}

export interface LoginAttemptFeedItem {
  id: string;
  site: 'student' | 'admin';
  success: boolean;
  target: string;
  client_ip: string;
  device_id?: string;
  reason: string;
  timestamp: number;
}

export interface SecurityStatus {
  client_ip: string | null;
  ip_attempts_count: number;
  ip_ceiling_limit: number;
  ip_window_seconds: number;
  window_reset_remaining?: number;
  is_ip_locked: boolean;
  ip_retry_after: number;
  ip_lockout_until: number;
  active_device_locks: number;
  active_account_locks: number;
  max_device_remaining: number;
  max_device_until: number;
  locked_devices?: LockedDeviceItem[];
  recent_attempts?: LoginAttemptFeedItem[];
  timestamp: number;
}



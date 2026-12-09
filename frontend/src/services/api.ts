import {
  Student, AdminUser, Group, Activity, Lesson, StudentWork,
  CodeRevision, Submission, LiveStudentItem, DashboardStats, StudentDeviceDiagnostics
} from '../types';

const API_BASE = '/api';

export function getOrCreateDeviceId(): string {
  try {
    let devId = localStorage.getItem('turtle_device_id');
    if (!devId || devId.length < 8) {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        devId = crypto.randomUUID();
      } else {
        devId = 'dev_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
      }
      localStorage.setItem('turtle_device_id', devId);
      document.cookie = `turtle_device_id=${devId}; path=/; max-age=31536000; SameSite=Lax`;
    }
    return devId;
  } catch (_) {
    return 'anonymous_device';
  }
}

// Clear any legacy persistent storage
try {
  localStorage.removeItem('turtle_admin_token');
  localStorage.removeItem('turtle_student_session');
} catch (_) {}

// Helper for HTTP requests
async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const adminToken = sessionStorage.getItem('turtle_admin_token');
  const deviceId = getOrCreateDeviceId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Device-Id': deviceId,
    ...(options.headers as Record<string, string> || {}),
  };

  if (adminToken) {
    headers['Authorization'] = `Bearer ${adminToken}`;
  }

  // Session token fallback for student if cookies are restricted
  const sessionToken = sessionStorage.getItem('turtle_student_session');
  if (sessionToken) {
    headers['X-Session-Token'] = sessionToken;
  }

  let controller: AbortController | null = null;
  let timeoutId: any = null;
  if (!options.signal && typeof AbortController !== 'undefined') {
    controller = new AbortController();
    timeoutId = setTimeout(() => controller?.abort(), 15000);
  }

  try {
    const response = await fetch(`${API_BASE}${url}`, {
      ...options,
      headers,
      credentials: 'include', // send HttpOnly cookies
      signal: options.signal || (controller ? controller.signal : undefined),
    });
    if (timeoutId) clearTimeout(timeoutId);

    if (!response.ok) {
      let errorDetail = '요청 처리 중 오류가 발생했습니다.';
      try {
        const data = await response.json();
        if (data.detail) errorDetail = data.detail;
      } catch (_) {}
      const err: any = new Error(errorDetail);
      err.status = response.status;
      throw err;
    }

    return response.json();
  } catch (err: any) {
    if (timeoutId) clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('서버 응답 시간이 초과되었습니다 (네트워크 지연). 잠시 후 다시 시도해주세요.');
    }
    throw err;
  }
}

export const api = {
  // --- Auth ---
  studentLogin: async (student_number: string, name: string, force: boolean = false): Promise<Student> => {
    const deviceId = getOrCreateDeviceId();
    const response = await fetch(`${API_BASE}/auth/student/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': deviceId,
      },
      body: JSON.stringify({ student_number, name, force }),
      credentials: 'include',
    });
    if (!response.ok) {
      let errorDetail = '로그인 실패';
      let isAlreadyLoggedIn = false;
      let errApprovalRequired = false;
      let errTicketId = '';
      let errExpiresIn = 30;
      let errClientIp = '';
      let errDeviceId = '';
      let retryAfter = 0;
      let lockoutUntil = 0;
      let lockoutType = '';
      
      const retryHeader = response.headers.get('Retry-After');
      if (retryHeader) retryAfter = parseInt(retryHeader, 10);
      const lockoutHeader = response.headers.get('X-Lockout-Until');
      if (lockoutHeader) lockoutUntil = parseInt(lockoutHeader, 10);
      const typeHeader = response.headers.get('X-Lockout-Type');
      if (typeHeader) lockoutType = typeHeader;

      try {
        const data = await response.json();
        if (data.detail) {
          if (typeof data.detail === 'object') {
            errorDetail = data.detail.message || '기존 접속 기기에서 승인 대기 중입니다.';
            if (data.detail.code === 'APPROVAL_REQUIRED') {
              isAlreadyLoggedIn = true;
              errApprovalRequired = true;
              errTicketId = data.detail.ticket_id || '';
              errExpiresIn = data.detail.expires_in || 30;
              errClientIp = data.detail.client_ip || '';
              errDeviceId = data.detail.device_id || '';
            }
            if (data.detail.retry_after) retryAfter = data.detail.retry_after;
            if (data.detail.lockout_until) lockoutUntil = data.detail.lockout_until;
            if (data.detail.lockout_type) lockoutType = data.detail.lockout_type;
          } else {
            errorDetail = data.detail;
            if (data.detail === 'ALREADY_LOGGED_IN' || response.status === 409) {
              isAlreadyLoggedIn = true;
            }
          }
        }
        if (data.retry_after) retryAfter = data.retry_after;
        if (data.lockout_until) lockoutUntil = data.lockout_until;
        if (data.lockout_type) lockoutType = data.lockout_type;
      } catch (_) {}
      const err: any = new Error(errorDetail);
      err.status = response.status;
      err.isAlreadyLoggedIn = isAlreadyLoggedIn;
      err.approvalRequired = errApprovalRequired;
      err.ticketId = errTicketId;
      err.expiresIn = errExpiresIn;
      err.clientIp = errClientIp;
      err.deviceId = errDeviceId;
      err.retryAfter = retryAfter;
      err.lockoutUntil = lockoutUntil;
      err.lockoutType = lockoutType;
      throw err;
    }
    const data = await response.json();
    const sessionToken = data.session_token || response.headers.get('X-Session-Token');
    if (sessionToken) {
      sessionStorage.setItem('turtle_student_session', sessionToken);
    }
    return data.student || data;
  },

  pollStudentLoginApproval: async (ticketId: string): Promise<{
    status: 'pending' | 'approved' | 'rejected' | 'timeout' | 'cancelled' | 'not_found';
    remaining_seconds?: number;
    session_token?: string;
    student?: Student;
    message?: string;
  }> => {
    const response = await fetch(`${API_BASE}/auth/student/login-approval-poll?ticket_id=${encodeURIComponent(ticketId)}`, {
      credentials: 'include',
    });
    const data = await response.json();
    if (data.status === 'approved' && data.session_token) {
      sessionStorage.setItem('turtle_student_session', data.session_token);
    }
    return data;
  },

  respondStudentLoginApproval: async (ticketId: string, action: 'approved' | 'rejected'): Promise<{
    status: string;
    message: string;
  }> => {
    return fetchJson('/auth/student/login-approval-respond', {
      method: 'POST',
      body: JSON.stringify({ ticket_id: ticketId, action }),
    });
  },

  cancelStudentLoginApproval: async (ticketId: string): Promise<void> => {
    try {
      await fetch(`${API_BASE}/auth/student/login-approval-cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket_id: ticketId }),
      });
    } catch (_) {}
  },

  getStudentMe: async (): Promise<Student> => {
    return fetchJson<Student>('/auth/student/me');
  },

  studentLogout: async (): Promise<void> => {
    await fetchJson('/auth/student/logout', { method: 'POST' });
    sessionStorage.removeItem('turtle_student_session');
  },

  adminLogin: async (username: string, password: string, force: boolean = false): Promise<{ access_token: string; username: string; role?: string; name?: string; must_change_password?: boolean }> => {
    const deviceId = getOrCreateDeviceId();
    const response = await fetch(`${API_BASE}/auth/admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': deviceId,
      },
      body: JSON.stringify({ username, password, force }),
    });
    if (!response.ok) {
      let errorDetail = '관리자 로그인 실패';
      let isAlreadyLoggedIn = false;
      let errCurrentIp = '';
      let errCurrentUuid = '';
      let retryAfter = 0;
      let lockoutUntil = 0;
      let lockoutType = '';
      
      const retryHeader = response.headers.get('Retry-After');
      if (retryHeader) retryAfter = parseInt(retryHeader, 10);
      const lockoutHeader = response.headers.get('X-Lockout-Until');
      if (lockoutHeader) lockoutUntil = parseInt(lockoutHeader, 10);
      const typeHeader = response.headers.get('X-Lockout-Type');
      if (typeHeader) lockoutType = typeHeader;

      try {
        const data = await response.json();
        if (data.detail) {
          if (typeof data.detail === 'object') {
            errorDetail = data.detail.message || '현재 다른 기기에서 로그인 중입니다.';
            errCurrentIp = data.detail.current_ip || '';
            errCurrentUuid = data.detail.current_uuid || '';
            if (data.detail.code === 'ADMIN_ALREADY_LOGGED_IN' || response.status === 409) {
              isAlreadyLoggedIn = true;
            }
            if (data.detail.retry_after) retryAfter = data.detail.retry_after;
            if (data.detail.lockout_until) lockoutUntil = data.detail.lockout_until;
            if (data.detail.lockout_type) lockoutType = data.detail.lockout_type;
          } else {
            errorDetail = data.detail;
            if (data.detail === 'ADMIN_ALREADY_LOGGED_IN' || response.status === 409) {
              isAlreadyLoggedIn = true;
            }
          }
        }
        if (data.retry_after) retryAfter = data.retry_after;
        if (data.lockout_until) lockoutUntil = data.lockout_until;
        if (data.lockout_type) lockoutType = data.lockout_type;
      } catch (_) {}
      const err: any = new Error(errorDetail);
      err.status = response.status;
      err.isAlreadyLoggedIn = isAlreadyLoggedIn;
      err.current_ip = errCurrentIp;
      err.current_uuid = errCurrentUuid;
      err.retryAfter = retryAfter;
      err.lockoutUntil = lockoutUntil;
      err.lockoutType = lockoutType;
      throw err;
      err.lockoutUntil = lockoutUntil;
      throw err;
    }
    const res = await response.json();
    sessionStorage.setItem('turtle_admin_token', res.access_token);
    return res;
  },

  adminLogout: async (): Promise<void> => {
    try {
      await fetchJson('/auth/admin/logout', { method: 'POST' });
    } catch (_) {}
    sessionStorage.removeItem('turtle_admin_token');
  },

  adminTabClose: async (): Promise<void> => {
    try {
      await fetchJson('/auth/admin/tab-close', { method: 'POST' });
    } catch (_) {}
  },

  getAdminMe: async (): Promise<AdminUser> => {
    return fetchJson<AdminUser>('/auth/admin/me');
  },

  changeAdminPassword: async (current_password: string, new_password: string): Promise<{ status: string; message: string }> => {
    return fetchJson<{ status: string; message: string }>('/admin/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  // --- Student Activity & Work ---
  getStudentActivities: async (): Promise<Activity[]> => {
    return fetchJson<Activity[]>('/student/activities');
  },

  getCurrentActivity: async (activityId?: number): Promise<Activity | null> => {
    const query = activityId ? `?activity_id=${activityId}` : '';
    return fetchJson<Activity | null>(`/student/activity/current${query}`);
  },

  getStudentProgress: async (activity_id: number): Promise<{ current_lesson_id: number | null; completed_lesson_ids: number[]; viewed_solution_lesson_ids?: number[]; works_count: number }> => {
    return fetchJson(`/student/progress/${activity_id}`);
  },

  getStudentWork: async (activity_id: number, lesson_id: number): Promise<StudentWork> => {
    return fetchJson<StudentWork>(`/work/${activity_id}/${lesson_id}`);
  },

  saveStudentWork: async (
    activity_id: number,
    lesson_id: number,
    code: string,
    canvas_image?: string | null,
    stdout?: string | null,
    last_error?: string | null,
    is_run: boolean = false
  ): Promise<{ status: string; message: string; run_count: number; saved_at: string }> => {
    return fetchJson('/work/save', {
      method: 'POST',
      body: JSON.stringify({ activity_id, lesson_id, code, canvas_image, stdout, last_error, is_run }),
    });
  },

  getMyRevisions: async (activity_id: number, lesson_id: number): Promise<CodeRevision[]> => {
    return fetchJson<CodeRevision[]>(`/work/${activity_id}/${lesson_id}/revisions`);
  },

  recordViewSolution: async (activity_id: number, lesson_id: number): Promise<{ status: string; message: string; viewed_solution: boolean; score: number; passed: boolean; solution_code?: string }> => {
    return fetchJson('/work/view-solution', {
      method: 'POST',
      body: JSON.stringify({ activity_id, lesson_id }),
    });
  },

  // --- Submission & Gallery ---
  submitWork: async (payload: { activity_id: number; title: string; description?: string; code: string; preview_image_base64?: string }): Promise<Submission> => {
    return fetchJson<Submission>('/gallery/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMySubmission: async (activity_id: number): Promise<Submission | null> => {
    return fetchJson<Submission | null>(`/gallery/my/${activity_id}`);
  },

  getPublicGallery: async (activity_id?: number): Promise<Submission[]> => {
    const query = activity_id ? `?activity_id=${activity_id}` : '';
    return fetchJson<Submission[]>(`/gallery${query}`);
  },

  // --- Admin Endpoints ---
  getDashboardStats: async (): Promise<DashboardStats> => {
    return fetchJson<DashboardStats>('/admin/dashboard');
  },

  getLiveStudents: async (group_id?: number, activity_id?: number): Promise<LiveStudentItem[]> => {
    const params = new URLSearchParams();
    if (group_id) params.append('group_id', group_id.toString());
    if (activity_id) params.append('activity_id', activity_id.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchJson<LiveStudentItem[]>(`/admin/live${query}`);
  },

  getAllStudents: async (): Promise<Student[]> => {
    return fetchJson<Student[]>('/admin/students');
  },

  createStudent: async (payload: { student_number: string; name: string; group_id?: number | null }): Promise<Student> => {
    return fetchJson<Student>('/admin/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStudent: async (student_id: number, payload: Partial<Student>): Promise<Student> => {
    return fetchJson<Student>(`/admin/students/${student_id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteStudent: async (student_id: number): Promise<void> => {
    await fetchJson(`/admin/students/${student_id}`, { method: 'DELETE' });
  },

  forceLogoutStudent: async (student_id: number): Promise<void> => {
    await fetchJson(`/admin/students/${student_id}/force-logout`, { method: 'POST' });
  },

  batchForceLogoutStudents: async (student_ids: number[]): Promise<{
    status: string;
    total_requested: number;
    online_logged_out_count: number;
    offline_cleared_count: number;
    logged_out_names: string[];
    failed_count: number;
    message: string;
  }> => {
    return fetchJson('/admin/students/batch-force-logout', {
      method: 'POST',
      body: JSON.stringify({ student_ids }),
    });
  },

  forceLogoutAllStudents: async (): Promise<void> => {
    await fetchJson('/admin/students/force-logout-all', { method: 'POST' });
  },

  batchSetStudentsActive: async (student_ids: number[], active: boolean): Promise<{ status: string; updated_count: number }> => {
    return fetchJson('/admin/students/batch-active', {
      method: 'POST',
      body: JSON.stringify({ student_ids, active }),
    });
  },

  importStudentsCsv: async (file: File): Promise<{ status: string; imported_count: number; errors: string[] }> => {
    const formData = new FormData();
    formData.append('file', file);
    const adminToken = localStorage.getItem('turtle_admin_token');
    const response = await fetch(`${API_BASE}/admin/students/import-csv`, {
      method: 'POST',
      headers: {
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: formData,
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'CSV 업로드 실패');
    }
    return response.json();
  },

  batchCreateStudents: async (students: Array<{ student_number: string; name: string; group_name?: string }>): Promise<{ status: string; created_count: number; errors: string[] }> => {
    return fetchJson('/admin/students/batch-create', {
      method: 'POST',
      body: JSON.stringify({ students }),
    });
  },

  getGroups: async (): Promise<Group[]> => {
    return fetchJson<Group[]>('/admin/groups');
  },

  createGroup: async (name: string): Promise<Group> => {
    return fetchJson<Group>('/admin/groups', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  updateGroup: async (group_id: number, name: string): Promise<Group> => {
    return fetchJson<Group>(`/admin/groups/${group_id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    });
  },

  deleteGroup: async (group_id: number): Promise<void> => {
    await fetchJson(`/admin/groups/${group_id}`, { method: 'DELETE' });
  },

  batchMoveStudents: async (student_ids: number[], target_group_id: number | null): Promise<{ moved_count: number }> => {
    return fetchJson('/admin/groups/batch-move', {
      method: 'POST',
      body: JSON.stringify({ student_ids, target_group_id }),
    });
  },

  randomSplitStudents: async (group_count: number): Promise<{ message: string; groups: Group[] }> => {
    return fetchJson('/admin/groups/random-split', {
      method: 'POST',
      body: JSON.stringify({ group_count }),
    });
  },

  getAllActivities: async (): Promise<Activity[]> => {
    return fetchJson<Activity[]>('/admin/activities');
  },

  createActivity: async (payload: any): Promise<Activity> => {
    return fetchJson<Activity>('/admin/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateActivity: async (activity_id: number, payload: any): Promise<Activity> => {
    return fetchJson<Activity>(`/admin/activities/${activity_id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteActivity: async (activity_id: number): Promise<void> => {
    await fetchJson(`/admin/activities/${activity_id}`, { method: 'DELETE' });
  },

  duplicateActivity: async (activity_id: number, new_title?: string, copy_groups: boolean = false): Promise<Activity> => {
    return fetchJson<Activity>(`/admin/activities/${activity_id}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ new_title, copy_groups }),
    });
  },

  createLesson: async (activity_id: number, payload: any): Promise<Lesson> => {
    return fetchJson<Lesson>(`/admin/activities/${activity_id}/lessons`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateLesson: async (lesson_id: number, payload: any): Promise<Lesson> => {
    return fetchJson<Lesson>(`/admin/lessons/${lesson_id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteLesson: async (lesson_id: number): Promise<void> => {
    await fetchJson(`/admin/lessons/${lesson_id}`, { method: 'DELETE' });
  },

  reorderLessons: async (activity_id: number, lesson_ids: number[]): Promise<Lesson[]> => {
    return fetchJson<Lesson[]>(`/admin/activities/${activity_id}/lessons/reorder`, {
      method: 'POST',
      body: JSON.stringify({ lesson_ids }),
    });
  },


  getStudentCodeForAdmin: async (student_id: number, activity_id: number, lesson_id: number): Promise<StudentWork> => {
    return fetchJson<StudentWork>(`/admin/student-code/${student_id}/${activity_id}/${lesson_id}`);
  },

  getStudentRevisionsForAdmin: async (student_id: number, activity_id: number, lesson_id: number): Promise<CodeRevision[]> => {
    return fetchJson<CodeRevision[]>(`/admin/student-revisions/${student_id}/${activity_id}/${lesson_id}`);
  },

  getStudentAllWorksForAdmin: async (student_id: number, activity_id: number): Promise<import('../types').StudentAllWorksResponse> => {
    return fetchJson<import('../types').StudentAllWorksResponse>(`/admin/students/${student_id}/activity/${activity_id}/all-works`);
  },

  getStudentDeviceDiagnostics: async (student_id: number): Promise<StudentDeviceDiagnostics> => {
    return fetchJson<StudentDeviceDiagnostics>(`/admin/students/${student_id}/device-diagnostics`);
  },

  getAllSubmissionsForAdmin: async (activity_id?: number): Promise<Submission[]> => {
    const query = activity_id ? `?activity_id=${activity_id}` : '';
    return fetchJson<Submission[]>(`/admin/submissions${query}`);
  },

  togglePublishSubmission: async (submission_id: number): Promise<{ published: boolean }> => {
    return fetchJson(`/admin/submissions/${submission_id}/publish`, { method: 'PUT' });
  },

  broadcastNotice: async (message: string, level: string = 'info'): Promise<{ status: string; message: string }> => {
    return fetchJson('/admin/broadcast-notice', {
      method: 'POST',
      body: JSON.stringify({ message, level }),
    });
  },

  gradeStudentCode: async (payload: {
    activity_id: number;
    lesson_id: number;
    student_code: string;
    student_output?: string;
    canvas_data_url?: string;
    is_free_creative?: boolean;
  }): Promise<import('../types').GradeResponse> => {
    return fetchJson<import('../types').GradeResponse>('/student/grade', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSystemStatus: async (): Promise<import('../types').SystemStatus> => {
    return fetchJson<import('../types').SystemStatus>('/admin/system-status');
  },

  downloadActivityReport: async (
    activityId: number,
    groupId?: number,
    studentIds?: number[],
    onProgress?: (percent: number) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    const token = sessionStorage.getItem('turtle_admin_token');
    const params = new URLSearchParams();
    if (groupId !== undefined && groupId !== null) {
      params.append('group_id', groupId.toString());
    }
    if (studentIds && studentIds.length > 0) {
      params.append('student_ids', studentIds.join(','));
    }
    const query = params.toString() ? `?${params.toString()}` : '';

    let currentPercent = 12;
    if (onProgress) onProgress(currentPercent);
    const progressInterval = setInterval(() => {
      if (currentPercent < 85) {
        currentPercent += Math.floor(Math.random() * 8) + 4;
        if (currentPercent > 85) currentPercent = 85;
        if (onProgress) onProgress(currentPercent);
      }
    }, 280);

    try {
      const response = await fetch(`/api/admin/export/report/${activityId}${query}`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        signal,
      });

      clearInterval(progressInterval);

      if (!response.ok) {
        let errorMsg = '보고서 다운로드에 실패했습니다.';
        try {
          const errJson = await response.json();
          if (errJson.detail) errorMsg = errJson.detail;
        } catch (_) {}
        throw new Error(errorMsg);
      }

      if (onProgress) onProgress(92);
      const blob = await response.blob();
      if (onProgress) onProgress(100);

      await new Promise((r) => setTimeout(r, 350));

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;

      // Get filename from response header or default to .xlsx
      let filename = `python_lab_report_${activityId}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      const cd = response.headers.get('content-disposition');
      if (cd) {
        const match = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
        if (match && match[1]) {
          filename = decodeURIComponent(match[1]);
        }
      }
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      clearInterval(progressInterval);
      if (err.name === 'AbortError') {
        throw new Error('다운로드가 취소되었습니다.');
      }
      throw err;
    }
  },

  getEventLogs: async (params?: { date?: string; start_date?: string; end_date?: string; event_type?: string; search?: string; limit?: number; offset?: number }): Promise<import('../types').EventLogsResponse> => {
    const sp = new URLSearchParams();
    if (params?.date) sp.append('date', params.date);
    if (params?.start_date) sp.append('start_date', params.start_date);
    if (params?.end_date) sp.append('end_date', params.end_date);
    if (params?.event_type) sp.append('event_type', params.event_type);
    if (params?.search) sp.append('search', params.search);
    if (params?.limit) sp.append('limit', params.limit.toString());
    if (params?.offset) sp.append('offset', params.offset.toString());
    const query = sp.toString() ? `?${sp.toString()}` : '';
    return fetchJson<import('../types').EventLogsResponse>(`/admin/logs${query}`);
  },

  clearEventLogs: async (date?: string): Promise<void> => {
    const sp = new URLSearchParams();
    if (date) sp.append('date', date);
    const query = sp.toString() ? `?${sp.toString()}` : '';
    await fetchJson(`/admin/logs${query}`, { method: 'DELETE' });
  },

  purgeOldEventLogs: async (): Promise<{ status: string; message: string; deleted_count: number; retention_days: number }> => {
    return fetchJson<{ status: string; message: string; deleted_count: number; retention_days: number }>('/admin/logs/purge-older-than-6-months', {
      method: 'POST',
    });
  },

  exportEventLogsCsv: async (params?: { start_date?: string; end_date?: string; event_type?: string; search?: string }): Promise<void> => {
    const token = sessionStorage.getItem('turtle_admin_token');
    const sp = new URLSearchParams();
    if (params?.start_date) sp.append('start_date', params.start_date);
    if (params?.end_date) sp.append('end_date', params.end_date);
    if (params?.event_type) sp.append('event_type', params.event_type);
    if (params?.search) sp.append('search', params.search);
    const query = sp.toString() ? `?${sp.toString()}` : '';

    const response = await fetch(`/api/admin/logs/export${query}`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: 'include',
    });

    if (!response.ok) {
      let errorMsg = '로그 다운로드에 실패했습니다.';
      try {
        const errJson = await response.json();
        if (errJson.detail) errorMsg = errJson.detail;
      } catch (_) {}
      throw new Error(errorMsg);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;

    let filename = `python_lab_logs_${params?.start_date || 'all'}_to_${params?.end_date || 'all'}.csv`;
    const cd = response.headers.get('content-disposition');
    if (cd) {
      const match = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
      if (match && match[1]) {
        filename = decodeURIComponent(match[1]);
      }
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  getSecurityStatus: async (): Promise<import('../types').SecurityStatus> => {
    return fetchJson<import('../types').SecurityStatus>('/admin/security/status');
  },

  resetSecurityLockouts: async (): Promise<{ status: string; message: string }> => {
    return fetchJson<{ status: string; message: string }>('/admin/security/reset-lockouts', {
      method: 'POST',
    });
  },

  unlockSecurityDevice: async (key: string): Promise<{ status: string; message: string }> => {
    return fetchJson<{ status: string; message: string }>('/admin/security/unlock-device', {
      method: 'POST',
      body: JSON.stringify({ key }),
    });
  },

  unlockMultipleSecurityDevices: async (keys: string[]): Promise<{ status: string; unlocked_count: number; message: string }> => {
    return fetchJson<{ status: string; unlocked_count: number; message: string }>('/admin/security/unlock-devices', {
      method: 'POST',
      body: JSON.stringify({ keys }),
    });
  },

  getStudentLockoutStatus: async (studentNumber?: string): Promise<{
    is_locked: boolean;
    remaining_seconds: number;
    lockout_until: number;
    lockout_type: string;
    server_time: number;
    ip_attempts_count: number;
    ip_ceiling_limit: number;
    ip_window_seconds: number;
  }> => {
    const q = studentNumber ? `?student_number=${encodeURIComponent(studentNumber)}` : '';
    return fetchJson(`/auth/student/lockout-status${q}`);
  },

  getAdminLockoutStatus: async (): Promise<{
    is_locked: boolean;
    remaining_seconds: number;
    lockout_until: number;
    client_ip?: string;
    server_time: number;
  }> => {
    return fetchJson('/auth/admin/lockout-status');
  },

  // Teacher Management API (Superadmin only)
  getTeachers: async (): Promise<{
    teachers: import('../types').Teacher[];
    teacher_count: number;
    max_limit: number;
  }> => {
    return fetchJson('/admin/teachers');
  },

  createTeacher: async (payload: {
    username: string;
    name: string;
    password?: string;
  }): Promise<{
    status: string;
    message: string;
    initial_password?: string;
    teacher: import('../types').Teacher;
  }> => {
    return fetchJson('/admin/teachers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resetTeacherPassword: async (teacherId: number): Promise<{
    status: string;
    username: string;
    name: string;
    temp_password: string;
    message: string;
  }> => {
    return fetchJson(`/admin/teachers/${teacherId}/reset-password`, {
      method: 'POST',
    });
  },

  deleteTeacher: async (teacherId: number): Promise<{ status: string; message: string }> => {
    return fetchJson(`/admin/teachers/${teacherId}`, {
      method: 'DELETE',
    });
  },

  toggleTeacherActive: async (teacherId: number): Promise<{
    status: string;
    is_active: boolean;
    was_online?: boolean;
    message: string;
  }> => {
    return fetchJson(`/admin/teachers/${teacherId}/toggle-active`, {
      method: 'PATCH',
    });
  },

  setTeacherInitialPassword: async (new_password: string): Promise<{ status: string; message: string }> => {
    return fetchJson('/admin/teachers/set-initial-password', {
      method: 'POST',
      body: JSON.stringify({ new_password }),
    });
  },
};




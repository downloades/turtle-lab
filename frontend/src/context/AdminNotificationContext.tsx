import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { wsService } from '../services/ws';
import { api } from '../services/api';
import { formatTimeKST } from '../utils/date';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Award,
  Sparkles,
  Code,
  BookOpen,
  ShieldAlert,
  ShieldCheck,
  Copy,
  KeyRound,
  ChevronRight,
  X,
  LogOut,
  UserX,
  Users
} from 'lucide-react';

export interface EventLogItem {
  id: string;
  type: 'connect' | 'disconnect' | 'tab_blurred' | 'tab_focused' | 'run' | 'grade' | 'submit' | 'duplicate_attempt' | 'force_login' | 'step_enter' | 'admin_login' | 'admin_logout' | 'admin_force_logout' | 'student_force_logout' | 'security_alert' | 'paste_alert' | 'password_change' | 'password_reset' | 'teacher_alert';
  title: string;
  detail: string;
  timestamp: number;
  timeStr: string;
}

interface AdminNotificationContextType {
  notificationsEnabled: boolean;
  toggleNotifications: () => void;
  eventLogs: EventLogItem[];
  unreadCount: number;
  markAllAsRead: () => void;
  clearAllLogs: () => void;
  liveToasts: EventLogItem[];
  dismissToast: (id: string) => void;
}

const AdminNotificationContext = createContext<AdminNotificationContextType | undefined>(undefined);

export const AdminNotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { admin } = useAuth();

  // Notification ON/OFF toggle state (Default is ON; session-stored for page refresh / reloads)
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      const saved = sessionStorage.getItem('admin_toast_notifications_enabled');
      return saved !== null ? saved === 'true' : true;
    } catch (_) {
      return true;
    }
  });
  const notificationsEnabledRef = useRef(notificationsEnabled);

  useEffect(() => {
    notificationsEnabledRef.current = notificationsEnabled;
  }, [notificationsEnabled]);

  const [unreadCount, setUnreadCount] = useState(0);
  const [eventLogs, setEventLogs] = useState<EventLogItem[]>([]);
  const [liveToasts, setLiveToasts] = useState<EventLogItem[]>([]);
  const latestDbLogIdRef = useRef<number>(0);

  const toggleNotifications = () => {
    const next = !notificationsEnabled;
    setNotificationsEnabled(next);
    try {
      sessionStorage.setItem('admin_toast_notifications_enabled', String(next));
    } catch (_) {}
    if (!next) {
      setLiveToasts([]); // Immediately dismiss any active floating toasts
    }
  };

  const addLiveToast = (item: EventLogItem) => {
    // 최대 5개까지 동시 노출 (원래대로 5개 복원)
    setLiveToasts((prev) => [item, ...prev].slice(0, 5));
    // 4.5초 후 자동 소멸
    setTimeout(() => {
      setLiveToasts((prev) => prev.filter((t) => t.id !== item.id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setLiveToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const markAllAsRead = () => {
    setUnreadCount(0);
    try {
      if (latestDbLogIdRef.current > 0) {
        localStorage.setItem('turtle_admin_last_read_log_id', String(latestDbLogIdRef.current));
      }
    } catch (_) {}
  };

  const clearAllLogs = () => {
    setEventLogs([]);
    setUnreadCount(0);
    setLiveToasts([]);
  };

  // Sync logs and setup persistent websocket listener across all admin page transitions
  useEffect(() => {
    if (!admin) return;

    const syncLogs = () => {
      api.getEventLogs({ limit: 50 }).then((res) => {
        if (res.logs && res.logs.length > 0) {
          const highestId = Math.max(...res.logs.map((l) => l.id));
          latestDbLogIdRef.current = highestId;

          const savedLastReadId = localStorage.getItem('turtle_admin_last_read_log_id');
          if (savedLastReadId !== null) {
            const lastReadId = Number(savedLastReadId) || 0;
            const unread = res.logs.filter((l) => l.id > lastReadId).length;
            setUnreadCount(unread);
          } else {
            setUnreadCount(Math.min(res.logs.length, 9));
          }

          const initialItems: EventLogItem[] = res.logs.slice(0, 30).map((l) => {
            return {
              id: `db-${l.id}`,
              type: (l.event_type as any) || 'connect',
              title: l.title,
              detail: l.detail || '',
              timestamp: new Date(l.created_at).getTime() || Date.now(),
              timeStr: formatTimeKST(l.created_at),
            };
          });
          setEventLogs(initialItems);
        }
      }).catch(() => {});
    };

    syncLogs();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLogs();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    // Global persistent event subscription
    const unsubEvents = wsService.on('*', (event) => {
      if (!event || !event.type) return;
      const now = new Date();
      const timeStr = formatTimeKST(now);
      const id = Math.random().toString(36).substring(2, 9);

      let logItem: EventLogItem | null = null;
      const studentNum = (event.student_number || '').toString().trim();
      const studentNm = (event.student_name || '').toString().trim();
      const nameText = (studentNum && studentNm)
        ? `[${studentNum} ${studentNm}]`
        : studentNm
        ? `[${studentNm}]`
        : studentNum
        ? `[${studentNum}]`
        : '[학생]';

      const isSuperAdminUser = admin?.role === 'SUPERADMIN' || admin?.role === 'admin' || admin?.username === 'admin' || (admin && admin.role !== 'TEACHER');

      if (event.type === 'student_connected' || event.type === 'student_login_success') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'connect',
          title: event.title || `${nameText} 실습 접속 (로그인 성공)`,
          detail: event.detail || `새로운 실습 세션으로 연결되었습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_duplicate_attempt') {
        const ipText = event.client_ip ? ` (시도 IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'duplicate_attempt',
          title: event.title || `⚠️ ${nameText} 중복 접속 시도 감지`,
          detail: event.detail || `다른 기기/브라우저에서 로그인을 시도하고 있습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_force_login') {
        const ipText = event.client_ip ? ` (접속 IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'force_login',
          title: event.title || `🔄 ${nameText} 새 기기 강제 전환 로그인 성공`,
          detail: event.detail || `기존 세션을 종료시키고 새 기기에서 정상 로그인 성공했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_login_approval_approved') {
        const ipText = event.client_ip ? ` (접속 IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'force_login',
          title: event.title || `✅ ${nameText} 새 기기 승인 전환 로그인 성공`,
          detail: event.detail || `기존 기기에서 접속을 승인하여 새 기기에서 정상 로그인 성공했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_login_approval_rejected') {
        const ipText = event.client_ip ? ` (시도 IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'security_alert',
          title: event.title || `🚫 ${nameText} 중복 로그인 승인 거부 (본인 차단)`,
          detail: event.detail || `기존 기기에서 다른 기기의 로그인 승인 요청을 직접 거부(차단)했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_login_approval_cancelled') {
        const ipText = event.client_ip ? ` (시도 IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'duplicate_attempt',
          title: event.title || `↩️ ${nameText} 중복 로그인 요청 취소`,
          detail: event.detail || `다른 기기에서의 로그인 승인 대기 요청을 본인이 스스로 취소했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_activity_switch') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const actDesc = event.prev_title && event.prev_title !== event.activity_title
          ? `[${event.prev_title}] ➔ [${event.activity_title}]`
          : `[${event.activity_title || ''}]`;
        logItem = {
          id,
          type: 'step_enter',
          title: event.title || `📚 ${nameText} 활동 전환`,
          detail: event.detail || `실습 활동을 ${actDesc}(으)로 전환했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_tab_blurred') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'tab_blurred',
          title: `🚨 ${nameText} 실습 화면 이탈 (딴짓 감지)`,
          detail: `다른 프로그램 또는 다른 탭(인스타/유튜브 등)으로 화면을 전환했습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_tab_focused') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const durTitle = event.away_duration_formatted ? ` (${event.away_duration_formatted} 이탈 후 복귀)` : '';
        const durDetail = event.away_duration_formatted ? ` (총 이탈 시간: ${event.away_duration_formatted})` : '';
        logItem = {
          id,
          type: 'tab_focused',
          title: `🟢 ${nameText} 실습 화면 복귀${durTitle}`,
          detail: `Python Lab 실습 화면으로 다시 돌아왔습니다.${durDetail}${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_disconnected') {
        const isLogout = event.reason === 'logout';
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        logItem = {
          id,
          type: 'disconnect',
          title: isLogout ? `🚪 ${nameText} 학생 로그아웃` : `${nameText} 접속 종료`,
          detail: isLogout
            ? `학생이 직접 로그아웃하여 실습 세션이 종료되었습니다.${ipText}`
            : `브라우저 창을 닫아 세션이 종료되었습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_run') {
        const cleanTitle = event.lesson_clean_title || event.lesson_title || '';
        const orderText = event.lesson_order ? `${event.lesson_order}단계` : '';
        const stepDesc = orderText && cleanTitle ? `${orderText}: ${cleanTitle}` : (orderText || cleanTitle || '코드');
        const runCount = event.run_count || 1;
        logItem = {
          id,
          type: 'run',
          title: `${nameText} 코드 실행 (${runCount}회차)`,
          detail: `[${stepDesc}] ${runCount}회차 코드를 실행했습니다.`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_graded') {
        const cleanTitle = event.lesson_clean_title || event.lesson_title || '';
        const orderText = event.lesson_order ? `${event.lesson_order}단계` : '';
        const stepDesc = orderText && cleanTitle ? `${orderText}: ${cleanTitle}` : (orderText || cleanTitle || '과제');
        const runCount = event.run_count || 1;
        const gradeText = event.passed ? `🎉 ${event.score}점 (통과 완료!)` : `⚠️ ${event.score}점 (보완 필요)`;
        logItem = {
          id,
          type: 'grade',
          title: `${nameText} 과제 채점 (${runCount}회차)`,
          detail: `[${stepDesc}] ${gradeText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_step_enter') {
        const cleanTitle = event.lesson_clean_title || event.lesson_title || '';
        const orderText = event.lesson_order ? `${event.lesson_order}단계` : '';
        const stepDesc = orderText && cleanTitle ? `${orderText}: ${cleanTitle}` : (orderText || cleanTitle || '문제');
        logItem = {
          id,
          type: 'step_enter',
          title: `${nameText} ${orderText ? `${orderText} ` : ''}실습 진입`,
          detail: `[${stepDesc}] 문제 실습을 시작했습니다.`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'admin_login') {
        const isSuper = event.role === 'SUPERADMIN' || event.is_superadmin || event.username === 'admin';
        const ipText = event.client_ip ? ` (접속 IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'admin_login',
          title: isSuper ? '👑 최고 관리자 로그인' : `👨‍🏫 일반 교사 [ ${teacherName} ] 로그인`,
          detail: isSuper
            ? `최고 관리자 [ admin ] 시스템 총괄 관리자 로그인 성공${ipText}`
            : `일반 교사 [ ${teacherName} (${event.username}) ] 수업 지도 로그인 성공${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'ip_lockout_alert') {
        logItem = {
          id,
          type: 'security_alert',
          title: event.title || '🚨 네트워크 IP 로그인 차단 (2분당 250회 초과)',
          detail: event.detail || '2분(120초)간 로그인 시도가 250회를 초과하여 로그인이 일시 차단되었습니다. (대시보드 하단에서 즉시 해제 가능)',
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'ip_lockout_cleared') {
        logItem = {
          id,
          type: 'security_alert',
          title: event.title || '✅ IP 차단 및 로그인 잠금 해제됨',
          detail: event.detail || '선생님에 의해 IP 차단 및 모든 로그인 잠금이 정상 해제되었습니다.',
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'security_alert') {
        logItem = {
          id,
          type: 'security_alert',
          title: event.title || '🚨 보안 경보',
          detail: event.detail || '로그인 연속 실패 또는 비정상적인 접근이 감지되었습니다.',
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'paste_alert') {
        // 에디터 내 단순 복붙 알림은 교사 수업 방해 방지를 위해 토스트 및 알림 생성 제외
        return;
      } else if (event.type === 'paste_blocked_alert') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const orderText = event.lesson_order ? `${event.lesson_order}번 문제 ` : '';
        const linesCount = event.lines_count || 1;
        const charsCount = event.chars_count || 0;
        logItem = {
          id,
          type: 'security_alert',
          title: `🛡️ ${nameText} ${orderText}외부 코드 붙여넣기 차단됨 (${charsCount}자)`,
          detail: `외부(ChatGPT/웹/메모장)에서 복사된 코드 붙여넣기를 감지하여 원천 차단했습니다. (총 ${linesCount}줄, ${charsCount}자)${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };

      } else if (event.type === 'password_change') {
        const isSuper = event.role === 'SUPERADMIN' || event.is_superadmin || event.username === 'admin';
        const ipText = event.client_ip ? ` (접속 IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'password_change',
          title: event.title || (isSuper ? '🔑 👑 최고 관리자 비밀번호 변경' : `🔑 👨‍🏫 일반 교사 [ ${teacherName} ] 비밀번호 변경`),
          detail: event.detail || (isSuper ? `최고 관리자 [ admin ] 계정의 비밀번호가 성공적으로 변경되었습니다.${ipText}` : `일반 교사 [ ${teacherName} (${event.username}) ] 계정의 비밀번호가 성공적으로 변경되었습니다.${ipText}`),
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'password_reset') {
        const ipText = event.client_ip ? ` (요청 IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'password_reset',
          title: event.title || `🔄 👨‍🏫 일반 교사 [ ${teacherName} ] 비밀번호 재발급`,
          detail: event.detail || `최고 관리자에 의해 [ ${teacherName} (${event.username}) ] 계정의 비밀번호가 새로 재발급되었습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'admin_logout') {
        const isSuper = event.role === 'SUPERADMIN' || event.is_superadmin || event.username === 'admin';
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'admin_logout',
          title: event.title || (isSuper ? '👑 최고 관리자 로그아웃' : `🚪 👨‍🏫 일반 교사 [ ${teacherName} ] 로그아웃`),
          detail: event.detail || (isSuper
            ? `최고 관리자 [ admin ] 계정이 안전하게 로그아웃되었습니다.${ipText}`
            : `일반 교사 [ ${teacherName} (${event.username}) ] 수업 지도 계정이 로그아웃되었습니다.${ipText}`),
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'admin_disconnected') {
        const isSuper = event.role === 'SUPERADMIN' || event.is_superadmin || event.username === 'admin';
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'admin_logout',
          title: event.title || (isSuper ? '👑 최고 관리자 접속 종료 (탭 닫음)' : `🚪 👨‍🏫 일반 교사 [ ${teacherName} ] 접속 종료 (탭 닫음)`),
          detail: event.detail || (isSuper
            ? `최고 관리자 [ admin ]가 브라우저 탭을 닫아 세션이 종료되었습니다.${ipText}`
            : `일반 교사 [ ${teacherName} (${event.username}) ]가 브라우저 탭을 닫아 세션이 종료되었습니다.${ipText}`),
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'admin_force_logout') {
        const isSuper = event.role === 'SUPERADMIN' || event.is_superadmin || event.username === 'admin';
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const teacherName = event.name && event.name !== event.username ? `${event.name} 선생님` : (event.username || '교사');
        logItem = {
          id,
          type: 'admin_force_logout',
          title: event.title || (isSuper ? '🚨 👑 최고 관리자 강제 로그아웃' : `🚨 👨‍🏫 일반 교사 [ ${teacherName} ] 강제 로그아웃`),
          detail: event.detail || `이중 접속 또는 계정 상태 변경으로 세션이 강제 종료되었습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'student_force_logout') {
        const ipText = event.client_ip ? ` (IP: ${event.client_ip})` : '';
        const targetText = event.all ? '전체 학생 일괄' : nameText;
        logItem = {
          id,
          type: 'student_force_logout',
          title: event.title || `🚨 ${targetText} 강제 로그아웃`,
          detail: event.detail || `관리자/교사 명령에 의해 실습 세션이 강제 종료되었습니다.${ipText}`,
          timestamp: Date.now(),
          timeStr,
        };
      } else if (event.type === 'teacher_status_changed' && event.teacher_id) {
        if (event.is_active !== undefined) {
          logItem = {
            id,
            type: 'teacher_alert',
            title: event.is_active ? '✅ 👨‍🏫 교사 계정 활성화' : '🚨 👨‍🏫 교사 계정 일시 정지 (강제 로그아웃)',
            detail: event.is_active
              ? `교사 계정이 정상 활성화되어 실습 지도가 가능합니다.`
              : `교사 계정이 일시 정지되어 기존 접속이 강제 종료되었습니다.`,
            timestamp: Date.now(),
            timeStr,
          };
        }
      }

      if (logItem) {
        setEventLogs((prev) => [logItem!, ...prev].slice(0, 30));
        setUnreadCount((c) => c + 1);
        if (notificationsEnabledRef.current) {
          addLiveToast(logItem);
        }
      }
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      unsubEvents();
    };
  }, [admin]);

  return (
    <AdminNotificationContext.Provider
      value={{
        notificationsEnabled,
        toggleNotifications,
        eventLogs,
        unreadCount,
        markAllAsRead,
        clearAllLogs,
        liveToasts,
        dismissToast,
      }}
    >
      {children}

      {/* Global Real-time Floating Activity Toasts (Bottom Right, compact, behind modal backdrops z-30) */}
      {admin && (
        <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-30 flex flex-col space-y-2 max-w-[340px] sm:max-w-[370px] w-full pointer-events-none">
          {liveToasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto p-2.5 sm:p-3 rounded-xl border shadow-xl backdrop-blur-md animate-in slide-in-from-bottom-5 duration-200 transition-all flex items-start space-x-2.5 select-none ${
                toast.type === 'connect' || toast.type === 'tab_focused'
                  ? 'bg-slate-900/95 border-emerald-500/60 shadow-emerald-950/40 text-emerald-300'
                  : toast.type === 'tab_blurred'
                  ? 'bg-slate-900/95 border-rose-500/80 shadow-rose-950/50 text-rose-300'
                  : toast.type === 'security_alert'
                  ? 'bg-slate-900/95 border-rose-500 shadow-rose-950/70 text-rose-300 ring-1 ring-rose-500/50 animate-pulse'
                  : toast.type === 'paste_alert'
                  ? 'bg-slate-900/95 border-cyan-500/80 shadow-cyan-950/50 text-cyan-300'
                  : toast.type === 'duplicate_attempt'
                  ? 'bg-slate-900/95 border-amber-500/80 shadow-amber-950/50 text-amber-300'
                  : toast.type === 'force_login'
                  ? 'bg-slate-900/95 border-purple-500/80 shadow-purple-950/50 text-purple-300'
                  : toast.type === 'admin_login'
                  ? toast.title.includes('최고 관리자')
                    ? 'bg-slate-900/95 border-amber-500/80 shadow-amber-950/50 text-amber-300'
                    : 'bg-slate-900/95 border-indigo-500/80 shadow-indigo-950/50 text-indigo-300'
                  : toast.type === 'admin_logout'
                  ? toast.title.includes('최고 관리자')
                    ? 'bg-slate-900/95 border-amber-600/90 shadow-amber-950/60 text-amber-300 ring-1 ring-amber-500/30'
                    : 'bg-slate-900/95 border-slate-700/90 shadow-slate-950/60 text-slate-300'
                  : toast.type === 'admin_force_logout'
                  ? 'bg-slate-900/95 border-rose-500 shadow-rose-950/70 text-rose-300 ring-1 ring-rose-500/50 animate-pulse'
                  : toast.type === 'student_force_logout'
                  ? 'bg-slate-900/95 border-purple-500/80 shadow-purple-950/50 text-purple-300'
                  : toast.type === 'teacher_alert'
                  ? 'bg-slate-900/95 border-cyan-500/80 shadow-cyan-950/50 text-cyan-300'
                  : toast.type === 'password_change'
                  ? toast.title.includes('최고 관리자')
                    ? 'bg-slate-900/95 border-amber-500/90 shadow-amber-950/60 text-amber-300 ring-1 ring-amber-500/40'
                    : 'bg-slate-900/95 border-indigo-500/90 shadow-indigo-950/60 text-indigo-300 ring-1 ring-indigo-500/40'
                  : toast.type === 'password_reset'
                  ? 'bg-slate-900/95 border-purple-500/90 shadow-purple-950/60 text-purple-300 ring-1 ring-purple-500/40'
                  : toast.type === 'disconnect'
                  ? 'bg-slate-900/95 border-rose-500/60 shadow-rose-950/40 text-rose-300'
                  : toast.type === 'grade'
                  ? 'bg-slate-900/95 border-amber-500/60 shadow-amber-950/40 text-amber-300'
                  : toast.type === 'submit'
                  ? 'bg-slate-900/95 border-indigo-500/60 shadow-indigo-950/40 text-indigo-300'
                  : 'bg-slate-900/95 border-cyan-500/60 shadow-cyan-950/40 text-cyan-300'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                  toast.type === 'connect' || toast.type === 'tab_focused'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : toast.type === 'tab_blurred'
                    ? 'bg-rose-500/25 text-rose-400'
                    : toast.type === 'security_alert'
                    ? 'bg-rose-500/30 text-rose-300 border border-rose-500/50'
                    : toast.type === 'paste_alert'
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                    : toast.type === 'duplicate_attempt'
                    ? 'bg-amber-500/20 text-amber-400'
                    : toast.type === 'force_login'
                    ? 'bg-purple-500/20 text-purple-400'
                    : toast.type === 'admin_login'
                    ? toast.title.includes('최고 관리자')
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                    : toast.type === 'admin_logout'
                    ? toast.title.includes('최고 관리자')
                      ? 'bg-amber-500/25 text-amber-400 border border-amber-500/50'
                      : 'bg-slate-700/40 text-slate-300 border border-slate-600/50'
                    : toast.type === 'admin_force_logout'
                    ? 'bg-rose-500/30 text-rose-300 border border-rose-500/50'
                    : toast.type === 'student_force_logout'
                    ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40'
                    : toast.type === 'teacher_alert'
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                    : toast.type === 'password_change'
                    ? toast.title.includes('최고 관리자')
                      ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50'
                      : 'bg-indigo-500/25 text-indigo-300 border border-indigo-500/50'
                    : toast.type === 'password_reset'
                    ? 'bg-purple-500/25 text-purple-300 border border-purple-500/50'
                    : toast.type === 'disconnect'
                    ? 'bg-rose-500/20 text-rose-400'
                    : toast.type === 'grade'
                    ? 'bg-amber-500/20 text-amber-400'
                    : toast.type === 'submit'
                    ? 'bg-indigo-500/20 text-indigo-400'
                    : toast.type === 'step_enter'
                    ? 'bg-blue-500/20 text-blue-400'
                    : 'bg-cyan-500/20 text-cyan-400'
                }`}
              >
                {(toast.type === 'connect' || toast.type === 'tab_focused') && <CheckCircle2 className="w-3.5 h-3.5" />}
                {toast.type === 'security_alert' && <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
                {toast.type === 'paste_alert' && <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                {(toast.type === 'duplicate_attempt' || toast.type === 'tab_blurred') && <AlertTriangle className="w-3.5 h-3.5" />}
                {toast.type === 'force_login' && <RotateCcw className="w-3.5 h-3.5" />}
                {toast.type === 'admin_login' && (
                  toast.title.includes('최고 관리자') ? <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> : <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                )}
                {toast.type === 'admin_logout' && (
                  toast.title.includes('최고 관리자') ? <LogOut className="w-3.5 h-3.5 text-amber-400" /> : <LogOut className="w-3.5 h-3.5 text-slate-300" />
                )}
                {toast.type === 'admin_force_logout' && <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
                {toast.type === 'student_force_logout' && <UserX className="w-3.5 h-3.5 text-purple-400" />}
                {toast.type === 'teacher_alert' && <Users className="w-3.5 h-3.5 text-cyan-400" />}
                {toast.type === 'password_change' && (
                  toast.title.includes('최고 관리자') ? <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> : <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                )}
                {toast.type === 'password_reset' && <RotateCcw className="w-3.5 h-3.5 text-purple-400" />}
                {toast.type === 'disconnect' && <AlertCircle className="w-3.5 h-3.5" />}
                {toast.type === 'grade' && <Award className="w-3.5 h-3.5" />}
                {toast.type === 'submit' && <Sparkles className="w-3.5 h-3.5" />}
                {toast.type === 'run' && <Code className="w-3.5 h-3.5" />}
                {toast.type === 'step_enter' && <BookOpen className="w-3.5 h-3.5" />}
              </div>
              <div className="flex-1 min-w-0 pr-0.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-white truncate leading-tight">{toast.title}</h4>
                  <span className="text-[10px] text-slate-400 font-mono ml-1.5 shrink-0">{toast.timeStr}</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5 leading-snug line-clamp-2 break-all font-normal">
                  {toast.detail}
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-white p-0.5 rounded hover:bg-slate-800 transition cursor-pointer shrink-0 ml-1"
                title="알림 닫기"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

    </AdminNotificationContext.Provider>
  );
};

export const useAdminNotification = () => {
  const context = useContext(AdminNotificationContext);
  if (!context) {
    throw new Error('useAdminNotification must be used within an AdminNotificationProvider');
  }
  return context;
};

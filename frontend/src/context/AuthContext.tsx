import React, { createContext, useContext, useState, useEffect } from 'react';
import { Student, AdminUser } from '../types';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { LogOut } from 'lucide-react';

interface AuthContextType {
  student: Student | null;
  admin: AdminUser | null;
  loading: boolean;
  loginStudent: (student_number: string, name: string, force?: boolean) => Promise<Student>;
  logoutStudent: () => Promise<void>;
  loginAdmin: (token: string, user: AdminUser) => void;
  logoutAdmin: () => void;
  forcedLogoutNotice: string | null;
  dismissForcedLogoutNotice: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface ForcedLogoutNoticeInfo {
  title: string;
  message: string;
  isSuspended: boolean;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [student, setStudent] = useState<Student | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [forcedLogoutNotice, setForcedLogoutNotice] = useState<ForcedLogoutNoticeInfo | null>(null);

  useEffect(() => {
    const initAuth = async () => {
      // 1. Check Admin Token (Must exist in sessionStorage for this tab)
      const adminToken = sessionStorage.getItem('turtle_admin_token');
      if (adminToken) {
        try {
          const adminMe = await api.getAdminMe();
          setAdmin(adminMe);
          wsService.connect(adminToken, 'admin');
        } catch (_) {
          sessionStorage.removeItem('turtle_admin_token');
          setAdmin(null);
        }
      } else {
        setAdmin(null);
      }

      // 2. Check Student Session (Must exist in sessionStorage for this tab)
      const studentSessionToken = sessionStorage.getItem('turtle_student_session');
      if (studentSessionToken) {
        try {
          const studentMe = await api.getStudentMe();
          setStudent(studentMe);
          wsService.connect(studentSessionToken, 'student');
        } catch (_) {
          sessionStorage.removeItem('turtle_student_session');
          setStudent(null);
        }
      } else {
        setStudent(null);
      }

      setLoading(false);
    };

    initAuth();

    const unsubForceLogout = wsService.on('force_logout', (data: any) => {
      const reason = data.reason || '다른 기기 또는 브라우저에서 로그인하여 접속이 종료되었습니다.';
      const isSuspended = Boolean(data.suspended) || reason.includes('정지') || reason.includes('비활성화');
      if (isSuspended) {
        sessionStorage.setItem('turtle_admin_suspended_msg', reason);
      }
      setForcedLogoutNotice({
        title: data.title || (isSuspended ? '🚨 계정 일시 정지 안내' : '접속 종료 안내 (강제 로그아웃)'),
        message: reason,
        isSuspended,
      });
      api.studentLogout().catch(() => {});
      api.adminLogout().catch(() => {});
      sessionStorage.removeItem('turtle_student_session');
      sessionStorage.removeItem('turtle_admin_token');
      setStudent(null);
      setAdmin(null);
      wsService.disconnect();
    });

    return () => {
      unsubForceLogout();
      wsService.disconnect();
    };
  }, []);

  const loginStudent = async (student_number: string, name: string, force: boolean = false): Promise<Student> => {
    const s = await api.studentLogin(student_number, name, force);
    setStudent(s);
    setForcedLogoutNotice(null);
    const sessionToken = sessionStorage.getItem('turtle_student_session');
    if (sessionToken) {
      wsService.connect(sessionToken, 'student');
    }
    return s;
  };

  const logoutStudent = async () => {
    try {
      await api.studentLogout();
    } catch (_) {}
    sessionStorage.removeItem('turtle_student_session');
    setStudent(null);
    wsService.disconnect();
    window.location.href = '/';
  };

  const loginAdmin = (token: string, user: AdminUser) => {
    sessionStorage.setItem('turtle_admin_token', token);
    setAdmin(user);
    wsService.connect(token, 'admin');
  };

  const logoutAdmin = () => {
    api.adminLogout().catch(() => {});
    try {
      Object.keys(sessionStorage).forEach((key) => {
        if (key.startsWith('admin_') || key.startsWith('turtle_admin_')) {
          sessionStorage.removeItem(key);
        }
      });
    } catch {}
    setAdmin(null);
    wsService.disconnect();
    window.location.href = '/admin';
  };

  const dismissForcedLogoutNotice = () => {
    const isCurrentAdmin = window.location.pathname.startsWith('/admin');
    setForcedLogoutNotice(null);
    if (isCurrentAdmin) {
      window.location.href = '/admin';
    } else {
      window.location.href = '/';
    }
  };

  return (
    <AuthContext.Provider
      value={{
        student,
        admin,
        loading,
        loginStudent,
        logoutStudent,
        loginAdmin,
        logoutAdmin,
        forcedLogoutNotice: forcedLogoutNotice ? forcedLogoutNotice.message : null,
        dismissForcedLogoutNotice,
      }}
    >
      {children}

      {/* Global Forced Logout Modal Notice (Enlarged 1.5x) */}
      {forcedLogoutNotice && (
        <div className="fixed inset-0 z-[99999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 select-none animate-in fade-in duration-200">
          <div className="bg-slate-900 border-2 border-rose-500/80 rounded-3xl max-w-xl w-full p-8 sm:p-9 shadow-2xl relative text-left space-y-6">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-400 shrink-0 shadow-lg">
                <LogOut className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {forcedLogoutNotice.title}
                </h3>
                <p className="text-sm text-rose-400 font-bold mt-0.5">
                  {forcedLogoutNotice.isSuspended ? '관리자 권한에 의해 계정이 일시 정지되었습니다.' : '세션 연결이 종료되었습니다.'}
                </p>
              </div>
            </div>

            <div className="p-5 bg-slate-950/90 border border-slate-800 rounded-2xl space-y-2.5">
              <p className="text-base font-bold text-slate-100 leading-relaxed">
                {forcedLogoutNotice.message}
              </p>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {forcedLogoutNotice.isSuspended 
                  ? '현재 계정은 정지 상태이므로 다시 로그인할 수 없습니다. 최고 관리자에게 문의하세요.' 
                  : '현재 기기의 로그인이 해제되었습니다. 다시 이용하시려면 새롭게 로그인해주세요.'}
              </p>
            </div>

            <button
              type="button"
              onClick={dismissForcedLogoutNotice}
              className="w-full py-4 bg-rose-600 hover:bg-rose-500 text-white text-base font-black rounded-2xl shadow-xl shadow-rose-600/30 transition flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>확인 (로그인 화면으로 이동)</span>
            </button>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

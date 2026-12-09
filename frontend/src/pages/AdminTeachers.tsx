import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { Navbar } from '../components/Navbar';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Teacher } from '../types';
import { 
  Users, UserPlus, KeyRound, Trash2, CheckCircle2, 
  AlertTriangle, Copy, Check, ShieldCheck, Power, RefreshCw, X,
  Clock, ShieldAlert, Sparkles, UserCheck, Activity as ActivityIcon, Lock
} from 'lucide-react';
import { splitDateTimeKST } from '../utils/date';
import { navigate } from '../App';
import { AdminSecurityPanel } from '../components/AdminSecurityPanel';
import { AdminServerStatusView } from '../components/AdminServerStatusView';
import { NoticeModal, NoticeModalState } from '../components/AppDialogModal';

export type AdminTab = 'teachers' | 'network' | 'server';

interface AdminTeachersProps {
  initialTab?: AdminTab;
}

const generateDefaultTeacherPassword = (): string => {
  const chars = 'abcdefghjkmnpqrstuvwxyz';
  const specials = ['!', '@', '#', '$', '%', '^', '&', '*'];
  const digits = Math.floor(1000 + Math.random() * 9000);
  const char = chars[Math.floor(Math.random() * chars.length)];
  const special = specials[Math.floor(Math.random() * specials.length)];
  return `teach${digits}${char}${special}`;
};

export const AdminTeachers: React.FC<AdminTeachersProps> = ({ initialTab = 'teachers' }) => {
  const { admin } = useAuth();

  // Resolve initial tab from query param or prop
  const getInitialTab = (): AdminTab => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param === 'network' || param === 'server' || param === 'teachers') {
        return param;
      }
    }
    return initialTab;
  };

  const [activeTab, setActiveTab] = useState<AdminTab>(getInitialTab);

  // Sync active tab with URL query parameter changes triggered by Navbar or browser history
  useEffect(() => {
    const handleUrlChange = () => {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param === 'network' || param === 'server' || param === 'teachers') {
        setActiveTab(param);
      } else {
        setActiveTab('teachers');
      }
    };
    window.addEventListener('popstate', handleUrlChange);
    return () => window.removeEventListener('popstate', handleUrlChange);
  }, []);


  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherCount, setTeacherCount] = useState<number>(0);
  const [maxLimit, setMaxLimit] = useState<number>(10);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);


  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newUsername, setNewUsername] = useState<string>('');
  const [newName, setNewName] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>(generateDefaultTeacherPassword());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Initial / Temp Password Display Modal (Enlarged 1.5x)
  const [pwdModal, setPwdModal] = useState<{
    isOpen: boolean;
    title: string;
    username: string;
    name: string;
    passwordText: string;
    message: string;
    teacherId?: number;
  } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  // Confirmation Modal (Enlarged 1.5x)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    cancelText?: string;
    isDanger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // In-app notice modal state for security panel feedback
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);

  const fetchTeachers = async (showSpinner: boolean = true) => {
    try {
      // Only show full loading spinner if we don't have any teachers loaded yet
      if (showSpinner && teachers.length === 0) setLoading(true);
      setError(null);
      const res = await api.getTeachers();
      setTeachers(res.teachers);
      setTeacherCount(res.teacher_count);
      setMaxLimit(res.max_limit || 10);
    } catch (err: any) {
      setError(err.message || '교사 계정 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Only superadmin can access this page
    if (admin && admin.role !== 'SUPERADMIN' && admin.username !== 'admin') {
      navigate('/admin/dashboard');
      return;
    }
    fetchTeachers(true);
  }, [admin]);

  // Real-time WebSocket listener for instant online/offline/status updates ("딱딱 뜸")
  useEffect(() => {
    const unsubStatus = wsService.on('teacher_status_changed', (data: any) => {
      if (!data || data.teacher_id === undefined) return;
      setTeachers((prev) =>
        prev.map((t) => {
          if (t.id === data.teacher_id) {
            return {
              ...t,
              is_online: data.is_online !== undefined ? Boolean(data.is_online) : t.is_online,
              client_ip: data.client_ip !== undefined ? data.client_ip : t.client_ip,
              is_active: data.is_active !== undefined ? Boolean(data.is_active) : t.is_active,
            };
          }
          return t;
        })
      );
    });

    const unsubAdminLogin = wsService.on('admin_login', () => fetchTeachers(false));
    const unsubAdminLogout = wsService.on('admin_logout', () => fetchTeachers(false));
    const unsubAdminForceLogout = wsService.on('admin_force_logout', () => fetchTeachers(false));
    const unsubTeacherList = wsService.on('teacher_list_updated', () => fetchTeachers(false));

    return () => {
      unsubStatus();
      unsubAdminLogin();
      unsubAdminLogout();
      unsubAdminForceLogout();
      unsubTeacherList();
    };
  }, []);

  // 1-second continuous real-time background sync
  useEffect(() => {
    const timer = setInterval(() => {
      fetchTeachers(false);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const handleOpenCreateModal = () => {
    setNewUsername('');
    setNewName('');
    setNewPassword(generateDefaultTeacherPassword());
    setShowCreateModal(true);
  };

  const handleRequestCloseCreateModal = () => {
    if (newName.trim() || newUsername.trim()) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 교사 계정 등록 취소 확인',
        message: '입력 중인 교사 계정 정보가 저장되지 않았습니다.\n저장하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (저장 안 함)',
        cancelText: '계속 작성',
        isDanger: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowCreateModal(false);
          setNewName('');
          setNewUsername('');
        }
      });
    } else {
      setShowCreateModal(false);
    }
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newName.trim()) {
      alert('아이디와 선생님 성함을 입력해주세요.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await api.createTeacher({
        username: newUsername.trim(),
        name: newName.trim(),
        password: newPassword.trim() || undefined,
      });

      setShowCreateModal(false);
      setNewUsername('');
      setNewName('');
      setNewPassword('');

      // Show password notification modal (1.5x larger)
      if (res.initial_password) {
        setPwdModal({
          isOpen: true,
          title: '🎉 교사 계정 등록 완료',
          username: res.teacher.username,
          name: res.teacher.name || res.teacher.username,
          passwordText: res.initial_password,
          message: '선생님 계정이 성공적으로 등록되었습니다. 아래 초기 비밀번호를 해당 선생님께 전달해주세요. 해당 선생님은 첫 로그인 시 새 비밀번호로 변경해야 합니다.',
        });
      }

      await fetchTeachers(false);
    } catch (err: any) {
      alert(err.message || '교사 계정 생성에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const cleanTeacherName = (name?: string | null, username?: string) => {
    const raw = (name || username || '').trim();
    return raw.replace(/^\[+/, '').replace(/\]+$/, '').trim() || raw;
  };

  const handleResetPassword = (teacher: Teacher) => {
    const tName = cleanTeacherName(teacher.name, teacher.username);
    setConfirmModal({
      isOpen: true,
      title: '🔑 교사 비밀번호 재발급',
      message: `[${tName} (${teacher.username})] 선생님 계정의 비밀번호를 새로 재발급하시겠습니까?\n\n재발급 시 현재 접속 세션은 즉시 안전하게 강제 로그아웃 처리되며, 새 비밀번호를 복사할 수 있는 알림창이 나타납니다.`,
      confirmText: '새 비밀번호 재발급 진행',
      isDanger: false,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const res = await api.resetTeacherPassword(teacher.id);
          setPwdModal({
            isOpen: true,
            title: '🔑 교사 비밀번호 재발급 완료',
            username: res.username,
            name: res.name || res.username,
            passwordText: res.temp_password,
            teacherId: teacher.id,
            message: '새로운 무작위 비밀번호가 성공적으로 재발급되었습니다. 기존 세션은 강제 종료되었으며, 아래의 로그인 정보를 복사하여 해당 선생님께 전달해주세요.',
          });
          await fetchTeachers(false);
        } catch (err: any) {
          alert(err.message || '비밀번호 재발급에 실패했습니다.');
        }
      },
    });
  };

  const handleReResetInModal = async () => {
    if (!pwdModal?.teacherId) return;
    try {
      const res = await api.resetTeacherPassword(pwdModal.teacherId);
      setPwdModal((prev) => prev ? {
        ...prev,
        passwordText: res.temp_password,
        title: '🔑 새로운 비밀번호 재발급 완료',
        message: '매번 새로운 임시 비밀번호가 다시 발급되었습니다. 해당 선생님께 아래 비밀번호를 전달해주세요.',
      } : null);
      await fetchTeachers(false);
    } catch (err: any) {
      alert(err.message || '비밀번호 재발급에 실패했습니다.');
    }
  };

  const handleDeleteTeacher = (teacher: Teacher) => {
    const tName = cleanTeacherName(teacher.name, teacher.username);
    setConfirmModal({
      isOpen: true,
      title: '🗑️ 교사 계정 영구 삭제',
      message: `정말로 [${tName} (${teacher.username})] 선생님 계정을 영구 삭제하시겠습니까?\n\n삭제 즉시 해당 선생님의 세션이 종료되며, 다시 복구할 수 없습니다.`,
      confirmText: '계정 영구 삭제',
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          await api.deleteTeacher(teacher.id);
          await fetchTeachers(false);
        } catch (err: any) {
          alert(err.message || '교사 계정 삭제에 실패했습니다.');
        }
      },
    });
  };

  // Smart suspension logic:
  // If teacher is currently ONLINE: warn that they will be forcibly kicked out with a suspension popup.
  // If teacher is OFFLINE: standard quick confirmation.
  const handleToggleActiveClick = (teacher: Teacher) => {
    const tName = cleanTeacherName(teacher.name, teacher.username);
    if (teacher.is_active) {
      if (teacher.is_online) {
        setConfirmModal({
          isOpen: true,
          title: '⚠️ 접속 중인 교사 계정 정지 경고',
          message: `[${tName}] 선생님은 현재 시스템에 접속 중(온라인)입니다.\n\n계정을 정지하면 해당 선생님의 실시간 화면에 계정 정지 안내창이 팝업으로 표시되며, 즉시 강제 로그아웃 처리되고 재로그인이 차단됩니다.\n\n정말 지금 정지하시겠습니까?`,
          confirmText: '즉시 강제 종료 및 정지',
          isDanger: true,
          onConfirm: () => performToggleActive(teacher.id),
        });
      } else {
        setConfirmModal({
          isOpen: true,
          title: '교사 계정 일시 정지',
          message: `[${tName}] 선생님 계정을 일시 정지하시겠습니까?\n\n정지된 동안에는 해당 아이디로 로그인할 수 없습니다.`,
          confirmText: '계정 정지',
          isDanger: true,
          onConfirm: () => performToggleActive(teacher.id),
        });
      }
    } else {
      setConfirmModal({
        isOpen: true,
        title: '교사 계정 다시 활성화',
        message: `[${tName}] 선생님 계정을 다시 활성화하시겠습니까?\n\n활성화 즉시 다시 로그인이 가능해집니다.`,
        confirmText: '계정 활성화',
        isDanger: false,
        onConfirm: () => performToggleActive(teacher.id),
      });
    }
  };

  const performToggleActive = async (teacherId: number) => {
    setConfirmModal(null);
    try {
      const res = await api.toggleTeacherActive(teacherId);
      await fetchTeachers(false);
      const cleanMsg = (res.message || '교사 계정 상태가 성공적으로 변경되었습니다.')
        .replace(/\[+([^\]]+)\]+/g, '[$1]');
      setNoticeModal({
        isOpen: true,
        type: 'success',
        title: '계정 상태 변경 완료',
        message: cleanMsg,
      });
    } catch (err: any) {
      alert(err.message || '상태 변경에 실패했습니다.');
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if writeText rejected
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 w-full max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {activeTab === 'teachers' && (
          <>
            {/* Header Banner: Clean and proportionate */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-md flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center space-x-3">
                  <div className="p-2.5 rounded-xl bg-cyan-950 border border-cyan-800/80 text-cyan-400 shadow-sm">
                    <Users className="w-6 h-6" />
                  </div>
                  <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    교사 계정 관리
                  </h1>
                  <span className="text-xs bg-amber-950/80 text-amber-300 border border-amber-700/80 px-2.5 py-0.5 rounded-lg font-black tracking-wide shadow-sm">
                    👑 최고 관리자 전용
                  </span>
                </div>
            <div className="text-xs sm:text-sm text-slate-400 leading-relaxed pl-1 space-y-0.5">
              <div>최대 10명까지 수업을 진행할 일반 교사 계정을 등록 및 관리합니다.</div>
              <div>최고 관리자 계정은 교사 정원에 포함되지 않습니다.</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Real-time sync badge */}
            <div 
              className="bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-2 shadow-inner whitespace-nowrap shrink-0"
              title="1초 단위로 실시간 데이터가 자동 갱신됩니다."
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0 ring-2 ring-emerald-500/30" />
              <span className="text-emerald-400 text-xs font-bold whitespace-nowrap shrink-0">실시간 연동</span>
            </div>

            {/* Teacher Quota Display */}
            <div className="bg-slate-950 border border-slate-800 px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-2 shadow-inner whitespace-nowrap shrink-0">
              <span className="text-slate-400 text-xs whitespace-nowrap">등록 교사:</span>
              <span className={`font-mono text-sm sm:text-base font-black whitespace-nowrap ${teacherCount >= maxLimit ? 'text-rose-400' : 'text-cyan-300'}`}>
                {teacherCount} / {maxLimit}명
              </span>
            </div>

            {/* Create Teacher Button */}
            <button
              onClick={handleOpenCreateModal}
              disabled={teacherCount >= maxLimit}
              className="flex items-center space-x-1.5 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:hover:bg-cyan-600 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-md shadow-cyan-600/20 cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>교사 계정 등록</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 bg-rose-950/60 border border-rose-800/80 rounded-xl text-rose-300 text-xs sm:text-sm flex items-center space-x-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span className="font-semibold">{error}</span>
          </div>
        )}

        {/* Teachers Table Card: Compact, Clean, Balanced */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-950/95 text-slate-400 border-b border-slate-800 font-bold uppercase tracking-wider text-xs">
                  <th className="py-3 px-4 sm:px-5">선생님 이름 / 담당</th>
                  <th className="py-3 px-4 sm:px-5">아이디 [ID]</th>
                  <th className="py-3 px-4 sm:px-5">권한 등급</th>
                  <th className="py-3 px-4 sm:px-5">실시간 접속 상태</th>
                  <th className="py-3 px-4 sm:px-5">계정 상태</th>
                  <th className="py-3 px-4 sm:px-5">등록 일시</th>
                  <th className="py-3 px-4 sm:px-5 text-right">관리 작업</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                {teachers.map((t) => {
                  const isSuper = t.role === 'SUPERADMIN' || t.username === 'admin';
                  const dt = splitDateTimeKST(t.created_at);
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/40 transition">
                      {/* Column 1: Teacher Name / Role */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5 font-bold text-white">
                        <div className="flex items-center space-x-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${
                            isSuper 
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' 
                              : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40'
                          }`}>
                            {isSuper ? <ShieldCheck className="w-5 h-5" /> : <Users className="w-5 h-5" />}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-sm sm:text-base font-bold text-white tracking-tight">
                              {t.name || (isSuper ? '최고 관리자' : t.username)}
                            </span>
                            <span className="text-xs text-slate-400 font-medium">
                              {isSuper ? '시스템 총괄 관리' : '수업 지도 교사'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Username */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5 font-mono font-bold text-cyan-300 text-xs sm:text-sm">
                        {t.username}
                      </td>

                      {/* Column 3: Role Badge */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5">
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          isSuper 
                            ? 'bg-amber-950 text-amber-300 border border-amber-700/80' 
                            : 'bg-indigo-950 text-indigo-300 border border-indigo-700/80'
                        }`}>
                          {isSuper ? '최고 관리자' : '일반 교사'}
                        </span>
                      </td>

                      {/* Column 4: Real-time Online / Offline status */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5">
                        <div className="flex items-center space-x-2">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            t.is_online ? 'bg-emerald-400 animate-pulse ring-2 ring-emerald-500/30' : 'bg-slate-600'
                          }`} />
                          <span className={`font-bold text-xs sm:text-sm ${t.is_online ? 'text-emerald-300' : 'text-slate-500'}`}>
                            {t.is_online ? '접속 중 (온라인)' : '오프라인'}
                          </span>
                          {t.is_online && t.client_ip && (
                            <span className="text-xs text-cyan-300 font-mono font-bold bg-slate-950 px-2 py-0.5 rounded border border-cyan-800/60 shadow-inner">
                              {t.client_ip}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Column 5: Account Active / Suspended Status */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5">
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          t.is_active 
                            ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800' 
                            : 'bg-rose-950/80 text-rose-300 border border-rose-800'
                        }`}>
                          {t.is_active ? '정상 활성' : '비활성 (정지)'}
                        </span>
                      </td>

                      {/* Column 6: Created Date formatted as 년-월-일 / 시-분-초 */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5">
                        {dt ? (
                          <div className="flex flex-col text-xs font-mono font-bold leading-tight">
                            <span className="text-slate-200">{dt.date}</span>
                            <span className="text-slate-400 text-[11px] mt-0.5">{dt.time}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500 text-xs">-</span>
                        )}
                      </td>

                      {/* Column 7: Management Actions */}
                      <td className="py-3 sm:py-3.5 px-4 sm:px-5 text-right">
                        {isSuper ? (
                          <span className="text-xs text-slate-500 font-medium italic">기본 최고 관리자</span>
                        ) : (
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => handleResetPassword(t)}
                              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-white rounded-lg text-xs font-bold border border-slate-700 transition flex items-center space-x-1 cursor-pointer shadow-sm"
                              title="새 비밀번호 재발급 및 기존 접속 강제 로그아웃"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                              <span>비번 재발급</span>
                            </button>

                            <button
                              onClick={() => handleToggleActiveClick(t)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition flex items-center space-x-1 cursor-pointer shadow-sm ${
                                t.is_active
                                  ? 'bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 border-slate-700'
                                  : 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-800'
                              }`}
                              title={t.is_active ? '교사 계정 일시 정지' : '교사 계정 다시 활성화'}
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{t.is_active ? '정지' : '활성화'}</span>
                            </button>

                            <button
                              onClick={() => handleDeleteTeacher(t)}
                              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition cursor-pointer"
                              title="교사 계정 영구 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {teachers.length === 0 && !loading && (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-slate-500 text-sm">
                      등록된 교사 계정이 없습니다. 우측 상단의 [교사 계정 등록]을 눌러 추가해보세요.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
        )}

        {/* Tab 2: Network & Login Security */}
        {activeTab === 'network' && (
          <div className="animate-in fade-in duration-150">
            <AdminSecurityPanel onShowNotice={(m) => setNoticeModal(m)} />
          </div>
        )}

        {/* Tab 3: Server Status & Resource Monitoring */}
        {activeTab === 'server' && (
          <div className="animate-in fade-in duration-150">
            <AdminServerStatusView />
          </div>
        )}
      </main>

      {/* In-App Notice Modal */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />

      {/* 1. Create Teacher Modal (Clean visible initial password, copy blocked, enlarged 1.2x) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 md:p-8 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-cyan-500/80 rounded-3xl w-full max-w-[620px] max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header - Fixed */}
            <div className="flex items-center justify-between px-6 sm:px-8 py-4 sm:py-5 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3.5">
                <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-800 text-cyan-400 flex items-center justify-center shadow-inner shrink-0">
                  <UserPlus className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">신규 교사 계정 등록</h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-0.5">수업을 지도할 선생님 계정을 발급합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseCreateModal}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 cursor-pointer transition"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleCreateTeacher} className="flex-1 flex flex-col overflow-hidden min-h-0">
              {/* Body - Scrollable */}
              <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-5 space-y-4 sm:space-y-5">
                <div>
                  <label className="block text-sm sm:text-base font-bold text-slate-300 mb-1.5">
                    선생님 성함 / 담당 <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="예: 김치동 선생님 [정보 / 1학년]"
                    className="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-3 text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-medium transition"
                  />
                </div>

                <div>
                  <label className="block text-sm sm:text-base font-bold text-slate-300 mb-1.5">
                    교사 로그인 아이디 [ID] <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value.toLowerCase().trim())}
                    placeholder="예: teacher"
                    className="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-3 text-sm sm:text-base text-white font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-bold transition"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center space-x-2.5">
                      <label className="text-sm sm:text-base font-bold text-slate-300">
                        초기 비밀번호
                      </label>
                      <span className="text-xs bg-slate-800 text-amber-300 border border-amber-800/80 px-2.5 py-0.5 rounded-lg font-bold flex items-center space-x-1">
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>자동 발급</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewPassword(generateDefaultTeacherPassword())}
                      className="text-xs sm:text-sm text-cyan-400 hover:text-cyan-300 flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-cyan-950/60 border border-cyan-800 hover:bg-cyan-900 transition cursor-pointer font-bold"
                      title="클릭 시 새로운 무작위 비밀번호로 즉시 재발급합니다"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>새로 재발급</span>
                    </button>
                  </div>

                  <div 
                    className="relative select-none"
                    onCopy={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onCut={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <div 
                      className="w-full bg-slate-950/95 border border-slate-700/90 rounded-2xl px-4 py-3 text-sm sm:text-base text-cyan-300 font-mono font-bold flex items-center shadow-inner cursor-not-allowed select-none"
                      style={{ userSelect: 'none', WebkitUserSelect: 'none', MozUserSelect: 'none' }}
                    >
                      <Lock className="w-5 h-5 text-slate-500 mr-2.5 shrink-0 select-none" />
                      <span className="select-none tracking-wider pointer-events-none">{newPassword}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    🔒 보안 정책상 계정 등록 전 초기 비밀번호의 임의 수정 및 사전 복사가 차단됩니다. 하단 <strong>[교사 계정 등록 완료]</strong>를 누르면 1클릭 복사 안내창이 열립니다.
                  </p>
                </div>
              </div>

              {/* Footer - Fixed */}
              <div className="px-6 sm:px-8 py-4 border-t border-slate-800 flex items-center justify-end space-x-3 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseCreateModal}
                  className="px-5 py-2.5 sm:py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-2xl text-sm sm:text-base font-bold transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 sm:py-3 bg-cyan-600 hover:bg-cyan-500 text-white rounded-2xl text-sm sm:text-base font-bold transition shadow-md shadow-cyan-600/30 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? '계정 생성 중...' : '교사 계정 등록 완료'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Password Notification Modal (Enlarged 1.2x) */}
      {pwdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-8 bg-slate-950/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
          <div className="bg-slate-900 border-2 border-cyan-500/80 rounded-3xl w-full max-w-[620px] p-7 sm:p-8 shadow-2xl space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-cyan-950 border border-cyan-500/50 flex items-center justify-center mx-auto text-cyan-400 shadow-inner">
              <KeyRound className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{pwdModal.title}</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                {pwdModal.message}
              </p>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 text-left space-y-3 font-mono">
              <div className="flex justify-between items-center text-sm sm:text-base">
                <span className="text-slate-400 font-bold">아이디:</span>
                <span className="font-mono text-base sm:text-lg font-bold text-cyan-300 bg-slate-900 px-3 py-1 rounded-xl border border-slate-800">
                  {pwdModal.username}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm sm:text-base pt-2.5 border-t border-slate-800">
                <span className="text-slate-400 font-bold">초기 비밀번호:</span>
                <span className="font-mono text-xl sm:text-2xl font-bold text-cyan-300 bg-cyan-950/70 px-4 py-1.5 rounded-xl border border-cyan-700/80 tracking-wide">
                  {pwdModal.passwordText}
                </span>
              </div>
            </div>

            {pwdModal.teacherId && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={handleReResetInModal}
                  className="w-full py-2.5 px-4 bg-slate-950 hover:bg-slate-850 text-amber-300 hover:text-amber-200 border border-amber-800/80 rounded-2xl text-xs sm:text-sm font-bold transition flex items-center justify-center space-x-2 cursor-pointer shadow-inner"
                  title="이 비밀번호 대신 새로운 임시 비밀번호를 즉시 다시 생성합니다"
                >
                  <RefreshCw className="w-4 h-4 text-amber-400" />
                  <span>🔄 다른 새 비밀번호로 다시 생성 (즉시 재발급)</span>
                </button>
              </div>
            )}

            <div className="pt-1.5 flex items-center space-x-3">
              <button
                type="button"
                onClick={() => copyToClipboard(`아이디: ${pwdModal.username}\n초기 비밀번호: ${pwdModal.passwordText}`)}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-700/60 rounded-2xl text-sm sm:text-base font-bold transition flex items-center justify-center space-x-2 cursor-pointer shadow-sm"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
                <span>{copied ? '복사 완료!' : '정보 복사'}</span>
              </button>

              <button
                type="button"
                onClick={() => setPwdModal(null)}
                className="flex-1 py-3 bg-cyan-600 hover:bg-cyan-500 text-white rounded-2xl text-sm sm:text-base font-bold transition shadow-md shadow-cyan-600/30 cursor-pointer"
              >
                확인 (닫기)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Action Confirmation Modal (Enlarged 1.2x) */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl w-full max-w-[580px] p-7 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center space-x-3.5 pb-3.5 border-b border-slate-800">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-lg ${
                confirmModal.isDanger 
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/50' 
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/50'
              }`}>
                {confirmModal.isDanger ? <ShieldAlert className="w-6 h-6" /> : <KeyRound className="w-6 h-6" />}
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {confirmModal.title}
              </h3>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4.5 sm:p-5 space-y-2.5 font-medium shadow-inner">
              {confirmModal.message.split('\n\n').map((paragraph, idx) => (
                <p 
                  key={idx} 
                  className={idx === 0 
                    ? "text-base sm:text-lg font-bold text-white leading-snug" 
                    : "text-sm text-slate-300 leading-relaxed"
                  }
                >
                  {paragraph}
                </p>
              ))}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm sm:text-base font-bold transition cursor-pointer"
              >
                {confirmModal.cancelText || '취소'}
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className={`px-6 py-3 rounded-xl text-sm sm:text-base font-black transition shadow-lg cursor-pointer ${
                  confirmModal.isDanger
                    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                    : 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30 text-slate-950 font-black'
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

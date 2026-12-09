import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { Lock, User, ArrowRight, AlertCircle, ShieldCheck, Clock, ShieldAlert, LogOut, KeyRound, CheckCircle2, X } from 'lucide-react';
import { EyeIcon, EyeOffIcon } from '../components/EyeIcons';

export const AdminLogin: React.FC = () => {
  const { loginAdmin } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Suspended account modal state (shows modal popup instead of inline banner)
  const [disabledModal, setDisabledModal] = useState<{
    isOpen: boolean;
    username?: string;
    message: string;
  } | null>(() => {
    const msg = sessionStorage.getItem('turtle_admin_suspended_msg');
    if (msg) {
      sessionStorage.removeItem('turtle_admin_suspended_msg');
      return {
        isOpen: true,
        message: msg,
      };
    }
    return null;
  });



  // Forced Initial Password Change Modal State
  const [initialPwdModal, setInitialPwdModal] = useState<{
    token: string;
    username: string;
    role: string;
    name?: string | null;
  } | null>(null);
  const [newInitPassword, setNewInitPassword] = useState('');
  const [confirmInitPassword, setConfirmInitPassword] = useState('');
  const [showNewInitPwd, setShowNewInitPwd] = useState(false);
  const [showConfirmInitPwd, setShowConfirmInitPwd] = useState(false);
  const [initPwdError, setInitPwdError] = useState<string | null>(null);
  const [initPwdSubmitting, setInitPwdSubmitting] = useState(false);
  const [changeSuccessModal, setChangeSuccessModal] = useState<string | null>(null);

  const [clientIp, setClientIp] = useState<string | null>(null);

  // Persistent 180-second (3 minutes) lockout timer (resilient to Ctrl+R / F5 refresh)
  const [lockoutRemaining, setLockoutRemaining] = useState<number>(() => {
    const savedUntil = localStorage.getItem('turtle_admin_lockout_until');
    if (savedUntil) {
      const remainingMs = parseInt(savedUntil, 10) - Date.now();
      if (remainingMs > 0) {
        return Math.ceil(remainingMs / 1000);
      }
    }
    return 0;
  });

  // 1. Initial server lockout verification (syncs across all browsers / tabs / incognito windows on same IP)
  useEffect(() => {
    api.getAdminLockoutStatus().then((res) => {
      if (res.client_ip) setClientIp(res.client_ip);
      if (res.is_locked && res.remaining_seconds > 0) {
        setLockoutRemaining(res.remaining_seconds);
        localStorage.setItem('turtle_admin_lockout_until', (Date.now() + res.remaining_seconds * 1000).toString());
      } else {
        const savedUntil = localStorage.getItem('turtle_admin_lockout_until');
        if (!savedUntil || parseInt(savedUntil, 10) <= Date.now()) {
          setLockoutRemaining(0);
          localStorage.removeItem('turtle_admin_lockout_until');
        }
      }
    }).catch(() => {});
  }, []);

  // 2. Local 1-second countdown
  useEffect(() => {
    if (lockoutRemaining <= 0) {
      localStorage.removeItem('turtle_admin_lockout_until');
      return;
    }
    const timer = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          localStorage.removeItem('turtle_admin_lockout_until');
          setError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [lockoutRemaining > 0]);

  // 3. Sync with server every 5 seconds to detect immediate unblock by superadmin
  useEffect(() => {
    if (lockoutRemaining <= 0) return;

    const syncInterval = setInterval(() => {
      api.getAdminLockoutStatus().then((res) => {
        if (!res.is_locked || res.remaining_seconds <= 0) {
          setLockoutRemaining(0);
          localStorage.removeItem('turtle_admin_lockout_until');
          setError(null);
        } else {
          setLockoutRemaining(res.remaining_seconds);
        }
      }).catch(() => {});
    }, 5000);

    return () => clearInterval(syncInterval);
  }, [lockoutRemaining > 0]);

  // Duplicate login confirmation modal state (Option 2 with IP & UUID)
  const [duplicateModal, setDuplicateModal] = useState<{
    isOpen: boolean;
    username: string;
    current_ip?: string;
    current_uuid?: string;
  } | null>(null);

  const executeLogin = async (force: boolean) => {
    if (lockoutRemaining > 0) {
      setError(`보안 조치로 인해 ${lockoutRemaining}초 후 로그인할 수 있습니다.`);
      return;
    }
    if (!username.trim() || !password) {
      setError('아이디와 비밀번호를 모두 입력해주세요.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await api.adminLogin(username.trim(), password, force);
      setDuplicateModal(null);
      const role = res.role || (username.trim() === 'admin' ? 'SUPERADMIN' : 'TEACHER');

      // Check if user must change their initial password before accessing dashboard
      if (res.must_change_password) {
        // Store token in sessionStorage for API call authorization, but DO NOT call loginAdmin yet so the modal stays visible!
        sessionStorage.setItem('turtle_admin_token', res.access_token);
        setInitialPwdModal({
          token: res.access_token,
          username: res.username || username.trim(),
          role,
          name: res.name
        });
        setLoading(false);
        return;
      }


      loginAdmin(res.access_token, { id: 1, username: res.username || username.trim(), role, name: res.name });
      localStorage.removeItem('turtle_admin_lockout_until');
      const isSuperAdmin = role === 'SUPERADMIN' || role === 'admin' || username.trim() === 'admin';
      window.location.href = isSuperAdmin ? '/admin/teachers' : '/admin/dashboard';
    } catch (err: any) {
      if (err.isAlreadyLoggedIn || err.status === 409) {
        setDuplicateModal({
          isOpen: true,
          username: username.trim(),
          current_ip: err.current_ip || '확인 중...',
          current_uuid: err.current_uuid || '식별자 없음',
        });
        setLoading(false);
        return;
      }
      const errMsg = err.message || '아이디 또는 비밀번호를 확인해주세요.';
      if (err.status === 429 || err.retryAfter > 0 || errMsg.includes('잠금') || errMsg.includes('3분') || errMsg.includes('429')) {
        const seconds = err.retryAfter || 180;
        const lockoutEnd = err.lockoutUntil || (Date.now() + seconds * 1000);
        localStorage.setItem('turtle_admin_lockout_until', lockoutEnd.toString());
        setLockoutRemaining(seconds);
        setError(null);
      } else if (err.status === 403 || errMsg.includes('비활성화') || errMsg.includes('정지') || errMsg.includes('비활성')) {
        setDisabledModal({
          isOpen: true,
          username: username.trim(),
          message: errMsg,
        });
        setError(null);
      } else {
        setError(errMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeLogin(false);
  };

  const handleInitialPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInitPassword || newInitPassword.length < 4) {
      setInitPwdError('새 비밀번호는 4자 이상이어야 합니다.');
      return;
    }
    if (newInitPassword !== confirmInitPassword) {
      setInitPwdError('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }

    setInitPwdSubmitting(true);
    setInitPwdError(null);

    try {
      await api.setTeacherInitialPassword(newInitPassword);
      // Password changed successfully: invalidate session, clear inputs, inform user to re-login
      sessionStorage.removeItem('turtle_admin_token');
      setInitialPwdModal(null);
      setNewInitPassword('');
      setConfirmInitPassword('');
      setPassword('');
      setChangeSuccessModal('비밀번호가 성공적으로 변경되었습니다. 변경된 새 비밀번호로 다시 로그인해주세요.');
    } catch (err: any) {
      setInitPwdError(err.message || '비밀번호 변경에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setInitPwdSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-600 text-white mb-3 shadow-lg">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            관리자 로그인
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Python Lab 교사용 관리 시스템
          </p>
        </div>

        {changeSuccessModal && (
          <div className="mb-5 p-4 bg-emerald-950/90 border-2 border-emerald-600 text-emerald-200 rounded-2xl text-xs sm:text-sm shadow-xl flex items-start space-x-3 animate-in fade-in">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <h4 className="font-black text-emerald-300 text-sm">비밀번호 변경 완료</h4>
              <p className="font-bold text-white leading-relaxed">{changeSuccessModal}</p>
            </div>
            <button onClick={() => setChangeSuccessModal(null)} className="text-emerald-400 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {lockoutRemaining > 0 ? (
          <div className="mb-5 p-4 bg-amber-950/80 border border-amber-800 text-amber-200 rounded-xl text-xs sm:text-sm shadow-md animate-in fade-in">
            <div className="flex items-center space-x-2 font-black text-amber-300 mb-1.5">
              <Clock className="w-4 h-4 text-amber-400 animate-spin" />
              <span>보안 조치 안내: 네트워크 IP 로그인 잠금 차단 중</span>
            </div>
            <p className="text-amber-200 leading-relaxed font-medium">
              비밀번호 3회 연속 실패로 인해 현재 접속 IP{clientIp ? ` [${clientIp}]` : ''}에서의 로그인이 3분간 차단되었습니다. (동일 IP의 모든 브라우저 공통 적용)<br />
              <strong className="text-white font-black underline">{lockoutRemaining}초</strong> 후 자동으로 잠금이 해제됩니다.
            </p>
          </div>
        ) : (
          error && (
            <div className="mb-5 p-3.5 bg-rose-950/60 border border-rose-800 text-rose-300 rounded-xl text-xs sm:text-sm flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              아이디
            </label>
            <div className="relative">
              <User className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                autoFocus
                disabled={lockoutRemaining > 0}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="아이디 입력"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-4 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:opacity-50 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              비밀번호
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type={showPassword ? "text" : "password"}
                required
                disabled={lockoutRemaining > 0}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:opacity-50 font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 transition focus:outline-none"
                title={showPassword ? "비밀번호 숨기기" : "비밀번호 보기"}
              >
                {showPassword ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || lockoutRemaining > 0}
            className={`w-full mt-2 flex items-center justify-center space-x-2 py-3 text-white font-black text-sm sm:text-base rounded-xl shadow-md transition ${
              lockoutRemaining > 0
                ? 'bg-slate-800 text-amber-400 border border-amber-800/60 cursor-not-allowed'
                : 'bg-indigo-600 hover:bg-indigo-500'
            } disabled:opacity-75`}
          >
            {lockoutRemaining > 0 ? (
              <>
                <Clock className="w-4 h-4 animate-spin text-amber-400" />
                <span>잠금 해제까지 {lockoutRemaining}초 대기</span>
              </>
            ) : (
              <>
                <span>{loading ? '인증 중...' : '관리자 로그인'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Force Change Initial Password Modal (1.5x larger, highly visible) */}
      {initialPwdModal && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-slate-900 border-2 border-cyan-500/80 rounded-3xl w-full max-w-xl p-8 sm:p-9 shadow-2xl space-y-6">
            <div className="flex items-center space-x-4 pb-4 border-b border-slate-800">
              <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 border border-cyan-500/50 flex items-center justify-center text-cyan-400 shrink-0 shadow-lg">
                <KeyRound className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  새 비밀번호 설정 안내
                </h3>
                <p className="text-xs sm:text-sm text-cyan-300 font-bold mt-0.5">
                  선생님 첫 로그인 (초기 비밀번호 변경 필수)
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-1.5">
              <p className="text-sm font-bold text-slate-200">
                선생님 계정 (<span className="text-cyan-300 font-mono">{initialPwdModal.username}</span>)은 시스템에 의해 발급된 임시/초기 비밀번호로 로그인하셨습니다.
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                안전한 수업 시스템 운영을 위해 본인만 알 수 있는 새로운 비밀번호로 변경해주셔야 시스템을 계속 이용하실 수 있습니다. 변경 완료 후 새 비밀번호로 다시 로그인됩니다.
              </p>
            </div>

            {initPwdError && (
              <div className="p-3.5 bg-rose-950/60 border border-rose-800 text-rose-300 rounded-xl text-xs sm:text-sm flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{initPwdError}</span>
              </div>
            )}

            <form onSubmit={handleInitialPasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">
                  새 비밀번호 (4자 이상) <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type={showNewInitPwd ? "text" : "password"}
                    required
                    autoFocus
                    value={newInitPassword}
                    onChange={(e) => setNewInitPassword(e.target.value)}
                    placeholder="새로운 비밀번호 입력"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 transition font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewInitPwd(!showNewInitPwd)}
                    tabIndex={-1}
                    className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 transition focus:outline-none cursor-pointer"
                    title={showNewInitPwd ? "비밀번호 숨기기" : "비밀번호 보기"}
                  >
                    {showNewInitPwd ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">
                  새 비밀번호 확인 (다시 입력) <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type={showConfirmInitPwd ? "text" : "password"}
                    required
                    value={confirmInitPassword}
                    onChange={(e) => setConfirmInitPassword(e.target.value)}
                    placeholder="새로운 비밀번호 다시 입력"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 transition font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmInitPwd(!showConfirmInitPwd)}
                    tabIndex={-1}
                    className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 transition focus:outline-none cursor-pointer"
                    title={showConfirmInitPwd ? "비밀번호 숨기기" : "비밀번호 보기"}
                  >
                    {showConfirmInitPwd ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem('turtle_admin_token');
                    setInitialPwdModal(null);
                    setPassword('');
                  }}
                  className="px-4 py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs sm:text-sm transition cursor-pointer shrink-0"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={initPwdSubmitting}
                  className="flex-1 py-3.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm sm:text-base font-black rounded-xl shadow-xl shadow-cyan-600/30 transition flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-5 h-5" />
                  <span>{initPwdSubmitting ? '비밀번호 변경 처리 중...' : '새 비밀번호 저장 및 다시 로그인'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Duplicate Login Confirmation Modal (Option 2 with IP & UUID) */}
      {duplicateModal && duplicateModal.isOpen && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-amber-600/60 rounded-3xl p-7 sm:p-9 max-w-xl w-full shadow-2xl relative text-left">
            <div className="flex items-center space-x-3.5 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-amber-950/80 border border-amber-700/80 flex items-center justify-center text-amber-400 shrink-0 shadow-md">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white">중복 로그인 감지</h3>
                <span className="text-xs text-amber-400 font-bold">1기기 동시 접속 제한 정책</span>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed mb-4">
              <strong className="text-white font-bold">[{duplicateModal.username}]</strong> 계정은 현재 다른 기기에서 이미 접속 중입니다.
            </p>

            {/* Currently Active Device IP & UUID Info Card */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 sm:p-5 mb-5 space-y-2.5 shadow-inner">
              <div className="text-xs font-black text-slate-400 uppercase tracking-wider mb-1">
                현재 접속 중인 기기 정보
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-400 font-medium">접속 IP 주소:</span>
                <span className="font-mono font-bold text-cyan-300 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800">
                  {duplicateModal.current_ip || '확인 불가'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-400 font-medium">기기 고유 식별자 (UUID):</span>
                <span className="font-mono text-xs font-bold text-amber-300 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800 truncate max-w-[240px]" title={duplicateModal.current_uuid}>
                  {duplicateModal.current_uuid || '식별자 없음'}
                </span>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed mb-6">
              기존 기기의 접속을 종료하고, 현재 기기에서 로그인하시겠습니까? <br />
              <span className="text-rose-400 font-semibold">* 기존 기기 화면에는 즉각 접속 종료 팝업이 표시되고 로그아웃됩니다.</span>
            </p>

            <div className="flex items-center justify-end space-x-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDuplicateModal(null)}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => executeLogin(true)}
                className="px-6 py-3 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-black text-sm transition shadow-lg shadow-amber-600/30 flex items-center space-x-2 cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-4 h-4" />
                <span>{loading ? '전환 처리 중...' : '기존 기기 종료 후 로그인 (강제 전환)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Account Disabled/Suspended Notice Modal (Enlarged 1.2x) */}
      {disabledModal && disabledModal.isOpen && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border-2 border-rose-500/80 rounded-3xl p-7 sm:p-9 max-w-xl w-full shadow-2xl shadow-rose-950/60 relative text-left">
            <div className="flex items-center space-x-4 mb-5 pb-4 border-b border-slate-800">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0 shadow-lg shadow-rose-950/50">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  교사 계정 비활성화(정지) 안내
                </h3>
                <p className="text-xs sm:text-sm text-rose-400 font-bold mt-0.5">
                  접속 권한이 일시 제한된 계정입니다.
                </p>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-slate-950/90 border border-slate-800 rounded-2xl mb-6 space-y-3 shadow-inner">
              {disabledModal.username && (
                <div className="flex items-center justify-between text-xs sm:text-sm pb-2.5 border-b border-slate-800/80">
                  <span className="text-slate-400 font-medium">대상 교사 계정:</span>
                  <span className="font-mono font-bold text-rose-300 bg-rose-950/50 border border-rose-800/60 px-2.5 py-0.5 rounded-lg">
                    {disabledModal.username}
                  </span>
                </div>
              )}
              <p className="text-sm sm:text-base font-bold text-white leading-relaxed">
                {disabledModal.message || '해당 교사 계정은 현재 비활성화(정지) 상태입니다. 최고 관리자에게 문의하세요.'}
              </p>
              <div className="p-3.5 bg-slate-900/90 rounded-xl border border-slate-800 text-xs text-slate-300 space-y-1.5 leading-relaxed">
                <p className="font-bold text-rose-300 flex items-center space-x-1.5">
                  <span>💡</span>
                  <span>안내 사항</span>
                </p>
                <p>• 최고 관리자에 의해 해당 교사 계정의 로그인 및 수업 관리 권한이 비활성화되었습니다.</p>
                <p>• 시스템을 정상 이용하시려면 <strong>최고 관리자</strong>에게 계정 활성화를 문의해주세요.</p>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setDisabledModal(null);
                  setPassword('');
                }}
                className="w-full sm:w-auto px-7 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm transition shadow-lg shadow-rose-600/30 cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
};

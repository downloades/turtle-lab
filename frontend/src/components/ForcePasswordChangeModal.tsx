import React, { useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { KeyRound, Lock, Eye as EyeIcon, EyeOff as EyeOffIcon, AlertCircle, ShieldAlert, LogOut } from 'lucide-react';

interface ForcePasswordChangeModalProps {
  username?: string | null;
  name?: string | null;
}


export const ForcePasswordChangeModal: React.FC<ForcePasswordChangeModalProps> = ({ username, name }) => {
  const { admin, logoutAdmin } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayUser = username || admin?.username || '교사';
  const displayName = name || admin?.name || displayUser;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 4) {
      setError('새 비밀번호는 최소 4자 이상 입력해주세요.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await api.setTeacherInitialPassword(newPassword);
      // Invalidate current session and log out so teacher can re-login with their new password
      sessionStorage.removeItem('turtle_admin_token');
      alert('비밀번호가 성공적으로 변경되었습니다. 변경된 새 비밀번호로 다시 로그인해주세요.');
      logoutAdmin();
      window.location.href = '/admin';
    } catch (err: any) {
      setError(err.message || '비밀번호 변경 처리 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border-2 border-cyan-500/80 rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl space-y-5 relative">
        <div className="flex items-center space-x-3.5 pb-4 border-b border-slate-800">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-500/50 flex items-center justify-center text-cyan-400 shrink-0 shadow-lg">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                초기 비밀번호 변경 필수
              </h3>
              <span className="text-[10px] bg-rose-950 text-rose-300 border border-rose-800 px-2 py-0.5 rounded-full font-bold">
                보안 조치
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              임시(초기) 비밀번호 계정은 새 비밀번호로 변경해야 시스템을 이용할 수 있습니다.
            </p>
          </div>
        </div>

        {/* Account Info Card */}
        <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl space-y-1">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-400 font-medium">대상 교사 계정:</span>
            <span className="font-bold text-cyan-300 font-mono">
              {displayName} ({displayUser})
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            관리자에 의해 발급/초기화된 임시 비밀번호를 사용 중입니다. 본인만 아는 안전한 비밀번호로 변경해주세요.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-rose-950/70 border border-rose-800 text-rose-200 rounded-xl text-xs sm:text-sm flex items-center space-x-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* New Password Input with Eye toggle */}
          <div>
            <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">
              새 비밀번호 (4자 이상) <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type={showNewPwd ? 'text' : 'password'}
                required
                autoFocus
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="새로운 비밀번호 입력"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 transition font-medium"
              />
              <button
                type="button"
                onClick={() => setShowNewPwd(!showNewPwd)}
                tabIndex={-1}
                className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 transition focus:outline-none cursor-pointer"
                title={showNewPwd ? '비밀번호 숨기기' : '비밀번호 보기'}
              >
                {showNewPwd ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Confirm Password Input with Eye toggle */}
          <div>
            <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">
              새 비밀번호 확인 (다시 입력) <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type={showConfirmPwd ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="새로운 비밀번호 다시 입력"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 transition font-medium"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                tabIndex={-1}
                className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 transition focus:outline-none cursor-pointer"
                title={showConfirmPwd ? '비밀번호 숨기기' : '비밀번호 보기'}
              >
                {showConfirmPwd ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center space-x-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem('turtle_admin_token');
                logoutAdmin();
                window.location.href = '/admin';
              }}
              className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs sm:text-sm transition flex items-center space-x-1.5 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>로그아웃</span>
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-3.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm sm:text-base font-black rounded-xl shadow-lg shadow-cyan-600/30 transition flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
            >
              <KeyRound className="w-5 h-5" />
              <span>{isSubmitting ? '비밀번호 변경 처리 중...' : '새 비밀번호 저장 및 완료'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

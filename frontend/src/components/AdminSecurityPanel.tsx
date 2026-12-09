import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { SecurityStatus, LoginAttemptFeedItem } from '../types';
import { NoticeModalState } from './AppDialogModal';
import { formatTimeKST } from '../utils/date';
import {
  ShieldAlert,
  Clock,
  RotateCcw,
  Globe,
  Users,
  Lock,
  Terminal,
  Check,
  AlertTriangle,
  CheckCircle2,
  X,
  LogOut,
  XCircle,
} from 'lucide-react';

interface UnlockTarget {
  mode: 'single' | 'all';
  key?: string;
  ip: string;
  uuid?: string;
  student_number?: string;
  name?: string;
  failed_count?: number;
}

interface AdminSecurityPanelProps {
  onShowNotice?: (modal: NoticeModalState) => void;
}

export const AdminSecurityPanel: React.FC<AdminSecurityPanelProps> = ({ onShowNotice }) => {
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus | null>(null);
  const [isResettingLockout, setIsResettingLockout] = useState(false);
  const [ipLockoutRemaining, setIpLockoutRemaining] = useState<number>(0);
  const [deviceLockoutRemaining, setDeviceLockoutRemaining] = useState<number>(0);
  const [liveLoginFeed, setLiveLoginFeed] = useState<LoginAttemptFeedItem[]>([]);
  const [loginFeedFilter, setLoginFeedFilter] = useState<'all' | 'success' | 'failed' | 'forced' | 'exit' | 'student' | 'teacher' | 'superadmin'>('all');
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);
  const [windowResetRemaining, setWindowResetRemaining] = useState<number>(120);
  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);
  const [selectedDeviceKeys, setSelectedDeviceKeys] = useState<string[]>([]);
  const [isUnlockingMultiple, setIsUnlockingMultiple] = useState(false);

  const fetchSecurityStatus = async () => {
    try {
      const data = await api.getSecurityStatus();
      setSecurityStatus(data);
      if (data.window_reset_remaining !== undefined) {
        setWindowResetRemaining(data.window_reset_remaining);
      }
      if (data.recent_attempts && data.recent_attempts.length > 0) {
        setLiveLoginFeed(data.recent_attempts);
      }
      if (data.is_ip_locked && data.ip_retry_after > 0) {
        setIpLockoutRemaining(data.ip_retry_after);
      } else {
        setIpLockoutRemaining(0);
      }
      if (data.active_device_locks > 0 && data.max_device_remaining > 0) {
        setDeviceLockoutRemaining(data.max_device_remaining);
      } else {
        setDeviceLockoutRemaining(0);
      }
    } catch (_) {}
  };

  // Real-time second-by-second countdown & periodic server clock sync for security panel
  useEffect(() => {
    fetchSecurityStatus();

    const secTimer = setInterval(() => {
      setIpLockoutRemaining((prev) => (prev > 0 ? prev - 1 : 0));
      setDeviceLockoutRemaining((prev) => (prev > 0 ? prev - 1 : 0));
      setWindowResetRemaining((prev) => (prev > 1 ? prev - 1 : 120));
      setSecurityStatus((prev) => {
        if (!prev || !prev.locked_devices) return prev;
        return {
          ...prev,
          locked_devices: prev.locked_devices
            .map((d) => ({
              ...d,
              remaining_seconds: d.remaining_seconds > 0 ? d.remaining_seconds - 1 : 0,
            }))
            .filter((d) => d.remaining_seconds > 0),
        };
      });
    }, 1000);

    // Continuous server time sync every 3 seconds to keep seconds in sync with server clock
    const syncTimer = setInterval(() => {
      fetchSecurityStatus();
    }, 3000);

    // WebSocket listener for live login attempts and lockout events
    const unsub = wsService.on('*', (event: any) => {
      if (event?.type === 'login_attempt_feed' && event.attempt) {
        setLiveLoginFeed((prev) => [event.attempt, ...prev.filter((x) => x.id !== event.attempt.id)].slice(0, 50));
        fetchSecurityStatus();
      }
      if (
        event?.type === 'device_lockout_cleared' ||
        event?.type === 'ip_lockout_cleared' ||
        event?.type === 'security_alert'
      ) {
        fetchSecurityStatus();
      }
    });

    return () => {
      clearInterval(secTimer);
      clearInterval(syncTimer);
      unsub();
    };
  }, []);

  const handleResetAllLockouts = async () => {
    setIsResettingLockout(true);
    try {
      const res = await api.resetSecurityLockouts();
      setIpLockoutRemaining(0);
      setDeviceLockoutRemaining(0);
      await fetchSecurityStatus();
      onShowNotice?.({
        isOpen: true,
        title: '✅ 잠금 해제 완료',
        message: res.message || 'IP 차단 및 모든 학생 로그인 잠금이 즉시 해제되었습니다.',
        type: 'success',
      });
    } catch (err: any) {
      onShowNotice?.({
        isOpen: true,
        title: '잠금 해제 실패',
        message: err.message || '잠금 해제 중 오류가 발생했습니다.',
        type: 'error',
      });
    } finally {
      setIsResettingLockout(false);
    }
  };

  const handleUnlockSingleDevice = async (key: string) => {
    setUnlockingKey(key);
    try {
      const res = await api.unlockSecurityDevice(key);
      await fetchSecurityStatus();
      onShowNotice?.({
        isOpen: true,
        type: 'success',
        title: '✅ 잠금 해제 완료',
        message: res.message || '해당 기기의 잠금이 즉시 해제되었습니다.',
      });
    } catch (err: any) {
      onShowNotice?.({
        isOpen: true,
        type: 'error',
        title: '잠금 해제 실패',
        message: err.message || '잠금 해제 중 오류가 발생했습니다.',
      });
    } finally {
      setUnlockingKey(null);
    }
  };

  const handleUnlockSelectedDevices = async () => {
    if (selectedDeviceKeys.length === 0) return;
    setIsUnlockingMultiple(true);
    try {
      const res = await api.unlockMultipleSecurityDevices(selectedDeviceKeys);
      setSelectedDeviceKeys([]);
      await fetchSecurityStatus();
      onShowNotice?.({
        isOpen: true,
        type: 'success',
        title: '✅ 선택 기기 잠금 해제 완료',
        message: res.message || `${res.unlocked_count}대 기기의 잠금이 즉시 해제되었습니다.`,
      });
    } catch (err: any) {
      onShowNotice?.({
        isOpen: true,
        type: 'error',
        title: '선택 기기 해제 실패',
        message: err.message || '잠금 해제 중 오류가 발생했습니다.',
      });
    } finally {
      setIsUnlockingMultiple(false);
    }
  };

  const toggleSelectDevice = (key: string) => {
    setSelectedDeviceKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleSelectAllDevices = () => {
    const allKeys = securityStatus?.locked_devices?.map((d) => d.key) || [];
    if (selectedDeviceKeys.length === allKeys.length) {
      setSelectedDeviceKeys([]);
    } else {
      setSelectedDeviceKeys(allKeys);
    }
  };

  const isSuperAdminItem = (item: LoginAttemptFeedItem) => {
    return item.site === 'admin' && (
      item.target.includes('최고 관리자') || 
      item.target.trim() === 'admin' || 
      item.reason.includes('최고 관리자')
    );
  };

  const isTeacherItem = (item: LoginAttemptFeedItem) => {
    return item.site === 'admin' && !isSuperAdminItem(item);
  };

  const filteredLoginFeed = liveLoginFeed.filter((item) => {
    const isForced = !item.success && (item.reason.includes('강제') || item.reason.includes('튕김'));
    const isExit = item.reason.includes('로그아웃') || item.reason.includes('접속 종료') || item.reason.includes('탭 닫음') || item.reason.includes('만료');
    if (loginFeedFilter === 'success') return item.success && !isExit;
    if (loginFeedFilter === 'failed') return !item.success && !isForced;
    if (loginFeedFilter === 'forced') return isForced || (item.reason.includes('강제') && !item.reason.includes('성공'));
    if (loginFeedFilter === 'exit') return isExit;
    if (loginFeedFilter === 'student') return item.site === 'student';
    if (loginFeedFilter === 'teacher') return isTeacherItem(item);
    if (loginFeedFilter === 'superadmin') return isSuperAdminItem(item);
    return true;
  });

  return (
    <div id="admin-security-panel" className="scroll-mt-24 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-md mb-6">
      {/* Header & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-3">
        <div className="flex items-center space-x-2.5">
          <div
            className={`p-2 rounded-xl border ${
              securityStatus?.is_ip_locked
                ? 'bg-rose-500/20 text-rose-400 border-rose-500/40 animate-pulse'
                : 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30'
            }`}
          >
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-base font-black text-white">🛡️ 네트워크 & 로그인 보안 관제</h3>
              {securityStatus?.is_ip_locked && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-950 text-rose-300 border border-rose-700 animate-pulse flex items-center space-x-1">
                  <Clock className="w-3 h-3 text-rose-400 animate-spin" />
                  <span>🚨 IP 차단 중! ({ipLockoutRemaining}초 / 120초)</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              최근 2분간 누적 250회 한도(DDoS 방어) 및 5회 실패 기기 1분 잠금 현황을 실시간 모니터링합니다.
            </p>
          </div>
        </div>

        {/* Global Unblock Button */}
        <div className="flex items-center space-x-2 self-end sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() =>
              setUnlockTarget({
                mode: 'all',
                ip: securityStatus?.client_ip || '현재 접속 IP',
                uuid: '전체 기기 일괄',
              })
            }
            disabled={isResettingLockout}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center justify-center space-x-1.5 shadow cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
              securityStatus?.is_ip_locked
                ? 'bg-rose-600 hover:bg-rose-500 text-white animate-bounce'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isResettingLockout ? 'animate-spin' : ''}`} />
            <span>{isResettingLockout ? '잠금 해제 중...' : '🔓 IP 차단 및 모든 잠금 일괄 즉시 해제'}</span>
          </button>
        </div>
      </div>

      {/* Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mt-5">
        {/* 1. Client IP */}
        <div className="bg-slate-950 border border-slate-800 p-4 rounded-2xl flex flex-col justify-between shadow-sm hover:border-slate-700 transition">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-cyan-950/70 border border-cyan-800/70 flex items-center justify-center text-cyan-400 shrink-0 shadow-inner">
                <Globe className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-300">현재 접속 IP</span>
            </div>
            <span className="text-[10px] font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-800/60 px-2 py-0.5 rounded-md font-bold">
              IPv4
            </span>
          </div>

          <div className="py-2.5 flex items-baseline justify-between">
            <span className="font-mono text-base sm:text-lg font-black text-cyan-300 tracking-wide">
              {securityStatus?.client_ip || '확인 중...'}
            </span>
            <span className="text-xs text-slate-400 font-medium">관리자 접속</span>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">서버 시간 연동</span>
            <span className="text-cyan-400 font-bold flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse mr-1 inline-block" />
              정밀 3초 동기화 중
            </span>
          </div>
        </div>

        {/* 2. Login attempts in last 2 mins (250 limit) */}
        <div
          className={`bg-slate-950 border p-4 rounded-2xl flex flex-col justify-between shadow-sm transition ${
            securityStatus?.is_ip_locked
              ? 'border-rose-500/60 bg-rose-950/20'
              : (securityStatus?.ip_attempts_count || 0) >= 200
              ? 'border-amber-500/60 bg-amber-950/20'
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
            <div className="flex items-center space-x-2.5">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-inner ${
                securityStatus?.is_ip_locked
                  ? 'bg-rose-950/70 border border-rose-800 text-rose-400'
                  : 'bg-indigo-950/70 border border-indigo-800 text-indigo-400'
              }`}>
                <Users className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-300">최근 2분 누적 시도</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md font-bold">
              DDoS 방어
            </span>
          </div>

          <div className="py-2.5 flex items-baseline justify-between">
            <div className="flex items-baseline space-x-2">
              <span
                className={`font-mono text-xl sm:text-2xl font-black ${
                  securityStatus?.is_ip_locked
                    ? 'text-rose-400'
                    : (securityStatus?.ip_attempts_count || 0) >= 200
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {securityStatus?.ip_attempts_count ?? 0}
              </span>
              <span className="text-xs text-slate-400 font-mono font-bold">
                / {securityStatus?.ip_ceiling_limit ?? 250}회
              </span>
            </div>
            <span className="text-xs text-slate-400 font-medium">(여유 한도)</span>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
            {securityStatus?.is_ip_locked ? (
              <>
                <span className="font-bold text-rose-400 flex items-center">
                  <Clock className="w-3.5 h-3.5 text-rose-400 animate-spin mr-1 inline-block" />
                  IP 차단 해제까지:
                </span>
                <span className="font-mono text-xs font-black text-rose-300 px-2 py-0.5 rounded bg-rose-950 border border-rose-700/80 tracking-wider">
                  {ipLockoutRemaining}초 남음
                </span>
              </>
            ) : (
              <>
                <span className="font-medium text-slate-400 flex items-center">
                  <Clock className="w-3.5 h-3.5 text-cyan-400 animate-spin mr-1 inline-block" />
                  초기화 카운트:
                </span>
                <span className="font-mono text-xs font-black text-cyan-300 px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800/80 tracking-wider">
                  {windowResetRemaining}초 (120초 주기)
                </span>
              </>
            )}
          </div>
        </div>

        {/* 3. 1-min locked devices */}
        <div
          className={`bg-slate-950 border p-4 rounded-2xl flex flex-col justify-between shadow-sm transition ${
            (securityStatus?.locked_devices?.length || 0) > 0 ? 'border-amber-500/50 bg-amber-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-950/70 border border-amber-800/70 flex items-center justify-center text-amber-400 shrink-0 shadow-inner">
                <Lock className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-300">현재 1분 잠금 기기</span>
            </div>
            <span className="text-[10px] font-mono text-amber-300 bg-amber-950/60 border border-amber-800/60 px-2 py-0.5 rounded-md font-bold">
              연속 실패 방어
            </span>
          </div>

          <div className="py-2.5 flex items-baseline justify-between">
            <div className="flex items-baseline space-x-1.5">
              <span
                className={`font-mono text-xl sm:text-2xl font-black ${
                  (securityStatus?.locked_devices?.length || 0) > 0 ? 'text-amber-400' : 'text-slate-200'
                }`}
              >
                {securityStatus?.locked_devices?.length ?? 0}
              </span>
              <span className="text-xs text-slate-400 font-bold">대</span>
            </div>
            {(securityStatus?.locked_devices?.length || 0) > 0 && deviceLockoutRemaining > 0 ? (
              <span className="text-xs text-amber-400 font-bold font-mono">
                최대 {deviceLockoutRemaining}초 남음
              </span>
            ) : (
              <span className="text-xs text-emerald-400 font-medium flex items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1 inline-block" />
                모든 기기 정상
              </span>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">안전 잠금 정책</span>
            <span className="text-slate-300 font-medium">
              5회 연속 실패 시 1분간 잠금
            </span>
          </div>
        </div>
      </div>

      {/* 3:1 Split Monitor Section (Expanded Status board to 75% width) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-5">
        {/* LEFT (3/4): Real-time Login Attempts Stream (Student + Teacher) */}
        <div className="lg:col-span-8 xl:col-span-9 bg-slate-950 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between pb-3.5 border-b border-slate-800 gap-3 mb-3">
            <div className="flex items-center space-x-2 shrink-0">
              <Terminal className="w-4 h-4 text-indigo-400 shrink-0" />
              <h4 className="text-sm font-black text-white leading-none whitespace-nowrap shrink-0">
                실시간 로그인 시도 현황 (학생 + 교사)
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 leading-none inline-flex items-center justify-center shrink-0 whitespace-nowrap">
                실시간 스트림
              </span>
            </div>

            {/* Filter buttons */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
              {(['all', 'success', 'failed', 'forced', 'exit', 'student', 'teacher', 'superadmin'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLoginFeedFilter(mode)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition cursor-pointer whitespace-nowrap ${
                    loginFeedFilter === mode
                      ? mode === 'superadmin' 
                        ? 'bg-amber-600 text-white shadow-sm'
                        : mode === 'teacher'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : mode === 'student'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : mode === 'forced'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : mode === 'exit'
                        ? 'bg-slate-700 text-white shadow-sm'
                        : mode === 'failed'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : mode === 'success'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {mode === 'all' && '전체'}
                  {mode === 'success' && '✅ 성공'}
                  {mode === 'failed' && '⚠️ 실패'}
                  {mode === 'forced' && '🔄 강제 튕김'}
                  {mode === 'exit' && '🚪 로그아웃/종료'}
                  {mode === 'student' && '🎒 학생'}
                  {mode === 'teacher' && '👨‍🏫 교사'}
                  {mode === 'superadmin' && '👑 최고관리자'}
                </button>
              ))}
            </div>
          </div>

          {/* Feed items list (+2px vertical padding on rows, max-h-[300px]) */}
          <div className="overflow-y-auto max-h-[300px] custom-scrollbar space-y-2 pr-1">
            {filteredLoginFeed.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                <Users className="w-5 h-5 text-slate-700 mx-auto mb-1.5" />
                <p className="font-bold text-slate-400">최근 로그인 시도 내역이 없습니다</p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  학생 또는 교사가 로그인을 시도하면 여기에 실시간으로 기록됩니다.
                </p>
              </div>
            ) : (
              filteredLoginFeed.map((item) => {
                const isSuper = isSuperAdminItem(item);
                const isForced = !item.success && (item.reason.includes('강제') || item.reason.includes('튕김'));
                const isLogout = item.reason.includes('로그아웃');
                const isTabClosed = item.reason.includes('탭 닫음') || item.reason.includes('접속 종료') || item.reason.includes('만료');
                const isSwitchSuccess = item.success && (item.reason.includes('전환') || item.reason.includes('기기'));
                const cleanTarget = item.target.replace(/\[+([^\]]+)\]+/g, '[$1]');
                const cleanReason = item.reason.replace(/\[+([^\]]+)\]+/g, '[$1]');
                return (
                <div
                  key={item.id}
                  className={`px-3.5 py-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition ${
                    isForced
                      ? 'bg-purple-950/20 border-purple-800/50 text-slate-200'
                      : isLogout
                      ? 'bg-slate-900/60 border-slate-800 text-slate-300'
                      : isTabClosed
                      ? 'bg-amber-950/15 border-amber-900/30 text-slate-300'
                      : item.success
                      ? 'bg-emerald-950/20 border-emerald-900/40 text-slate-200'
                      : 'bg-rose-950/20 border-rose-900/40 text-slate-200'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                    {/* Site Badge */}
                    {item.site === 'student' ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-black shrink-0 bg-cyan-950 text-cyan-300 border border-cyan-800">
                        🎒 학생 실습실
                      </span>
                    ) : isSuper ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-black shrink-0 bg-amber-950 text-amber-300 border border-amber-700/80">
                        👑 최고 관리자
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-black shrink-0 bg-indigo-950 text-indigo-300 border border-indigo-700/80">
                        👨‍🏫 일반 교사
                      </span>
                    )}

                    {/* Status Badge */}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 flex items-center space-x-1 ${
                        isForced
                          ? 'bg-purple-900/80 text-purple-300 border border-purple-700'
                          : isLogout
                          ? 'bg-slate-800 text-slate-300 border border-slate-700'
                          : isTabClosed
                          ? 'bg-amber-950/50 text-amber-300 border border-amber-800/60'
                          : item.success
                          ? isSwitchSuccess
                            ? 'bg-emerald-900/80 text-emerald-300 border border-emerald-700'
                            : 'bg-emerald-900/60 text-emerald-300'
                          : 'bg-rose-900/60 text-rose-300'
                      }`}
                    >
                      {isForced ? (
                        <RotateCcw className="w-3 h-3 text-purple-300" />
                      ) : isLogout ? (
                        <LogOut className="w-3 h-3 text-slate-400" />
                      ) : isTabClosed ? (
                        <XCircle className="w-3 h-3 text-amber-400" />
                      ) : item.success ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      <span>
                        {isForced
                          ? '강제 튕김'
                          : isLogout
                          ? '로그아웃'
                          : isTabClosed
                          ? '탭 닫음'
                          : isSwitchSuccess
                          ? '전환 성공'
                          : item.success
                          ? '성공'
                          : '실패'}
                      </span>
                    </span>

                    {/* Target Info */}
                    <span className="font-bold text-white truncate shrink-0 max-w-[280px]" title={cleanTarget}>
                      {cleanTarget}
                    </span>

                    {/* Reason / Details (expanded horizontally with flex-1) */}
                    <span className="text-[11px] text-slate-300 truncate flex-1 min-w-0" title={cleanReason}>
                      {cleanReason}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] text-slate-400 shrink-0 self-end sm:self-auto font-mono">
                    <span className="text-slate-400">{item.client_ip}</span>
                    <span>•</span>
                    <span className="text-slate-400">
                      {formatTimeKST(new Date(item.timestamp * 1000).toISOString())}
                    </span>
                  </div>
                </div>
                );
              })
            )}
          </div>

          {/* Daily 00:00 Reset & Log Notice */}
          <div className="mt-3.5 p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between text-xs sm:text-sm text-slate-300 font-medium gap-2">
            <span className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>실시간 로그인 시도 현황은 <strong className="text-amber-300 font-bold">매일 밤 00시</strong>에 자동 초기화되어 정리됩니다.</span>
            </span>
            <span className="text-slate-400 text-xs hidden sm:inline">
              (이전 기록은 상단 🔔 알림 내역 및 관리자 로그에서 확인 가능)
            </span>
          </div>
        </div>

        {/* RIGHT (1/4): Blocked Devices List */}
        <div className="lg:col-span-4 xl:col-span-3 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
              <div className="flex items-center space-x-2">
                <Lock className="w-4 h-4 text-amber-400" />
                <h4 className="text-sm font-black text-white">차단된 기기</h4>
              </div>
              <div className="flex items-center space-x-2">
                {securityStatus?.locked_devices && securityStatus.locked_devices.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleSelectAllDevices}
                    className="text-[11px] font-bold text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-900 border border-slate-800 hover:border-slate-700 transition cursor-pointer"
                  >
                    {selectedDeviceKeys.length === securityStatus.locked_devices.length ? '선택 해제' : '전체 선택'}
                  </button>
                )}
                <span className="font-mono text-xs font-bold text-amber-400">
                  {securityStatus?.locked_devices?.length || 0}건
                </span>
              </div>
            </div>

            {/* Batch action toolbar when devices selected */}
            {selectedDeviceKeys.length > 0 && (
              <div className="mb-3 p-2.5 bg-amber-950/40 border border-amber-800/80 rounded-xl flex items-center justify-between text-xs animate-in fade-in duration-150">
                <span className="font-bold text-amber-300">
                  {selectedDeviceKeys.length}개 기기 선택됨
                </span>
                <button
                  type="button"
                  onClick={handleUnlockSelectedDevices}
                  disabled={isUnlockingMultiple}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-black transition flex items-center space-x-1 shadow cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className={`w-3 h-3 ${isUnlockingMultiple ? 'animate-spin' : ''}`} />
                  <span>{isUnlockingMultiple ? '해제 중...' : '선택 기기 일괄 해제'}</span>
                </button>
              </div>
            )}

            <div className="space-y-2.5 overflow-y-auto max-h-[300px] custom-scrollbar pr-1">
              {!securityStatus?.locked_devices || securityStatus.locked_devices.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-1.5" />
                  <p className="font-bold text-slate-200">현재 차단된 기기가 없습니다</p>
                  <p className="text-xs text-slate-400 mt-1 font-medium">모든 학생이 정상적으로 로그인할 수 있습니다.</p>
                </div>
              ) : (
                securityStatus.locked_devices.map((item) => {
                  const isChecked = selectedDeviceKeys.includes(item.key);
                  return (
                  <div
                    key={item.key}
                    onClick={() => toggleSelectDevice(item.key)}
                    className={`bg-slate-900 border rounded-xl p-3 shadow-sm space-y-2 transition cursor-pointer ${
                      isChecked ? 'border-amber-500/80 bg-amber-950/20' : 'border-amber-800/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}} // Handled by div click
                          className="w-4 h-4 rounded text-amber-600 border-slate-700 bg-slate-800 focus:ring-amber-500 cursor-pointer"
                        />
                        <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-950 text-amber-300 border border-amber-700">
                          {item.type === 'device'
                            ? '기기 5회 실패 잠금'
                            : item.type === 'admin'
                            ? (item.name?.includes('최고 관리자') || item.name === 'admin' ? '👑 최고 관리자 IP 3분 잠금' : '👨‍🏫 일반 교사 IP 3분 잠금')
                            : '학번 5회 실패 잠금'}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-black text-rose-400 flex items-center space-x-1">
                        <Clock className="w-3.5 h-3.5 text-rose-400 animate-spin" />
                        <span>{item.remaining_seconds}초 남음</span>
                      </span>
                    </div>

                    <div className="text-xs text-slate-300 pl-6">
                      <div className="font-bold text-white">
                        입력: {item.student_number ? `${item.student_number} ${item.name}` : item.name || '미등록'}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                        IP: {item.ip} {item.uuid ? `| UUID: ${item.uuid.slice(0, 8)}...` : ''}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex justify-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() =>
                          setUnlockTarget({
                            mode: 'single',
                            key: item.key,
                            ip: item.ip,
                            uuid: item.uuid || (item.key.startsWith('dev:') ? item.key.replace('dev:', '') : ''),
                            student_number: item.student_number,
                            name: item.name,
                            failed_count: item.failed_count,
                          })
                        }
                        disabled={unlockingKey === item.key}
                        className="px-3 py-1 bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-600/40 rounded-lg text-xs font-bold transition flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className={`w-3 h-3 ${unlockingKey === item.key ? 'animate-spin' : ''}`} />
                        <span>{unlockingKey === item.key ? '해제 중...' : '이 기기만 즉시 해제'}</span>
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Unlock Confirmation Modal (Enlarged 1.25x for laptop/desktop clarity) */}
      {unlockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-[580px] w-full p-7 sm:p-8 shadow-2xl relative">
            {/* Top Right Close 'X' Button */}
            <button
              type="button"
              onClick={() => setUnlockTarget(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
              title="닫기"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center space-x-4 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 shadow-lg shadow-amber-950/40">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                  {unlockTarget.mode === 'all'
                    ? '전체 네트워크(모든 IP) 및 학생 기기 일괄 해제'
                    : '기기 1분 잠금 해제 확인'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  아래 해제 범위를 확인 후 확인 버튼을 눌러주세요.
                </p>
              </div>
            </div>

            {/* Info Box: Clearly distinguish Global scope vs Single Device scope */}
            <div className="bg-slate-950/95 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 my-5 shadow-inner">
              {unlockTarget.mode === 'all' ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between text-sm gap-2">
                    <span className="text-slate-400 font-bold shrink-0">해제 적용 범위</span>
                    <span className="font-bold text-emerald-300 bg-emerald-950/90 px-3 py-1.5 rounded-xl border border-emerald-700/80 shadow-sm text-xs sm:text-sm inline-flex items-center space-x-1.5">
                      <span>🌐</span>
                      <span>학교 교실 전체 IP + 모든 기기 일괄</span>
                    </span>
                  </div>
                  <div className="pt-3.5 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-sm mb-2.5">
                      <span className="text-slate-400 font-bold">잠금 해제 대상 (일괄 해제)</span>
                      <span className="text-xs text-cyan-400 font-semibold">3개 보안 정책 전체</span>
                    </div>
                    {/* Spacious, un-cramped target cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-cyan-950/60 border border-cyan-800/80 rounded-xl px-3 py-2.5 text-center shadow-sm">
                        <span className="block text-cyan-300 font-mono text-xs sm:text-sm font-black">🚫 IP 차단</span>
                        <span className="text-[11px] text-cyan-400/90 font-medium">250회 과다 요청</span>
                      </div>
                      <div className="bg-indigo-950/60 border border-indigo-800/80 rounded-xl px-3 py-2.5 text-center shadow-sm">
                        <span className="block text-indigo-300 font-mono text-xs sm:text-sm font-black">🔒 학번 잠금</span>
                        <span className="text-[11px] text-indigo-400/90 font-medium">5회 오입력 잠금</span>
                      </div>
                      <div className="bg-amber-950/60 border border-amber-800/80 rounded-xl px-3 py-2.5 text-center shadow-sm">
                        <span className="block text-amber-300 font-mono text-xs sm:text-sm font-black">⏱️ 기기 잠금</span>
                        <span className="text-[11px] text-amber-400/90 font-medium">1분 기기 락 완전 해제</span>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* IP */}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-400 font-bold">접속 IP 주소</span>
                    <span className="font-mono font-black text-cyan-300 bg-cyan-950 px-3 py-1.5 rounded-xl border border-cyan-800 shadow-sm text-xs sm:text-sm">
                      {unlockTarget.ip || '미확인'}
                    </span>
                  </div>

                  {/* UUID */}
                  <div className="flex items-start justify-between text-sm pt-3 border-t border-slate-800/80 gap-3">
                    <span className="text-slate-400 font-bold shrink-0 mt-1">기기 UUID</span>
                    <span className="font-mono text-xs font-semibold text-indigo-300 bg-indigo-950 px-3 py-1.5 rounded-xl border border-indigo-800 break-all text-right max-w-[280px]">
                      {unlockTarget.uuid || '(기기 브라우저 UUID 없음)'}
                    </span>
                  </div>

                  {/* Student info if single device */}
                  {(unlockTarget.student_number || unlockTarget.name) && (
                    <div className="flex items-center justify-between text-sm pt-3 border-t border-slate-800/80">
                      <span className="text-slate-400 font-bold">마지막 시도 계정</span>
                      <span className="font-bold text-white bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-800 text-xs sm:text-sm">
                        {unlockTarget.student_number ? `${unlockTarget.student_number} ${unlockTarget.name}` : unlockTarget.name}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Explanatory text */}
            <p className="text-sm text-slate-300 leading-relaxed mb-6 font-medium">
              {unlockTarget.mode === 'all'
                ? '관리자 접속 위치(집/외부/교무실)와 무관하게 학교 교실의 모든 네트워크(IP) 차단과 학생 기기의 1분 잠금을 즉시 완전 해제합니다. 확인을 누르면 모든 학생이 다시 로그인할 수 있습니다.'
                : '해당 기기의 1분 로그인 잠금을 즉시 해제합니다. 확인을 누르면 해당 학생이 즉시 다시 로그인을 시도할 수 있습니다.'}
            </p>

            {/* Actions: Cancel & Confirm */}
            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="px-5 py-3 rounded-xl text-sm font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (unlockTarget.mode === 'all') {
                    setUnlockTarget(null);
                    await handleResetAllLockouts();
                  } else if (unlockTarget.key) {
                    const keyToUnlock = unlockTarget.key;
                    setUnlockTarget(null);
                    await handleUnlockSingleDevice(keyToUnlock);
                  }
                }}
                disabled={isResettingLockout || !!unlockingKey}
                className="px-6 py-3 rounded-xl text-sm font-black text-white bg-indigo-600 hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30 flex items-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4.5 h-4.5" />
                <span>확인 (해제하기)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

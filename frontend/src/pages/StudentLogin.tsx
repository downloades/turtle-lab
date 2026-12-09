import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { ArrowRight, Code2, AlertCircle, Hash, User, ShieldAlert, LogOut, X, Lock, Clock, Globe, Laptop, AlertTriangle } from 'lucide-react';

export const StudentLogin: React.FC = () => {
  const { loginStudent } = useAuth();
  const [studentNumber, setStudentNumber] = useState('');
  const [name, setName] = useState('');
  const [studentNumberWarning, setStudentNumberWarning] = useState<string | null>(null);
  const [nameWarning, setNameWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDisabledModal, setShowDisabledModal] = useState(false);
  const [disabledStudentInfo, setDisabledStudentInfo] = useState<{ number: string; name: string } | null>(null);

  // Approval Pending Modal State (Interactive 2-device approval workflow)
  const [approvalPending, setApprovalPending] = useState<{
    ticketId: string;
    studentNumber: string;
    name: string;
    expiresIn: number;
    clientIp?: string;
    deviceId?: string;
  } | null>(null);
  const [approvalCountdown, setApprovalCountdown] = useState<number>(30);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const [lockoutType, setLockoutType] = useState<string>(() => {
    return localStorage.getItem('turtle_student_lockout_type') || 'device';
  });

  // Persistent 60-second lockout timer (resilient to Ctrl+R / F5 refresh)
  const [lockoutRemaining, setLockoutRemaining] = useState<number>(() => {
    const savedUntil = localStorage.getItem('turtle_student_lockout_until');
    if (savedUntil) {
      const remainingMs = parseInt(savedUntil, 10) - Date.now();
      if (remainingMs > 0) {
        return Math.ceil(remainingMs / 1000);
      }
    }
    return 0;
  });

  // Verify server lockout on initial mount (detects teacher unlock even before ticking starts)
  useEffect(() => {
    api.getStudentLockoutStatus().then((status) => {
      if (status.is_locked && status.remaining_seconds > 0) {
        setLockoutRemaining(status.remaining_seconds);
        if (status.lockout_type) setLockoutType(status.lockout_type);
        localStorage.setItem('turtle_student_lockout_until', (Date.now() + status.remaining_seconds * 1000).toString());
      } else {
        // Server says NOT locked (or unlocked by teacher) -> immediately clear any stale local lockout
        setLockoutRemaining(0);
        localStorage.removeItem('turtle_student_lockout_until');
        localStorage.removeItem('turtle_student_lockout_type');
      }
    }).catch(() => {});
  }, []);

  // 1. Local 1-second ticking countdown (Independent of server polling)
  useEffect(() => {
    if (lockoutRemaining <= 0) {
      localStorage.removeItem('turtle_student_lockout_until');
      localStorage.removeItem('turtle_student_lockout_type');
      return;
    }

    const timer = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          localStorage.removeItem('turtle_student_lockout_until');
          localStorage.removeItem('turtle_student_lockout_type');
          setError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [lockoutRemaining > 0]);

  // 2. Server time sync & teacher immediate unblock detection (every 5 seconds)
  useEffect(() => {
    if (lockoutRemaining <= 0) return;

    const syncTimer = setInterval(async () => {
      try {
        const status = await api.getStudentLockoutStatus(studentNumber || undefined);
        if (!status.is_locked || status.remaining_seconds <= 0) {
          setLockoutRemaining(0);
          localStorage.removeItem('turtle_student_lockout_until');
          localStorage.removeItem('turtle_student_lockout_type');
          setError(null);
        } else {
          setLockoutRemaining(status.remaining_seconds);
          if (status.lockout_type) {
            setLockoutType(status.lockout_type);
            localStorage.setItem('turtle_student_lockout_type', status.lockout_type);
          }
        }
      } catch (_) {}
    }, 5000);

    return () => clearInterval(syncTimer);
  }, [lockoutRemaining > 0, studentNumber]);

  const handleStudentNumberChange = (val: string) => {
    if (lockoutRemaining > 0) return;
    // 1. Filter out non-digits
    let clean = val.replace(/[^0-9]/g, '');
    
    // 2. Cut strictly at 5 digits
    if (clean.length > 5) {
      clean = clean.slice(0, 5);
      setStudentNumberWarning('학번은 5자리 숫자만 입력 가능합니다.');
    } else if (/[^0-9]/.test(val)) {
      setStudentNumberWarning('학번은 숫자만 입력 가능합니다.');
    } else if (clean.length > 0 && clean.length < 5) {
      setStudentNumberWarning('5자리 학번을 입력해주세요.');
    } else {
      setStudentNumberWarning(null);
    }
    
    setStudentNumber(clean);
  };

  const handleNameChange = (val: string) => {
    if (lockoutRemaining > 0) return;
    if (/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/.test(val)) {
      setNameWarning('이름은 한글 및 영문만 입력 가능합니다.');
      const clean = val.replace(/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/g, '');
      setName(clean);
    } else {
      setNameWarning(null);
      setName(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutRemaining > 0) {
      setError(`보안 조치로 인해 ${lockoutRemaining}초 후 로그인할 수 있습니다.`);
      return;
    }
    const cleanNumber = studentNumber.trim();
    const cleanName = name.replace(/\s+/g, ' ').trim();

    if (!cleanNumber || !cleanName) {
      setError('학번과 이름을 모두 입력해주세요.');
      return;
    }
    if (!/^\d{5}$/.test(cleanNumber)) {
      setError('학번은 5자리 숫자여야 합니다. (예: 20101)');
      return;
    }
    if (!/^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$/.test(cleanName)) {
      setError('이름은 한글 및 영문만 입력 가능합니다.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      await loginStudent(cleanNumber, cleanName, false);
      localStorage.removeItem('turtle_student_lockout_until');
      window.location.href = '/activity';
    } catch (err: any) {
      if (err.status === 429 || err.retryAfter > 0 || err.message?.includes('잠금') || err.message?.includes('초과') || err.message?.includes('429')) {
        const isIp = err.lockoutType === 'ip' || err.message?.includes('IP') || err.message?.includes('2분') || err.message?.includes('요청이 너무 많습니다');
        const lType = isIp ? 'ip' : (err.lockoutType || 'device');
        const seconds = err.retryAfter || (isIp ? 120 : 60);
        const lockoutEnd = err.lockoutUntil || (Date.now() + seconds * 1000);
        localStorage.setItem('turtle_student_lockout_until', lockoutEnd.toString());
        localStorage.setItem('turtle_student_lockout_type', lType);
        setLockoutType(lType);
        setLockoutRemaining(seconds);
        setError(null);
      } else if (err.approvalRequired || err.isAlreadyLoggedIn || err.status === 409 || err.message === 'ALREADY_LOGGED_IN') {
        if (err.ticketId) {
          setApprovalPending({
            ticketId: err.ticketId,
            studentNumber: cleanNumber,
            name: cleanName,
            expiresIn: err.expiresIn || 30,
            clientIp: err.clientIp || '',
            deviceId: err.deviceId || '',
          });
          setApprovalCountdown(err.expiresIn || 30);
          setApprovalError(null);
        } else {
          setError(err.message || '현재 다른 기기에서 로그인 중입니다.');
        }
      } else if (err.status === 403 || err.message === 'ACCOUNT_DISABLED' || err.message?.includes('비활성')) {
        setDisabledStudentInfo({ number: cleanNumber, name: cleanName });
        setShowDisabledModal(true);
      } else {
        setError(err.message || '학번 또는 이름을 확인해주세요.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Poll server for approval result (Scenario A, B, C)
  useEffect(() => {
    if (!approvalPending || approvalError) return;

    // 1. Local 1-second countdown
    const countdownTimer = setInterval(() => {
      setApprovalCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(countdownTimer);
          setApprovalError('시간 초과: 30초 동안 승인되지 않아 취소되었습니다. 이전 컴퓨터가 꺼져 있다면 선생님께 접속 해제를 요청하세요.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // 2. Poll server every 1 second
    const pollTimer = setInterval(async () => {
      try {
        const res = await api.pollStudentLoginApproval(approvalPending.ticketId);
        if (res.status === 'approved') {
          clearInterval(pollTimer);
          clearInterval(countdownTimer);
          localStorage.removeItem('turtle_student_lockout_until');
          window.location.href = '/activity';
        } else if (res.status === 'rejected') {
          clearInterval(pollTimer);
          clearInterval(countdownTimer);
          setApprovalError('접속 거부: 기존 기기에서 로그인을 거부했습니다. (도용 의심 시 선생님께 문의하세요)');
        } else if (res.status === 'timeout' || res.status === 'cancelled') {
          clearInterval(pollTimer);
          clearInterval(countdownTimer);
          setApprovalError('시간 초과: 30초 동안 승인되지 않아 취소되었습니다. 이전 컴퓨터가 꺼져 있다면 선생님께 접속 해제를 요청하세요.');
        }
      } catch (_) {}
    }, 1000);

    return () => {
      clearInterval(countdownTimer);
      clearInterval(pollTimer);
    };
  }, [approvalPending, approvalError]);

  const handleCancelApproval = async () => {
    if (approvalPending?.ticketId) {
      await api.cancelStudentLoginApproval(approvalPending.ticketId);
    }
    setApprovalPending(null);
    setApprovalError(null);
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] flex flex-col items-center justify-center p-4 select-none relative">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-cyan-600 text-white mb-3 shadow-lg">
            <Code2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Python Lab <span className="text-cyan-400 font-bold">- 학생</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            파이썬 프로그래밍 실습 시스템
          </p>
        </div>

        {lockoutRemaining > 0 ? (
          <div className={`mb-5 p-4 rounded-xl text-xs sm:text-sm shadow-md border ${
            lockoutType === 'ip'
              ? 'bg-rose-950/80 border-rose-800 text-rose-200'
              : 'bg-amber-950/80 border-amber-800 text-amber-200'
          }`}>
            <div className={`flex items-center space-x-2 font-black mb-1.5 ${
              lockoutType === 'ip' ? 'text-rose-300' : 'text-amber-300'
            }`}>
              <ShieldAlert className={`w-4 h-4 ${lockoutType === 'ip' ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
              <span>
                {lockoutType === 'ip' ? '🚨 비정상 로그인 시도(DDoS 의심) 감지 차단' : '보안 잠금: 로그인 5회 실패 차단'}
              </span>
            </div>
            <p className="leading-relaxed font-medium">
              {lockoutType === 'ip' ? (
                <>
                  현재 네트워크에서 과도한 비정상 로그인 시도(DDoS 의심 트래픽)가 감지되어 보안을 위해 이 IP의 로그인이 일시 차단되었습니다. <br />
                  <strong className="text-white font-black underline">{lockoutRemaining}초</strong> 후 자동 재시도 가능하며, 선생님께 잠금 해제를 요청하실 수 있습니다.
                </>
              ) : (
                <>
                  연속 5회 로그인 실패로 인해 해당 기기의 로그인이 1분간 차단되었습니다. <br />
                  <strong className="text-white font-black underline">{lockoutRemaining}초</strong> 후 자동으로 잠금이 해제됩니다.
                </>
              )}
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
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-300">
                학번
              </label>
              {studentNumberWarning && (
                <span className="text-xs font-bold text-amber-400 animate-pulse">
                  ⚠ {studentNumberWarning}
                </span>
              )}
            </div>
            <div className="relative">
              <Hash className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={5}
                required
                autoFocus
                disabled={lockoutRemaining > 0}
                value={studentNumber}
                onChange={(e) => handleStudentNumberChange(e.target.value)}
                placeholder="학번 입력 (예: 20101)"
                className={`w-full bg-slate-950 border rounded-xl pl-11 pr-4 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none transition font-medium disabled:opacity-50 ${
                  studentNumberWarning
                    ? 'border-amber-500 focus:ring-2 focus:ring-amber-500/50'
                    : 'border-slate-700 focus:ring-2 focus:ring-cyan-500'
                }`}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              * 학번은 숫자만 5자리까지 입력 가능합니다.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-300">
                이름
              </label>
              {nameWarning && (
                <span className="text-xs font-bold text-amber-400 animate-pulse">
                  ⚠ {nameWarning}
                </span>
              )}
            </div>
            <div className="relative">
              <User className="w-5 h-5 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                disabled={lockoutRemaining > 0}
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="이름 입력 (예: 김치동)"
                className={`w-full bg-slate-950 border rounded-xl pl-11 pr-4 py-3 text-white placeholder-slate-500 text-sm sm:text-base focus:outline-none transition font-medium disabled:opacity-50 ${
                  nameWarning
                    ? 'border-amber-500 focus:ring-2 focus:ring-amber-500/50'
                    : 'border-slate-700 focus:ring-2 focus:ring-cyan-500'
                }`}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              * 이름은 한글과 영문으로만 입력이 가능합니다.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading || lockoutRemaining > 0}
            className={`w-full mt-2 flex items-center justify-center space-x-2 py-3 font-black text-sm sm:text-base rounded-xl shadow-md transition ${
              lockoutRemaining > 0
                ? 'bg-slate-800 text-amber-400 border border-amber-800/60 cursor-not-allowed'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            } disabled:opacity-75`}
          >
            {lockoutRemaining > 0 ? (
              <>
                <Clock className="w-4 h-4 animate-spin text-amber-400" />
                <span>잠금 해제까지 {lockoutRemaining}초 대기</span>
              </>
            ) : (
              <>
                <span>{loading ? '확인 중...' : '실습 시작하기'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-800 text-center">
          <p className="text-[11px] text-slate-500">
            등록된 5자리 학번과 이름으로 안전하게 로그인합니다.
          </p>
        </div>
      </div>

      {/* 2-Device Interactive Approval Modal (Scenario A, B, C) */}
      {approvalPending && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-amber-500/60 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative text-left overflow-hidden">
            
            {/* Top 30-Second Countdown Bar */}
            {!approvalError && (
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-800">
                <div 
                  className="h-full bg-amber-400 transition-all duration-1000 ease-linear"
                  style={{ width: `${Math.max(0, Math.min(100, (approvalCountdown / 30) * 100))}%` }}
                />
              </div>
            )}

            <div className="flex items-center space-x-3.5 mb-4 pt-1">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0 shadow-md">
                <ShieldAlert className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                  기존 기기에서 로그인 승인 대기 중
                </h3>
                <p className="text-xs text-amber-400 font-bold flex items-center space-x-1.5 mt-0.5">
                  <Clock className="w-3.5 h-3.5 inline animate-spin" />
                  <span>승인 대기 시간: {approvalCountdown}초 남음</span>
                </p>
              </div>
            </div>

            {/* Error / Timeout / Rejected View */}
            {approvalError ? (
              <div className="space-y-4">
                <div className="p-4 bg-rose-950/80 border border-rose-800/80 rounded-2xl text-rose-200 text-xs sm:text-sm leading-relaxed flex items-start space-x-2.5">
                  <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>{approvalError}</div>
                </div>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleCancelApproval}
                    className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold border border-slate-700 transition cursor-pointer"
                  >
                    확인 및 닫기
                  </button>
                </div>
              </div>
            ) : (
              /* Waiting View */
              <div className="space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
                <div className="p-4 bg-slate-950/90 border border-slate-800 rounded-2xl space-y-2">
                  <p>
                    <strong className="text-cyan-400 font-bold">[{approvalPending.studentNumber}] {approvalPending.name}</strong> 학생 계정은 이미 다른 컴퓨터에서 접속 중입니다.
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    기존에 로그인되어 있던 컴퓨터 화면 우측에 <span className="text-amber-300 font-bold">[로그인 승인 요청]</span> 창이 전송되었습니다. 본인이 맞다면 해당 컴퓨터에서 <strong>[승인]</strong>을 눌러주세요.
                  </p>
                </div>

                {/* My Current Attempt Info (IP & UUID) */}
                <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-1.5 text-xs font-mono text-slate-400">
                  <div className="flex items-center justify-between">
                    <span className="font-sans flex items-center space-x-1">
                      <Globe className="w-3.5 h-3.5 text-cyan-400 inline" />
                      <span>현재 기기 접속 IP:</span>
                    </span>
                    <span className="font-bold text-cyan-300 bg-slate-900 px-2.5 py-0.5 rounded border border-slate-800">
                      {approvalPending.clientIp || '확인 불가'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-sans flex items-center space-x-1">
                      <Laptop className="w-3.5 h-3.5 text-amber-400 inline" />
                      <span>현재 기기 UUID:</span>
                    </span>
                    <span className="font-bold text-amber-300 bg-slate-900 px-2.5 py-0.5 rounded border border-slate-800 truncate max-w-[200px]" title={approvalPending.deviceId}>
                      {approvalPending.deviceId || '식별자 없음'}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800 text-[11px] text-slate-500 leading-relaxed">
                  💡 이전 컴퓨터가 이미 꺼졌거나 승인 버튼을 누를 수 없나요? 선생님께 말씀드리면 교사 대시보드에서 즉시 접속을 해제해 드립니다.
                </div>

                <div className="flex items-center justify-end space-x-3 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleCancelApproval}
                    className="px-5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-sm font-semibold transition cursor-pointer"
                  >
                    로그인 요청 취소
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disabled Account Notice Modal (Enlarged 1.25x for Chromebook/laptop clarity) */}
      {showDisabledModal && disabledStudentInfo && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border-2 border-rose-500/80 rounded-3xl max-w-[560px] w-full p-7 sm:p-8 shadow-2xl relative text-left">
            <div className="flex items-center space-x-4 mb-5">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0 shadow-lg">
                <Lock className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  실습실 접근 권한 비활성화 안내
                </h3>
                <p className="text-xs sm:text-sm text-rose-400 font-bold mt-0.5">
                  로그인이 일시 제한된 계정입니다.
                </p>
              </div>
            </div>

            <div className="p-5 bg-slate-950/95 border border-slate-800 rounded-2xl mb-6 space-y-3 text-sm sm:text-base text-slate-200 leading-relaxed shadow-inner font-medium">
              <p>
                안녕하세요, <strong className="text-cyan-400 font-black">[{disabledStudentInfo.number}] {disabledStudentInfo.name}</strong> 학생!
              </p>
              <p className="text-sm text-slate-300 leading-relaxed">
                현재 명단에는 등록되어 있으나, 실습실 로그인 권한이 <span className="text-rose-400 font-bold">[비활성화(접속 제한)]</span> 상태로 설정되어 있습니다.
              </p>
              <div className="p-3.5 bg-slate-900 rounded-xl border border-slate-800 text-xs sm:text-sm text-slate-400 space-y-1.5">
                <p className="font-bold text-slate-200">💡 왜 이런 안내가 뜨나요?</p>
                <p>• 단순 명단 보관 중이거나 다른 반/활동 진행 중일 수 있습니다.</p>
                <p>• 실습에 참여하시려면 <strong>담당 선생님께 로그인 권한 활성화</strong>를 요청해주세요.</p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowDisabledModal(false);
                  setStudentNumber('');
                  setName('');
                  setStudentNumberWarning(null);
                  setNameWarning(null);
                  setError(null);
                }}
                className="w-full sm:w-auto px-7 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm sm:text-base font-black border border-slate-700 transition cursor-pointer shadow-md"
              >
                확인 (닫기)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

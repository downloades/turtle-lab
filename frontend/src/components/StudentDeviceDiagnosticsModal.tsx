import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { StudentDeviceDiagnostics } from '../types';
import { formatDateTimeKST, formatKoreanDuration } from '../utils/date';
import {
  Laptop,
  Smartphone,
  Tablet,
  Activity as ActivityIcon,
  Shield,
  Wifi,
  Zap,
  Battery,
  BatteryCharging,
  Cpu,
  Monitor,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  LogOut,
  X,
  RefreshCw,
  Eye,
  AlertCircle,
  Split,
  Layers,
  History,
  Power
} from 'lucide-react';

interface StudentDeviceDiagnosticsModalProps {
  isOpen: boolean;
  studentId: number | null;
  onClose: () => void;
  onForceLogout?: (studentId: number, studentName: string) => void;
}

function formatBlurDuration(sec: number): string {
  return formatKoreanDuration(sec);
}

export const StudentDeviceDiagnosticsModal: React.FC<StudentDeviceDiagnosticsModalProps> = ({
  isOpen,
  studentId,
  onClose,
  onForceLogout,
}) => {
  const [data, setData] = useState<StudentDeviceDiagnostics | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUuid, setCopiedUuid] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  
  // Real-time tick for blur duration counting
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  const [countdown, setCountdown] = useState<number>(10);
  
  const isFetchingRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 1-second interval for real-time timer & 10s countdown
  useEffect(() => {
    const clock = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
      setCountdown((prev) => (prev <= 1 ? 10 : prev - 1));
    }, 1000);
    return () => clearInterval(clock);
  }, []);

  const fetchDiagnostics = useCallback(async (silent = false) => {
    if (!studentId || isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!silent) setIsLoading(true);
    setError(null);

    try {
      const res = await api.getStudentDeviceDiagnostics(studentId);
      setData((prev) => {
        if (!prev) return res;
        // Preserve live real-time websocket values (no rollback/flicker)
        return {
          ...res,
          tab_status: prev.online ? (prev.tab_status || res.tab_status) : res.tab_status,
          blur_since: prev.online ? prev.blur_since : res.blur_since,
          online: prev.online !== undefined ? prev.online : res.online,
          ping_ms: prev.ping_ms !== undefined && prev.ping_ms !== null ? prev.ping_ms : res.ping_ms,
          away_count: Math.max(prev.away_count, res.away_count),
          total_away_seconds: Math.max(prev.total_away_seconds, res.total_away_seconds),
          paste_count: Math.max(prev.paste_count, res.paste_count),
          run_count: Math.max(prev.run_count, res.run_count),
        };
      });
    } catch (err: any) {
      if (!silent) setError(err.message || '진단 정보를 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
      isFetchingRef.current = false;
    }
  }, [studentId]);

  // Reset 10s Auto Refresh Timer
  const resetTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(10);
    timerRef.current = setInterval(() => {
      fetchDiagnostics(true);
    }, 10000);
  }, [fetchDiagnostics]);

  useEffect(() => {
    if (isOpen && studentId) {
      fetchDiagnostics(false);
      resetTimer();
    } else {
      setData(null);
      setError(null);
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, studentId, fetchDiagnostics, resetTimer]);

  // WebSocket Live Real-time Listeners (Instantly updates online, tab status, away time, run, paste, ping)
  useEffect(() => {
    if (!isOpen || !studentId) return;

    const unsubTabChange = wsService.on('tab_change', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            tab_status: msg.tab_status,
            blur_since: msg.blur_since || null,
            away_count: msg.tab_status === 'blurred' ? prev.away_count + 1 : prev.away_count,
            total_away_seconds: msg.total_away_seconds !== undefined ? msg.total_away_seconds : prev.total_away_seconds
          };
        });
      }
    });

    const unsubTabBlurred = wsService.on('student_tab_blurred', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            tab_status: 'blurred',
            blur_since: msg.timestamp || Math.floor(Date.now() / 1000),
            away_count: prev.away_count + 1
          };
        });
      }
    });

    const unsubConnected = wsService.on('student_connected', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => prev ? { ...prev, online: true, tab_status: msg.tab_status || 'focused', blur_since: null, client_ip: msg.client_ip || prev.client_ip } : prev);
      }
    });

    const unsubDisconnected = wsService.on('student_disconnected', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => prev ? { ...prev, online: false, tab_status: 'focused', blur_since: null } : prev);
      }
    });

    const unsubPing = wsService.on('student_ping', (msg: any) => {
      if (msg.student_id === studentId && msg.ping_ms !== undefined) {
        setData((prev) => prev ? { ...prev, ping_ms: msg.ping_ms } : prev);
      }
    });

    const unsubPaste = wsService.on('student_paste', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => prev ? { ...prev, paste_count: (prev.paste_count || 0) + 1 } : prev);
      }
    });

    const unsubPasteBlocked = wsService.on('paste_blocked_alert', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => prev ? { ...prev, paste_count: (prev.paste_count || 0) + 1 } : prev);
      }
    });

    const unsubRun = wsService.on('student_run', (msg: any) => {
      if (msg.student_id === studentId) {
        setData((prev) => prev ? { ...prev, run_count: prev.run_count + 1 } : prev);
      }
    });

    const unsubGraded = wsService.on('student_graded', (msg: any) => {
      if (msg.student_id === studentId) {
        fetchDiagnostics(true);
      }
    });

    return () => {
      unsubTabChange();
      unsubTabBlurred();
      unsubConnected();
      unsubDisconnected();
      unsubPing();
      unsubPaste();
      unsubPasteBlocked();
      unsubRun();
      unsubGraded();
    };
  }, [isOpen, studentId, fetchDiagnostics]);

  if (!isOpen || !studentId) return null;

  const handleManualRefresh = () => {
    fetchDiagnostics(false);
    resetTimer();
  };

  const handleCopyUuid = () => {
    if (!data?.device_id) return;
    navigator.clipboard.writeText(data.device_id);
    setCopiedUuid(true);
    setTimeout(() => setCopiedUuid(false), 2000);
  };

  const handleCopyFullReport = () => {
    if (!data) return;
    let powerStr = '🔌 상시 유선 전원 (데스크톱 PC)';
    if (data.battery_level !== null && data.battery_level !== undefined) {
      powerStr = data.battery_charging
        ? (data.battery_level === 100 ? '🔌 전원 케이블 연결됨 (100% 완충)' : `⚡ 유선 충전 중 (${data.battery_level}%)`)
        : `🔋 배터리 사용 중 (${data.battery_level}%)`;
    }

    const reportText = `[터틀랩 학생 기기 및 실습 진단 리포트]
■ 학생: ${data.name} (${data.student_number}) / ${data.group_name || '미배정'}
■ 접속 상태: ${data.online ? (data.tab_status === 'blurred' ? `🚨 탭 이탈 중 (${data.blur_since ? formatBlurDuration(nowSec - data.blur_since) : ''})` : '🟢 실시간 온라인') : '⚪ 오프라인'}
■ 기기 UUID: ${data.device_id || '알 수 없음'}
■ 접속 IP: ${data.client_ip || '알 수 없음'}
■ OS / 브라우저: ${data.os_name || 'Windows 10/11'} / ${data.browser_name || 'Google Chrome'} (${data.device_type || '데스크톱 PC'})
■ 화면 해상도: ${data.screen_resolution || '-'} (창 크기: ${data.window_size || '-'}) ${data.is_split_window ? '[화면 분할 감지됨]' : ''}
■ 하드웨어: CPU ${data.cpu_cores ? `${data.cpu_cores}코어` : '-'} / RAM ${data.memory_gb ? `약 ${data.memory_gb}GB` : '-'} / GPU ${data.gpu_renderer || '-'}
■ 전원 상태: ${powerStr}
■ 레이턴시(Ping): ${data.ping_ms !== null && data.ping_ms !== undefined ? `${data.ping_ms}ms` : '-'}
■ 실습 참여도:
  - 딴짓(화면 이탈): ${data.away_count}회 (${formatKoreanDuration(data.total_away_seconds)} 누적)
  - 코드 복붙(Ctrl+V): ${data.paste_count}회
  - 코드 실행: ${data.run_count}회
  - 정답 열람: ${data.viewed_solution_count}회
  - 최근 오류: ${data.last_error || '없음'}
■ 접속 일시:
  - 최초 등록일: ${data.created_at ? formatDateTimeKST(data.created_at) : '-'}
  - 최초 로그인: ${data.first_login_at ? formatDateTimeKST(data.first_login_at) : '-'}
  - 최종 로그인: ${data.last_login_at ? formatDateTimeKST(data.last_login_at) : '-'}
  - 누적 로그인: ${data.total_login_count}회`;

    navigator.clipboard.writeText(reportText);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const getDeviceIcon = (type?: string | null) => {
    if (type === '스마트폰') return <Smartphone className="w-4 h-4 text-cyan-400" />;
    if (type === '태블릿') return <Tablet className="w-4 h-4 text-indigo-400" />;
    if (type === '노트북') return <Laptop className="w-4 h-4 text-cyan-400" />;
    return <Monitor className="w-4 h-4 text-emerald-400" />;
  };

  const getPingBadge = (ping?: number | null, online?: boolean) => {
    if (!online) {
      return (
        <span className="inline-flex items-center space-x-1 text-slate-500 font-mono text-xs bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800">
          <span>- (오프라인)</span>
        </span>
      );
    }
    if (ping === null || ping === undefined) {
      return (
        <span className="inline-flex items-center space-x-1 text-slate-400 font-mono text-xs bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800">
          <RefreshCw className="w-3 h-3 text-cyan-400 animate-spin" />
          <span>측정 대기</span>
        </span>
      );
    }
    if (ping < 50) {
      return (
        <span className="inline-flex items-center space-x-1 text-emerald-400 font-mono font-bold text-xs bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/50">
          <Zap className="w-3 h-3 text-emerald-400" />
          <span>{ping}ms (⚡ 빠름)</span>
        </span>
      );
    }
    if (ping < 150) {
      return (
        <span className="inline-flex items-center space-x-1 text-amber-400 font-mono font-bold text-xs bg-amber-950/60 px-2 py-0.5 rounded border border-amber-800/50">
          <Wifi className="w-3 h-3 text-amber-400" />
          <span>{ping}ms (보통)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center space-x-1 text-rose-400 font-mono font-bold text-xs bg-rose-950/60 px-2 py-0.5 rounded border border-rose-800/50">
        <AlertTriangle className="w-3 h-3 text-rose-400" />
        <span>{ping}ms (지연)</span>
      </span>
    );
  };

  const getLoginTypeBadge = (loginType?: string | null) => {
    switch (loginType) {
      case '중복 세션 차단':
      case 'duplicate_attempt':
      case '중복 시도':
        return (
          <span className="px-2.5 py-0.5 text-xs rounded bg-amber-950 text-amber-300 border border-amber-800 font-bold">
            ⚠️ 중복 세션 차단
          </span>
        );
      case '중복 세션 전환':
      case 'force_login':
      case '중복 전환':
        return (
          <span className="px-2.5 py-0.5 text-xs rounded bg-purple-950 text-purple-300 border border-purple-800 font-bold">
            🔄 중복 세션 전환
          </span>
        );
      case '접속 종료':
      case 'disconnect':
        return (
          <span className="px-2.5 py-0.5 text-xs rounded bg-slate-800 text-slate-300 border border-slate-700 font-medium">
            🚪 접속 종료
          </span>
        );
      case '로그인':
      case '정상 로그인':
      case 'connect':
      default:
        return (
          <span className="px-2.5 py-0.5 text-xs rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
            🟢 로그인
          </span>
        );
    }
  };

  // Helper for power / battery text
  const renderPowerInfo = () => {
    if (!data) return '-';
    // If battery info is present (Laptop, Tablet, Mobile)
    if (data.battery_level !== null && data.battery_level !== undefined) {
      if (data.battery_charging) {
        return (
          <span className="text-emerald-300 font-medium flex items-center space-x-1.5">
            <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
            <span>{data.battery_level === 100 ? '🔌 전원 어댑터 연결 (100% 완충)' : `⚡ 유선 충전 중 (${data.battery_level}%)`}</span>
          </span>
        );
      }
      const isLow = data.battery_level <= 20;
      return (
        <span className={`font-medium flex items-center space-x-1.5 ${isLow ? 'text-rose-400 font-bold animate-pulse' : 'text-amber-300'}`}>
          <Battery className={`w-3.5 h-3.5 ${isLow ? 'text-rose-400' : 'text-amber-400'}`} />
          <span>{isLow ? `🚨 배터리 부족 (${data.battery_level}%)` : `🔋 배터리 사용 중 (${data.battery_level}%)`}</span>
        </span>
      );
    }
    return (
      <span className="text-white font-medium flex items-center space-x-1.5">
        <Power className="w-3.5 h-3.5 text-emerald-400" />
        <span>상시 유선 전원 ({data.device_type || '데스크톱 PC'})</span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-cyan-950/80 border border-cyan-800/60 text-cyan-400">
              <Laptop className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h3 className="text-lg sm:text-xl font-black text-white">
                  {data?.name || '학생'} <span className="text-slate-400 font-mono text-sm font-normal">({data?.student_number})</span>
                </h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800 font-bold">
                  {data?.group_name || '미배정'}
                </span>
                {data && (
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-bold border transition-all ${
                      !data.online
                        ? 'bg-slate-800 text-slate-400 border-slate-700'
                        : data.tab_status === 'blurred'
                        ? 'bg-rose-950 text-rose-300 border-rose-800 animate-pulse'
                        : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                    }`}
                  >
                    {!data.online
                      ? '⚪ 오프라인'
                      : data.tab_status === 'blurred'
                      ? `🚨 탭 이탈 중 ${data.blur_since ? `(${formatBlurDuration(nowSec - data.blur_since)})` : ''}`
                      : '🟢 실시간 온라인'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                기기 식별 UUID, 하드웨어 스펙, 네트워크 및 실습 집중도 정밀 진단
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleManualRefresh}
              disabled={isLoading}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-lg border border-slate-700 transition cursor-pointer"
              title="지금 즉시 진단 데이터 새로고침"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              <span className="font-mono text-[11px] text-slate-400">10초 자동 갱신 ({countdown}s)</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
              title="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6 custom-scrollbar text-sm">
          {isLoading && !data && (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
              <p className="text-slate-400 text-sm">학생 기기 및 실습 환경 진단 중...</p>
            </div>
          )}

          {error && (
            <div className="p-4 bg-rose-950/40 border border-rose-800 rounded-xl flex items-center space-x-3 text-rose-300">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <div className="flex-1">{error}</div>
              <button
                onClick={() => fetchDiagnostics(false)}
                className="px-3 py-1 bg-rose-900/60 hover:bg-rose-800 text-xs rounded-lg font-bold cursor-pointer"
              >
                다시 시도
              </button>
            </div>
          )}

          {data && (
            <>
              {/* SECTION 1: 실습 참여 & 집중도 요약 */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
                  <h4 className="text-sm font-bold text-indigo-300 flex items-center space-x-2">
                    <ActivityIcon className="w-4 h-4 text-indigo-400" />
                    <span>실습 참여 및 집중도 진단</span>
                  </h4>
                  {data.is_split_window && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center space-x-1 animate-pulse">
                      <Split className="w-3 h-3" />
                      <span>🚨 화면 분할(스플릿 뷰) 감지됨</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-lg">
                    <span className="text-xs text-slate-400 block mb-1">화면 이탈 (딴짓)</span>
                    <div className="flex items-baseline space-x-1">
                      <span className={`text-lg font-black ${data.away_count > 3 ? 'text-rose-400' : 'text-white'}`}>
                        {data.away_count}회
                      </span>
                      <span className="text-xs text-slate-400 font-mono">
                        ({data.online && data.tab_status === 'blurred' && data.blur_since
                          ? `${formatKoreanDuration(data.total_away_seconds + Math.max(0, Math.floor(nowSec - data.blur_since)))} 누적`
                          : `${formatKoreanDuration(data.total_away_seconds)} 누적`})
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-lg">
                    <span className="text-xs text-slate-400 block mb-1">외부 코드 복붙 (Ctrl+V)</span>
                    <span className={`text-lg font-black ${data.paste_count > 5 ? 'text-amber-400' : 'text-white'}`}>
                      {data.paste_count}회
                    </span>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-lg">
                    <span className="text-xs text-slate-400 block mb-1">코드 실행 (Run)</span>
                    <span className="text-lg font-black text-cyan-300">
                      {data.run_count}회
                    </span>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-lg">
                    <span className="text-xs text-slate-400 block mb-1">정답(모범답안) 열람</span>
                    <span className={`text-lg font-black ${data.viewed_solution_count > 0 ? 'text-purple-400' : 'text-slate-400'}`}>
                      {data.viewed_solution_count}회
                    </span>
                  </div>
                </div>

                {data.last_error && (
                  <div className="mt-3 p-3 bg-rose-950/30 border border-rose-900/50 rounded-xl flex items-start space-x-2.5 text-xs shadow-inner">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-rose-300">최근 발생 오류</span>
                        <div className="flex items-center space-x-1.5 text-xs text-rose-300 font-medium">
                          {data.last_error_time && (
                            <span className="font-mono">
                              발생: {new Date(data.last_error_time).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          <span className="text-slate-400">• 3일 경과 시 자동 정리</span>
                        </div>
                      </div>
                      <div className="font-mono text-rose-100 bg-rose-950/60 p-2.5 rounded-lg border border-rose-900/60 text-xs sm:text-sm font-medium break-all leading-relaxed">
                        {data.last_error}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 2: 기기 사양 & 네트워크 정밀 환경 */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
                  <h4 className="text-sm font-bold text-cyan-300 flex items-center space-x-2">
                    <Monitor className="w-4 h-4 text-cyan-400" />
                    <span>기기 사양 및 네트워크 정밀 환경</span>
                  </h4>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs text-slate-400">웹소켓 레이턴시:</span>
                    {getPingBadge(data.ping_ms, data.online)}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Left Column */}
                  <div className="space-y-2.5 bg-slate-900/60 p-3.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Shield className="w-3.5 h-3.5 text-slate-500" />
                        <span>기기 고유 식별자 (UUID)</span>
                      </span>
                      {data.device_id ? (
                        <button
                          onClick={handleCopyUuid}
                          className="flex items-center space-x-1 font-mono text-xs bg-slate-950 hover:bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-cyan-300 transition cursor-pointer"
                          title="UUID 전체 복사"
                        >
                          {copiedUuid ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                          <span>{data.device_id.slice(0, 8)}...{data.device_id.slice(-4)}</span>
                        </button>
                      ) : (
                        <span className="text-slate-500">-</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Wifi className="w-3.5 h-3.5 text-slate-500" />
                        <span>접속 IP 주소</span>
                      </span>
                      {data.online ? (
                        <span className="font-mono text-emerald-400 font-bold bg-slate-950 px-2.5 py-0.5 rounded border border-emerald-900/60 flex items-center space-x-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block"></span>
                          <span>{data.client_ip || '알 수 없음'}</span>
                          <span className="text-xs text-emerald-400 font-bold">(실시간 접속)</span>
                        </span>
                      ) : data.client_ip ? (
                        <span className="font-mono text-slate-300 font-bold bg-slate-950 px-2.5 py-0.5 rounded border border-slate-800 flex items-center space-x-1.5">
                          <span className="w-2 h-2 rounded-full bg-slate-500 inline-block"></span>
                          <span>{data.client_ip}</span>
                          <span className="text-xs text-slate-300 font-medium">(마지막 접속 기록)</span>
                        </span>
                      ) : (
                        <span className="font-mono text-slate-500 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                          미접속 (기록 없음)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        {getDeviceIcon(data.device_type)}
                        <span>기기 형태 & OS</span>
                      </span>
                      <span className="text-white font-medium">
                        {data.device_type || '데스크톱 PC'} • {data.os_name || 'Windows 10/11'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Monitor className="w-3.5 h-3.5 text-slate-500" />
                        <span>브라우저</span>
                      </span>
                      <span className="text-white font-medium">
                        {data.browser_name || 'Google Chrome'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Split className="w-3.5 h-3.5 text-slate-500" />
                        <span>해상도 / 브라우저 창</span>
                      </span>
                      <span className="font-mono text-slate-300">
                        {data.screen_resolution || '-'} / {data.window_size || '-'}
                      </span>
                    </div>
                  </div>

                  {/* Right Column */}
                  <div className="space-y-2.5 bg-slate-900/60 p-3.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Cpu className="w-3.5 h-3.5 text-slate-500" />
                        <span>CPU 코어 / RAM 메모리</span>
                      </span>
                      <span className="font-mono text-white">
                        {data.cpu_cores ? `${data.cpu_cores} Cores` : '-'} / {data.memory_gb ? `약 ${data.memory_gb} GB` : '-'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Zap className="w-3.5 h-3.5 text-slate-500" />
                        <span>GPU 그래픽 렌더러</span>
                      </span>
                      <span className="font-mono text-slate-200 text-xs truncate max-w-[200px]" title={data.gpu_renderer || '-'}>
                        {data.gpu_renderer || '-'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Power className="w-3.5 h-3.5 text-slate-500" />
                        <span>전원 및 배터리 상태</span>
                      </span>
                      {renderPowerInfo()}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-500" />
                        <span>터치 입력 지원</span>
                      </span>
                      <span className="text-white">
                        {data.is_touch ? '터치 지원 (스크린/펜)' : '터치 미지원 (일반)'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>언어 / 타임존</span>
                      </span>
                      <span className="text-slate-200 font-mono text-xs">
                        {data.language || 'ko-KR'} ({data.timezone || 'Asia/Seoul'})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Explanatory Policy Note on Last-Known IP & Hardware spec retention */}
                <div className="mt-3.5 p-3.5 bg-slate-900/95 border-2 border-slate-700/80 rounded-xl flex items-start space-x-3 text-xs sm:text-sm text-slate-200 font-medium shadow-md">
                  <Shield className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <span className="font-extrabold text-cyan-300">💡 접속 IP 및 기기 환경 보존 안내: </span>
                    학생이 오프라인 상태일 때도 가장 최근에 접속했던 <strong className="text-white font-bold">마지막 접속 기록 기준 IP 주소 및 기기 사양 정보</strong>를 보존하여 표시하며, 하단의 <strong className="text-amber-300 font-bold">최근 접속 이력(최신 5건)</strong>을 통해 로그인 일시와 변경 내역을 추적할 수 있습니다.
                  </div>
                </div>
              </div>

              {/* SECTION 3: 접속 일시 및 최근 접속 이력 (최근 5건, 최신순) */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
                  <h4 className="text-sm font-bold text-amber-300 flex items-center space-x-2">
                    <History className="w-4 h-4 text-amber-400" />
                    <span>접속 일시 및 최근 접속 이력 (최신 5건)</span>
                  </h4>
                  <span className="text-xs text-slate-400">
                    총 누적 접속: <strong className="text-white font-mono">{data.total_login_count}회</strong>
                  </span>
                </div>

                {/* Top timestamps summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4 text-xs">
                  <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                    <span className="text-slate-400 block mb-0.5">계정 최초 등록일</span>
                    <span className="font-mono text-slate-300 font-medium">
                      {data.created_at ? formatDateTimeKST(data.created_at) : '-'}
                    </span>
                  </div>

                  <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                    <span className="text-slate-400 block mb-0.5">최초 로그인 일시</span>
                    <span className="font-mono text-cyan-300 font-medium">
                      {data.first_login_at ? formatDateTimeKST(data.first_login_at) : '-'}
                    </span>
                  </div>

                  <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                    <span className="text-slate-400 block mb-0.5">최종(최근) 로그인 일시</span>
                    <span className="font-mono text-emerald-400 font-medium">
                      {data.last_login_at ? formatDateTimeKST(data.last_login_at) : '-'}
                    </span>
                  </div>
                </div>

                {/* Timeline table (Max 5 items, newest first) */}
                {data.recent_logins.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-xs bg-slate-900/40 rounded-lg border border-slate-800">
                    최근 접속 기록이 없습니다.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/40">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-semibold">
                          <th className="py-2 px-3">일시 (KST)</th>
                          <th className="py-2 px-3">접속 IP</th>
                          <th className="py-2 px-3">기기 / 브라우저</th>
                          <th className="py-2 px-3 text-right">유형</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {data.recent_logins.slice(0, 5).map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                              {formatDateTimeKST(item.timestamp)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                              {item.client_ip || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-300">
                              {[item.device_type, item.os_name, item.browser_name].filter(Boolean).join(' • ') || (item.device_id ? `기기 (ID: ${item.device_id.slice(0, 8)})` : '노트북 / PC')}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {getLoginTypeBadge(item.login_type)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            onClick={handleCopyFullReport}
            disabled={!data}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg transition flex items-center space-x-1.5 border border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            {copiedReport ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-400" />}
            <span>{copiedReport ? '클립보드에 복사됨!' : '전체 진단 내용 복사'}</span>
          </button>

          <div className="flex items-center space-x-2">
            {data?.online && onForceLogout && (
              <button
                onClick={() => {
                  onForceLogout(data.student_id, data.name);
                  onClose();
                }}
                className="px-3.5 py-2 bg-amber-950/80 hover:bg-amber-900 text-amber-300 text-xs font-bold rounded-lg transition border border-amber-800 flex items-center space-x-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>강제 로그아웃</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg transition border border-slate-700 cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

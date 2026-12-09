import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api';
import { DbEventLog } from '../types';
import { formatDateTimeKST, getTodayDateKST } from '../utils/date';
import { 
  X, 
  Calendar, 
  Search, 
  RefreshCw, 
  Trash2, 
  CheckCircle2, 
  AlertCircle, 
  AlertTriangle, 
  RotateCcw, 
  Award, 
  Sparkles, 
  Code, 
  Layers, 
  Globe,
  Clock,
  Download,
  Info,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  KeyRound,
  ShieldCheck,
  LogOut
} from 'lucide-react';

interface AdminLogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PAGE_SIZE = 50;

export const AdminLogModal: React.FC<AdminLogModalProps> = ({ isOpen, onClose }) => {
  const todayStr = getTodayDateKST();
  const [logs, setLogs] = useState<DbEventLog[]>([]);
  const [total, setTotal] = useState(0);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  
  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  
  // Date filtering & search
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  
  const [loading, setLoading] = useState(false);
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false);
  const [countdown, setCountdown] = useState(10);
  const [exporting, setExporting] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeResult, setPurgeResult] = useState<string | null>(null);

  const isFetchingRef = useRef(false);
  const autoRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live Debounce Search (250ms delay)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Core Log Fetch Function (Guaranteed no double/overlapping requests)
  const fetchLogs = useCallback(async (isAuto = false, pageToFetch = currentPage) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    
    if (isAuto) {
      setIsAutoRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const res = await api.getEventLogs({
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        event_type: selectedType === 'all' ? undefined : selectedType,
        search: debouncedSearch.trim() || undefined,
        limit: PAGE_SIZE,
        offset: (pageToFetch - 1) * PAGE_SIZE,
      });
      setLogs(res.logs || []);
      setTotal(res.total || 0);
      setAvailableDates(res.available_dates || []);
    } catch (err) {
      console.error('Failed to load event logs:', err);
    } finally {
      setLoading(false);
      setIsAutoRefreshing(false);
      isFetchingRef.current = false;
    }
  }, [startDate, endDate, selectedType, debouncedSearch, currentPage]);

  // Reset 10-Second Auto-refresh Timer
  const resetTimer = useCallback(() => {
    if (autoRefreshTimerRef.current) {
      clearInterval(autoRefreshTimerRef.current);
    }
    setCountdown(10);
    autoRefreshTimerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchLogs(true, currentPage);
          return 10;
        }
        return prev - 1;
      });
    }, 1000);
  }, [fetchLogs, currentPage]);

  // Trigger search / filter changes + manage timer lifecycle
  useEffect(() => {
    if (isOpen) {
      setCurrentPage(1);
      fetchLogs(false, 1);
      resetTimer();
    }
    return () => {
      if (autoRefreshTimerRef.current) {
        clearInterval(autoRefreshTimerRef.current);
      }
    };
  }, [isOpen, startDate, endDate, selectedType, debouncedSearch]);

  // Manual Refresh Handler (Fetches immediately and resets 10s countdown)
  const handleManualRefresh = () => {
    fetchLogs(false, currentPage);
    resetTimer();
  };

  const handlePageChange = (newPage: number) => {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (newPage < 1 || newPage > totalPages || newPage === currentPage) return;
    setCurrentPage(newPage);
    fetchLogs(false, newPage);
    resetTimer();
  };

  const handleSetQuickDate = (mode: 'today' | '7days' | '30days' | 'all') => {
    const now = new Date();
    if (mode === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (mode === '7days') {
      const past = new Date();
      past.setDate(now.getDate() - 7);
      setStartDate(getTodayDateKST(past));
      setEndDate(todayStr);
    } else if (mode === '30days') {
      const past = new Date();
      past.setDate(now.getDate() - 30);
      setStartDate(getTodayDateKST(past));
      setEndDate(todayStr);
    } else {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await api.exportEventLogsCsv({
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        event_type: selectedType === 'all' ? undefined : selectedType,
        search: debouncedSearch.trim() || undefined,
      });
    } catch (err: any) {
      alert(err.message || '로그 CSV 다운로드에 실패했습니다.');
    } finally {
      setExporting(false);
    }
  };

  const handlePurge6Months = async () => {
    const confirmMsg = '6개월(180일)이 지난 오래된 활동 로그를 데이터베이스에서 영구 삭제하시겠습니까?\n\n* 중요한 데이터는 먼저 [선택 기간 CSV 다운로드]로 백업하세요.';
    if (!window.confirm(confirmMsg)) return;

    setPurging(true);
    setPurgeResult(null);
    try {
      const res = await api.purgeOldEventLogs();
      setPurgeResult(res.message);
      fetchLogs(false);
      resetTimer();
      setTimeout(() => setPurgeResult(null), 5000);
    } catch (err: any) {
      alert(err.message || '로그 정리에 실패했습니다.');
    } finally {
      setPurging(false);
    }
  };

  const handleClearLogs = async () => {
    const confirmMsg = startDate || endDate
      ? `지정한 기간(${startDate || '처음'} ~ ${endDate || '현재'})의 모든 활동 로그를 영구 삭제하시겠습니까?`
      : '전체 시스템 활동 로그를 모두 영구 삭제하시겠습니까?';
    if (!window.confirm(confirmMsg)) return;

    try {
      await api.clearEventLogs(startDate || undefined);
      fetchLogs(false);
      resetTimer();
    } catch (err) {
      console.error('Failed to clear logs:', err);
    }
  };

  if (!isOpen) return null;

  const sevenDaysAgoStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return getTodayDateKST(d);
  })();

  const thirtyDaysAgoStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getTodayDateKST(d);
  })();

  const isToday = startDate === todayStr && endDate === todayStr;
  const is7Days = startDate === sevenDaysAgoStr && endDate === todayStr;
  const is30Days = startDate === thirtyDaysAgoStr && endDate === todayStr;
  const isAll = !startDate && !endDate;

  const getEventBadge = (type: string) => {
    switch (type) {
      case 'connect':
        return { label: '실습 접속', bg: 'bg-emerald-950/80 text-emerald-300 border-emerald-800', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> };
      case 'disconnect':
        return { label: '접속 종료', bg: 'bg-rose-950/80 text-rose-300 border-rose-800', icon: <AlertCircle className="w-3.5 h-3.5 text-rose-400" /> };
      case 'tab_blurred':
        return { label: '화면 이탈', bg: 'bg-rose-950/90 text-rose-300 border-rose-700 font-bold', icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-400" /> };
      case 'tab_focused':
        return { label: '화면 복귀', bg: 'bg-emerald-950/90 text-emerald-300 border-emerald-700 font-bold', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> };
      case 'paste_alert':
        return { label: '붙여넣기', bg: 'bg-cyan-950/90 text-cyan-300 border-cyan-700 font-bold', icon: <Copy className="w-3.5 h-3.5 text-cyan-400" /> };
      case 'duplicate_attempt':
        return { label: '중복 시도', bg: 'bg-amber-950/80 text-amber-300 border-amber-800', icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" /> };
      case 'force_login':
        return { label: '강제 전환', bg: 'bg-purple-950/80 text-purple-300 border-purple-800', icon: <RotateCcw className="w-3.5 h-3.5 text-purple-400" /> };
      case 'run':
        return { label: '코드 실행', bg: 'bg-cyan-950/80 text-cyan-300 border-cyan-800', icon: <Code className="w-3.5 h-3.5 text-cyan-400" /> };
      case 'grade':
        return { label: '과제 채점', bg: 'bg-amber-950/80 text-amber-300 border-amber-800', icon: <Award className="w-3.5 h-3.5 text-amber-400" /> };
      case 'submit':
        return { label: '최종 제출', bg: 'bg-indigo-950/80 text-indigo-300 border-indigo-800', icon: <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> };
      case 'password_change':
        return { label: '비번 변경', bg: 'bg-amber-950/80 text-amber-300 border-amber-800', icon: <KeyRound className="w-3.5 h-3.5 text-amber-400" /> };
      case 'password_reset':
        return { label: '비번 초기화', bg: 'bg-purple-950/80 text-purple-300 border-purple-800', icon: <RotateCcw className="w-3.5 h-3.5 text-purple-400" /> };
      case 'admin_login':
        return { label: '관리자/교사 로그인', bg: 'bg-indigo-950/80 text-indigo-300 border-indigo-800', icon: <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" /> };
      case 'admin_logout':
        return { label: '관리자/교사 로그아웃', bg: 'bg-amber-950/80 text-amber-300 border-amber-800', icon: <LogOut className="w-3.5 h-3.5 text-amber-400" /> };
      default:
        return { label: '시스템', bg: 'bg-slate-800 text-slate-300 border-slate-700', icon: <Layers className="w-3.5 h-3.5 text-slate-400" /> };
    }
  };

  const formatLogTime = (dateStr: string) => {
    return formatDateTimeKST(dateStr);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border border-slate-700/90 rounded-2xl max-w-5xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-950 border border-indigo-800 text-cyan-300">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">전체 시스템 활동 로그</h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-900 text-cyan-300 border border-slate-700 font-mono font-bold">
                  조회 {total}건
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">학생 접속, 코드 실행, 과제 채점 및 제출 기록을 조회 및 기간별 다운로드할 수 있습니다.</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Auto-refresh Status Badge & Timer */}
            <div 
              className="hidden sm:flex items-center space-x-1.5 bg-slate-900 px-2.5 py-1.5 rounded-xl border border-slate-800 text-[11px] text-slate-400 select-none"
              title="10초마다 자동으로 새로운 로그를 갱신합니다. 수동 새로고침 시 10초 타이머가 즉시 재설정됩니다."
            >
              <span className={`w-2 h-2 rounded-full ${isAutoRefreshing ? 'bg-cyan-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`} />
              <span>10초 자동 갱신</span>
              <span className="text-cyan-300 font-mono font-bold">({countdown}s)</span>
            </div>

            {/* Manual Refresh Button */}
            <button
              onClick={handleManualRefresh}
              disabled={loading || isAutoRefreshing}
              className="p-2 text-slate-300 hover:text-white rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 transition cursor-pointer flex items-center space-x-1.5 text-xs font-bold"
              title="지금 즉시 새로고침 (클릭 시 10초 타이머 초기화)"
            >
              <RefreshCw className={`w-4 h-4 ${loading || isAutoRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
              <span className="hidden md:inline">새로고침</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 6-Month Retention Notice Banner */}
        <div className="px-5 py-3 bg-slate-900/90 border-b border-cyan-800/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-slate-200 shrink-0 font-medium">
          <div className="flex items-center space-x-2.5 leading-relaxed">
            <Info className="w-5 h-5 text-cyan-400 shrink-0" />
            <span>
              <strong className="text-cyan-300 font-extrabold">💡 로그 보관 정책 안내:</strong> 시스템 활동 로그는 <strong className="text-white font-bold underline decoration-cyan-400">알림(로그)이 기록된 일시를 기준</strong>으로 <strong className="text-amber-300 font-bold">최근 6개월(180일)</strong>간 보관됩니다. 장기 보관이 필요한 기록은 상단의 조회 기간을 선택하여 <strong className="text-cyan-300 font-bold">[CSV 다운로드]</strong>로 안전하게 백업하세요.
            </span>
          </div>
          {purgeResult && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold text-xs shrink-0 animate-pulse">
              ✓ {purgeResult}
            </span>
          )}
        </div>

        {/* Filter & Export Toolbar */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800/80 flex flex-col gap-3 shrink-0">
          {/* Top Filter Row: Date Range Picker & Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-400 flex items-center space-x-1">
                <CalendarRange className="w-3.5 h-3.5 text-cyan-400" />
                <span>조회 기간:</span>
              </span>

              {/* Start Date */}
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500 font-mono cursor-pointer"
                placeholder="시작일"
                title="조회 시작일"
              />
              <span className="text-slate-500 text-xs">~</span>
              {/* End Date */}
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500 font-mono cursor-pointer"
                placeholder="종료일"
                title="조회 종료일"
              />

              {/* Quick Period Buttons */}
              <div className="inline-flex items-center space-x-1 ml-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleSetQuickDate('today')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    isToday
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  오늘
                </button>
                <button
                  type="button"
                  onClick={() => handleSetQuickDate('7days')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    is7Days
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  최근 7일
                </button>
                <button
                  type="button"
                  onClick={() => handleSetQuickDate('30days')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    is30Days
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  최근 30일
                </button>
                <button
                  type="button"
                  onClick={() => handleSetQuickDate('all')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    isAll
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  전체
                </button>
              </div>
            </div>

            {/* CSV Download Action Button */}
            <button
              onClick={handleExportCsv}
              disabled={exporting}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800/50 text-white text-xs font-bold rounded-lg shadow-sm transition cursor-pointer"
              title="선택한 기간 및 필터 조건의 전체 활동 로그를 CSV 파일로 다운로드합니다 (Excel 완벽 호환)"
            >
              <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-bounce' : ''}`} />
              <span>{exporting ? 'CSV 생성 중...' : '선택 기간 로그 다운로드 (CSV)'}</span>
            </button>
          </div>

          {/* Bottom Filter Row: Type Filter & Real-time Live Search */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/50">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500 font-bold cursor-pointer"
              >
                <option value="all">전체 유형 (전체 기록)</option>
                <option value="connect">실습 접속</option>
                <option value="disconnect">접속 종료</option>
                <option value="tab_blurred">화면 이탈(딴짓)</option>
                <option value="tab_focused">화면 복귀</option>
                <option value="paste_alert">대량 붙여넣기(Ctrl+V)</option>
                <option value="duplicate_attempt">중복 접속 시도</option>
                <option value="force_login">중복 접속 강제 전환</option>
                <option value="run">코드 실행</option>
                <option value="grade">과제 채점</option>
                <option value="submit">최종 제출</option>
                <option value="password_change">비밀번호 변경</option>
                <option value="password_reset">비밀번호 초기화</option>
                <option value="admin_login">관리자/교사 로그인</option>
                <option value="admin_logout">관리자/교사 로그아웃</option>
              </select>
            </div>

            {/* Live Search Input (Real-time Filtering with instant debounce) */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="실시간 검색 (학번/이름/IP/내용)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg pl-8 pr-7 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500 w-52 sm:w-64 font-medium placeholder-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                  title="검색어 지우기"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Log List View */}
        <div className="flex-1 overflow-y-auto p-3 divide-y divide-slate-800/40 min-h-[360px] max-h-[460px]">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 space-y-2">
              <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs">로그를 불러오는 중입니다...</span>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-20 text-center text-slate-500">
              <Calendar className="w-10 h-10 text-slate-700 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-bold text-slate-400">조회된 활동 로그가 없습니다.</p>
              <p className="text-xs text-slate-500 mt-1">조회 기간 또는 검색 조건을 변경해보세요.</p>
            </div>
          ) : (
            logs.map((log) => {
              const badge = getEventBadge(log.event_type);
              return (
                <div
                  key={log.id}
                  className="py-3 px-3 hover:bg-slate-800/40 rounded-xl transition flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start space-x-3 min-w-0">
                    <span className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${badge.bg}`}>
                      {badge.icon}
                      <span>{badge.label}</span>
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs sm:text-sm font-black text-white truncate">
                          {log.title}
                        </span>
                        {log.client_ip && (
                          <span className="text-[10px] font-mono text-cyan-300/80 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 flex items-center space-x-1">
                            <Globe className="w-3 h-3 text-cyan-400" />
                            <span>{log.client_ip}</span>
                          </span>
                        )}
                      </div>
                      {log.detail && (
                        <p className="text-xs text-slate-300 mt-0.5 leading-relaxed font-medium">
                          {log.detail}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] text-slate-400 font-mono shrink-0 pl-1 sm:pl-4 self-end sm:self-center">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>{formatLogTime(log.created_at)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 5-Page Block Pagination Controls Bar */}
        {total > 0 && Math.ceil(total / PAGE_SIZE) > 1 && (
          <div className="px-4 py-2.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between gap-2 select-none shrink-0 text-xs">
            <div className="text-slate-400 text-xs hidden sm:block">
              <span>페이지 </span>
              <strong className="text-white font-mono">{currentPage}</strong>
              <span> / </span>
              <span className="font-mono">{Math.ceil(total / PAGE_SIZE)}</span>
            </div>

            <div className="flex items-center space-x-1.5 mx-auto sm:mx-0">
              {(() => {
                const totalPages = Math.ceil(total / PAGE_SIZE);
                const currentBlock = Math.floor((currentPage - 1) / 5);
                const startPage = currentBlock * 5 + 1;
                const endPage = Math.min(totalPages, (currentBlock + 1) * 5);
                const isFirstBlock = currentBlock === 0;
                const isLastBlock = (currentBlock + 1) * 5 >= totalPages;

                const pages: number[] = [];
                for (let i = startPage; i <= endPage; i++) {
                  pages.push(i);
                }

                return (
                  <>
                    {/* Previous Block Button (< 이전) */}
                    <button
                      onClick={() => handlePageChange(Math.max(1, currentBlock * 5))}
                      disabled={isFirstBlock || loading}
                      className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        isFirstBlock || loading
                          ? 'opacity-30 text-slate-600 cursor-not-allowed'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer'
                      }`}
                      title="이전 5개 페이지"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>이전</span>
                    </button>

                    {/* Number Buttons in Current Block (e.g. 1~5, 6~10) */}
                    <div className="flex items-center space-x-1 px-1">
                      {pages.map((p) => (
                        <button
                          key={p}
                          onClick={() => handlePageChange(p)}
                          disabled={loading}
                          className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                            p === currentPage
                              ? 'bg-cyan-500 text-slate-950 font-black shadow-md shadow-cyan-500/30'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>

                    {/* Next Block Button (다음 >) */}
                    <button
                      onClick={() => handlePageChange(Math.min(totalPages, (currentBlock + 1) * 5 + 1))}
                      disabled={isLastBlock || loading}
                      className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        isLastBlock || loading
                          ? 'opacity-30 text-slate-600 cursor-not-allowed'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer'
                      }`}
                      title="다음 5개 페이지"
                    >
                      <span>다음</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                );
              })()}
            </div>

            <span className="text-[11px] text-slate-500 font-mono hidden sm:inline">
              50건씩 표시
            </span>
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-400 flex items-center space-x-2">
            <span>
              표시 중:{' '}
              <strong className="text-cyan-300 font-bold">
                {total > 0 ? (currentPage - 1) * PAGE_SIZE + 1 : 0} ~ {Math.min(currentPage * PAGE_SIZE, total)}
              </strong>{' '}
              / 총 {total}건
            </span>
            {(startDate || endDate) && (
              <span className="font-mono text-cyan-400/90">
                ({startDate || '처음'} ~ {endDate || '오늘'})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center space-x-2">
            {/* 6-Month Purge Button */}
            <button
              onClick={handlePurge6Months}
              disabled={purging}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs text-amber-300 hover:text-white bg-amber-950/40 hover:bg-amber-900/60 border border-amber-800/60 rounded-xl transition cursor-pointer"
              title="6개월(180일)이 경과한 오래된 로그를 안전하게 일괄 정리합니다"
            >
              <Trash2 className="w-3.5 h-3.5 text-amber-400" />
              <span>{purging ? '정리 중...' : '6개월 이전 로그 정리'}</span>
            </button>

            {/* Clear Filtered Logs */}
            <button
              onClick={handleClearLogs}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs text-rose-400 hover:text-white bg-rose-950/40 hover:bg-rose-900/60 border border-rose-900/60 rounded-xl transition cursor-pointer"
              title="현재 지정된 조건의 로그를 삭제"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{startDate || endDate ? '선택 기간 삭제' : '전체 삭제'}</span>
            </button>

            <button
              onClick={onClose}
              className="px-5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl border border-slate-700 transition cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

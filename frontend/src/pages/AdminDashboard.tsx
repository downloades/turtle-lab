import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { DashboardStats } from '../types';
import { Navbar } from '../components/Navbar';
import { NoticeModal, NoticeModalState } from '../components/AppDialogModal';
import { 
  Layers, 
  Play, 
  Square, 
  ArrowRight, 
  Lightbulb,
  Sparkles,
  ChevronRight,
  Users,
  ShieldCheck,
  AlertCircle,
  RotateCw
} from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const { admin } = useAuth();
  const isSuperAdmin = admin?.role === 'SUPERADMIN' || admin?.role === 'admin' || admin?.username === 'admin' || (admin && admin.role !== 'TEACHER');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);

  const fetchStats = async () => {
    try {
      const data = await api.getDashboardStats();
      setStats(data);
      setFetchError(null);
    } catch (err: any) {
      console.error('Failed to load stats:', err);
      if (err.status === 401) {
        sessionStorage.removeItem('turtle_admin_token');
        window.location.href = '/admin';
        return;
      }
      setFetchError(err.message || '수업 관제 데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 3000);
    const unsub = wsService.on('*', () => {
      fetchStats();
    });
    return () => {
      clearInterval(interval);
      unsub();
    };
  }, []);

  const handleUpdateActivityStatus = async (status: string) => {
    if (!stats?.current_activity) return;
    try {
      await api.updateActivity(stats.current_activity.id, { status });
      await fetchStats();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '상태 변경 실패',
        message: err.message || '상태 변경 중 오류가 발생했습니다.',
      });
    }
  };

  if (loading && !stats) {
    return (
      <div className="min-h-screen bg-[#0b0f19] text-white flex flex-col items-center justify-center space-y-4">
        <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-slate-400 font-medium animate-pulse">수업 관제 시스템을 불러오는 중...</p>
      </div>
    );
  }

  if (fetchError && !stats) {
    return (
      <div className="min-h-screen bg-[#0b0f19] text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
            <AlertCircle className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-black text-white">수업 데이터를 불러올 수 없습니다</h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {fetchError}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              onClick={() => {
                setLoading(true);
                setFetchError(null);
                fetchStats();
              }}
              className="w-full sm:w-auto px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center justify-center space-x-2 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>다시 시도</span>
            </button>
            <button
              onClick={() => {
                window.location.href = '/admin';
              }}
              className="w-full sm:w-auto px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm rounded-xl transition cursor-pointer"
            >
              로그인 화면으로 이동
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!stats) {
    return null;
  }

  const act = stats.current_activity;

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Top Title & Activity Status Controller */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center space-x-3">
              <span>Python Lab 수업 관제 대시보드</span>
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              실시간 수업 진행 통제 및 학생 모니터링
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Activity Status Controller */}
            {act ? (
              <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl text-sm shadow-sm">
                <div className="px-3 py-1.5 bg-slate-950 rounded-lg flex items-center space-x-2">
                  <span className="text-slate-400 text-xs font-semibold">활동:</span>
                  <span className="font-extrabold text-white text-xs truncate max-w-[160px]">{act.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                      act.status === 'RUNNING'
                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        : act.status === 'WAITING'
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-rose-950 text-rose-400 border border-rose-800'
                    }`}
                  >
                    {act.status === 'RUNNING' ? '수업 진행 중' : act.status === 'WAITING' ? '시작 대기' : '수업 중지됨'}
                  </span>
                </div>

                {act.status === 'WAITING' && (
                  <button
                    onClick={() => handleUpdateActivityStatus('RUNNING')}
                    className="flex items-center space-x-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold transition text-xs shadow-sm cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3 fill-white" />
                    <span>수업 시작</span>
                  </button>
                )}

                {act.status === 'RUNNING' && (
                  <button
                    onClick={() => handleUpdateActivityStatus('ENDED')}
                    className="flex items-center space-x-1 px-2.5 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded-lg font-bold transition text-xs shadow-sm cursor-pointer shrink-0"
                    title="수업을 중지하고 학생 화면을 닫습니다"
                  >
                    <Square className="w-3 h-3 fill-white" />
                    <span>수업 중지</span>
                  </button>
                )}

                {(act.status === 'ENDED' || act.status === 'PAUSED') && (
                  <button
                    onClick={() => handleUpdateActivityStatus('RUNNING')}
                    className="flex items-center space-x-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold transition text-xs shadow-sm cursor-pointer shrink-0"
                    title="수업을 재개하여 학생 접속 및 코딩을 활성화합니다"
                  >
                    <Play className="w-3 h-3 fill-white" />
                    <span>수업 재개</span>
                  </button>
                )}

                {/* 더보기 버튼 (수업 중지와 살짝 이격) */}
                <a
                  href="/admin/activities"
                  className="flex items-center space-x-1 px-2.5 py-1.5 ml-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg font-bold transition text-xs border border-slate-700/80 shadow-sm cursor-pointer shrink-0"
                  title="전체 활동 관리 페이지로 이동"
                >
                  <span>더보기</span>
                  <ChevronRight className="w-3 h-3 text-slate-400" />
                </a>
              </div>
            ) : (
              <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl text-sm shadow-sm">
                <div className="px-3 py-1.5 bg-slate-950 rounded-lg flex items-center space-x-2">
                  <span className="text-slate-400 text-xs font-semibold">활동:</span>
                  <span className="font-medium text-slate-400 text-xs">선택된 활동 없음</span>
                </div>
                <a
                  href="/admin/activities"
                  className="flex items-center space-x-1 px-2.5 py-1.5 ml-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold transition text-xs shadow-sm cursor-pointer shrink-0"
                >
                  <span>더보기 (활동 관리)</span>
                  <ChevronRight className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </div>

        {/* 4 Stat Metric Cards (Top Row) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <span className="text-sm font-bold text-slate-400">전체 등록 학생</span>
              <div className="mt-3 flex items-baseline space-x-2">
                <span className="text-3xl sm:text-4xl font-black text-white">{stats.total_students}</span>
                <span className="text-sm text-slate-400 font-semibold">명</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 pt-2.5 border-t border-slate-800/80">
              💡 시스템에 등록된 전체 활성 학생 수
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <span className="text-sm font-bold text-slate-400">실시간 접속 학생</span>
              <div className="mt-3 flex items-baseline space-x-2">
                <span className="text-3xl sm:text-4xl font-black text-emerald-400">{stats.online_students}</span>
                <span className="text-sm text-slate-400 font-semibold">/ {stats.total_students}명</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 pt-2.5 border-t border-slate-800/80">
              ⚡ 현재 실시간 웹소켓으로 접속 중인 학생
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <span className="text-sm font-bold text-slate-400">오늘 코드 실행 건수</span>
              <div className="mt-3 flex items-baseline space-x-2">
                <span className="text-3xl sm:text-4xl font-black text-indigo-400">
                  {stats.today_runs_count ?? stats.active_students ?? 0}
                </span>
                <span className="text-sm text-slate-400 font-semibold">건</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 pt-2.5 border-t border-slate-800/80">
              🔄 오늘 학생들이 코드를 실행(Run)한 총 횟수 (매일 00시 초기화)
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <span className="text-sm font-bold text-slate-400">오늘 정답 채점 통과</span>
              <div className="mt-3 flex items-baseline space-x-2">
                <span className="text-3xl sm:text-4xl font-black text-emerald-400">{stats.passed_count ?? 0}</span>
                <span className="text-sm text-slate-400 font-semibold">건</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 pt-2.5 border-t border-slate-800/80">
              🏆 오늘 과제 채점을 통과한 총 건수 (매일 00시 초기화)
            </p>
          </div>
        </div>

        {/* Middle Section: Group Distribution, Superadmin Teacher Hub & Guide */}
        <div className={`grid grid-cols-1 ${isSuperAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-3'} gap-6 items-stretch mb-8`}>
          {/* Card 1: Group Distribution */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-100 flex items-center space-x-2">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>그룹별 인원</span>
                  <span className="text-xs font-bold text-indigo-400 bg-indigo-950/70 px-2 py-0.5 rounded-md border border-indigo-800/60">
                    총 {stats.group_distribution.reduce((acc, g) => acc + g.count, 0)}명
                  </span>
                </h3>
                <a href="/admin/students?tab=groups" className="text-xs text-indigo-400 hover:text-indigo-300 font-bold hover:underline">
                  관리 &gt;
                </a>
              </div>

              {/* Group Items Container */}
              <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                {stats.group_distribution.length === 0 ? (
                  <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-xs text-slate-500 text-center">
                    등록된 그룹이 없습니다.
                  </div>
                ) : (
                  stats.group_distribution.map((grp) => (
                    <div
                      key={grp.id || 'unassigned'}
                      className="flex items-center justify-between px-3.5 py-2.5 bg-slate-950 rounded-lg border border-slate-800 text-xs sm:text-sm font-medium"
                    >
                      <span className="font-bold text-slate-200 truncate">{grp.name}</span>
                      <span className="font-extrabold text-indigo-400 bg-slate-900 px-2.5 py-0.5 rounded-md border border-slate-700 shrink-0 text-xs">
                        {grp.count}명
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 text-xs text-slate-400 flex items-center justify-between">
              <span>학생 명단 관리 및 이동</span>
              <a href="/admin/students" className="text-indigo-400 font-bold hover:underline">
                학생 관리로 이동 &rarr;
              </a>
            </div>
          </div>

          {/* Card 2: Superadmin Teacher Management Hub (When Superadmin) */}
          {isSuperAdmin && (
            <div className="bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-900 border border-amber-700/60 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-black uppercase flex items-center space-x-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>최고 관리자 전용</span>
                  </span>
                  <span className="text-xs font-bold text-amber-400 bg-amber-950/80 px-2.5 py-0.5 rounded-md border border-amber-800/80">
                    최대 10명 제한
                  </span>
                </div>

                <h3 className="text-base font-black text-white flex items-center space-x-2">
                  <Users className="w-5 h-5 text-amber-400" />
                  <span>교사 계정 관리</span>
                </h3>
                
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Python Lab을 함께 운영할 교사 계정을 발급하고, 실시간 접속 현황 확인, 비밀번호 초기화 및 권한을 관리합니다.
                </p>
              </div>

              <div className="mt-6 pt-3.5 border-t border-amber-900/60 flex items-center justify-between">
                <span className="text-xs text-amber-300/80 font-medium">교사 추가 · 비번 초기화</span>
                <a
                  href="/admin/teachers"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs rounded-xl shadow-md transition flex items-center space-x-1.5 cursor-pointer hover:shadow-amber-500/20"
                >
                  <span>교사 관리 바로가기</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* Card 3: Teacher Guide & System Manual */}
          <div className={`${isSuperAdmin ? 'lg:col-span-1' : 'lg:col-span-2'} bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-900 border border-indigo-700/60 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col justify-between`}>
            <div className="space-y-2.5">
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-xs font-black uppercase flex items-center space-x-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>수업 가이드</span>
                </span>
                <span className="text-xs font-bold text-indigo-300 truncate">Python Lab 운영 완벽 매뉴얼</span>
              </div>

              <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                학생 등록부터 실시간 관제, 모범답안 설정, 엑셀 보고서까지!
              </h3>
              
              <p className="text-xs text-slate-300 leading-relaxed">
                수업을 성공적으로 이끌기 위한 시스템 작동 원리와 실전 팁을 상세한 설명과 예시로 확인하세요.
              </p>
            </div>

            <div className="mt-6 pt-3.5 border-t border-indigo-900/60 flex items-center justify-between">
              <span className="text-xs text-slate-400 pl-[3px]">기능 설명 및 팁</span>
              <a
                href="/admin/guide"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs rounded-xl shadow-md transition flex items-center space-x-1.5 hover:shadow-indigo-500/20 cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                <span>가이드 보러가기</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </main>

      {/* In-App Notice Modal */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Activity, Lesson } from '../types';
import { Navbar } from '../components/Navbar';
import { navigate } from '../App';
import { 
  Play, 
  CheckCircle2, 
  BookOpen, 
  Clock, 
  ArrowRight, 
  StopCircle,
  Lock,
  Sparkles,
  RotateCw
} from 'lucide-react';

export const filterStudentActivities = (acts: Activity[]): Activity[] => {
  if (!acts || acts.length === 0) return [];
  const activeActs = acts.filter((a) => a.status === 'RUNNING' || a.status === 'WAITING');
  if (activeActs.length > 0) {
    return activeActs;
  }
  return [acts[0]];
};

export const StudentActivity: React.FC = () => {
  const { student } = useAuth();

  const getSelectedActivityStorageKey = () => `turtle_selected_activity_${student?.id || 'default'}`;
  const getActivitiesCacheKey = () => `turtle_cached_activities_${student?.id || 'default'}`;
  const getProgressCacheKey = (actId: number) => `turtle_cached_progress_${student?.id || 'default'}_${actId}`;

  const getActivityIdFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('activity');
    return id ? parseInt(id, 10) : null;
  };

  // Helper to load cached activities instantly from localStorage
  const loadCachedActivities = (): Activity[] => {
    try {
      const raw = localStorage.getItem(getActivitiesCacheKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return filterStudentActivities(parsed);
        }
      }
    } catch (_) {}
    return [];
  };

  // Helper to load cached student progress instantly from localStorage
  const loadCachedProgress = (actId: number): { completed_lesson_ids: number[]; current_lesson_id: number | null } => {
    try {
      const raw = localStorage.getItem(getProgressCacheKey(actId));
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          completed_lesson_ids: Array.isArray(parsed.completed_lesson_ids) ? parsed.completed_lesson_ids : [],
          current_lesson_id: typeof parsed.current_lesson_id === 'number' ? parsed.current_lesson_id : null,
        };
      }
    } catch (_) {}
    return { completed_lesson_ids: [], current_lesson_id: null };
  };

  // Synchronous initial cache resolution for 0ms initial render
  const initialActivities = useRef(loadCachedActivities()).current;
  const initialUrlId = getActivityIdFromUrl();
  const initialSavedIdStr = student ? localStorage.getItem(getSelectedActivityStorageKey()) : null;
  const initialSavedId = initialSavedIdStr ? parseInt(initialSavedIdStr, 10) : null;

  const initialAct = (() => {
    if (initialUrlId) {
      const found = initialActivities.find((a) => a.id === initialUrlId);
      if (found) return found;
    }
    if (initialSavedId) {
      const found = initialActivities.find((a) => a.id === initialSavedId);
      if (found) return found;
    }
    if (initialActivities.length > 0) {
      return initialActivities.find((a) => a.status === 'RUNNING') || initialActivities[0];
    }
    return null;
  })();

  const initialProg = initialAct ? loadCachedProgress(initialAct.id) : { completed_lesson_ids: [], current_lesson_id: null };

  const [activities, setActivities] = useState<Activity[]>(initialActivities);
  const [selectedActivityId, setSelectedActivityId] = useState<number | null>(initialAct ? initialAct.id : null);
  const [activity, setActivity] = useState<Activity | null>(initialAct);
  const [completedLessonIds, setCompletedLessonIds] = useState<number[]>(initialProg.completed_lesson_ids);
  const [currentLessonId, setCurrentLessonId] = useState<number | null>(initialProg.current_lesson_id);
  const [loading, setLoading] = useState<boolean>(!initialAct);

  const selectedActivityIdRef = useRef<number | null>(initialAct ? initialAct.id : null);
  const currentActivityRef = useRef<Activity | null>(initialAct);
  const switchSeqRef = useRef<number>(0);

  const loadInitialData = async () => {
    try {
      const res = await api.getStudentActivities();
      const rawActs = Array.isArray(res) ? res : [];
      const allActs = filterStudentActivities(rawActs);
      setActivities(allActs);

      // Persist activities cache in localStorage
      try {
        localStorage.setItem(getActivitiesCacheKey(), JSON.stringify(allActs));
      } catch (_) {}

      const urlId = getActivityIdFromUrl();
      const savedIdStr = student ? localStorage.getItem(getSelectedActivityStorageKey()) : null;
      const savedId = savedIdStr ? parseInt(savedIdStr, 10) : null;

      let matchedAct: Activity | null = null;
      if (urlId) {
        matchedAct = allActs.find((a) => a.id === urlId) || null;
      }
      if (!matchedAct && savedId) {
        matchedAct = allActs.find((a) => a.id === savedId) || null;
      }
      if (!matchedAct && selectedActivityIdRef.current) {
        matchedAct = allActs.find((a) => a.id === selectedActivityIdRef.current) || null;
      }
      if (!matchedAct && allActs.length > 0) {
        matchedAct = allActs.find((a) => a.status === 'RUNNING') || allActs[0];
      }

      if (matchedAct) {
        const seq = ++switchSeqRef.current;
        selectedActivityIdRef.current = matchedAct.id;
        currentActivityRef.current = matchedAct;
        setSelectedActivityId(matchedAct.id);
        setActivity(matchedAct);

        if (student) {
          localStorage.setItem(getSelectedActivityStorageKey(), String(matchedAct.id));
        }
        const currentSearch = new URLSearchParams(window.location.search);
        if (currentSearch.get('activity') !== String(matchedAct.id)) {
          const newUrl = `${window.location.pathname}?activity=${matchedAct.id}`;
          window.history.replaceState({ path: newUrl }, '', newUrl);
        }

        const prog = await api.getStudentProgress(matchedAct.id);
        if (seq === switchSeqRef.current) {
          setCompletedLessonIds(prog.completed_lesson_ids || []);
          setCurrentLessonId(prog.current_lesson_id || null);
          try {
            localStorage.setItem(getProgressCacheKey(matchedAct.id), JSON.stringify(prog));
          } catch (_) {}
        }
      }
    } catch (err) {
      console.error('Failed to load activities:', err);
    } finally {
      setLoading(false);
    }
  };

  const refreshActivitiesList = async () => {
    try {
      const res = await api.getStudentActivities();
      const rawActs = Array.isArray(res) ? res : [];
      const allActs = filterStudentActivities(rawActs);
      setActivities(allActs);

      try {
        localStorage.setItem(getActivitiesCacheKey(), JSON.stringify(allActs));
      } catch (_) {}

      const currId = selectedActivityIdRef.current;
      let targetAct: Activity | null = null;
      if (currId) {
        targetAct = allActs.find((a) => a.id === currId) || null;
      }
      if (!targetAct && allActs.length > 0) {
        targetAct = allActs.find((a) => a.status === 'RUNNING') || allActs[0];
      }
      if (targetAct) {
        const hasChanged = !currentActivityRef.current || 
          currentActivityRef.current.id !== targetAct.id || 
          currentActivityRef.current.status !== targetAct.status ||
          currentActivityRef.current.title !== targetAct.title;

        if (hasChanged) {
          const seq = ++switchSeqRef.current;
          selectedActivityIdRef.current = targetAct.id;
          currentActivityRef.current = targetAct;
          setSelectedActivityId(targetAct.id);
          setActivity(targetAct);

          if (student) {
            localStorage.setItem(getSelectedActivityStorageKey(), String(targetAct.id));
          }
          const newUrl = `${window.location.pathname}?activity=${targetAct.id}`;
          window.history.replaceState({ path: newUrl }, '', newUrl);

          wsService.send({
            type: 'activity_switch',
            activity_id: targetAct.id,
            activity_title: targetAct.title,
          });

          const prog = await api.getStudentProgress(targetAct.id);
          if (seq === switchSeqRef.current) {
            setCompletedLessonIds(prog.completed_lesson_ids || []);
            setCurrentLessonId(prog.current_lesson_id || null);
            try {
              localStorage.setItem(getProgressCacheKey(targetAct.id), JSON.stringify(prog));
            } catch (_) {}
          }
        }
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadInitialData();

    // Notify server that student is on the activity lobby/menu (not inside a lesson)
    wsService.send({ type: 'lesson_view', lesson_id: null, is_menu: true });

    // Listen for browser navigation (back/forward)
    const handlePopState = () => {
      const urlId = getActivityIdFromUrl();
      if (urlId && urlId !== selectedActivityIdRef.current) {
        const found = activities.find((a) => a.id === urlId);
        if (found) handleSelectActivity(found);
      }
    };
    window.addEventListener('popstate', handlePopState);

    // Listen for realtime teacher activity state changes
    const unsubStatus = wsService.on('activity_status_changed', (data: any) => {
      const changedActId = data?.activity_id;
      const newStatus = data?.status;
      const newTitle = data?.title;

      // 1. INSTANT OPTIMISTIC STATE UPDATE (0.001s / 0.1초 안으로 즉각 잠금 해제!)
      if (changedActId && newStatus) {
        setActivities((prev) => {
          const updated = prev.map((a) =>
            a.id === changedActId ? { ...a, status: newStatus, ...(newTitle ? { title: newTitle } : {}) } : a
          );
          try {
            localStorage.setItem(getActivitiesCacheKey(), JSON.stringify(updated));
          } catch (_) {}
          return updated;
        });

        setActivity((prev) => {
          if (prev && prev.id === changedActId) {
            const updated = { ...prev, status: newStatus, ...(newTitle ? { title: newTitle } : {}) };
            currentActivityRef.current = updated;
            return updated;
          }
          return prev;
        });
      }

      // 2. Background sync full data silently
      refreshActivitiesList();
    });

    const unsubRefresh = wsService.on('force_refresh', () => {
      refreshActivitiesList();
    });

    const unsubConn = wsService.on('connection_change', (data) => {
      if (data.connected) {
        wsService.send({ type: 'lesson_view', lesson_id: null, is_menu: true });
        refreshActivitiesList();
      }
    });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      unsubStatus();
      unsubRefresh();
      unsubConn();
    };
  }, []);

  const handleSelectActivity = async (act: Activity) => {
    const prevAct = currentActivityRef.current;
    if (prevAct && prevAct.id === act.id) {
      return; // Already selected
    }

    const seq = ++switchSeqRef.current;
    selectedActivityIdRef.current = act.id;
    currentActivityRef.current = act;
    setSelectedActivityId(act.id);
    setActivity(act);

    if (student) {
      localStorage.setItem(getSelectedActivityStorageKey(), String(act.id));
    }

    const newUrl = `${window.location.pathname}?activity=${act.id}`;
    window.history.replaceState({ path: newUrl }, '', newUrl);

    // Notify teacher/admins of activity switch in real-time
    wsService.send({
      type: 'activity_switch',
      activity_id: act.id,
      activity_title: act.title,
      prev_title: prevAct?.title || '',
    });

    try {
      const prog = await api.getStudentProgress(act.id);
      // Drop stale out-of-order responses if user switched again
      if (seq === switchSeqRef.current) {
        setCompletedLessonIds(prog.completed_lesson_ids || []);
        setCurrentLessonId(prog.current_lesson_id || null);
        try {
          localStorage.setItem(getProgressCacheKey(act.id), JSON.stringify(prog));
        } catch (_) {}
      }
    } catch (_) {}
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] text-white flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!activity || activities.length === 0) {
    return (
      <div className="min-h-screen bg-[#0b0f19] text-white flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <div className="max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8">
            <Clock className="w-12 h-12 text-slate-500 mx-auto mb-3" />
            <h2 className="text-lg font-bold mb-1">진행 중인 활동이 없습니다</h2>
            <p className="text-xs text-slate-400">선생님이 활동을 시작하면 여기에 실습 목록이 표시됩니다.</p>
          </div>
        </div>
      </div>
    );
  }

  const isStoppedLocked = activity.status !== 'RUNNING';

  const basicLessons = activity.lessons.filter((l) => !l.optional);
  const optionalLessons = activity.lessons.filter((l) => l.optional);

  const getContinueLessonId = () => {
    if (currentLessonId) return currentLessonId;
    const firstIncomplete = activity.lessons.find((l) => !completedLessonIds.includes(l.id));
    return firstIncomplete ? firstIncomplete.id : activity.lessons[0]?.id;
  };

  const handleStartLesson = (lessonId: number) => {
    navigate(`/editor?activity=${activity.id}&lesson=${lessonId}`);
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col relative">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col relative z-10">

        {/* Multi-Activity Switcher Tab Bar (Shown when multiple activities exist) */}
        {activities.length > 1 && (
          <div className="mb-6 bg-slate-900/90 border border-slate-800 p-2 rounded-2xl flex flex-wrap items-center gap-2 shadow-sm">
            <span className="text-xs font-black text-slate-400 px-3 py-1">활동 전환:</span>
            {activities.map((act) => {
              const isSelected = act.id === activity.id;
              const isActRunning = act.status === 'RUNNING';
              return (
                <button
                  key={act.id}
                  onClick={() => handleSelectActivity(act)}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                    isSelected
                      ? 'bg-cyan-600 text-white shadow-md'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700/60'
                  }`}
                >
                  <span>{act.title}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                      isActRunning
                        ? isSelected ? 'bg-white/20 text-white' : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : isSelected ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {isActRunning ? '진행 중' : act.status === 'WAITING' ? '대기 중' : '중지됨'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {isStoppedLocked ? (
          <div className="flex-1 flex items-center justify-center py-12 px-4">
            <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-10 shadow-2xl text-center relative overflow-hidden">
              {/* 실시간 연결 및 대기 뱃지 */}
              <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-slate-800/90 border border-slate-700/60 text-xs font-semibold text-slate-200 mb-6 shadow-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs text-slate-200 font-bold">실시간 수업 대기 중 · 재개 시 즉시 시작</span>
              </div>

              <div className="relative w-16 h-16 mx-auto mb-5">
                <div className="absolute inset-0 bg-rose-500/20 rounded-2xl animate-pulse" />
                <div className="relative w-16 h-16 bg-rose-950/70 border border-rose-800/80 rounded-2xl flex items-center justify-center text-rose-400">
                  <Lock className="w-8 h-8" />
                </div>
              </div>

              <h2 className="text-xl font-black text-white mb-2">
                {activity.status === 'WAITING' ? '수업 대기 중입니다' : '현재 수업이 잠시 멈췄습니다'}
              </h2>
              <div className="text-sm text-slate-200 leading-relaxed mb-6 font-medium space-y-2">
                <p>
                  {activity.status === 'WAITING'
                    ? '선생님이 수업을 시작할 때까지 잠시만 기다려주세요. 수업이 시작되면 화면이 자동으로 열립니다.'
                    : '선생님이 설명 또는 안내를 위해 수업을 잠시 중지하였습니다. 선생님 설명을 들으며 기다려주세요. 수업이 재개되면 실습 단계가 0.1초 내로 자동으로 열립니다.'}
                </p>
                <p className="text-amber-300 font-bold text-sm">
                  잠시만 기다려주세요
                </p>
              </div>

              <button
                onClick={() => refreshActivitiesList()}
                className="inline-flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition border border-slate-700/80 cursor-pointer shadow-sm active:scale-95"
                title="수업 상태를 다시 조회합니다"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>수업 상태 새로고침</span>
              </button>
            </div>
          </div>
        ) : (
          <>

            {/* Hero Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <span className="text-xs font-black text-cyan-400 uppercase tracking-wide">현재 활동 안내</span>
                <h1 className="text-2xl sm:text-3xl font-black text-white mt-1 tracking-tight">{activity.title}</h1>
                {activity.description && (
                  <p className="text-sm text-slate-300 mt-2 max-w-2xl leading-relaxed whitespace-pre-line font-medium select-none">
                    {activity.description}
                  </p>
                )}
                <div className="flex items-center space-x-4 mt-4 text-xs text-slate-400 font-semibold">
                  <span className="flex items-center space-x-1.5">
                    <BookOpen className="w-4 h-4 text-cyan-400" />
                    <span>총 {activity.lessons.length}단계 (기본 {basicLessons.length} + 선택 {optionalLessons.length})</span>
                  </span>
                  <span className="flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-cyan-400" />
                    <span>{activity.estimated_time || '약 30~40분 소요'}</span>
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleStartLesson(getContinueLessonId())}
                className="flex items-center justify-center space-x-2 px-6 py-3.5 bg-cyan-600 hover:bg-cyan-500 text-white font-black text-sm rounded-xl transition shadow-md shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>이어서 실습하기</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

        {/* Basic Lessons */}
        <section className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-black text-white flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
              <span>기본 과정 (단계별 실습)</span>
            </h2>
            <span className="text-xs text-slate-400 font-medium">수업 공통 필수 실습</span>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {basicLessons.map((lesson) => {
              const isCompleted = completedLessonIds.includes(lesson.id);
              const isCurrent = currentLessonId === lesson.id;

              return (
                <div
                  key={lesson.id}
                  onClick={() => handleStartLesson(lesson.id)}
                  className={`p-5 rounded-2xl border transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isCurrent
                      ? 'bg-slate-800 border-cyan-500/80 shadow-lg ring-1 ring-cyan-500/40'
                      : 'bg-slate-900/90 border-slate-800 hover:border-slate-700 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-start sm:items-center space-x-4 flex-1">
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center font-black text-lg sm:text-xl shrink-0 ${
                        isCompleted
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                          : isCurrent
                          ? 'bg-cyan-950 text-cyan-400 border border-cyan-800'
                          : 'bg-slate-950 text-slate-400 border border-slate-800'
                      }`}
                    >
                      {isCompleted ? <CheckCircle2 className="w-6 h-6" /> : lesson.order_index}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-base font-bold text-white">
                          {lesson.title}
                        </h3>
                        {isCompleted ? (
                          <span className="text-[11px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded font-black">
                            완료됨
                          </span>
                        ) : isCurrent ? (
                          <span className="text-[11px] bg-cyan-950 text-cyan-300 border border-cyan-800 px-2 py-0.5 rounded font-black">
                            진행 중
                          </span>
                        ) : null}
                      </div>
                      {lesson.description && (
                        <p className="text-sm text-slate-300 mt-1.5 leading-relaxed whitespace-pre-line">
                          {lesson.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end space-x-2 shrink-0">
                    <span className="text-xs font-bold text-cyan-400">실습하기</span>
                    <ArrowRight className="w-4 h-4 text-cyan-400" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional Lessons */}
        {optionalLessons.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base sm:text-lg font-black text-white flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                <span>선택 과정 (자유 창작 및 심화)</span>
              </h2>
              <span className="text-xs text-indigo-300 bg-indigo-950 border border-indigo-800 px-2.5 py-0.5 rounded-md font-semibold">
                자유 실습
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5">
              {optionalLessons.map((lesson) => {
                const isCompleted = completedLessonIds.includes(lesson.id);
                const isCurrent = currentLessonId === lesson.id;

                return (
                  <div
                    key={lesson.id}
                    onClick={() => handleStartLesson(lesson.id)}
                    className={`p-5 rounded-2xl border transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isCurrent
                        ? 'bg-slate-800 border-indigo-500/80 shadow-lg ring-1 ring-indigo-500/40'
                        : 'bg-slate-900/90 border-slate-800 hover:border-slate-700 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start sm:items-center space-x-4 flex-1">
                      <div
                        className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center font-black text-lg sm:text-xl shrink-0 ${
                          isCompleted
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : isCurrent
                            ? 'bg-indigo-950 text-indigo-400 border border-indigo-800'
                            : 'bg-slate-950 text-slate-400 border border-slate-800'
                        }`}
                      >
                        {isCompleted ? <CheckCircle2 className="w-6 h-6" /> : lesson.order_index}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-2">
                          <h3 className="text-base font-bold text-white">
                            {lesson.title}
                          </h3>
                          <span className="text-[11px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded font-black">
                            선택
                          </span>
                          {isCompleted ? (
                            <span className="text-[11px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded font-black">
                              완료됨
                            </span>
                          ) : isCurrent ? (
                            <span className="text-[11px] bg-cyan-950 text-cyan-300 border border-cyan-800 px-2 py-0.5 rounded font-black">
                              진행 중
                            </span>
                          ) : null}
                        </div>
                        {lesson.description && (
                          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed whitespace-pre-line">
                            {lesson.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end space-x-2 shrink-0">
                      <span className="text-xs font-bold text-indigo-400">실습하기</span>
                      <ArrowRight className="w-4 h-4 text-indigo-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
          </>
        )}
      </main>
    </div>
  );
};

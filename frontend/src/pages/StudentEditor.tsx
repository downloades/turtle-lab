import React, { useState, useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Activity, Lesson, CodeRevision, GradeResponse } from '../types';
import { Navbar } from '../components/Navbar';
import { navigate } from '../App';
import { filterStudentActivities } from './StudentActivity';
import { TurtleCanvas, TurtleCanvasRef } from '../components/TurtleCanvas';
import { ZoomControl } from '../components/ZoomControl';
import { formatTimeKST } from '../utils/date';
import { 
  Play, 
  Square, 
  RotateCcw, 
  CheckCircle2, 
  AlertCircle, 
  AlertTriangle,
  Info,
  History, 
  FileCode, 
  ChevronDown, 
  ChevronUp, 
  ChevronLeft,
  ChevronRight,
  X, 
  MonitorPlay,
  Lock,
  Target,
  Award,
  Sparkles,
  Image as ImageIcon,
  Lightbulb,
  LogIn,
  LogOut,
  HelpCircle,
  Code2,
  Copy,
  Check,
  Terminal,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  Search
} from 'lucide-react';
import { TypoHint, findTypoHint, parsePythonError } from '../utils/typoHelper';
import { registerPythonCompletion, setPythonCompletionContext } from '../utils/monacoPythonCompletion';

export const StudentEditor: React.FC = () => {
  const { student } = useAuth();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [code, setCode] = useState<string>('');
  const [starterCode, setStarterCode] = useState<string>('');
  
  // Status states
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showRawError, setShowRawError] = useState<boolean>(false);
  const [stdout, setStdout] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [canvasZoom, setCanvasZoom] = useState<number>(1.0);
  const [runCount, setRunCount] = useState<number>(0);
  const [missionExpanded, setMissionExpanded] = useState<boolean>(true);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('turtle_editor_font_size');
      if (saved) {
        const val = parseInt(saved, 10);
        if (!isNaN(val)) return Math.min(25, Math.max(10, val));
      }
      return 15;
    } catch {
      return 15;
    }
  });
  
  // Grading & Solution preview
  const [isGrading, setIsGrading] = useState<boolean>(false);
  const [gradeResult, setGradeResult] = useState<GradeResponse | null>(null);
  const [showGradeModal, setShowGradeModal] = useState<boolean>(false);
  const [showSolutionModal, setShowSolutionModal] = useState<boolean>(false);
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);
  const [copiedSide, setCopiedSide] = useState<'mine' | 'solution' | null>(null);
  const [completedLessonIds, setCompletedLessonIds] = useState<number[]>([]);
  const [hasRunCurrentCode, setHasRunCurrentCode] = useState<boolean>(false);
  const [hasExecutedCanvas, setHasExecutedCanvas] = useState<boolean>(false);
  const [viewedSolutionLessonIds, setViewedSolutionLessonIds] = useState<number[]>([]);

  // In-app Notification & Confirmation Modal State (No native browser alerts!)
  const [noticeModal, setNoticeModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'warning' | 'error' | 'info' | 'success';
  } | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
  } | null>(null);
  
  // Mobile active tab: 'editor' or 'result'
  const [mobileTab, setMobileTab] = useState<'editor' | 'result'>('editor');
  
  // Auto-Draft Recovery Modal State
  const [draftRecoveryModal, setDraftRecoveryModal] = useState<{
    isOpen: boolean;
    draftCode: string;
    savedAtStr: string;
    lessonTitle: string;
    serverCode: string;
    draftLineCount: number;
    serverLineCount: number;
  } | null>(null);
  
  // Modals & Panels
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);

  // PNG Image Export Modal States
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [exportScale, setExportScale] = useState<number>(2); // 1x, 2x, 3x, 4x
  const [exportMode, setExportMode] = useState<'current_view' | 'full_original'>('current_view');
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportFileName, setExportFileName] = useState<string>('');
  const [exportedPreviewData, setExportedPreviewData] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    scaleFactor: number;
    transparentBg: boolean;
    mode: string;
  } | null>(null);
  const [isExportLoading, setIsExportLoading] = useState<boolean>(false);
  
  const turtleRef = useRef<TurtleCanvasRef>(null);
  const codeRef = useRef<string>('');
  const currentLessonRef = useRef<Lesson | null>(null);
  const activityRef = useRef<Activity | null>(null);
  const internalClipboardRef = useRef<string>('');
  const prePasteCodeRef = useRef<string>('');
  const lastPasteBlockedAlertRef = useRef<number>(0);

  // Monaco Editor Ref & Typo Highlight State
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<any>(null);
  const decorationsRef = useRef<string[]>([]);
  const [activeTypoHint, setActiveTypoHint] = useState<TypoHint | null>(null);

  const handleDismissTypoHint = () => {
    setActiveTypoHint(null);
    if (editorRef.current) {
      decorationsRef.current = editorRef.current.deltaDecorations(decorationsRef.current, []);
    }
  };

  const handleActivateTypoHelper = (closeModal = true) => {
    if (closeModal) {
      setShowGradeModal(false);
    }
    if (!currentLesson) return;
    const targetSolution = currentLesson.solution_code || currentLesson.starter_code;
    const hint = findTypoHint(code, targetSolution, errorMessage);
    if (!hint) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '오타 확인 안내',
        message: '작성하신 코드에서 눈에 띄는 오타나 문법 오류가 발견되지 않았습니다.\n미션 목표와 명령어 수치(각도, 이동 거리 등)를 다시 확인해보세요.',
      });
      return;
    }
    setActiveTypoHint(hint);
    setMobileTab('editor');

    if (editorRef.current && monacoRef.current) {
      const monaco = monacoRef.current;
      const editor = editorRef.current;
      const newDecorations: any[] = [
        {
          range: new monaco.Range(hint.lineNumber, 1, hint.lineNumber, 1),
          options: {
            isWholeLine: true,
            className: 'monaco-typo-line-highlight',
          },
        },
      ];
      if (hint.columnStart && hint.columnEnd) {
        newDecorations.push({
          range: new monaco.Range(hint.lineNumber, hint.columnStart, hint.lineNumber, hint.columnEnd),
          options: {
            inlineClassName: 'monaco-typo-char-highlight',
          },
        });
      }
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, newDecorations);
      editor.revealLineInCenter(hint.lineNumber);
      editor.setPosition({ lineNumber: hint.lineNumber, column: hint.columnStart || 1 });
    }
  };

  const jumpToLine = (lineNum: number, colStart = 1, colEnd?: number) => {
    setMobileTab('editor');
    if (editorRef.current && monacoRef.current) {
      const monaco = monacoRef.current;
      const editor = editorRef.current;
      const newDecorations: any[] = [
        {
          range: new monaco.Range(lineNum, 1, lineNum, 1),
          options: {
            isWholeLine: true,
            className: 'monaco-typo-line-highlight',
          },
        },
      ];
      if (colStart && colEnd) {
        newDecorations.push({
          range: new monaco.Range(lineNum, colStart, lineNum, colEnd),
          options: {
            inlineClassName: 'monaco-typo-char-highlight',
          },
        });
      }
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, newDecorations);
      editor.revealLineInCenter(lineNum);
      editor.setPosition({ lineNumber: lineNum, column: colStart || 1 });
      editor.focus();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeTypoHint) {
        handleDismissTypoHint();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTypoHint]);

  const [accessibleActivities, setAccessibleActivities] = useState<Activity[]>([]);

  useEffect(() => {
    codeRef.current = code;
    if (!prePasteCodeRef.current) {
      prePasteCodeRef.current = code;
    }
  }, [code]);

  useEffect(() => {
    const handleGlobalCopy = () => {
      const sel = window.getSelection()?.toString();
      if (sel) {
        internalClipboardRef.current = sel;
      }
    };
    window.addEventListener('copy', handleGlobalCopy, true);
    return () => {
      window.removeEventListener('copy', handleGlobalCopy, true);
    };
  }, []);

  useEffect(() => {
    currentLessonRef.current = currentLesson;
    if (currentLesson) {
      setPythonCompletionContext({
        executionMode: currentLesson.execution_mode || 'gui',
        lessonTitle: currentLesson.title,
        lessonDescription: currentLesson.description,
        hints: currentLesson.hints,
        starterCode: currentLesson.starter_code,
        solutionCode: currentLesson.solution_code,
        inputExample: currentLesson.input_example,
        outputExample: currentLesson.output_example,
      });
    }
  }, [currentLesson]);

  useEffect(() => {
    activityRef.current = activity;
  }, [activity]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const curLesson = currentLessonRef.current;
      const curCode = codeRef.current;
      if (activity && curLesson && student && curCode) {
        const localKey = `turtle_draft_${student.id}_${activity.id}_${curLesson.id}`;
        const now = new Date();
        const timeStr = now.toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        try {
          localStorage.setItem(
            localKey,
            JSON.stringify({
              code: curCode,
              savedAt: Date.now(),
              timeStr,
              lessonId: curLesson.id,
              activityId: activity.id,
            })
          );
        } catch {}
      }
      if (saveStatus === 'dirty') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activity, student, saveStatus]);

  const getActivityIdFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('activity');
    return id ? parseInt(id, 10) : null;
  };

  const getLessonIdFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('lesson');
    return id ? parseInt(id, 10) : null;
  };

  const getSelectedActivityStorageKey = () => `turtle_selected_activity_${student?.id || 'default'}`;

  const loadActivity = async (overrideActId?: number, resetToFirst: boolean = false) => {
    try {
      const res = await api.getStudentActivities();
      const rawActs = Array.isArray(res) ? res : [];
      const allActs = filterStudentActivities(rawActs);
      setAccessibleActivities(allActs);

      const urlActId = getActivityIdFromUrl();
      const savedIdStr = student ? localStorage.getItem(getSelectedActivityStorageKey()) : null;
      const savedId = savedIdStr ? parseInt(savedIdStr, 10) : null;

      let targetActId = overrideActId || urlActId || savedId;
      // If targetActId is not in the accessible list, fallback to first active activity
      if (targetActId && !allActs.some((a) => a.id === targetActId) && allActs.length > 0) {
        targetActId = allActs[0].id;
      }

      const act = await api.getCurrentActivity(targetActId || undefined);
      setActivity(act);

      if (act && student) {
        localStorage.setItem(getSelectedActivityStorageKey(), String(act.id));
      }

      if (act && act.lessons.length > 0) {
        try {
          const prog = await api.getStudentProgress(act.id);
          if (prog.completed_lesson_ids) {
            setCompletedLessonIds(prog.completed_lesson_ids);
          }
          if (prog.viewed_solution_lesson_ids) {
            setViewedSolutionLessonIds(prog.viewed_solution_lesson_ids);
          }
          if (resetToFirst) {
            selectLesson(act.lessons[0], act.id);
            return;
          }
          const targetLessonId = getLessonIdFromUrl();
          let targetLesson = act.lessons.find((l) => l.id === targetLessonId);
          if (!targetLesson && prog.current_lesson_id) {
            targetLesson = act.lessons.find((l) => l.id === prog.current_lesson_id);
          }
          if (!targetLesson) targetLesson = act.lessons[0];
          selectLesson(targetLesson, act.id);
        } catch (_) {
          selectLesson(act.lessons[0], act.id);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || '활동 정보를 불러올 수 없습니다.');
    }
  };

  useEffect(() => {
    loadActivity();

    // Listen for realtime activity status changes from Teacher (e.g. stop / restart / resume)
    const unsubStatus = wsService.on('activity_status_changed', (data: any) => {
      const changedActId = data?.activity_id;
      const newStatus = data?.status;
      const curAct = activityRef.current;

      // 1. INSTANT OPTIMISTIC STATE UPDATE (0.001s / 0.1초 안으로 에디터 잠금 해제)
      if (changedActId && newStatus && curAct && curAct.id === changedActId) {
        setActivity((prev) => (prev ? { ...prev, status: newStatus } : prev));
      }

      // If the changed activity is not the current one, just refresh accessible activities in background
      if (changedActId && curAct && changedActId !== curAct.id) {
        api.getStudentActivities().then((res) => {
          setAccessibleActivities(filterStudentActivities(Array.isArray(res) ? res : []));
        }).catch(() => {});
        return;
      }

      // If the CURRENT activity was stopped/ended, navigate to activity view
      if (newStatus === 'PAUSED' || newStatus === 'ENDED') {
        navigate(`/activity?activity=${curAct?.id || ''}`);
        return;
      }

      // If status is RUNNING/WAITING, refresh current activity
      loadActivity(curAct?.id);
    });

    const unsubRefresh = wsService.on('force_refresh', () => {
      loadActivity();
    });

    const unsubConn = wsService.on('connection_change', (data) => {
      const curAct = activityRef.current;
      const curLes = currentLessonRef.current;
      if (data.connected && curAct) {
        wsService.send({
          type: 'activity_switch',
          activity_id: curAct.id,
          activity_title: curAct.title,
        });
        if (curLes) {
          wsService.send({
            type: 'lesson_view',
            activity_id: curAct.id,
            activity_title: curAct.title,
            lesson_id: curLes.id,
            lesson_order: curLes.order_index,
            lesson_title: curLes.title
          });
        }
      }
    });

    return () => {
      unsubStatus();
      unsubRefresh();
      unsubConn();
    };
  }, []);

  const switchActivity = async (newAct: Activity) => {
    // 1. Auto-save current work without counting as a run
    const prevLesson = currentLessonRef.current;
    const prevCode = codeRef.current;
    const prevAct = activityRef.current;
    if (prevAct && prevLesson && prevCode) {
      try {
        await api.saveStudentWork(prevAct.id, prevLesson.id, prevCode, undefined, undefined, undefined, false);
      } catch (err) {
        console.error('Auto save failed on activity switch:', err);
      }
    }

    if (student) {
      localStorage.setItem(getSelectedActivityStorageKey(), String(newAct.id));
    }

    // 2. Notify teacher/admins of activity switch in real-time
    wsService.send({
      type: 'activity_switch',
      activity_id: newAct.id,
      activity_title: newAct.title,
      prev_title: prevAct?.title || '',
    });

    // 3. Load full target activity and its lessons consistently
    await loadActivity(newAct.id, false);
  };

  const selectLesson = async (newLesson: Lesson, actId: number) => {
    // 1. Auto-save previous lesson's code without counting as a run
    const prevLesson = currentLessonRef.current;
    const prevCode = codeRef.current;
    if (activity && prevLesson && prevCode) {
      try {
        await api.saveStudentWork(activity.id, prevLesson.id, prevCode, undefined, undefined, undefined, false);
      } catch (err) {
        console.error('Auto save failed on step switch:', err);
      }
    }

    // 2. Stop and reset turtle runner canvas completely (clean slate)
    if (turtleRef.current) {
      turtleRef.current.stop();
      turtleRef.current.reset();
    }
    setIsRunning(false);

    // 3. Load new lesson
    setCurrentLesson(newLesson);
    setStarterCode(newLesson.starter_code || '');
    setErrorMessage(null);
    setStdout('');
    setShowHint(false);
    setHasRunCurrentCode(false);
    setHasExecutedCanvas(false);
    setCanvasZoom(1.0);
    setCapturedPreview(null);
    handleDismissTypoHint();

    const newUrl = `${window.location.pathname}?activity=${actId}&lesson=${newLesson.id}`;
    window.history.replaceState({ path: newUrl }, '', newUrl);

    const curActTitle = activityRef.current?.title || '';
    wsService.send({
      type: 'activity_switch',
      activity_id: actId,
      activity_title: curActTitle,
    });

    wsService.send({ 
      type: 'lesson_view', 
      activity_id: actId,
      activity_title: curActTitle,
      lesson_id: newLesson.id,
      lesson_order: newLesson.order_index,
      lesson_title: newLesson.title
    });

    try {
      const work = await api.getStudentWork(actId, newLesson.id);
      if (work.viewed_solution) {
        setViewedSolutionLessonIds((prev) => Array.from(new Set([...prev, newLesson.id])));
      } else {
        setViewedSolutionLessonIds((prev) => prev.filter((id) => id !== newLesson.id));
      }
      const serverCode = work.current_code || newLesson.starter_code || '';
      
      const localKey = `turtle_draft_${student?.id}_${actId}_${newLesson.id}`;
      const rawDraft = localStorage.getItem(localKey);
      let draftObj: { code: string; savedAt?: number; timeStr?: string } | null = null;
      if (rawDraft) {
        try {
          if (rawDraft.startsWith('{') && rawDraft.includes('"code"')) {
            draftObj = JSON.parse(rawDraft);
          } else {
            draftObj = {
              code: rawDraft,
              savedAt: Date.now(),
              timeStr: '최근'
            };
          }
        } catch {
          draftObj = null;
        }
      }

      const hasMeaningfulDraft = 
        draftObj && 
        typeof draftObj.code === 'string' &&
        draftObj.code.trim().length > 0 &&
        draftObj.code.trim() !== serverCode.trim() &&
        draftObj.code.trim() !== (newLesson.starter_code || '').trim();

      if (hasMeaningfulDraft && draftObj) {
        setCode(serverCode);
        const draftLines = draftObj.code.split('\n').length;
        const serverLines = serverCode.split('\n').length;
        setDraftRecoveryModal({
          isOpen: true,
          draftCode: draftObj.code,
          savedAtStr: draftObj.timeStr || '최근 작업본',
          lessonTitle: `${newLesson.order_index}단계: ${newLesson.title}`,
          serverCode: serverCode,
          draftLineCount: draftLines,
          serverLineCount: serverLines
        });
      } else {
        setCode(serverCode);
      }
      
      setRunCount(work.run_count);
      if (work.run_count > 0 && work.updated_at) {
        setLastSavedTime(formatTimeKST(work.updated_at));
        setSaveStatus('saved');
      } else {
        setSaveStatus('saved');
      }
    } catch (err) {
      setCode(newLesson.starter_code || '');
      setSaveStatus('saved');
    }
  };

  const handleCodeChange = (newCode: string | undefined) => {
    const val = newCode || '';
    setCode(val);
    setSaveStatus('dirty');
    setHasRunCurrentCode(false);
    setCapturedPreview(null);
    
    // Auto-dismiss typo hint if the student fixed the error on that line
    if (activeTypoHint && currentLesson) {
      const targetSol = currentLesson.solution_code || currentLesson.starter_code;
      const recheck = findTypoHint(val, targetSol, null);
      if (!recheck || recheck.lineNumber !== activeTypoHint.lineNumber) {
        handleDismissTypoHint();
      }
    }
    
    if (activity && currentLesson && student) {
      const localKey = `turtle_draft_${student.id}_${activity.id}_${currentLesson.id}`;
      const now = new Date();
      const timeStr = now.toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      try {
        localStorage.setItem(
          localKey,
          JSON.stringify({
            code: val,
            savedAt: Date.now(),
            timeStr,
            lessonId: currentLesson.id,
            activityId: activity.id,
          })
        );
      } catch {}
    }
  };

  const isPaused = activity?.status === 'PAUSED';
  const isEnded = activity?.status === 'ENDED';
  const isWaiting = activity?.status === 'WAITING';
  const isReadOnly = activity?.status !== 'RUNNING';
  const canRun = activity?.status === 'RUNNING';
  const canSubmit = activity?.status === 'RUNNING';

  // Debounced auto-save effect while typing (1.5 seconds) - is_run = false
  useEffect(() => {
    if (!activity || !currentLesson || isReadOnly || saveStatus !== 'dirty') return;

    const timer = setTimeout(async () => {
      try {
        setSaveStatus('saving');
        const res = await api.saveStudentWork(activity.id, currentLesson.id, code, undefined, undefined, undefined, false);
        const now = new Date(res.saved_at || Date.now());
        const timeStr = now.toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setLastSavedTime(timeStr);
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('error');
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [code, activity, currentLesson, isReadOnly, saveStatus]);

  // Immediate save on window blur / tab hidden if code is dirty
  useEffect(() => {
    const handleImmediateSave = () => {
      if (document.visibilityState === 'hidden' && saveStatus === 'dirty' && activity && currentLesson && !isReadOnly) {
        api.saveStudentWork(activity.id, currentLesson.id, code, undefined, undefined, undefined, false).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleImmediateSave);
    window.addEventListener('blur', handleImmediateSave);
    return () => {
      document.removeEventListener('visibilitychange', handleImmediateSave);
      window.removeEventListener('blur', handleImmediateSave);
    };
  }, [activity, currentLesson, isReadOnly, saveStatus, code]);

  const handleManualSave = async () => {
    if (!activity || !currentLesson || isReadOnly || saveStatus === 'saving') return;
    try {
      setSaveStatus('saving');
      const res = await api.saveStudentWork(activity.id, currentLesson.id, code, undefined, undefined, undefined, false);
      const now = new Date(res.saved_at || Date.now());
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');
      setLastSavedTime(`${hours}:${minutes}:${seconds}`);
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    }
  };

  // --- SAVE BEFORE RUN ---
  const handleRun = async () => {
    if (!activity || !currentLesson) return;

    if (isPaused) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 일시 정지',
        message: '현재 수업이 일시 정지 상태입니다. 선생님의 설명을 들어주세요.',
      });
      return;
    }
    if (isEnded) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '활동 마감',
        message: '본 활동이 마감되어 실행할 수 없습니다.',
      });
      return;
    }
    if (isWaiting) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 대기 중',
        message: '아직 수업이 시작되지 않았습니다. 선생님이 수업을 시작할 때까지 기다려주세요.',
      });
      return;
    }

    setErrorMessage(null);
    setStdout('');
    setSaveStatus('saving');
    handleDismissTypoHint();

    try {
      // 1. Save to DB with is_run = true (explicit execution)
      const res = await api.saveStudentWork(activity.id, currentLesson.id, code, null, null, null, true);

      // 2. ACK
      setLastSavedTime(formatTimeKST(res.saved_at || new Date()));
      setRunCount(res.run_count);
      setSaveStatus('saved');

      // 3. Switch to result tab if on mobile
      if (window.innerWidth < 1024) {
        setMobileTab('result');
      }

      // 4. Run in client sandbox runner
      setIsRunning(true);
      setHasExecutedCanvas(true);
      setHasRunCurrentCode(false);
      if (turtleRef.current) {
        turtleRef.current.runCode(code, 15000);
      }
    } catch (err: any) {
      setSaveStatus('error');
      setErrorMessage(`저장에 실패했습니다: ${err.message || '서버 오류'}. 코드가 실행되지 않았습니다.`);
      setIsRunning(false);
    }
  };

  const handleStop = () => {
    if (turtleRef.current) {
      turtleRef.current.stop();
    }
    setIsRunning(false);
    setHasRunCurrentCode(false);
    setCapturedPreview(null);
  };

  const handleResetCode = () => {
    if (isReadOnly) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수정 불가',
        message: '현재는 코드를 수정하거나 초기화할 수 없습니다.',
      });
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: '코드 초기화',
      message: '정말 시작 코드로 초기화하시겠습니까?\n(현재 작성한 코드는 덮어씌워집니다)',
      confirmText: '초기화',
      cancelText: '취소',
      onConfirm: () => {
        if (activity && currentLesson && student) {
          const localKey = `turtle_draft_${student.id}_${activity.id}_${currentLesson.id}`;
          try {
            localStorage.removeItem(localKey);
          } catch {}
        }
        setCode(starterCode);
        setSaveStatus('dirty');
        setHasRunCurrentCode(false);
        setHasExecutedCanvas(false);
        setCanvasZoom(1.0);
        setCapturedPreview(null);
        if (turtleRef.current) {
          turtleRef.current.reset();
        }
        setErrorMessage(null);
        setStdout('');
        setConfirmModal(null);
      }
    });
  };

  const handleAcceptDraftRecovery = () => {
    if (!draftRecoveryModal) return;
    setCode(draftRecoveryModal.draftCode);
    setSaveStatus('dirty');
    setNoticeModal({
      isOpen: true,
      type: 'success',
      title: '임시 저장 코드 복구 완료',
      message: '💡 이전에 작성 중이던 임시 저장 코드가 성공적으로 복구되었습니다!\n[▶ 실행] 버튼을 눌러 동작을 확인해보세요.',
    });
    setDraftRecoveryModal(null);
  };

  const handleDismissDraftRecovery = () => {
    if (activity && currentLesson && student) {
      const localKey = `turtle_draft_${student.id}_${activity.id}_${currentLesson.id}`;
      try {
        localStorage.removeItem(localKey);
      } catch {}
    }
    setDraftRecoveryModal(null);
  };

  const handleOpenCompareModal = () => {
    if (!currentLesson || !activity) return;
    const isAlreadyViewed = viewedSolutionLessonIds.includes(currentLesson.id);
    const isPassed = completedLessonIds.includes(currentLesson.id);
    const solMode = currentLesson.solution_view_mode;

    // 1. If student already passed with full score/pass or already viewed: open directly with NO penalty!
    if (isPassed || isAlreadyViewed) {
      if (!currentLesson.solution_code) {
        api.recordViewSolution(activity.id, currentLesson.id).then((res) => {
          if (res?.solution_code) {
            currentLesson.solution_code = res.solution_code;
          }
          setShowCompareModal(true);
        }).catch(() => setShowCompareModal(true));
      } else {
        setShowCompareModal(true);
      }
      return;
    }

    // 2. If lesson policy is NEVER: do not show solution
    if (solMode === 'NEVER') {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '모범 답안 비공개',
        message: '🔒 본 실습 단계는 평가/과제 보안 정책에 따라 모범 답안이 공개되지 않는 단계입니다.',
      });
      return;
    }

    // 3. If lesson policy is ALWAYS: allow free view without penalty
    if (solMode === 'ALWAYS') {
      if (!currentLesson.solution_code) {
        api.recordViewSolution(activity.id, currentLesson.id).then((res) => {
          if (res?.solution_code) {
            currentLesson.solution_code = res.solution_code;
          }
          setShowCompareModal(true);
        }).catch(() => setShowCompareModal(true));
      } else {
        setShowCompareModal(true);
      }
      return;
    }

    // 4. Default / AFTER_PASS / PENALTY:
    // Prompt with 0-point penalty confirmation dialog as requested by user
    setConfirmModal({
      isOpen: true,
      title: '⚠️ [주의: 0점 처리 안내] 모범 정답 열람',
      message: '선생님의 모범 정답 코드를 확인하시겠습니까?\n\n※ 주의: 문제를 아직 해결하지 않은 상태에서 모범 답안을 열람하면 스스로 해결하지 않은 것으로 간주되어 본 실습 단계는 0점(정답 열람 처리)으로 기록됩니다.\n\n정말 동의하고 모범 답안을 열람하시겠습니까?',
      confirmText: '동의하고 정답 열람 (0점 처리)',
      cancelText: '취소 (스스로 풀기)',
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const res = await api.recordViewSolution(activity.id, currentLesson.id);
          if (res?.solution_code) {
            currentLesson.solution_code = res.solution_code;
          }
        } catch (e) {
          console.error('Failed to record solution view:', e);
        }
        const updated = Array.from(new Set([...viewedSolutionLessonIds, currentLesson.id]));
        setViewedSolutionLessonIds(updated);
        setShowCompareModal(true);
      }
    });
  };

  const handleGrade = async () => {
    if (!activity || !currentLesson) return;
    if (isPaused) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 일시 정지',
        message: '현재 수업이 일시 정지 상태입니다.',
      });
      return;
    }
    if (isEnded) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '활동 마감',
        message: '활동이 마감되었습니다.',
      });
      return;
    }
    if (isWaiting) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 대기 중',
        message: '수업 시작 대기 중입니다.',
      });
      return;
    }

    const isGradable = Boolean(
      currentLesson?.has_solution ||
      (currentLesson?.solution_code && currentLesson.solution_code.trim().length > 0) ||
      (currentLesson?.output_example && currentLesson.output_example.trim().length > 0) ||
      currentLesson?.allow_free_creative
    );

    if (!isGradable) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '자율 실습 단계 (채점 미지원)',
        message: '💡 본 실습 단계는 정답 코드가 등록되지 않은 자율 실습 단계입니다.\n채점 없이 자유롭게 코드를 작성하고 실행해볼 수 있습니다.',
      });
      return;
    }

    if (isRunning) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '실행 중',
        message: '⚠️ 코드가 실행 중입니다. 실행이 완료된 후 채점해주세요.',
      });
      return;
    }

    // Must run code before submitting/grading
    if (!hasRunCurrentCode) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '실행 후 채점 가능',
        message: '⚠️ 먼저 [▶ 실행] 버튼을 눌러 코드 실행 결과를 확인한 후에 채점을 진행해주세요!',
      });
      return;
    }

    setIsGrading(true);
    handleDismissTypoHint();
    try {
      // 1. Auto-save current work (is_run = false)
      await api.saveStudentWork(activity.id, currentLesson.id, code, undefined, stdout || undefined, undefined, false);
      setSaveStatus('saved');
      
      // 2. Request grading & submission verification
      const res = await api.gradeStudentCode({
        activity_id: activity.id,
        lesson_id: currentLesson.id,
        student_code: code,
        student_output: stdout || undefined,
        canvas_data_url: capturedPreview || undefined,
        is_free_creative: !!currentLesson.allow_free_creative
      });
      setGradeResult(res);
      setShowGradeModal(true);
      if (res.passed && !viewedSolutionLessonIds.includes(currentLesson.id)) {
        setCompletedLessonIds((prev) => Array.from(new Set([...prev, currentLesson.id])));
      } else {
        setCompletedLessonIds((prev) => prev.filter((id) => id !== currentLesson.id));
      }
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '채점 처리 오류',
        message: `채점 처리 중 문제가 발생했습니다: ${err.message || '서버 응답 오류'}\n코드를 확인한 후 다시 시도해주세요.`,
      });
    } finally {
      setIsGrading(false);
    }
  };

  // --- Canvas Clear Handler ---
  const handleClearCanvas = () => {
    if (isRunning) return;
    if (turtleRef.current) {
      turtleRef.current.reset();
    }
    setHasExecutedCanvas(false);
    setCapturedPreview(null);
    setCanvasZoom(1.0);
  };

  // --- PNG Image Export Handlers ---
  const handleOpenExportModal = () => {
    if (!activity || !currentLesson) return;
    if (!hasExecutedCanvas && !capturedPreview) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '그림 저장 안내',
        message: '💡 먼저 [▶ 실행] 버튼을 눌러 거북이 그림을 그린 후에 이미지를 저장할 수 있습니다.',
      });
      return;
    }

    // Default filename requested by user: [학번_이름]_[N단계] (수정 가능)
    const namePart = student ? `${student.student_number}_${student.name}` : '내작품';
    const stepPart = currentLesson.order_index ? `${currentLesson.order_index}단계` : '실습';
    const defaultName = `${namePart}_${stepPart}`;
    setExportFileName(defaultName);

    // If we already have a captured preview, show it immediately so preview is instant!
    if (capturedPreview && (!exportedPreviewData || !exportedPreviewData.dataUrl)) {
      setExportedPreviewData({
        dataUrl: capturedPreview,
        width: 640,
        height: 480,
        scaleFactor: 1,
        transparentBg: false,
        mode: 'current_view',
      });
    }

    setIsExportLoading(true);
    setShowExportModal(true);
  };

  // Re-render export preview when options change (with debounce & fallback timeout)
  useEffect(() => {
    if (!showExportModal || !turtleRef.current) return;

    setIsExportLoading(true);

    const debounceTimer = setTimeout(() => {
      if (turtleRef.current) {
        turtleRef.current.exportImage({
          scaleFactor: exportScale,
          transparentBg: exportTransparent,
          mode: exportMode,
        });
      }
    }, 80);

    // Watchdog fallback: never keep spinner permanently in case of rendering glitch
    const fallbackTimer = setTimeout(() => {
      setIsExportLoading(false);
    }, 3500);

    return () => {
      clearTimeout(debounceTimer);
      clearTimeout(fallbackTimer);
    };
  }, [showExportModal, exportScale, exportMode, exportTransparent]);

  const handleDownloadExportedImage = () => {
    if (!exportedPreviewData || !exportedPreviewData.dataUrl) return;

    let cleanName = exportFileName.trim() || `turtle_art_${Date.now()}`;
    if (!cleanName.toLowerCase().endsWith('.png')) {
      cleanName += '.png';
    }

    // Client-side direct instant download (0% server load)
    const a = document.createElement('a');
    a.href = exportedPreviewData.dataUrl;
    a.download = cleanName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setNoticeModal({
      isOpen: true,
      type: 'success',
      title: '이미지 저장 완료',
      message: `🎉 '${cleanName}' 파일이 정상적으로 다운로드되었습니다!\n(${exportedPreviewData.width} × ${exportedPreviewData.height} px 고화질 PNG)`,
    });
    setShowExportModal(false);
  };

  const handleOpenSubmit = async () => {
    if (!activity) return;
    if (isPaused) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 일시 정지',
        message: '현재 수업이 일시 정지 상태여서 제출할 수 없습니다.',
      });
      return;
    }
    if (isEnded && !activity.allow_after_activity) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '활동 마감',
        message: '활동이 마감되어 제출할 수 없습니다.',
      });
      return;
    }
    if (isWaiting) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '수업 대기 중',
        message: '아직 수업이 시작되지 않아 제출할 수 없습니다.',
      });
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: '최종 작품 제출',
      message: '현재 작성된 코드로 갤러리에 최종 작품을 제출하시겠습니까?',
      confirmText: '제출하기',
      cancelText: '취소',
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          if (currentLesson) {
            await api.saveStudentWork(activity.id, currentLesson.id, code);
          }
          await api.submitWork({
            activity_id: activity.id,
            title: `${student?.name || '학생'} (${student?.student_number}) 최종 제출`,
            description: '',
            code,
          });
          setNoticeModal({
            isOpen: true,
            type: 'success',
            title: '제출 완료',
            message: '🎉 최종 작품이 갤러리에 성공적으로 제출되었습니다!',
          });
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '제출 실패',
            message: `제출 실패: ${err.message || '오류가 발생했습니다.'}`,
          });
        }
      }
    });
  };

  const handlePrevLesson = () => {
    if (!activity || !currentLesson) return;
    const idx = activity.lessons.findIndex((l) => l.id === currentLesson.id);
    if (idx > 0) {
      selectLesson(activity.lessons[idx - 1], activity.id);
    }
  };

  const handleNextLesson = () => {
    if (!activity || !currentLesson) return;
    const idx = activity.lessons.findIndex((l) => l.id === currentLesson.id);
    if (idx >= 0 && idx < activity.lessons.length - 1) {
      const nextTarget = activity.lessons[idx + 1];
      const isPassed = completedLessonIds.includes(currentLesson.id);

      if (nextTarget.require_prev_pass && !isPassed) {
        setNoticeModal({
          isOpen: true,
          type: 'warning',
          title: '🔒 단계 순차 잠금 안내',
          message: `다음 ${nextTarget.order_index}단계는 현재 ${currentLesson.order_index}단계를 먼저 성공(통과)해야 도전할 수 있습니다.\n현재 문제를 먼저 해결해 보세요!`,
        });
        return;
      }
      
      if (!isPassed) {
        setConfirmModal({
          isOpen: true,
          title: '⚠️ 과제 미채점 안내',
          message: `현재 ${currentLesson.order_index}단계 과제를 아직 채점(통과)하지 않았습니다.\n채점하지 않고 다음 단계로 넘어가시겠습니까?\n\n(언제든지 이전 단계로 돌아와 다시 채점할 수 있습니다.)`,
          confirmText: '다음 단계로 이동',
          cancelText: '현재 단계 채점하기',
          onConfirm: () => {
            setConfirmModal(null);
            selectLesson(nextTarget, activity.id);
          }
        });
        return;
      }

      selectLesson(nextTarget, activity.id);
    }
  };

  const isStoppedLocked = !activity || activity.status !== 'RUNNING';

  if (isStoppedLocked) {
    return (
      <div className="h-screen bg-[#0b0f19] text-white flex flex-col select-none">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-10 shadow-2xl relative overflow-hidden">
            {/* 실시간 연결 뱃지 */}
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
              {activity?.status === 'WAITING' ? '수업 대기 중입니다' : '현재 수업이 잠시 멈췄습니다'}
            </h2>
            <div className="text-sm text-slate-200 leading-relaxed mb-6 font-medium space-y-2">
              <p>
                {activity?.status === 'WAITING'
                  ? '선생님이 수업을 시작할 때까지 잠시만 기다려주세요. 수업이 시작되면 에디터가 자동으로 열립니다.'
                  : '선생님이 설명 또는 안내를 위해 수업을 잠시 중지하였습니다. 선생님 설명을 들으며 기다려주세요. 수업이 재개되면 실습 단계가 0.1초 내로 자동으로 열립니다.'}
              </p>
              <p className="text-amber-300 font-bold text-sm">
                잠시만 기다려주세요
              </p>
            </div>
            <div>
              <a
                href="/activity"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/activity');
                }}
                className="inline-flex items-center space-x-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition border border-slate-700/80 cursor-pointer shadow-sm"
              >
                <span>← 활동 목록(메인)으로 돌아가기</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!activity || !currentLesson) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const currentIdx = activity.lessons.findIndex((l) => l.id === currentLesson.id);
  const isFirstLesson = currentIdx === 0;
  const isLastLesson = currentIdx === activity.lessons.length - 1;
  const isCliMode = currentLesson?.execution_mode === 'text';

  const renderEditor = () => (
    <div className="flex-1 flex flex-col min-h-[260px] overflow-hidden bg-[#1e1e1e]">
      {/* Editor Header */}
      <div className="bg-slate-950 px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 shrink-0 select-none">
        <div className="flex items-center space-x-2">
          <FileCode className="w-4 h-4 text-cyan-400" />
          <span className="font-bold text-slate-200">main.py</span>
          <span className="text-[11px] text-slate-500 font-mono hidden sm:inline">({code.split('\n').length}줄, {code.length}자)</span>
        </div>
        
        <div className="flex items-center space-x-2">
          {/* Font Size A- / A+ Controls (10px ~ 25px) */}
          <div className="flex items-center space-x-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-0.5 select-none">
            <span className="text-[11px] text-slate-400 mr-1 hidden sm:inline">글자:</span>
            <button
              type="button"
              onClick={() => {
                setEditorFontSize((prev) => {
                  const next = Math.max(10, prev - 1);
                  try { localStorage.setItem('turtle_editor_font_size', String(next)); } catch {}
                  return next;
                });
              }}
              disabled={editorFontSize <= 10}
              className="px-1.5 py-0.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 font-bold text-xs cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              title={editorFontSize <= 10 ? '최소 글자 크기 (10px)' : '코드 글자 축소 (A-)'}
            >
              A-
            </button>
            <span
              onDoubleClick={() => {
                setEditorFontSize(15);
                try { localStorage.setItem('turtle_editor_font_size', '15'); } catch {}
              }}
              className="text-cyan-400 font-mono font-bold text-xs px-1 cursor-pointer select-none hover:text-cyan-300 transition"
              title="더블 클릭 시 기본 크기(15px)로 초기화"
            >
              {editorFontSize}px
            </span>
            <button
              type="button"
              onClick={() => {
                setEditorFontSize((prev) => {
                  const next = Math.min(30, prev + 1);
                  try { localStorage.setItem('turtle_editor_font_size', String(next)); } catch {}
                  return next;
                });
              }}
              disabled={editorFontSize >= 30}
              className="px-1.5 py-0.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 font-bold text-xs cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              title={editorFontSize >= 30 ? '최대 글자 크기 (30px)' : '코드 글자 확대 (A+)'}
            >
              A+
            </button>
          </div>

          <span className="text-xs text-slate-400 font-mono font-semibold hidden md:inline">Python 3</span>
        </div>
      </div>

      {/* Typo Helper Banner (오타 도우미 띠 바) */}
      {activeTypoHint && (
        <div className="bg-gradient-to-r from-amber-950/95 via-amber-900/90 to-amber-950/95 border-b border-amber-500/60 px-3.5 py-2.5 flex items-center justify-between text-xs sm:text-sm text-amber-200 animate-in slide-in-from-top-1 duration-150 shadow-md shrink-0 z-10 select-none">
          <div className="flex items-center space-x-2.5 overflow-hidden min-w-0">
            <div className="flex items-center space-x-1 bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded-md font-black text-xs shrink-0 shadow-sm">
              <Search className="w-3.5 h-3.5" />
              <span>{activeTypoHint.lineNumber}번째 줄</span>
            </div>
            <div className="truncate flex items-center space-x-2 text-xs sm:text-sm font-medium">
              <span className="font-extrabold text-amber-100">{activeTypoHint.hintMessage}</span>
              {activeTypoHint.studentLine && (
                <span className="font-mono text-rose-300 line-through bg-black/50 px-2 py-0.5 rounded border border-rose-900/60">
                  {activeTypoHint.studentLine}
                </span>
              )}
              {activeTypoHint.expectedLine && (
                <>
                  <span className="text-amber-400 font-bold">➜</span>
                  <span className="font-mono text-emerald-300 font-bold bg-black/50 px-2 py-0.5 rounded border border-emerald-900/60">
                    {activeTypoHint.expectedLine}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0 ml-3">
            <button
              type="button"
              onClick={() => {
                if (editorRef.current) {
                  editorRef.current.revealLineInCenter(activeTypoHint.lineNumber);
                  editorRef.current.setPosition({ lineNumber: activeTypoHint.lineNumber, column: activeTypoHint.columnStart || 1 });
                  editorRef.current.focus();
                }
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-amber-800/90 hover:bg-amber-700 text-amber-100 font-bold border border-amber-600/60 transition cursor-pointer"
            >
              줄로 이동
            </button>
            <button
              type="button"
              onClick={handleDismissTypoHint}
              className="p-1 rounded-lg hover:bg-amber-800/80 text-amber-300 hover:text-white transition cursor-pointer"
              title="오타 도우미 닫기 (ESC)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Monaco Editor */}
      <div 
        className="flex-1 min-h-[160px] relative bg-[#1e1e1e]"
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
      >
        <Editor
          height="100%"
          language="python"
          theme="vs-dark"
          value={code}
          onChange={handleCodeChange}
          onMount={(editor, monaco) => {
            editorRef.current = editor;
            monacoRef.current = monaco;
            registerPythonCompletion(monaco);
            if (currentLessonRef.current) {
              setPythonCompletionContext({
                executionMode: currentLessonRef.current.execution_mode || 'gui',
                lessonTitle: currentLessonRef.current.title,
                lessonDescription: currentLessonRef.current.description,
                hints: currentLessonRef.current.hints,
                starterCode: currentLessonRef.current.starter_code,
                solutionCode: currentLessonRef.current.solution_code,
                inputExample: currentLessonRef.current.input_example,
                outputExample: currentLessonRef.current.output_example,
              });
            }

            const domNode = editor.getDomNode();
            if (domNode) {
              const handleCopyCut = () => {
                try {
                  const selection = editor.getSelection();
                  if (selection) {
                    if (!selection.isEmpty()) {
                      const selectedText = editor.getModel()?.getValueInRange(selection);
                      if (selectedText) {
                        internalClipboardRef.current = selectedText;
                      }
                    } else {
                      const pos = editor.getPosition();
                      if (pos) {
                        const lineContent = editor.getModel()?.getLineContent(pos.lineNumber);
                        if (lineContent) {
                          internalClipboardRef.current = lineContent;
                        }
                      }
                    }
                  }
                } catch (err) {
                  console.error('Copy/cut tracking error:', err);
                }
              };

              domNode.addEventListener('copy', handleCopyCut, true);
              domNode.addEventListener('cut', handleCopyCut, true);

              // Pre-paste code snapshot on right click
              domNode.addEventListener('contextmenu', () => {
                prePasteCodeRef.current = editor.getModel()?.getValue() || codeRef.current;
              }, true);

              editor.onKeyDown((e) => {
                if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyC' || e.code === 'KeyX')) {
                  handleCopyCut();
                }

                const bEvent = e.browserEvent;
                const isCtrlOrMeta = e.ctrlKey || e.metaKey;
                const kCode = e.code || bEvent?.code || '';
                const bKey = (bEvent?.key || '').toLowerCase();

                // Snapshot code right before Ctrl+V paste occurs
                if (isCtrlOrMeta && (kCode === 'KeyV' || bKey === 'v' || bKey === 'ㅍ')) {
                  prePasteCodeRef.current = editor.getModel()?.getValue() || codeRef.current;
                }

                if (
                  (isCtrlOrMeta && (kCode === 'KeyF' || kCode === 'KeyG' || bKey === 'f' || bKey === 'g' || bKey === 'ㄹ' || bKey === 'ㅎ')) ||
                  kCode === 'F3' || bKey === 'f3'
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  setNoticeModal({
                    isOpen: true,
                    type: 'warning',
                    title: '단축키 제한 안내',
                    message: '⚠️ 찾기(Ctrl+F, Ctrl+G, F3) 기능은 실습 보안 정책에 따라 사용할 수 없습니다.',
                  });
                }
              });

              const checkIsInternal = (pastedText: string): boolean => {
                if (!pastedText) return true;
                const trimmed = pastedText.trim();
                if (trimmed.length === 0) return true;

                const internal = internalClipboardRef.current;
                if (!internal) return false;

                if (pastedText === internal || trimmed === internal.trim()) return true;
                if (internal.includes(pastedText) || internal.includes(trimmed)) return true;

                return false;
              };

              const notifyBlockAction = (pastedText: string) => {
                const now = Date.now();
                if (now - lastPasteBlockedAlertRef.current < 600) return;
                lastPasteBlockedAlertRef.current = now;

                setNoticeModal({
                  isOpen: true,
                  type: 'warning',
                  title: '외부 코드 붙여넣기 원천 차단',
                  message: '⚠️ 외부에서 복사한 코드의 붙여넣기가 차단되었습니다.\n\n코드를 직접 손으로 타이핑하며 실습해 보세요!\n(에디터 내부에서 복사한 코드는 정상적으로 붙여넣을 수 있습니다)',
                });

                // Top Floating Security Banner
                window.dispatchEvent(
                  new CustomEvent('security_toast', {
                    detail: {
                      keyLabel: 'Ctrl + V (외부 붙여넣기 차단)',
                      reason: '외부에서 복사한 코드의 붙여넣기가 차단되었습니다. 직접 손으로 타이핑해 주세요!',
                    },
                  })
                );

                const lineCount = (pastedText.match(/\n/g) || []).length + 1;
                const charCount = pastedText.length;
                wsService.send({
                  type: 'code_paste_blocked',
                  lines_count: lineCount,
                  chars_count: charCount,
                  lesson_id: currentLessonRef.current?.id,
                  lesson_order: currentLessonRef.current?.order_index,
                });
              };

              const forceCleanSync = (cleanCode: string) => {
                setCode(cleanCode);
                codeRef.current = cleanCode;
                prePasteCodeRef.current = cleanCode;

                const act = activityRef.current;
                const curLesson = currentLessonRef.current;
                if (act && curLesson && student) {
                  const localKey = `turtle_draft_${student.id}_${act.id}_${curLesson.id}`;
                  const now = new Date();
                  const timeStr = now.toLocaleTimeString('ko-KR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  try {
                    localStorage.setItem(
                      localKey,
                      JSON.stringify({
                        code: cleanCode,
                        savedAt: Date.now(),
                        timeStr,
                        lessonId: curLesson.id,
                        activityId: act.id,
                      })
                    );
                  } catch {}
                }
              };

              const handlePasteCapture = (e: ClipboardEvent) => {
                try {
                  const act = activityRef.current;
                  const shouldBlock = act ? (act.block_external_paste !== false) : true;
                  if (!shouldBlock) return;

                  if (!prePasteCodeRef.current) {
                    prePasteCodeRef.current = editor.getModel()?.getValue() || codeRef.current;
                  }

                  const pastedText = e.clipboardData?.getData('text/plain') || '';
                  if (!pastedText) return;

                  const isInternal = checkIsInternal(pastedText);

                  if (!isInternal && pastedText.trim().length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    const cleanCode = prePasteCodeRef.current || editor.getModel()?.getValue() || '';
                    if (editor.getModel()?.getValue() !== cleanCode) {
                      editor.setValue(cleanCode);
                    }
                    forceCleanSync(cleanCode);
                    notifyBlockAction(pastedText);
                  }
                } catch (err) {
                  console.error('Paste intercept error:', err);
                }
              };

              domNode.addEventListener('paste', handlePasteCapture, true);
              const textarea = domNode.querySelector('textarea');
              if (textarea) {
                textarea.addEventListener('paste', handlePasteCapture, true);
              }
              window.addEventListener('paste', (e: ClipboardEvent) => {
                if (domNode.contains(e.target as Node) || (document.activeElement && domNode.contains(document.activeElement))) {
                  handlePasteCapture(e);
                }
              }, true);

              // 3. Drag and Drop Block: Prevent dragging external code/files into Monaco editor
              const handleDragDropCapture = (e: DragEvent) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.type === 'drop') {
                  const act = activityRef.current;
                  const shouldBlock = act ? (act.block_external_paste !== false) : true;
                  if (shouldBlock) {
                    setNoticeModal({
                      isOpen: true,
                      type: 'warning',
                      title: '외부 코드 드래그 앤 드롭 차단',
                      message: '⚠️ 외부 텍스트 및 파일 끌어다 놓기(Drag & Drop)가 차단되었습니다.\n\n코드를 직접 손으로 타이핑하며 실습해 보세요!',
                    });
                    window.dispatchEvent(
                      new CustomEvent('security_toast', {
                        detail: {
                          keyLabel: '드래그 앤 드롭 차단',
                          reason: '외부 텍스트 및 파일 끌어다 놓기는 실습 보안 정책에 따라 차단됩니다. 직접 코드를 타이핑해 주세요!',
                        },
                      })
                    );
                    wsService.send({
                      type: 'code_paste_blocked',
                      lines_count: 1,
                      chars_count: 10,
                      lesson_id: currentLessonRef.current?.id,
                      lesson_order: currentLessonRef.current?.order_index,
                    });
                  }
                }
              };

              domNode.addEventListener('dragover', handleDragDropCapture, true);
              domNode.addEventListener('drop', handleDragDropCapture, true);
              window.addEventListener('dragover', (e) => e.preventDefault(), false);
              window.addEventListener('drop', (e) => {
                if (domNode.contains(e.target as Node)) {
                  handleDragDropCapture(e);
                } else {
                  e.preventDefault();
                }
              }, false);
            }

            // Fail-safe 2nd Layer: When Monaco executes paste, instantly revert external text & sync state
            editor.onDidPaste((e) => {
              try {
                const act = activityRef.current;
                const shouldBlock = act ? (act.block_external_paste !== false) : true;
                if (!shouldBlock) return;

                const model = editor.getModel();
                if (!model) return;
                const pastedRange = e.range;
                const pastedText = model.getValueInRange(pastedRange);
                if (!pastedText) return;

                const checkIsInternalFallback = (text: string): boolean => {
                  if (!text || text.trim().length === 0) return true;
                  const internal = internalClipboardRef.current;
                  if (!internal) return false;
                  return text === internal || text.trim() === internal.trim() || internal.includes(text) || internal.includes(text.trim());
                };

                const isInternal = checkIsInternalFallback(pastedText);

                if (!isInternal && pastedText.trim().length > 0) {
                  // 1. Monaco atomic undo to revert pasted text immediately
                  editor.trigger('block_external_paste', 'undo', null);

                  // 2. Ensure Redo stack is completely purged so Ctrl+Y / Ctrl+Shift+Z cannot resurrect the text!
                  editor.executeEdits('block_external_paste', [
                    {
                      range: pastedRange,
                      text: '',
                      forceMoveMarkers: true,
                    },
                  ]);

                  let cleanCode = model.getValue();
                  if (cleanCode.includes(pastedText) && prePasteCodeRef.current) {
                    editor.setValue(prePasteCodeRef.current);
                    cleanCode = prePasteCodeRef.current;
                  }

                  // 2. CRITICAL FIX: Synchronize React state & localStorage with clean code!
                  // Without this, React re-render would push dirty code back into Monaco editor
                  setCode(cleanCode);
                  codeRef.current = cleanCode;
                  prePasteCodeRef.current = cleanCode;

                  const curLesson = currentLessonRef.current;
                  if (act && curLesson && student) {
                    const localKey = `turtle_draft_${student.id}_${act.id}_${curLesson.id}`;
                    const now = new Date();
                    const timeStr = now.toLocaleTimeString('ko-KR', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    });
                    try {
                      localStorage.setItem(
                        localKey,
                        JSON.stringify({
                          code: cleanCode,
                          savedAt: Date.now(),
                          timeStr,
                          lessonId: curLesson.id,
                          activityId: act.id,
                        })
                      );
                    } catch {}
                  }

                  // 3. Alert modal & WebSocket notification
                  const now = Date.now();
                  if (now - lastPasteBlockedAlertRef.current >= 600) {
                    lastPasteBlockedAlertRef.current = now;
                    setNoticeModal({
                      isOpen: true,
                      type: 'warning',
                      title: '외부 코드 붙여넣기 원천 차단',
                      message: '⚠️ 외부에서 복사한 코드의 붙여넣기가 차단되었습니다.\n\n코드를 직접 손으로 타이핑하며 실습해 보세요!\n(에디터 내부에서 복사한 코드는 정상적으로 붙여넣을 수 있습니다)',
                    });

                    // Top Floating Security Banner
                    window.dispatchEvent(
                      new CustomEvent('security_toast', {
                        detail: {
                          keyLabel: 'Ctrl + V (외부 붙여넣기 차단)',
                          reason: '외부에서 복사한 코드의 붙여넣기가 차단되었습니다. 직접 손으로 타이핑해 주세요!',
                        },
                      })
                    );

                    const lineCount = (pastedText.match(/\n/g) || []).length + 1;
                    const charCount = pastedText.length;
                    wsService.send({
                      type: 'code_paste_blocked',
                      lines_count: lineCount,
                      chars_count: charCount,
                      lesson_id: currentLessonRef.current?.id,
                      lesson_order: currentLessonRef.current?.order_index,
                    });
                  }
                  return;
                }

                // Normal internal paste: update snapshot
                prePasteCodeRef.current = model.getValue();
              } catch (err) {
                console.error('Paste detection error:', err);
              }
            });

            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
              handleRun();
            });

            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
              handleManualSave();
            });

            // Neutralize Monaco Editor built-in search & navigation shortcuts
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
              setNoticeModal({
                isOpen: true,
                type: 'warning',
                title: '단축키 제한 안내',
                message: '⚠️ 찾기(Ctrl + F) 기능은 실습 보안 정책에 따라 사용할 수 없습니다.',
              });
            });

            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyG, () => {
              setNoticeModal({
                isOpen: true,
                type: 'warning',
                title: '단축키 제한 안내',
                message: '⚠️ 찾기 및 줄 이동(Ctrl + G) 기능은 실습 보안 정책에 따라 사용할 수 없습니다.',
              });
            });

            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {});
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyG, () => {});
            editor.addCommand(monaco.KeyCode.F3, () => {});
            editor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F3, () => {});
          }}
          options={{
            fontSize: editorFontSize,
            lineHeight: Math.round(editorFontSize * 1.45),
            fontFamily: 'Consolas, "Fira Code", monospace',
            minimap: { enabled: false },
            find: {
              addExtraSpaceOnTop: false,
              autoFindInSelection: 'never',
              seedSearchStringFromSelection: 'never',
            },
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            tabSize: 4,
            insertSpaces: true,
            automaticLayout: true,
            readOnly: isReadOnly,
            dragAndDrop: false,
            padding: { top: 10, bottom: 10 },
            quickSuggestions: {
              other: true,
              comments: false,
              strings: true,
            },
            suggestOnTriggerCharacters: true,
            acceptSuggestionOnEnter: 'on',
            tabCompletion: 'on',
            wordBasedSuggestions: 'allDocuments',
            suggest: {
              showWords: true,
              showSnippets: true,
              showMethods: true,
              showFunctions: true,
              showKeywords: true,
              showVariables: true,
              showClasses: true,
              showModules: true,
              showColors: true,
              snippetsPreventQuickSuggestions: false,
              filterGraceful: true,
              preview: true,
            },
          }}
        />
      </div>

      {/* Bottom Execution Bar */}
      <div className="bg-slate-950 px-3.5 py-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0 select-none">
        <div className="flex items-center space-x-2">
          <button
            onClick={handleRun}
            disabled={!canRun || saveStatus === 'saving'}
            className={`flex items-center space-x-1.5 px-4 py-2 text-white font-black text-xs sm:text-sm rounded-lg transition shadow-md cursor-pointer ${
              canRun && saveStatus !== 'saving'
                ? 'bg-cyan-600 hover:bg-cyan-500'
                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-60'
            }`}
            title={isPaused ? '수업 일시 정지 중입니다' : isEnded ? '마감되었습니다' : isWaiting ? '수업 시작 대기 중' : '코드 실행 (Ctrl+Enter)'}
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>
              {isPaused
                ? '일시 정지 중'
                : isEnded
                ? '마감됨'
                : isWaiting
                ? '시작 대기'
                : saveStatus === 'saving'
                ? '저장 중...'
                : '실행'}
            </span>
          </button>

          <button
            onClick={handleStop}
            disabled={!isRunning}
            className="flex items-center space-x-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm rounded-lg transition disabled:opacity-40 border border-slate-700 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
            <span>중지</span>
          </button>

          {(() => {
            const isGradable = Boolean(
              currentLesson?.has_solution ||
              (currentLesson?.solution_code && currentLesson.solution_code.trim().length > 0) ||
              (currentLesson?.output_example && currentLesson.output_example.trim().length > 0) ||
              currentLesson?.allow_free_creative
            );
            return (
              <button
                onClick={handleGrade}
                disabled={isGrading || !isGradable}
                className={`flex items-center space-x-1 px-3.5 py-2 text-white font-extrabold text-xs sm:text-sm rounded-lg transition shadow-md border ${
                  !isGradable
                    ? 'bg-slate-850 text-slate-500 border-slate-800 opacity-60 cursor-not-allowed'
                    : canRun && hasRunCurrentCode && !isRunning && !isGrading
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border-emerald-400/40 shadow-emerald-900/30 cursor-pointer'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-400 border-slate-700/80 opacity-80 cursor-pointer'
                }`}
                title={
                  !isGradable
                    ? '정답 코드가 등록되지 않은 자율 실습 단계입니다'
                    : !hasRunCurrentCode
                    ? '코드를 먼저 실행하여 결과를 확인해야 채점할 수 있습니다'
                    : '현재 작성한 코드를 저장하고 정답을 채점합니다'
                }
              >
                {isGrading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>채점 중...</span>
                  </>
                ) : !isGradable ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>자율 실습</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className={`w-3.5 h-3.5 ${canRun && hasRunCurrentCode ? 'text-emerald-300' : 'text-slate-500'}`} />
                    <span>채점하기</span>
                  </>
                )}
              </button>
            );
          })()}

          <button
            onClick={handleResetCode}
            disabled={isReadOnly}
            className="flex items-center space-x-1 px-2.5 py-2 text-slate-400 hover:text-slate-200 text-xs sm:text-sm hover:bg-slate-800 rounded-lg transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            title={isReadOnly ? '수정 불가' : '시작 코드로 초기화'}
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">초기화</span>
          </button>
        </div>

        {/* Save Status Badge */}
        <div className="flex items-center space-x-1.5 text-xs">
          {saveStatus === 'saving' && (
            <span className="text-amber-400 flex items-center space-x-1.5 font-bold">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>저장 중...</span>
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="text-emerald-400 flex items-center space-x-1.5 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>저장됨 {lastSavedTime && `(${lastSavedTime})`}</span>
            </span>
          )}
          {saveStatus === 'dirty' && (
            <span className="text-slate-400 flex items-center space-x-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>수정 중...</span>
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-rose-400 flex items-center space-x-1.5 font-bold">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
              <span>저장 실패</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const renderTurtleCanvas = () => (
    <TurtleCanvas
      key={`student-canvas-${currentLesson?.id}`}
      ref={turtleRef}
      onZoomChange={setCanvasZoom}
      onDone={() => {
        setIsRunning(false);
        setHasRunCurrentCode(true);
        setHasExecutedCanvas(true);
        if (turtleRef.current) {
          turtleRef.current.capture();
        }
      }}
      onStopped={() => {
        setIsRunning(false);
        setHasRunCurrentCode(false);
        setCapturedPreview(null);
      }}
      onError={(err) => {
        setIsRunning(false);
        setHasRunCurrentCode(true);
        setErrorMessage(err);
        if (activity && currentLesson) {
          api.saveStudentWork(activity.id, currentLesson.id, code, null, stdout, err, false).catch(() => {});
        }
      }}
      onStdout={(txt) => setStdout((prev) => prev + txt)}
      onCaptured={(dataUrl) => {
        setCapturedPreview(dataUrl);
        if (activity && currentLesson) {
          api.saveStudentWork(activity.id, currentLesson.id, code, dataUrl, stdout, null, false).catch(() => {});
        }
      }}
      onExported={(data) => {
        setExportedPreviewData(data);
        setIsExportLoading(false);
      }}
      onExportFailed={() => {
        setIsExportLoading(false);
      }}
    />
  );

  const renderTerminal = (heightClass = 'h-44 sm:h-52', isFlex = false, flexStyle?: React.CSSProperties) => (
    <div
      className={`flex flex-col min-h-0 ${isFlex ? '' : 'shrink-0'}`}
      style={isFlex ? (flexStyle || { flex: '35 1 0%' }) : undefined}
    >
      {/* Section: Terminal / Console Output Header */}
      <div className="bg-slate-950 px-3.5 py-2 border-t border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 shrink-0 select-none">
        <div className="flex items-center space-x-2">
          <Terminal className="w-4 h-4 text-indigo-400" />
          <span className="font-bold text-slate-200 text-xs sm:text-sm">💻 터미널 / 콘솔 출력 (Terminal & Output)</span>
        </div>
        <div className="flex items-center space-x-2">
          {stdout && (
            <button
              type="button"
              onClick={() => setStdout('')}
              className="text-[10px] text-slate-500 hover:text-slate-300 px-1.5 py-0.5 rounded hover:bg-slate-800 cursor-pointer"
              title="콘솔 내용 지우기"
            >
              지우기
            </button>
          )}
          <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 hidden sm:inline-block">
            print() 및 계산 / 오류 출력
          </span>
        </div>
      </div>

      {/* Section Body: Console Terminal Box */}
      <div className={`${isFlex ? 'flex-1 min-h-[130px]' : heightClass} bg-[#0b0f19] p-3 flex flex-col font-mono text-xs overflow-y-auto ${isFlex ? '' : 'shrink-0'} select-text`}>
        <div className="text-slate-500 pb-1.5 mb-2 border-b border-slate-800/80 flex items-center justify-between text-[11px] select-none">
          <span>&gt; Python 3 터미널 출력</span>
          <span className={isRunning ? 'text-cyan-400 font-bold animate-pulse' : 'text-slate-500'}>
            {isRunning ? '● 실행 중...' : '대기 중'}
          </span>
        </div>

        {/* Error Message Diagnostic Box */}
        {errorMessage && (() => {
          const parsedErr = parsePythonError(errorMessage, code);
          return (
            <div className="text-red-400 p-3 bg-red-950/70 border border-red-800/90 rounded-lg mb-2 shadow-sm text-xs">
              <div className="font-black mb-1.5 flex items-center justify-between text-xs text-red-300">
                <div className="flex items-center space-x-1.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="font-bold">{parsedErr ? parsedErr.friendlyTitle : (errorMessage.startsWith('저장에 실패했습니다') ? '서버 통신 오류 안내:' : '실행 오류 안내 (Error):')}</span>
                </div>
                {parsedErr?.lineNumber && (
                  <span className="px-2.5 py-0.5 bg-red-900/80 border border-red-700/60 rounded text-xs font-bold text-red-200">
                    {parsedErr.lineNumber}번째 줄
                  </span>
                )}
              </div>

              {parsedErr ? (
                <div className="space-y-1.5 my-2">
                  <p className="text-red-200 text-xs sm:text-sm leading-relaxed font-sans">{parsedErr.friendlyExplanation}</p>
                  <div className="bg-red-900/40 border border-red-800/60 rounded px-3 py-2 text-xs sm:text-sm text-amber-200 font-sans flex items-start space-x-2 font-medium">
                    <span className="shrink-0 font-bold text-amber-300">💡 추천 해결법:</span>
                    <span>{parsedErr.suggestion}</span>
                  </div>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap text-xs sm:text-sm font-mono leading-relaxed text-red-300 font-bold">{errorMessage}</pre>
              )}

              {/* Actions & Raw Error Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-red-900/60">
                <div className="flex items-center space-x-2">
                  {parsedErr?.lineNumber && (
                    <button
                      type="button"
                      onClick={() => jumpToLine(parsedErr.lineNumber!)}
                      className="px-2.5 py-1 bg-red-800/80 hover:bg-red-700 text-white rounded text-xs font-bold transition cursor-pointer flex items-center space-x-1 shadow-sm"
                    >
                      <span>📌 {parsedErr.lineNumber}번째 줄로 이동</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleActivateTypoHelper(false)}
                    className="px-3 py-1 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold rounded text-xs transition flex items-center space-x-1 shadow-sm cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-amber-100" />
                    <span>오타 찾아보기</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowRawError(!showRawError)}
                  className="text-xs text-red-300 hover:text-red-100 font-medium underline cursor-pointer"
                >
                  {showRawError ? '시스템 원문 접기 ▲' : '시스템 원문 보기 ▼'}
                </button>
              </div>

              {showRawError && (
                <div className="mt-2 p-2.5 bg-black/60 rounded border border-red-900/50 font-mono text-xs text-red-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {errorMessage}
                </div>
              )}
            </div>
          );
        })()}

        {/* Output vs Expected Output comparison banner */}
        {currentLesson?.output_example && stdout && !isRunning && (() => {
          const studentLines = stdout.replace(/\r\n/g, '\n').split('\n').map(l => l.trim().replace(/[ \t]+/g, ' ')).filter(Boolean);
          const expectedLines = currentLesson.output_example.replace(/\r\n/g, '\n').split('\n').map(l => l.trim().replace(/[ \t]+/g, ' ')).filter(Boolean);
          const isMatch = studentLines.length > 0 && expectedLines.length > 0 && (
            studentLines.join('\n') === expectedLines.join('\n') ||
            studentLines.join('\n').toLowerCase() === expectedLines.join('\n').toLowerCase() ||
            studentLines.join('').replace(/\s+/g, '') === expectedLines.join('').replace(/\s+/g, '')
          );

          if (isMatch) {
            return (
              <div className="mb-3.5 p-3 bg-emerald-950/70 border border-emerald-700/70 rounded-xl text-xs sm:text-sm text-emerald-300 flex items-center justify-between shadow-sm">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-extrabold text-emerald-200">정답 예상 출력과 일치합니다! </span>
                    <span className="text-emerald-300 font-medium text-xs">(채점하기를 눌러 100점 만점으로 과제를 완료하세요)</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGrade}
                  disabled={isGrading}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-lg text-xs sm:text-sm shrink-0 transition shadow cursor-pointer"
                >
                  과제 채점하기
                </button>
              </div>
            );
          }

          return (
            <div className="mb-3.5 p-3 bg-slate-900/95 border-2 border-amber-600/60 rounded-xl text-xs sm:text-sm shadow-md">
              <div className="flex items-center justify-between text-amber-300 font-bold mb-2">
                <span className="flex items-center space-x-1.5 text-xs sm:text-sm font-extrabold">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>출력 비교 안내 (예상 출력과 차이가 있습니다)</span>
                </span>
                <span className="text-xs text-amber-300/90 font-medium">공백, 줄바꿈, 대소문자를 확인해보세요</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs sm:text-sm">
                <div className="bg-black/70 p-2.5 rounded-lg border border-slate-700">
                  <div className="text-slate-300 text-xs mb-1 font-sans font-bold">내 코드 출력:</div>
                  <pre className="text-slate-100 whitespace-pre-wrap leading-relaxed">{stdout.trim() || '(출력 없음)'}</pre>
                </div>
                <div className="bg-emerald-950/40 p-2.5 rounded-lg border border-emerald-800/60">
                  <div className="text-emerald-300 text-xs mb-1 font-sans font-bold">정답 예상 출력:</div>
                  <pre className="text-emerald-200 whitespace-pre-wrap leading-relaxed font-bold">{currentLesson.output_example.trim()}</pre>
                </div>
              </div>
            </div>
          );
        })()}

        {stdout ? (
          <div className="text-slate-200 whitespace-pre-wrap leading-relaxed flex-1 font-mono text-xs sm:text-sm pt-1">
            {stdout}
          </div>
        ) : !errorMessage && (
          <div className="text-slate-600 flex-1 flex items-center justify-center text-center text-xs select-none">
            [▶ 실행] 버튼을 누르면 print() 출력, 계산 결과 및 오류 메시지가 여기에 표시됩니다.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen bg-[#0b0f19] text-slate-100 flex flex-col overflow-hidden relative">
      {/* Top Navbar */}
      <Navbar 
        currentStepInfo={`${currentLesson.order_index}단계 / 총 ${activity.lessons.length}단계`} 
      />

      {/* Lesson & Activity Navigation Toolbar */}
      <div className="relative z-10 bg-slate-900/95 border-b border-slate-800 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {/* Activity Switcher Dropdown (when 2 or more activities are accessible) */}
          {accessibleActivities.length > 1 && (
            <div className="relative">
              <select
                value={activity.id}
                onChange={(e) => {
                  const targetActId = parseInt(e.target.value, 10);
                  const target = accessibleActivities.find((a) => a.id === targetActId);
                  if (target) switchActivity(target);
                }}
                className="bg-slate-950 text-indigo-300 font-extrabold text-xs sm:text-sm border border-indigo-700/80 rounded-xl pl-3 pr-8 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer appearance-none shadow-sm hover:border-indigo-500 transition w-auto max-w-full"
              >
                {accessibleActivities.map((act) => (
                  <option key={act.id} value={act.id} title={act.title} className="bg-slate-900 text-white font-medium py-1.5">
                    📂 {act.title} {act.status === 'RUNNING' ? '(진행 중)' : act.status === 'WAITING' ? '(대기)' : '(중지)'}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-indigo-400 absolute right-2.5 top-2.5 pointer-events-none" />
            </div>
          )}

          <div className="flex items-center space-x-1.5">
            <button
              onClick={handlePrevLesson}
              disabled={isFirstLesson}
              className="flex items-center space-x-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-bold transition border border-slate-700 shadow-sm shrink-0"
              title={isFirstLesson ? '첫 번째 단계입니다' : '이전 단계로 이동'}
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">이전 단계</span>
            </button>

            {/* Clean Step Selection Dropdown */}
            <div className="relative">
              <select
                value={currentLesson.id}
                onChange={(e) => {
                  const targetId = parseInt(e.target.value, 10);
                  const target = activity.lessons.find((l) => l.id === targetId);
                  if (!target) return;
                  
                  const isPassed = completedLessonIds.includes(currentLesson.id);
                  if (target.order_index > currentLesson.order_index && target.require_prev_pass && !isPassed) {
                    setNoticeModal({
                      isOpen: true,
                      type: 'warning',
                      title: '🔒 단계 순차 잠금 안내',
                      message: `선택하신 ${target.order_index}단계는 이전 단계를 먼저 성공(통과)해야 도전할 수 있습니다.\n현재 문제를 먼저 해결해 보세요!`,
                    });
                    return;
                  }

                  if (target.order_index > currentLesson.order_index && !isPassed) {
                    setConfirmModal({
                      isOpen: true,
                      title: '⚠️ 과제 미채점 안내',
                      message: `현재 ${currentLesson.order_index}단계 과제를 아직 채점하지 않았습니다.\n${target.order_index}단계로 바로 이동하시겠습니까?\n\n(언제든지 이전 단계로 돌아와 다시 채점할 수 있습니다.)`,
                      confirmText: `${target.order_index}단계로 이동`,
                      cancelText: '현재 단계 머무르기',
                      onConfirm: () => {
                        setConfirmModal(null);
                        selectLesson(target, activity.id);
                      }
                    });
                    return;
                  }
                  selectLesson(target, activity.id);
                }}
                className="bg-slate-950 text-cyan-300 font-extrabold text-xs sm:text-sm border border-cyan-800/80 rounded-xl pl-3.5 pr-8 py-1.5 focus:outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer appearance-none shadow-sm hover:border-cyan-600 transition w-auto max-w-full"
              >
                {activity.lessons.map((lesson) => {
                  const isViewed = viewedSolutionLessonIds.includes(lesson.id);
                  const isPassed = completedLessonIds.includes(lesson.id) && !isViewed;
                  let prefix = '';
                  if (isViewed) prefix = '💡 [정답 열람 0점] ';
                  else if (isPassed) prefix = '✓ [통과] ';

                  return (
                    <option key={lesson.id} value={lesson.id} title={lesson.title} className="bg-slate-900 text-white font-medium py-1.5">
                      {prefix}{lesson.order_index}단계: {lesson.title} {lesson.optional ? '(선택 과제)' : ''}
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-cyan-400 absolute right-2.5 top-2.5 pointer-events-none" />
            </div>

            <button
              onClick={handleNextLesson}
              disabled={isLastLesson}
              className="flex items-center space-x-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-bold transition border border-slate-700 shadow-sm"
              title={isLastLesson ? '마지막 단계입니다' : '다음 단계로 이동'}
            >
              <span className="hidden sm:inline">다음 단계</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action buttons: Mobile Switcher */}
        <div className="flex items-center space-x-2">
          {/* Mobile Tab Switcher */}
          <div className="flex lg:hidden items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
            <button
              onClick={() => setMobileTab('editor')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition ${
                mobileTab === 'editor' ? 'bg-cyan-600 text-white' : 'text-slate-400'
              }`}
            >
              {isCliMode ? '코드 에디터' : '에디터'}
            </button>
            <button
              onClick={() => setMobileTab('result')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition ${
                mobileTab === 'result' ? 'bg-cyan-600 text-white' : 'text-slate-400'
              }`}
            >
              {isCliMode ? '문제 & 터미널' : '실행 결과'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace Split (CLI Mode vs GUI Mode) */}
      {isCliMode ? (
        /* CLI Mode: Left = Problem Description (Top) + Terminal Output (Bottom) | Right = Full-Height Code Editor */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 p-3 sm:p-4 gap-3 sm:gap-4 overflow-hidden w-full">
          {/* Hidden Skulpt Turtle Canvas to ensure execution & stdout capture work */}
          <div className="absolute w-0 h-0 opacity-0 pointer-events-none -z-50 overflow-hidden">
            {renderTurtleCanvas()}
          </div>

          {/* Left Side: Dedicated Problem & Mission Panel (Top) + Terminal Console (Bottom) */}
          <div
            className={`flex-1 flex flex-col min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm ${
              mobileTab === 'editor' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Upper Section: Dedicated Problem & Mission Box (GUI 스타일로 문제, 입력 예시, 목표 출력을 깔끔하게 배치) */}
            <div 
              className="bg-slate-900/90 border-b border-slate-800 p-3.5 sm:p-4 shrink-0 select-none unselectable"
              style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
              onDragStart={(e) => e.preventDefault()}
              onCopy={(e) => {
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent('security_toast', {
                    detail: {
                      keyLabel: '지문 복사 제한',
                      reason: '문제 지문 및 미션 설명 복사는 실습 보안 정책에 따라 제한됩니다.',
                    },
                  })
                );
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shrink-0" />
                  <h2 className="text-sm sm:text-base font-black text-white tracking-tight">{currentLesson.title}</h2>
                  {isPaused && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-amber-950 text-amber-300 border border-amber-800 rounded-md animate-pulse shrink-0">
                      수업 일시 정지 (선생님 화면 주목)
                    </span>
                  )}
                  {isEnded && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-800 rounded-md shrink-0">
                      활동 마감
                    </span>
                  )}
                  {isWaiting && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-blue-950 text-blue-300 border border-blue-800 rounded-md shrink-0">
                      시작 대기
                    </span>
                  )}
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md border shrink-0 bg-emerald-950 text-emerald-300 border-emerald-800">
                    💻 CLI 모드
                  </span>
                  {currentLesson.optional && (
                    <span className="text-xs bg-slate-800 text-cyan-300 border border-slate-700 px-2 py-0.5 rounded font-bold">
                      선택 과제
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {currentLesson.hints && currentLesson.hints.trim() && (
                    <button
                      onClick={() => setShowHint(!showHint)}
                      className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold transition shadow-sm border cursor-pointer ${
                        showHint
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                          : 'bg-amber-950/80 hover:bg-amber-900 text-amber-300 border-amber-700/70'
                      }`}
                      title="선생님이 작성한 문제 풀이 힌트 열기/닫기"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      <span>{showHint ? '💡 힌트 닫기' : '💡 힌트 보기'}</span>
                    </button>
                  )}

                  {Boolean(currentLesson.has_solution || currentLesson.solution_code) && (
                    <button
                      onClick={handleOpenCompareModal}
                      className="flex items-center space-x-1 px-2.5 py-1 bg-violet-950/80 hover:bg-violet-900 text-violet-300 border border-violet-700/70 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="내가 작성한 코드와 선생님 모범 답안을 나란히 비교합니다"
                    >
                      <Code2 className="w-3.5 h-3.5 text-violet-400" />
                      <span>🔍 정답 비교</span>
                    </button>
                  )}

                  <button
                    onClick={() => setMissionExpanded(!missionExpanded)}
                    className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 cursor-pointer"
                    title={missionExpanded ? '문제 설명 접기' : '문제 설명 펼치기'}
                  >
                    {missionExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {missionExpanded && (
                <div 
                  className="mt-2 space-y-3 select-none unselectable max-h-[220px] sm:max-h-[280px] overflow-y-auto pr-1"
                  style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                  onDragStart={(e) => e.preventDefault()}
                  onCopy={(e) => {
                    e.preventDefault();
                    window.dispatchEvent(
                      new CustomEvent('security_toast', {
                        detail: {
                          keyLabel: '지문 복사 제한',
                          reason: '문제 지문 및 미션 설명 복사는 실습 보안 정책에 따라 제한됩니다.',
                        },
                      })
                    );
                  }}
                >
                  {/* Problem Description */}
                  <div className="text-slate-200 leading-relaxed whitespace-pre-line font-normal select-none text-sm">
                    {currentLesson.description}
                  </div>

                  {/* GUI처럼 가로 2열 그리드로 입력 예시 & 목표 콘솔 출력 나란히 깔끔하게 배치 */}
                  {(currentLesson.input_example || currentLesson.output_example) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs select-none">
                      {currentLesson.input_example && (
                        <div className="bg-slate-950/90 border border-cyan-800/80 rounded-xl p-3 shadow-sm">
                          <div className="flex items-center space-x-1.5 font-bold text-cyan-300 mb-1.5 text-xs sm:text-sm">
                            <LogIn className="w-4 h-4 text-cyan-400" />
                            <span>📥 입력 예시 (Input)</span>
                          </div>
                          <pre className="font-mono text-cyan-200 whitespace-pre-wrap leading-relaxed text-xs sm:text-sm bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 select-none font-medium">
                            {currentLesson.input_example}
                          </pre>
                        </div>
                      )}
                      {currentLesson.output_example && (
                        <div className="bg-slate-950/90 border border-emerald-800/80 rounded-xl p-3 shadow-sm">
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="flex items-center space-x-1.5 font-bold text-emerald-300 text-xs sm:text-sm">
                              <Terminal className="w-4 h-4 text-emerald-400" />
                              <span>🎯 목표 콘솔 출력 (Expected Output)</span>
                            </div>
                            <span className="text-[10px] text-emerald-300 bg-emerald-950/90 px-1.5 py-0.5 rounded border border-emerald-800 font-bold">
                              100점 통과 기준
                            </span>
                          </div>
                          <pre className="font-mono text-emerald-200 whitespace-pre-wrap leading-relaxed text-xs sm:text-sm bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 select-none font-semibold">
                            {currentLesson.output_example}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Hints Box */}
                  {showHint && currentLesson.hints && currentLesson.hints.trim() && (
                    <div className="bg-amber-950/40 border border-amber-800/80 rounded-xl p-3 text-xs text-amber-200 animate-in fade-in duration-150 shadow-inner select-none">
                      <div className="flex items-center space-x-1.5 font-bold text-amber-300 mb-1">
                        <Lightbulb className="w-4 h-4 text-amber-400" />
                        <span>💡 문제 풀이 힌트</span>
                      </div>
                      <p className="whitespace-pre-line leading-relaxed font-normal text-amber-100/90 text-xs sm:text-sm select-none">
                        {currentLesson.hints}
                      </p>
                    </div>
                  )}

                  {/* Teacher Free Creation Badge if enabled */}
                  {currentLesson.allow_free_creative && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <div className="bg-emerald-950/60 border border-emerald-800/80 rounded-xl p-3 text-xs text-emerald-300 flex items-start space-x-2.5 shadow-sm">
                        <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div className="leading-relaxed">
                          <strong className="text-emerald-200">✨ 자유 창작 인정 과제:</strong> 선생님이 본 단계를 자유 창작 과제로 설정했습니다. 나만의 코드를 자유롭게 작성하여 실행하면 <span className="text-white font-bold underline">100점 만점</span>으로 채점 통과됩니다!
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Viewed Solution 0-point Warning Badge */}
                  {viewedSolutionLessonIds.includes(currentLesson.id) && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <div className="bg-amber-950/60 border border-amber-800/80 rounded-xl p-3 text-xs text-amber-300 flex items-start space-x-2.5 shadow-sm">
                        <span className="text-base leading-none mt-0.5">💡</span>
                        <div className="leading-relaxed">
                          <strong className="text-amber-200">모범 정답 열람 완료:</strong> 본 실습 단계는 선생님의 모범 답안을 열람하여 <span className="text-rose-400 font-bold underline">0점(정답 열람)</span>으로 처리 및 기록되었습니다.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Lower Section: Terminal / Console Output (기존대로 좌측 하단 배치) */}
            {renderTerminal('', true, { flex: '1 1 0%' })}
          </div>

          {/* Right Side: Code Editor (Full Height - 기존대로 우측 전체 코딩 공간 100% 활용) */}
          <div
            className={`flex-1 flex flex-col min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm ${
              mobileTab === 'result' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {renderEditor()}
          </div>
        </div>
      ) : (
        /* GUI Mode: Left = Collapsible Mission Box + Editor, Right = Turtle Graphic Canvas + Terminal */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 p-3 sm:p-4 gap-3 sm:gap-4 overflow-hidden w-full">
          {/* Left Side: Mission & Monaco Editor (6:4 비율 - 60% width) */}
          <div
            className={`flex-1 gui-panel-editor flex flex-col min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm ${
              mobileTab === 'result' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Mission Box */}
            <div 
              className="bg-slate-900/90 border-b border-slate-800 p-3.5 sm:p-4 shrink-0 select-none unselectable"
              style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
              onDragStart={(e) => e.preventDefault()}
              onCopy={(e) => e.preventDefault()}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-sm shrink-0" />
                  <h2 className="text-sm sm:text-base font-black text-white tracking-tight">{currentLesson.title}</h2>
                  {isPaused && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-amber-950 text-amber-300 border border-amber-800 rounded-md animate-pulse shrink-0">
                      수업 일시 정지 (선생님 화면 주목)
                    </span>
                  )}
                  {isEnded && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-800 rounded-md shrink-0">
                      활동 마감
                    </span>
                  )}
                  {isWaiting && (
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-blue-950 text-blue-300 border border-blue-800 rounded-md shrink-0">
                      시작 대기
                    </span>
                  )}
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md border shrink-0 bg-cyan-950 text-cyan-300 border-cyan-800">
                    🖥️ GUI 모드 (터틀)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {currentLesson.hints && currentLesson.hints.trim() && (
                    <button
                      onClick={() => setShowHint(!showHint)}
                      className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold transition shadow-sm border cursor-pointer ${
                        showHint
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                          : 'bg-amber-950/80 hover:bg-amber-900 text-amber-300 border-amber-700/70'
                      }`}
                      title="선생님이 작성한 문제 풀이 힌트 열기/닫기"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      <span>{showHint ? '💡 힌트 닫기' : '💡 힌트 보기'}</span>
                    </button>
                  )}

                  {currentLesson.solution_image && (
                    <button
                      onClick={() => setShowSolutionModal(true)}
                      className="flex items-center space-x-1 px-2.5 py-1 bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 border border-indigo-700/70 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="선생님이 등록한 완성 목표 그림 확인하기"
                    >
                      <Target className="w-3.5 h-3.5 text-indigo-400" />
                      <span>🎯 목표 그림 보기</span>
                    </button>
                  )}

                  {Boolean(currentLesson.has_solution || currentLesson.solution_code) && (
                    <button
                      onClick={handleOpenCompareModal}
                      className="flex items-center space-x-1 px-2.5 py-1 bg-violet-950/80 hover:bg-violet-900 text-violet-300 border border-violet-700/70 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="내가 작성한 코드와 선생님 모범 답안을 나란히 비교합니다"
                    >
                      <Code2 className="w-3.5 h-3.5 text-violet-400" />
                      <span>🔍 정답 코드 비교</span>
                    </button>
                  )}
                  {currentLesson.optional && (
                    <span className="text-xs bg-slate-800 text-cyan-300 border border-slate-700 px-2 py-0.5 rounded font-bold">
                      선택 과제
                    </span>
                  )}

                  <button
                    onClick={() => setMissionExpanded(!missionExpanded)}
                    className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 cursor-pointer"
                  >
                    {missionExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {missionExpanded && (
                <div 
                  className="mt-2 space-y-3 select-none unselectable"
                  style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                  onDragStart={(e) => e.preventDefault()}
                  onCopy={(e) => {
                    e.preventDefault();
                    window.dispatchEvent(
                      new CustomEvent('security_toast', {
                        detail: {
                          keyLabel: '지문 복사 제한',
                          reason: '문제 지문 및 미션 설명 복사는 실습 보안 정책에 따라 제한됩니다.',
                        },
                      })
                    );
                  }}
                >
                  <div 
                    className="text-slate-200 leading-relaxed whitespace-pre-line font-normal select-none text-sm"
                  >
                    {currentLesson.description}
                  </div>

                  {/* Input and Output Examples */}
                  {(currentLesson.input_example || currentLesson.output_example) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs select-none">
                      {currentLesson.input_example && (
                        <div className="bg-slate-950/90 border border-cyan-800/80 rounded-xl p-3 shadow-sm">
                          <div className="flex items-center space-x-1.5 font-bold text-cyan-300 mb-1.5 text-xs sm:text-sm">
                            <LogIn className="w-4 h-4 text-cyan-400" />
                            <span>📥 입력 예시</span>
                          </div>
                          <pre className="font-mono text-slate-100 whitespace-pre-wrap leading-relaxed text-xs sm:text-sm bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 select-none font-medium">
                            {currentLesson.input_example}
                          </pre>
                        </div>
                      )}
                      {currentLesson.output_example && (
                        <div className="bg-slate-950/90 border border-emerald-800/80 rounded-xl p-3 shadow-sm">
                          <div className="flex items-center space-x-1.5 font-bold text-emerald-300 mb-1.5 text-xs sm:text-sm">
                            <LogOut className="w-4 h-4 text-emerald-400" />
                            <span>📤 출력 예시</span>
                          </div>
                          <pre className="font-mono text-emerald-100 whitespace-pre-wrap leading-relaxed text-xs sm:text-sm bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 select-none font-medium">
                            {currentLesson.output_example}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Hints Box */}
                  {showHint && currentLesson.hints && currentLesson.hints.trim() && (
                    <div className="bg-amber-950/40 border border-amber-800/80 rounded-xl p-3 text-xs text-amber-200 animate-in fade-in duration-150 shadow-inner select-none">
                      <div className="flex items-center space-x-1.5 font-bold text-amber-300 mb-1">
                        <Lightbulb className="w-4 h-4 text-amber-400" />
                        <span>💡 문제 풀이 힌트</span>
                      </div>
                      <p className="whitespace-pre-line leading-relaxed font-normal text-amber-100/90 text-xs sm:text-sm select-none">
                        {currentLesson.hints}
                      </p>
                    </div>
                  )}

                  {/* Teacher Free Creation Badge if enabled */}
                  {currentLesson.allow_free_creative && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <div className="bg-emerald-950/60 border border-emerald-800/80 rounded-xl p-3 text-xs text-emerald-300 flex items-start space-x-2.5 shadow-sm">
                        <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div className="leading-relaxed">
                          <strong className="text-emerald-200">✨ 자유 창작 인정 과제:</strong> 선생님이 본 단계를 자유 창작 과제로 설정했습니다. 나만의 코드를 자유롭게 작성하여 실행하면 <span className="text-white font-bold underline">100점 만점</span>으로 채점 통과됩니다!
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Viewed Solution 0-point Warning Badge */}
                  {viewedSolutionLessonIds.includes(currentLesson.id) && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <div className="bg-amber-950/60 border border-amber-800/80 rounded-xl p-3 text-xs text-amber-300 flex items-start space-x-2.5 shadow-sm">
                        <span className="text-base leading-none mt-0.5">💡</span>
                        <div className="leading-relaxed">
                          <strong className="text-amber-200">모범 정답 열람 완료:</strong> 본 실습 단계는 선생님의 모범 답안을 열람하여 <span className="text-rose-400 font-bold underline">0점(정답 열람)</span>으로 처리 및 기록되었습니다.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Editor in GUI mode */}
            {renderEditor()}
          </div>

          {/* Right Side: Turtle Canvas & Console Stack (6:4 비율 - 40% width) */}
          <div
            className={`flex-1 gui-panel-canvas flex flex-col min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm ${
              mobileTab === 'editor' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Section 1: Turtle Graphic Canvas Header with Safe Zoom Controls */}
            <div className="relative z-30 bg-slate-950 px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 shrink-0 select-none">
              <div className="flex items-center space-x-2">
                <MonitorPlay className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-slate-200 text-xs sm:text-sm">🎨 그래픽 실행 결과 (Canvas)</span>
              </div>
              
              <div className="flex items-center space-x-2">
                <ZoomControl
                  zoom={canvasZoom}
                  disabled={!hasExecutedCanvas && !isRunning}
                  onZoomIn={() => turtleRef.current?.zoomIn()}
                  onZoomOut={() => turtleRef.current?.zoomOut()}
                  onZoomReset={() => turtleRef.current?.zoomReset()}
                  onZoomFit={() => turtleRef.current?.zoomFit()}
                  onSetZoom={(z) => {
                    setCanvasZoom(z);
                    turtleRef.current?.setZoom(z);
                  }}
                />

                <button
                  type="button"
                  onClick={handleClearCanvas}
                  disabled={isRunning || (!hasExecutedCanvas && !capturedPreview)}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-bold transition border cursor-pointer ${
                    isRunning || (!hasExecutedCanvas && !capturedPreview)
                      ? 'bg-slate-900/60 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-slate-850 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-700/80 shadow-sm'
                  }`}
                  title="거북이 그래픽 화면을 깨끗하게 지웁니다"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden sm:inline">지우기</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenExportModal}
                  disabled={(!hasExecutedCanvas && !capturedPreview) || isRunning}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-bold transition border cursor-pointer ${
                    (!hasExecutedCanvas && !capturedPreview) || isRunning
                      ? 'bg-slate-900/60 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-sky-950/70 hover:bg-sky-900 text-sky-300 hover:text-sky-100 border-sky-800/80 shadow-sm'
                  }`}
                  title="내가 그린 거북이 그림을 고화질 PNG 이미지로 다운로드합니다"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  <span className="hidden sm:inline">그림 저장</span>
                </button>

                <span className="hidden md:inline-block text-[11px] px-2 py-0.5 rounded font-bold bg-cyan-950 text-cyan-300 border border-cyan-800">
                  실시간 그래픽 출력
                </span>
              </div>
            </div>

            {/* Turtle Canvas Sandbox */}
            <div className="relative bg-[#0f172a] overflow-hidden flex-1 min-h-[220px] flex flex-col">
              {renderTurtleCanvas()}
            </div>

            {/* Terminal in GUI Mode */}
            {renderTerminal('h-44 sm:h-52')}
          </div>
        </div>
      )}

      {/* Target Solution Modal (GUI Image or CLI Text Output) */}
      {showSolutionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-indigo-700/60 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header - Fixed */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className={`p-2 sm:p-2.5 rounded-xl border ${
                  currentLesson.execution_mode === 'text'
                    ? 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30'
                    : 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30'
                }`}>
                  {currentLesson.execution_mode === 'text' ? (
                    <Terminal className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                  ) : (
                    <Target className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400" />
                  )}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white">
                    {currentLesson.title} - {currentLesson.execution_mode === 'text' ? '목표 출력(글)' : '목표 그림'}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                    {currentLesson.execution_mode === 'text'
                      ? '선생님이 설정한 완성 예상 텍스트 콘솔 출력 내용입니다.'
                      : '선생님이 설정한 완성 결과 예시 그림입니다.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSolutionModal(false)}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            {/* Body - Scrollable */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 min-h-0">
              {currentLesson.execution_mode === 'text' ? (
                <div className="bg-slate-950 p-4 rounded-xl border border-emerald-900/60 font-mono text-xs sm:text-sm text-emerald-300 min-h-[160px] max-h-[360px] overflow-y-auto leading-relaxed shadow-inner">
                  <pre className="whitespace-pre-wrap">{currentLesson.output_example || '등록된 목표 출력 글이 없습니다.'}</pre>
                </div>
              ) : (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-center min-h-[220px]">
                  {currentLesson.solution_image ? (
                    <img
                      src={currentLesson.solution_image}
                      alt="목표 그림 미리보기"
                      className="max-h-[380px] max-w-full object-contain rounded shadow-lg"
                    />
                  ) : (
                    <p className="text-xs text-slate-400">등록된 목표 그림이 없습니다.</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer - Fixed */}
            <div className="px-5 sm:px-6 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-slate-950/80 shrink-0 gap-2">
              <span className="truncate">
                {currentLesson.execution_mode === 'text'
                  ? '💡 이 출력 결과가 콘솔에 나오도록 코드를 작성해보세요!'
                  : '💡 이 결과 그림이 나오도록 터틀 코드를 작성해보세요!'}
              </span>
              <button
                onClick={() => setShowSolutionModal(false)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition shrink-0"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grade / Submission Result Modal */}
      {showGradeModal && gradeResult && (() => {
        const isViewedSol = viewedSolutionLessonIds.includes(currentLesson.id) || (!gradeResult.passed && gradeResult.score === 0 && gradeResult.message.includes('정답'));
        const isReallyPassed = gradeResult.passed && !isViewedSol;
        const displayScore = isViewedSol ? 0 : gradeResult.score;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
              {/* Header - Fixed */}
              <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
                <div className="flex items-center space-x-3">
                  <div
                    className={`p-2 sm:p-2.5 rounded-xl border ${
                      isReallyPassed
                        ? 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-600/20 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {isReallyPassed ? (
                      <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      {isViewedSol
                        ? '💡 정답 열람 완료 (0점 처리)'
                        : isReallyPassed
                        ? '🎉 과제 제출 완료!'
                        : '⚠️ 과제 확인 필요'}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">{currentLesson.title} 제출 결과</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowGradeModal(false)}
                  className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
              </div>

              {/* Body - Scrollable */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 min-h-0">
                <div
                  className={`p-4 rounded-xl border flex items-center justify-between ${
                    isReallyPassed
                      ? 'bg-emerald-950/40 border-emerald-800/80 text-emerald-300'
                      : 'bg-amber-950/40 border-amber-800/80 text-amber-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">성취 점수</div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-1">
                      {displayScore} <span className="text-sm sm:text-base font-normal text-slate-400">/ 100점</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-xs font-black ${
                        isViewedSol
                          ? 'bg-amber-500 text-slate-950'
                          : isReallyPassed
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {isViewedSol ? '정답 열람 (0점)' : isReallyPassed ? '제출 완료 (PASS)' : '보완 필요'}
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs sm:text-sm leading-relaxed text-slate-200">
                  <p className="font-medium">
                    {isViewedSol
                      ? '💡 모범 정답을 열람하여 본 단계는 0점(정답 열람)으로 기록 및 처리되었습니다.'
                      : gradeResult.message}
                  </p>
                  {gradeResult.details && (
                    <p className="text-xs text-slate-400 mt-2 whitespace-pre-wrap font-mono bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      {isViewedSol ? '모범 답안 열람 0점 감점 처리 (통과 불가)' : gradeResult.details}
                    </p>
                  )}
                </div>
              </div>

              {/* Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0 bg-slate-950/80">
                <div>
                  {Boolean(currentLesson.solution_code && currentLesson.solution_code.trim()) && (
                    <button
                      onClick={() => {
                        setShowGradeModal(false);
                        handleOpenCompareModal();
                      }}
                      className="px-3 py-1.5 bg-violet-950/80 hover:bg-violet-900 text-violet-300 border border-violet-700/70 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow-sm"
                    >
                      <Code2 className="w-3.5 h-3.5 text-violet-400" />
                      <span>모범 답안과 비교하기</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center space-x-2">
                  {!isReallyPassed && (
                    <button
                      type="button"
                      onClick={() => handleActivateTypoHelper(true)}
                      className="px-3.5 py-1.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1 shadow-md cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 text-amber-100" />
                      <span>오타 찾아보기</span>
                    </button>
                  )}
                  <button
                    onClick={() => setShowGradeModal(false)}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs sm:text-sm transition cursor-pointer"
                  >
                    닫기
                  </button>
                  {isReallyPassed && !isLastLesson && (
                    <button
                      onClick={() => {
                        setShowGradeModal(false);
                        handleNextLesson();
                      }}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs sm:text-sm transition shadow-md flex items-center space-x-1"
                    >
                      <span>다음 단계로 이동</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Side-by-Side Code Comparison Modal (내 코드 vs 모범 답안) */}
      {showCompareModal && currentLesson && currentLesson.solution_code && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-violet-700/60 rounded-2xl max-w-[96vw] xl:max-w-[1600px] w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-950 px-5 sm:px-8 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-violet-600/20 text-violet-400 rounded-xl border border-violet-500/30">
                  <Code2 className="w-6 h-6 text-violet-400" />
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-black text-white flex items-center space-x-2">
                    <span>{currentLesson.title}</span>
                    <span className="text-xs px-2.5 py-0.5 bg-violet-950 text-violet-300 border border-violet-800 rounded-full font-bold">
                      코드 정밀 비교
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-0.5">내가 작성한 코드와 선생님의 모범 답안을 양옆으로 나란히 넓게 비교해보세요.</p>
                </div>
              </div>
              <button
                onClick={() => setShowCompareModal(false)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Side-by-Side Code Grid */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-2 gap-5 min-h-0">
              {/* Left Column: Student's Code */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 flex flex-col overflow-hidden shadow-inner">
                <div className="bg-slate-900/90 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-3 h-3 rounded-full bg-cyan-400" />
                    <span className="text-sm sm:text-base font-black text-cyan-300">👤 내가 작성한 코드</span>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(code);
                      internalClipboardRef.current = code;
                      setCopiedSide('mine');
                      setTimeout(() => setCopiedSide(null), 2000);
                    }}
                    className="flex items-center space-x-1.5 text-xs sm:text-sm px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition border border-slate-700 font-bold"
                  >
                    {copiedSide === 'mine' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400 font-bold">복사됨!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>내 코드 복사</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="p-5 overflow-x-auto flex-1 font-mono text-sm sm:text-base text-cyan-200 leading-relaxed bg-[#070b14] min-h-[380px] lg:min-h-[480px]">
                  <pre className="whitespace-pre-wrap">{code || '# 작성된 코드가 없습니다.'}</pre>
                </div>
              </div>

              {/* Right Column: Solution Code */}
              <div className="bg-slate-950 rounded-2xl border border-violet-900/60 flex flex-col overflow-hidden shadow-inner">
                <div className="bg-slate-900/90 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-3 h-3 rounded-full bg-violet-400" />
                    <span className="text-sm sm:text-base font-black text-violet-300">🌟 선생님 모범 정답</span>
                  </div>
                  <button
                    onClick={() => {
                      const sol = currentLesson.solution_code || '';
                      navigator.clipboard.writeText(sol);
                      internalClipboardRef.current = sol;
                      setCopiedSide('solution');
                      setTimeout(() => setCopiedSide(null), 2000);
                    }}
                    className="flex items-center space-x-1.5 text-xs sm:text-sm px-3 py-1.5 bg-violet-950 hover:bg-violet-900 text-violet-200 rounded-lg transition border border-violet-800 font-bold"
                  >
                    {copiedSide === 'solution' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400 font-bold">복사됨!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>정답 코드 복사</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="p-5 overflow-x-auto flex-1 font-mono text-sm sm:text-base text-violet-200 leading-relaxed bg-[#070b14] min-h-[380px] lg:min-h-[480px]">
                  <pre className="whitespace-pre-wrap">{currentLesson.solution_code}</pre>
                </div>
              </div>
            </div>

            {/* Modal Footer Banner */}
            <div className="bg-slate-950 px-5 sm:px-6 py-3.5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex items-center space-x-1.5">
                  <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>💡 기본 제공된 안내 주석(#)이나 내가 메모한 주석은 채점 점수에 전혀 영향을 주지 않습니다.</span>
                </div>
                <span className="text-slate-500 hidden md:inline">|</span>
                <span className="text-slate-400">같은 목표라도 다양한 코딩 방식으로 해결할 수 있습니다.</span>
              </div>
              <button
                onClick={() => setShowCompareModal(false)}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-sm transition shrink-0 self-end sm:self-auto"
              >
                비교창 닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PNG Image Export & Resolution Customization Modal (Enlarged 1.5x) */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700/80 rounded-3xl max-w-6xl w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden ring-1 ring-sky-500/20">
            {/* Modal Header */}
            <div className="bg-slate-950 px-6 sm:px-8 py-5 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-4">
                <div className="p-3.5 bg-sky-600/20 text-sky-400 rounded-2xl border border-sky-500/30 shadow-inner">
                  <Download className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-white flex items-center space-x-2.5">
                    <span>거북이 그림 (PNG) 다운로드</span>
                    <span className="text-xs sm:text-sm px-3 py-0.5 bg-sky-950 text-sky-300 border border-sky-800 rounded-full font-bold">
                      고화질 저장
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    현재 내가 그린 작품을 원하는 해상도와 비율로 저장하여 소장하거나 과제물로 제출해보세요.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-white p-2.5 rounded-2xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Body: Preview (Left) + Options (Right) */}
            <div className="p-5 sm:p-8 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 min-h-0">
              {/* Left Column: Realtime High-Res Preview (6 cols on lg) */}
              <div className="lg:col-span-7 flex flex-col space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-bold text-slate-200 flex items-center space-x-2">
                    <ImageIcon className="w-4 h-4 text-sky-400" />
                    <span>실시간 저장 미리보기</span>
                  </span>
                  {exportedPreviewData && (
                    <span className="text-xs font-mono text-sky-300 bg-sky-950/90 px-2.5 py-1 rounded-lg border border-sky-800 font-bold">
                      {exportedPreviewData.width} × {exportedPreviewData.height} px
                    </span>
                  )}
                </div>

                <div
                  className={`relative rounded-2xl border border-slate-700/80 flex items-center justify-center min-h-[340px] sm:min-h-[440px] lg:min-h-[480px] overflow-hidden shadow-2xl ${
                    exportTransparent
                      ? 'bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:20px_20px]'
                      : 'bg-[#0f172a]'
                  }`}
                >
                  {isExportLoading && (
                    <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center z-10">
                      <div className="flex items-center space-x-2.5 text-xs sm:text-sm font-bold text-sky-300 bg-slate-900/90 px-4 py-2 rounded-xl border border-slate-700 shadow-xl">
                        <div className="w-4 h-4 sm:w-5 sm:h-5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                        <span>고화질 렌더링 중...</span>
                      </div>
                    </div>
                  )}

                  {exportedPreviewData?.dataUrl ? (
                    <img
                      src={exportedPreviewData.dataUrl}
                      alt="Export Preview"
                      className="max-w-full max-h-[330px] sm:max-h-[420px] lg:max-h-[460px] object-contain rounded-lg drop-shadow-xl p-2"
                    />
                  ) : (
                    <div className="text-sm text-slate-500 text-center p-6">
                      미리보기를 불러오는 중입니다...
                    </div>
                  )}
                </div>

                <div className="text-xs sm:text-sm text-slate-300 bg-slate-950/90 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span>📌 적용 영역: {exportMode === 'current_view' ? `현재 화면 배율(${canvasZoom}x) 및 위치 그대로` : '캔버스 원본 전체 (640×480)'}</span>
                  <span className="text-sky-400 font-black">{exportScale}배 고화질</span>
                </div>
              </div>

              {/* Right Column: Export Settings & Filename (5 cols on lg) */}
              <div className="lg:col-span-5 flex flex-col space-y-5 justify-between">
                <div className="flex flex-col space-y-5">
                  {/* 1. Viewport / Frame Mode */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                      📐 캡처 영역 (화면 확대/이동 상태)
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setExportMode('current_view')}
                        className={`p-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex flex-col cursor-pointer ${
                          exportMode === 'current_view'
                            ? 'bg-sky-950 text-sky-200 border-sky-500 shadow-md ring-1 ring-sky-500/40'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                        }`}
                      >
                        <span className="font-extrabold flex items-center space-x-1.5">
                          <span>🔘 현재 화면 그대로</span>
                          <span className="text-[10px] bg-sky-500 text-slate-950 px-1.5 py-0.2 rounded font-black">추천</span>
                        </span>
                        <span className="text-[11px] text-slate-400 mt-1">내가 줌/이동/맞춤한 화면 그대로 저장</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExportMode('full_original')}
                        className={`p-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex flex-col cursor-pointer ${
                          exportMode === 'full_original'
                            ? 'bg-sky-950 text-sky-200 border-sky-500 shadow-md ring-1 ring-sky-500/40'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                        }`}
                      >
                        <span className="font-extrabold">캔버스 원본 전체</span>
                        <span className="text-[11px] text-slate-400 mt-1">640×480 원본 좌표계 기준 저장</span>
                      </button>
                    </div>
                  </div>

                  {/* 2. Resolution Scale Factor */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                      🔍 해상도 / 선명도 배율
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { scale: 1, label: '1x', desc: '일반 (640p)' },
                        { scale: 2, label: '2x', desc: '고화질 (1280p)', badge: '추천' },
                        { scale: 3, label: '3x', desc: '초고화질 (1920p)' },
                        { scale: 4, label: '4x', desc: '인쇄용 (2560p)' },
                      ].map((item) => (
                        <button
                          key={item.scale}
                          type="button"
                          onClick={() => setExportScale(item.scale)}
                          className={`p-3 rounded-2xl text-center transition border flex flex-col items-center justify-center cursor-pointer ${
                            exportScale === item.scale
                              ? 'bg-indigo-950 text-indigo-200 border-indigo-500 shadow-md ring-1 ring-indigo-500/40'
                              : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                          }`}
                        >
                          <span className="text-sm sm:text-base font-black">{item.label}</span>
                          <span className="text-[11px] text-slate-400 mt-0.5">{item.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Background Style */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                      🎨 배경 스타일
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setExportTransparent(false)}
                        className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex items-center space-x-2.5 cursor-pointer ${
                          !exportTransparent
                            ? 'bg-slate-800 text-slate-100 border-slate-500 shadow-md ring-1 ring-slate-500/30'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-[#0f172a] border border-slate-500 shrink-0" />
                        <span>기본 배경색 (#0f172a)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExportTransparent(true)}
                        className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex items-center space-x-2.5 cursor-pointer ${
                          exportTransparent
                            ? 'bg-slate-800 text-slate-100 border-slate-500 shadow-md ring-1 ring-slate-500/30'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-[repeating-conic-gradient(#64748b_0%_25%,#334155_0%_50%)] bg-[length:6px_6px] border border-slate-400 shrink-0" />
                        <span>투명 배경 (PNG)</span>
                      </button>
                    </div>
                  </div>

                  {/* 4. Custom Filename */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                      🏷️ 저장 파일명 (자유롭게 수정 가능)
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={exportFileName}
                        onChange={(e) => setExportFileName(e.target.value)}
                        placeholder="예: 20101_김철수_1단계"
                        className="w-full bg-slate-950 border border-slate-700 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-white rounded-2xl px-4 py-3 text-sm sm:text-base font-bold pr-16 transition"
                      />
                      <span className="absolute right-4 text-xs sm:text-sm text-slate-500 font-mono pointer-events-none">
                        .png
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5">
                      기본값: <span className="text-sky-300 font-semibold">[학번_이름]_[N단계]</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-950 px-6 sm:px-8 py-4.5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="text-xs sm:text-sm text-slate-400 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span>기기 자체 메모리에서 즉시 렌더링되어 서버 요청 없이 1초 만에 다운로드됩니다.</span>
              </div>

              <div className="flex items-center space-x-3 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="px-5 py-2.5 sm:py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-2xl text-xs sm:text-sm transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExportedImage}
                  disabled={!exportedPreviewData?.dataUrl || isExportLoading}
                  className="px-6 py-2.5 sm:py-3 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black rounded-2xl text-xs sm:text-base transition shadow-lg shadow-sky-950/50 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Download className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>💾 PNG 이미지 다운로드</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App Notification Modal (Enlarged 1.25x for laptop/Chromebook clarity) */}
      {noticeModal && noticeModal.isOpen && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-[560px] w-full p-7 sm:p-8 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800">
              <div className="flex items-center space-x-3.5">
                <div
                  className={`p-2.5 rounded-2xl border ${
                    noticeModal.type === 'error'
                      ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                      : noticeModal.type === 'warning'
                      ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                      : noticeModal.type === 'success'
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
                  }`}
                >
                  {noticeModal.type === 'error' && <AlertCircle className="w-5.5 h-5.5" />}
                  {noticeModal.type === 'warning' && <AlertTriangle className="w-5.5 h-5.5" />}
                  {noticeModal.type === 'success' && <CheckCircle2 className="w-5.5 h-5.5" />}
                  {noticeModal.type === 'info' && <Info className="w-5.5 h-5.5" />}
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">{noticeModal.title}</h3>
              </div>
              <button
                onClick={() => setNoticeModal(null)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="py-5 text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line font-medium">
              {noticeModal.message}
            </div>

            <div className="flex justify-end pt-3.5 border-t border-slate-800">
              <button
                onClick={() => setNoticeModal(null)}
                className={`px-6 py-3 rounded-xl font-black text-sm sm:text-base transition shadow-md cursor-pointer ${
                  noticeModal.type === 'error'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : noticeModal.type === 'warning'
                    ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 font-black'
                    : noticeModal.type === 'success'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                }`}
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal (Enlarged 1.25x for laptop/Chromebook clarity) */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-[560px] w-full p-7 sm:p-8 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800">
              <div className="flex items-center space-x-3.5">
                <div className="p-2.5 bg-indigo-500/20 text-indigo-400 rounded-2xl border border-indigo-500/30">
                  <HelpCircle className="w-5.5 h-5.5" />
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">{confirmModal.title}</h3>
              </div>
              <button
                onClick={() => setConfirmModal(null)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="py-5 text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line font-medium">
              {confirmModal.message}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-3.5 border-t border-slate-800">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-sm sm:text-base transition cursor-pointer"
              >
                {confirmModal.cancelText || '취소'}
              </button>
              <button
                onClick={() => confirmModal.onConfirm()}
                className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-black rounded-xl text-sm sm:text-base transition shadow-md cursor-pointer"
              >
                {confirmModal.confirmText || '확인'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Draft Recovery Modal */}
      {draftRecoveryModal && draftRecoveryModal.isOpen && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-cyan-500/40 rounded-3xl max-w-4xl w-full p-7 sm:p-9 shadow-2xl flex flex-col ring-2 ring-cyan-500/20 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center space-x-3.5">
                <div className="p-3 bg-gradient-to-br from-cyan-500/20 to-indigo-500/20 text-cyan-400 rounded-2xl border border-cyan-500/30 shadow-inner">
                  <Sparkles className="w-7 h-7 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-white flex items-center space-x-2">
                    <span>작성 중이던 임시 코드 발견</span>
                  </h3>
                  <p className="text-sm text-slate-400 mt-1">
                    {draftRecoveryModal.lessonTitle} • 임시 저장 시점: <strong className="text-cyan-300">{draftRecoveryModal.savedAtStr}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={handleDismissDraftRecovery}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition"
                title="닫기"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Description */}
            <div className="py-4 text-sm sm:text-base text-slate-200 leading-relaxed">
              이전에 브라우저를 닫거나 새로고침하기 전에 작성 중이던 코드가 안전하게 보관되어 있습니다.
              <br />
              작성 중이던 임시 코드로 복구하시겠습니까?
            </div>

            {/* Code Preview Comparison Box */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
              <div className="bg-slate-950 p-4 rounded-2xl border border-cyan-500/40 flex flex-col shadow-inner">
                <div className="flex items-center justify-between text-sm font-bold text-cyan-400 mb-2 pb-2 border-b border-slate-800">
                  <span className="flex items-center space-x-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>발견된 임시 코드 ({draftRecoveryModal.draftLineCount}줄)</span>
                  </span>
                  <span className="text-xs px-2.5 py-1 rounded-lg bg-cyan-950 text-cyan-300 border border-cyan-800 font-semibold">복구 권장</span>
                </div>
                <pre className="text-sm font-mono text-slate-200 overflow-x-auto h-64 sm:h-72 max-h-80 overflow-y-auto leading-relaxed bg-slate-900/70 p-3 rounded-xl border border-slate-800/80">
                  {draftRecoveryModal.draftCode}
                </pre>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex flex-col opacity-80">
                <div className="flex items-center justify-between text-sm font-bold text-slate-400 mb-2 pb-2 border-b border-slate-800">
                  <span>기존 서버 코드 ({draftRecoveryModal.serverLineCount}줄)</span>
                </div>
                <pre className="text-sm font-mono text-slate-400 overflow-x-auto h-64 sm:h-72 max-h-80 overflow-y-auto leading-relaxed bg-slate-900/70 p-3 rounded-xl border border-slate-800/80">
                  {draftRecoveryModal.serverCode || '(빈 코드 또는 시작 코드)'}
                </pre>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                onClick={handleDismissDraftRecovery}
                className="w-full sm:w-auto px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-2xl text-sm sm:text-base transition"
              >
                기존 코드로 계속하기
              </button>
              <button
                onClick={handleAcceptDraftRecovery}
                className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-black rounded-2xl text-sm sm:text-base transition shadow-lg shadow-cyan-950/50 flex items-center justify-center space-x-2"
              >
                <Sparkles className="w-5 h-5" />
                <span>✨ 작성하던 코드로 복구하기</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

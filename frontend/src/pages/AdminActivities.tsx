import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Activity, Group, Lesson } from '../types';
import { Navbar } from '../components/Navbar';
import { TurtleCanvas, TurtleCanvasRef } from '../components/TurtleCanvas';
import { ZoomControl } from '../components/ZoomControl';
import { NoticeModal, ConfirmModal, NoticeModalState, ConfirmModalState } from '../components/AppDialogModal';
import { 
  FolderKanban, 
  Plus, 
  Play, 
  Square, 
  Trash2, 
  Edit3, 
  CheckCircle2, 
  AlertCircle,
  Clock, 
  X, 
  Layers, 
  BookOpen, 
  Code, 
  FileCode, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Lock,
  Settings,
  Image as ImageIcon,
  Check,
  Lightbulb,
  HelpCircle,
  LogIn,
  LogOut,
  Terminal,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  MonitorPlay,
  ExternalLink,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';

export const AdminActivities: React.FC = () => {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);

  // In-App Dialog Modals
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  
  // Create Activity Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newEstimatedTime, setNewEstimatedTime] = useState('약 30~40분 소요');
  const [newStatus, setNewStatus] = useState('WAITING');
  const [newAssignedGroups, setNewAssignedGroups] = useState<number[]>([]);
  const [newIsPublished, setNewIsPublished] = useState(true);
  const [newBlockExternalPaste, setNewBlockExternalPaste] = useState(true);

  // Edit Activity Modal
  const [showEditActivityModal, setShowEditActivityModal] = useState(false);
  const [editingActivityId, setEditingActivityId] = useState<number | null>(null);
  const [editActivityTitle, setEditActivityTitle] = useState('');
  const [editActivityDesc, setEditActivityDesc] = useState('');
  const [editActivityEstimatedTime, setEditActivityEstimatedTime] = useState('약 30~40분 소요');
  const [editActivityAssignedGroups, setEditActivityAssignedGroups] = useState<number[]>([]);
  const [editActivityIsPublished, setEditActivityIsPublished] = useState(true);
  const [editActivityBlockExternalPaste, setEditActivityBlockExternalPaste] = useState(true);

  // Duplicate Activity Modal
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateTargetAct, setDuplicateTargetAct] = useState<Activity | null>(null);
  const [duplicateTitle, setDuplicateTitle] = useState('');
  const [duplicateCopyGroups, setDuplicateCopyGroups] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);

  // Expanded Activity IDs for Lesson Management (Multi-expand supported + localStorage persistence)
  const [expandedActivityIds, setExpandedActivityIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('turtle_admin_expanded_activity_ids');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  });

  const toggleActivityExpanded = (actId: number) => {
    setExpandedActivityIds((prev) => {
      const next = prev.includes(actId)
        ? prev.filter((id) => id !== actId)
        : [...prev, actId];
      try {
        localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  const expandAllActivities = () => {
    const allIds = activities.map((a) => a.id);
    setExpandedActivityIds(allIds);
    try {
      localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(allIds));
    } catch (_) {}
  };

  const collapseAllActivities = () => {
    setExpandedActivityIds([]);
    try {
      localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify([]));
    } catch (_) {}
  };

  // Lesson Modal (Add or Edit)
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [lessonTargetActivityId, setLessonTargetActivityId] = useState<number | null>(null);
  const [editingLessonId, setEditingLessonId] = useState<number | null>(null);
  const [lessonOrderIndex, setLessonOrderIndex] = useState(1);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDesc, setLessonDesc] = useState('');
  const [lessonStarterCode, setLessonStarterCode] = useState('');
  const [lessonSolutionCode, setLessonSolutionCode] = useState('');
  const [lessonSolutionImage, setLessonSolutionImage] = useState<string | null>(null);
  const [lessonHints, setLessonHints] = useState('');
  const [lessonInputExample, setLessonInputExample] = useState('');
  const [lessonOutputExample, setLessonOutputExample] = useState('');
  const [lessonOptional, setLessonOptional] = useState(false);
  const [lessonExecutionMode, setLessonExecutionMode] = useState<'gui' | 'text'>('gui');
  const [lessonAllowFreeCreative, setLessonAllowFreeCreative] = useState(false);
  const [lessonIsHidden, setLessonIsHidden] = useState(false);
  const [lessonSolutionViewMode, setLessonSolutionViewMode] = useState<'AFTER_PASS' | 'ALWAYS' | 'PENALTY' | 'NEVER'>('AFTER_PASS');
  const [lessonRequirePrevPass, setLessonRequirePrevPass] = useState(false);
  const [isTestingSolution, setIsTestingSolution] = useState(false);

  // Unsaved changes tracking refs
  const initialLessonRef = useRef<any>(null);
  const initialEditActivityRef = useRef<any>(null);

  const solutionTurtleRef = useRef<TurtleCanvasRef>(null);
  const [solutionZoom, setSolutionZoom] = useState<number>(1.0);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = async () => {
    try {
      const [actList, grpList] = await Promise.all([
        api.getAllActivities(),
        api.getGroups(),
      ]);
      setActivities(actList);
      setGroups(grpList);
      setExpandedActivityIds((prev) => {
        // If teacher already has opened activities, preserve all valid ones without resetting!
        if (prev.length > 0) {
          const valid = prev.filter((id) => actList.some((a) => a.id === id));
          if (valid.length > 0) return valid;
        }
        // First load fallback if nothing expanded yet: open RUNNING activity or first activity
        if (actList.length > 0) {
          const running = actList.find((a) => a.status === 'RUNNING');
          const defaultId = running ? running.id : actList[0].id;
          try {
            localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify([defaultId]));
          } catch (_) {}
          return [defaultId];
        }
        return [];
      });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || '데이터 로드 실패' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    const unsub = wsService.on('activity_status_changed', () => {
      fetchData();
    });

    return () => unsub();
  }, []);

  // Auto-dismiss notification banner after 4.5 seconds to prevent confusion
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      setMessage(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [message]);

  const handleUpdateStatus = async (activityId: number, status: string) => {
    setActivities((prev) =>
      prev.map((a) => (a.id === activityId ? { ...a, status: status as Activity['status'] } : a))
    );
    try {
      await api.updateActivity(activityId, { status });
      if (status === 'RUNNING') {
        setMessage({ type: 'success', text: '수업 상태가 진행 중(재개) 상태로 변경되었습니다.' });
      } else {
        setMessage({ type: 'error', text: '수업 상태가 중지(종료) 상태로 변경되었습니다.' });
      }
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '상태 변경 오류',
        message: err.message || '상태 변경에 실패했습니다.',
      });
      fetchData();
    }
  };

  const handleDeleteActivity = async (act: Activity) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 진행 중',
        message: '현재 수업이 진행 중(시작 중)입니다. 활동을 삭제하려면 먼저 활동을 [수업 중지] 상태로 변경해주세요.',
      });
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: '활동 삭제 확인',
      message: `정말 '${act.title}' 활동을 삭제하시겠습니까?\n※ 주의: 관련 모든 학생 실습 기록이 함께 삭제됩니다.`,
      confirmText: '삭제하기',
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.deleteActivity(act.id);
          setMessage({ type: 'success', text: '활동이 삭제되었습니다.' });
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '삭제 실패',
            message: err.message || '활동 삭제에 실패했습니다.',
          });
        }
      }
    });
  };

  const handleTogglePublish = async (act: Activity) => {
    try {
      const nextPublished = act.is_published === false ? true : false;
      await api.updateActivity(act.id, { is_published: nextPublished });
      setMessage({
        type: 'success',
        text: `'${act.title}' 활동이 ${nextPublished ? '학생에게 공개되었습니다.' : '비공개(초안) 상태로 전환되었습니다.'}`,
      });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '공개 상태 변경 실패',
        message: err.message || '상태 변경에 실패했습니다.',
      });
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await api.createActivity({
        title: newTitle.trim(),
        description: newDesc.trim(),
        estimated_time: newEstimatedTime.trim() || '약 30~40분 소요',
        status: newStatus,
        assigned_group_ids: newAssignedGroups,
        is_published: newIsPublished,
        block_external_paste: newBlockExternalPaste,
        lessons: [
          {
            order_index: 1,
            title: "01 시작하기 - 기본 이동",
            description: "Turtle 그래픽의 첫걸음입니다.\n앞으로 100 이동하고 오른쪽으로 90도 회전해보세요.",
            starter_code: "import turtle\n\nt = turtle.Turtle()\nt.pensize(3)\nt.color('#2563eb')\n\n# 앞으로 100 이동하고 오른쪽으로 90도 회전\nt.forward(100)\nt.right(90)\nt.forward(100)\n",
            solution_code: "import turtle\n\nt = turtle.Turtle()\nt.pensize(3)\nt.color('#2563eb')\n\nt.forward(100)\nt.right(90)\nt.forward(100)\n",
            optional: false,
            is_hidden: false,
            solution_view_mode: 'AFTER_PASS',
            require_prev_pass: false
          }
        ]
      });
      setShowCreateModal(false);
      setNewTitle('');
      setNewDesc('');
      setNewEstimatedTime('약 30~40분 소요');
      setNewIsPublished(true);
      setNewBlockExternalPaste(true);
      if (created && created.id) {
        setExpandedActivityIds((prev) => {
          const next = prev.includes(created.id) ? prev : [...prev, created.id];
          try {
            localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(next));
          } catch (_) {}
          return next;
        });
      }
      setMessage({ type: 'success', text: '새 활동이 생성되었습니다. 아래에서 [새 단계 추가] 버튼으로 문제를 계속 추가할 수 있습니다.' });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '활동 생성 오류',
        message: err.message || '활동 생성에 실패했습니다.',
      });
    }
  };

  const handleRequestCloseCreateModal = () => {
    const isDirty = (
      newTitle.trim() !== '' ||
      newDesc.trim() !== '' ||
      newEstimatedTime !== '약 30~40분 소요' ||
      newAssignedGroups.length > 0 ||
      !newIsPublished ||
      !newBlockExternalPaste
    );
    if (isDirty) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 새 활동 작성 취소 확인',
        message: '작성 중인 활동 정보가 저장되지 않았습니다.\n저장하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (저장 안 함)',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowCreateModal(false);
          setNewTitle('');
          setNewDesc('');
          setNewEstimatedTime('약 30~40분 소요');
          setNewAssignedGroups([]);
          setNewIsPublished(true);
          setNewBlockExternalPaste(true);
        }
      });
    } else {
      setShowCreateModal(false);
    }
  };

  const handleOpenEditActivity = (act: Activity) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 중지 필요',
        message: `'${act.title}' 활동은 현재 수업 진행 중입니다. 활동 정보를 수정하려면 먼저 [수업 중지]를 해주세요.`,
      });
      return;
    }
    setEditingActivityId(act.id);
    setEditActivityTitle(act.title);
    setEditActivityDesc(act.description || '');
    setEditActivityEstimatedTime(act.estimated_time || '약 30~40분 소요');
    setEditActivityAssignedGroups(act.assigned_group_ids || []);
    setEditActivityIsPublished(act.is_published !== false);
    setEditActivityBlockExternalPaste(act.block_external_paste !== false);
    initialEditActivityRef.current = {
      title: act.title,
      desc: act.description || '',
      estimatedTime: act.estimated_time || '약 30~40분 소요',
      assignedGroups: [...(act.assigned_group_ids || [])],
      isPublished: act.is_published !== false,
      blockExternalPaste: act.block_external_paste !== false,
    };
    setShowEditActivityModal(true);
  };

  const isEditActivityDirty = () => {
    if (!initialEditActivityRef.current) return false;
    const init = initialEditActivityRef.current;
    return (
      editActivityTitle !== init.title ||
      editActivityDesc !== init.desc ||
      editActivityEstimatedTime !== init.estimatedTime ||
      editActivityIsPublished !== init.isPublished ||
      editActivityBlockExternalPaste !== init.blockExternalPaste ||
      JSON.stringify(editActivityAssignedGroups) !== JSON.stringify(init.assignedGroups)
    );
  };

  const handleRequestCloseEditActivityModal = () => {
    if (isEditActivityDirty()) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 활동 정보 수정 취소 확인',
        message: '수정 중인 활동 정보가 저장되지 않았습니다.\n저장하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (저장 안 함)',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowEditActivityModal(false);
          initialEditActivityRef.current = null;
        }
      });
    } else {
      setShowEditActivityModal(false);
      initialEditActivityRef.current = null;
    }
  };

  const handleSaveEditActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActivityId || !editActivityTitle.trim()) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '입력 확인',
        message: '활동 제목을 입력해주세요.',
      });
      return;
    }
    try {
      await api.updateActivity(editingActivityId, {
        title: editActivityTitle.trim(),
        description: editActivityDesc.trim(),
        estimated_time: editActivityEstimatedTime.trim() || '약 30~40분 소요',
        assigned_group_ids: editActivityAssignedGroups,
        is_published: editActivityIsPublished,
        block_external_paste: editActivityBlockExternalPaste,
      });
      setShowEditActivityModal(false);
      initialEditActivityRef.current = null;
      setMessage({ type: 'success', text: '활동 정보가 수정되었습니다.' });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '활동 수정 실패',
        message: err.message || '활동 수정에 실패했습니다.',
      });
    }
  };

  const handleOpenDuplicate = (act: Activity) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 중지 필요',
        message: `'${act.title}' 활동은 현재 수업 진행 중입니다. 활동을 복제하려면 먼저 [수업 중지]를 해주세요.`,
      });
      return;
    }
    setDuplicateTargetAct(act);
    setDuplicateTitle(`[복사본] ${act.title}`);
    setDuplicateCopyGroups(false);
    setShowDuplicateModal(true);
  };

  const handleRequestCloseDuplicateModal = () => {
    const isDirty = duplicateTargetAct && duplicateTitle.trim() !== `[복사본] ${duplicateTargetAct.title}`;
    if (isDirty) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 활동 복제 취소 확인',
        message: '수정 중인 복제 제목이 취소됩니다. 창을 닫으시겠습니까?',
        confirmText: '닫기',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowDuplicateModal(false);
        }
      });
    } else {
      setShowDuplicateModal(false);
    }
  };

  const handleConfirmDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicateTargetAct || !duplicateTitle.trim()) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '입력 확인',
        message: '복제할 새 활동 제목을 입력해주세요.',
      });
      return;
    }
    setIsDuplicating(true);
    try {
      const dup = await api.duplicateActivity(duplicateTargetAct.id, duplicateTitle.trim(), duplicateCopyGroups);
      setShowDuplicateModal(false);
      setMessage({ type: 'success', text: `'${dup.title}' 활동이 성공적으로 복제되었습니다. (모든 ${dup.lessons?.length || 0}개 실습 단계 및 정답 이미지/코드가 완전 복제되었습니다)` });
      fetchData();
      if (dup && dup.id) {
        setExpandedActivityIds((prev) => {
          const next = prev.includes(dup.id) ? prev : [...prev, dup.id];
          try {
            localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(next));
          } catch (_) {}
          return next;
        });
      }
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '활동 복제 실패',
        message: err.message || '활동 복제 중 오류가 발생했습니다.',
      });
    } finally {
      setIsDuplicating(false);
    }
  };

  // --- Lesson CRUD Handlers ---
  const handleOpenAddLesson = (act: Activity, nextIndex: number) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 진행 중',
        message: '현재 수업이 진행 중(시작 중)입니다. 실습 단계를 추가하려면 먼저 활동을 [수업 중지] 상태로 변경해주세요.',
      });
      return;
    }
    const defaultStarter = 'import turtle\n\nt = turtle.Turtle()\nt.pensize(2)\nt.color("#38bdf8")\n\n# 학생이 시작할 기본 코드를 작성하세요\n';
    const defaultSolution = 'import turtle\n\nt = turtle.Turtle()\nt.pensize(2)\nt.color("#38bdf8")\n\nfor i in range(4):\n    t.forward(100)\n    t.right(90)\n';
    setLessonTargetActivityId(act.id);
    setEditingLessonId(null);
    setLessonOrderIndex(nextIndex);
    setLessonTitle('');
    setLessonDesc('');
    setLessonStarterCode(defaultStarter);
    setLessonSolutionCode(defaultSolution);
    setLessonSolutionImage(null);
    setLessonHints('');
    setLessonInputExample('');
    setLessonOutputExample('');
    setLessonOptional(false);
    setLessonExecutionMode('gui');
    setLessonAllowFreeCreative(false);
    setLessonIsHidden(false);
    setLessonSolutionViewMode('AFTER_PASS');
    setLessonRequirePrevPass(false);

    initialLessonRef.current = {
      title: '',
      desc: '',
      starterCode: defaultStarter,
      solutionCode: defaultSolution,
      solutionImage: null,
      hints: '',
      inputExample: '',
      outputExample: '',
      optional: false,
      executionMode: 'gui',
      allowFreeCreative: false,
      isHidden: false,
      solutionViewMode: 'AFTER_PASS',
      requirePrevPass: false,
    };
    setShowLessonModal(true);
  };

  const handleOpenEditLesson = (act: Activity, lesson: Lesson) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 진행 중',
        message: '현재 수업이 진행 중(시작 중)입니다. 실습 단계를 수정하려면 먼저 활동을 [수업 중지] 상태로 변경해주세요.',
      });
      return;
    }
    setLessonTargetActivityId(act.id);
    setEditingLessonId(lesson.id);
    setLessonOrderIndex(lesson.order_index);
    setLessonTitle(lesson.title);
    setLessonDesc(lesson.description || '');
    setLessonStarterCode(lesson.starter_code || '');
    setLessonSolutionCode(lesson.solution_code || lesson.starter_code || '');
    setLessonSolutionImage(lesson.solution_image || null);
    setLessonHints(lesson.hints || '');
    setLessonInputExample(lesson.input_example || '');
    setLessonOutputExample(lesson.output_example || '');
    setLessonOptional(lesson.optional);
    setLessonExecutionMode(lesson.execution_mode || 'gui');
    setLessonAllowFreeCreative(!!lesson.allow_free_creative);
    setLessonIsHidden(!!lesson.is_hidden);
    setLessonSolutionViewMode(lesson.solution_view_mode || 'AFTER_PASS');
    setLessonRequirePrevPass(!!lesson.require_prev_pass);

    initialLessonRef.current = {
      title: lesson.title,
      desc: lesson.description || '',
      starterCode: lesson.starter_code || '',
      solutionCode: lesson.solution_code || lesson.starter_code || '',
      solutionImage: lesson.solution_image || null,
      hints: lesson.hints || '',
      inputExample: lesson.input_example || '',
      outputExample: lesson.output_example || '',
      optional: lesson.optional,
      executionMode: lesson.execution_mode || 'gui',
      allowFreeCreative: !!lesson.allow_free_creative,
      isHidden: !!lesson.is_hidden,
      solutionViewMode: lesson.solution_view_mode || 'AFTER_PASS',
      requirePrevPass: !!lesson.require_prev_pass,
    };
    setShowLessonModal(true);
  };

  const isLessonDirty = () => {
    if (!initialLessonRef.current) return false;
    const init = initialLessonRef.current;
    return (
      lessonTitle.trim() !== init.title.trim() ||
      lessonDesc.trim() !== init.desc.trim() ||
      lessonStarterCode !== init.starterCode ||
      lessonSolutionCode !== init.solutionCode ||
      lessonSolutionImage !== init.solutionImage ||
      lessonHints.trim() !== init.hints.trim() ||
      lessonInputExample.trim() !== init.inputExample.trim() ||
      lessonOutputExample.trim() !== init.outputExample.trim() ||
      lessonOptional !== init.optional ||
      lessonExecutionMode !== init.executionMode ||
      lessonAllowFreeCreative !== init.allowFreeCreative ||
      lessonIsHidden !== init.isHidden ||
      lessonSolutionViewMode !== init.solutionViewMode ||
      lessonRequirePrevPass !== init.requirePrevPass
    );
  };

  const handleRequestCloseLessonModal = () => {
    if (isLessonDirty()) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 문제(실습 단계) 작성 취소 확인',
        message: '작성 또는 수정 중인 실습 단계(코드, 설명, 정답 등)가 저장되지 않았습니다.\n저장하지 않고 닫으시면 작업한 내용이 사라집니다.\n\n정말 저장하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (저장 안 함)',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          initialLessonRef.current = null;
          setShowLessonModal(false);
        }
      });
    } else {
      initialLessonRef.current = null;
      setShowLessonModal(false);
    }
  };

  const handleTestRunSolution = () => {
    if (!lessonSolutionCode.trim()) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '정답 코드 입력 필요',
        message: '정답 코드를 먼저 입력해주세요.',
      });
      return;
    }
    setIsTestingSolution(true);
    if (solutionTurtleRef.current) {
      solutionTurtleRef.current.runCode(lessonSolutionCode, 15000);
    }
  };

  const executeSaveLesson = async () => {
    if (!lessonTargetActivityId) return;
    try {
      if (editingLessonId) {
        await api.updateLesson(editingLessonId, {
          order_index: lessonOrderIndex,
          title: lessonTitle.trim(),
          description: lessonDesc.trim(),
          starter_code: lessonStarterCode,
          solution_code: lessonSolutionCode,
          solution_image: lessonSolutionImage,
          hints: lessonHints.trim(),
          input_example: lessonInputExample.trim(),
          output_example: lessonOutputExample.trim(),
          optional: lessonOptional,
          execution_mode: lessonExecutionMode,
          allow_free_creative: lessonAllowFreeCreative,
          is_hidden: lessonIsHidden,
          solution_view_mode: lessonSolutionViewMode,
          require_prev_pass: lessonRequirePrevPass,
        });
        setMessage({ type: 'success', text: '문제(Lesson)가 수정되었습니다.' });
      } else {
        await api.createLesson(lessonTargetActivityId, {
          order_index: lessonOrderIndex,
          title: lessonTitle.trim(),
          description: lessonDesc.trim(),
          starter_code: lessonStarterCode,
          solution_code: lessonSolutionCode,
          solution_image: lessonSolutionImage,
          hints: lessonHints.trim(),
          input_example: lessonInputExample.trim(),
          output_example: lessonOutputExample.trim(),
          optional: lessonOptional,
          execution_mode: lessonExecutionMode,
          allow_free_creative: lessonAllowFreeCreative,
          is_hidden: lessonIsHidden,
          solution_view_mode: lessonSolutionViewMode,
          require_prev_pass: lessonRequirePrevPass,
        });
        setMessage({ type: 'success', text: '새 문제(Lesson)가 저장되었습니다.' });
      }
      initialLessonRef.current = null;
      setShowLessonModal(false);
      if (lessonTargetActivityId) {
        setExpandedActivityIds((prev) => {
          const next = prev.includes(lessonTargetActivityId) ? prev : [...prev, lessonTargetActivityId];
          try {
            localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(next));
          } catch (_) {}
          return next;
        });
      }
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '문제 저장 실패',
        message: err.message || '문제 저장에 실패했습니다.',
      });
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonTargetActivityId || !lessonTitle.trim()) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '제목 입력 필요',
        message: '문제 제목을 입력해주세요.',
      });
      return;
    }

    // Check for missing optional / recommended fields and confirm in a single unified modal
    const missingItems: string[] = [];

    if (!lessonStarterCode.trim()) {
      missingItems.push('• [기본 코드] 학생 제공 기본 코드가 비어 있습니다. (학생이 빈 화면에서 시작합니다)');
    }

    if (!lessonSolutionCode.trim()) {
      missingItems.push('• [정답 코드] 선생님의 모범 정답 코드가 비어 있습니다. (학생 코드 비교 및 정답 검증이 제한됩니다)');
    }

    if (lessonExecutionMode === 'gui' && !lessonSolutionImage) {
      missingItems.push('• [목표 그림] 정답 목표 그림이 캡처되지 않았습니다. (학생 화면에서 [🎯 목표 그림 보기] 버튼이 비활성화됩니다)');
    } else if (lessonExecutionMode === 'text' && !lessonOutputExample.trim()) {
      missingItems.push('• [목표 출력 글] 텍스트 콘솔 출력 예시가 등록되지 않았습니다. (학생 화면에서 [🎯 목표 출력(글) 보기] 버튼이 비활성화됩니다)');
    }

    if (!lessonHints.trim()) {
      missingItems.push('• [힌트] 문제 풀이 힌트가 비어 있습니다. (학생 화면에서 [💡 힌트 보기] 버튼이 표시되지 않습니다)');
    }

    if (missingItems.length > 0) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 미등록 항목 확인 및 저장 안내',
        message: `다음 항목들이 작성되지 않았습니다:\n\n${missingItems.join('\n')}\n\n이 상태로 저장을 계속 진행하시겠습니까?`,
        confirmText: '확인 (이대로 저장하기)',
        cancelText: '취소 (돌아가서 추가 작성)',
        onConfirm: () => {
          setConfirmModal(null);
          executeSaveLesson();
        }
      });
      return;
    }

    executeSaveLesson();
  };

  const handleDeleteLesson = async (act: Activity, lessonId: number, title: string) => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 진행 중',
        message: '현재 수업이 진행 중(시작 중)입니다. 실습 단계를 삭제하려면 먼저 활동을 [수업 중지] 상태로 변경해주세요.',
      });
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: '단계 삭제 확인',
      message: `정말 '${title}' 단계를 삭제하시겠습니까?`,
      confirmText: '삭제하기',
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.deleteLesson(lessonId);
          setMessage({ type: 'success', text: '단계가 삭제되었습니다.' });
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '단계 삭제 실패',
            message: err.message || '단계 삭제에 실패했습니다.',
          });
        }
      }
    });
  };

  const handleMoveLesson = async (act: Activity, lessonIndex: number, direction: 'up' | 'down') => {
    if (act.status === 'RUNNING') {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '수업 진행 중 순서 변경 불가',
        message: '⚠️ 현재 수업이 진행 중(RUNNING)입니다.\n실습 문제 순서를 변경하려면 먼저 상단에서 수업을 [일시 정지]해주세요.',
      });
      return;
    }

    const targetIndex = direction === 'up' ? lessonIndex - 1 : lessonIndex + 1;
    if (targetIndex < 0 || targetIndex >= act.lessons.length) return;

    const newLessons = [...act.lessons];
    const temp = newLessons[lessonIndex];
    newLessons[lessonIndex] = newLessons[targetIndex];
    newLessons[targetIndex] = temp;

    const orderedIds = newLessons.map((l) => l.id);

    try {
      const updated = await api.reorderLessons(act.id, orderedIds);
      setActivities((prev) =>
        prev.map((a) => (a.id === act.id ? { ...a, lessons: updated } : a))
      );
      setMessage({
        type: 'success',
        text: `문제 순서가 변경되었습니다. (${direction === 'up' ? '▲ 위로' : '▼ 아래로'} 이동 완료)`
      });
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '순서 변경 실패',
        message: err.message || '단계 순서 변경에 실패했습니다.',
      });
    }
  };

  const toggleAssignedGroup = (groupId: number) => {
    setNewAssignedGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const toggleEditAssignedGroup = (groupId: number) => {
    setEditActivityAssignedGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col select-none">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center space-x-2.5 tracking-tight">
              <FolderKanban className="w-7 h-7 text-indigo-400" />
              <span>활동 및 실습 단계(Lesson) 관리</span>
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              활동 제목, 상세 설명, 기본 코드 및 채점용 정답 코드/결과 설정 관리
            </p>
          </div>

          <div className="flex items-center space-x-2.5">
            {activities.length > 1 && (
              <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 p-1 rounded-xl shadow-sm">
                <button
                  type="button"
                  onClick={expandAllActivities}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="모든 활동의 실습 단계 목록을 한 번에 펼칩니다"
                >
                  모두 펼치기
                </button>
                <span className="text-slate-700 font-mono">|</span>
                <button
                  type="button"
                  onClick={collapseAllActivities}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="모든 활동의 단계 목록을 접습니다"
                >
                  모두 접기
                </button>
              </div>
            )}

            <button
              onClick={() => {
                setNewAssignedGroups(groups.map((g) => g.id));
                setNewIsPublished(true);
                setNewBlockExternalPaste(true);
                setShowCreateModal(true);
              }}
              className="flex items-center space-x-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black rounded-xl shadow-md transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>새 활동 만들기</span>
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`mb-6 p-4 rounded-xl text-sm font-bold flex items-center justify-between shadow-lg animate-in fade-in duration-150 ${
              message.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/80 shadow-emerald-950/40'
                : 'bg-rose-950/90 text-rose-200 border-2 border-rose-500/80 shadow-rose-950/50'
            }`}
          >
            <div className="flex items-center space-x-2.5">
              {message.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
            <button
              onClick={() => setMessage(null)}
              className="p-1 hover:bg-slate-800/80 rounded-lg text-slate-400 hover:text-white transition"
              title="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Activities List */}
        <div className="space-y-6">
          {activities.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
              <FolderKanban className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white mb-1">생성된 활동이 없습니다</h3>
              <p className="text-xs text-slate-400">우측 상단의 [새 활동 만들기] 버튼을 눌러 활동을 생성해보세요.</p>
            </div>
          ) : (
            activities.map((act) => {
              const isExpanded = expandedActivityIds.includes(act.id);
              const isRunning = act.status === 'RUNNING';

              return (
                <div
                  key={act.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col gap-5 transition"
                >
                  {/* Activity Top Bar */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                        <h3 className="text-xl font-black text-white tracking-tight">{act.title}</h3>
                        <span
                          className={`px-3 py-0.5 rounded-full text-xs font-black ${
                            isRunning
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              : act.status === 'WAITING'
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-rose-950 text-rose-300 border border-rose-800'
                          }`}
                        >
                          {isRunning ? '진행 중' : act.status === 'WAITING' ? '대기 중' : '중지(종료)됨'}
                        </span>

                        {/* Published / Draft Status Badge (Editable inside 활동 수정) */}
                        <span
                          className={`flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-black border ${
                            act.is_published !== false
                              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
                              : 'bg-amber-950/80 text-amber-300 border-amber-700'
                          }`}
                          title="학생 화면 노출 여부 (활동 수정에서 변경 가능)"
                        >
                          {act.is_published !== false ? <Eye className="w-3 h-3 text-emerald-400" /> : <EyeOff className="w-3 h-3 text-amber-400" />}
                          <span>{act.is_published !== false ? '공개 중' : '비공개 (초안)'}</span>
                        </span>

                        {/* External Paste / OCR Block Badge */}
                        {act.block_external_paste !== false ? (
                          <span 
                            className="flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-cyan-950/80 text-cyan-300 border border-cyan-800"
                            title="스마트폰 OCR이나 외부 코드 붙여넣기가 원천 차단됩니다. (활동 수정에서 변경 가능)"
                          >
                            <ShieldCheck className="w-3 h-3 text-cyan-400" />
                            <span>외부 복붙(OCR) 차단 활성</span>
                          </span>
                        ) : (
                          <span 
                            className="flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-800 text-slate-400 border border-slate-700"
                            title="외부 복사 코드의 붙여넣기가 허용되어 있습니다. (활동 수정에서 변경 가능)"
                          >
                            <span>외부 복붙 허용</span>
                          </span>
                        )}
                      </div>
                      {act.description && (
                        <p className="text-sm text-slate-300 mt-2 max-w-4xl leading-relaxed whitespace-pre-line font-medium">
                          {act.description}
                        </p>
                      )}
                    </div>

                    {/* Status & Activity Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      {act.status === 'WAITING' && (
                        <button
                          onClick={() => handleUpdateStatus(act.id, 'RUNNING')}
                          className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-black transition shadow cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>수업 시작</span>
                        </button>
                      )}

                      {isRunning && (
                        <button
                          onClick={() => handleUpdateStatus(act.id, 'ENDED')}
                          className="flex items-center space-x-1.5 px-3.5 py-2 bg-rose-700 hover:bg-rose-600 text-white rounded-lg text-xs font-bold transition shadow cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-white" />
                          <span>수업 중지</span>
                        </button>
                      )}

                      {act.status !== 'WAITING' && !isRunning && (
                        <button
                          onClick={() => handleUpdateStatus(act.id, 'RUNNING')}
                          className="flex items-center space-x-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>수업 재개</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleOpenEditActivity(act)}
                        className={`flex items-center space-x-1 px-3 py-2 rounded-lg text-xs font-bold transition border shadow-sm ${
                          isRunning
                            ? 'bg-slate-800/40 text-slate-500 border-slate-700/50 cursor-not-allowed'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 cursor-pointer'
                        }`}
                        title={isRunning ? '수업 진행 중에는 활동을 수정할 수 없습니다 (수업 중지 필요)' : '활동 제목, 설명, 공개 여부, 외부 복붙 차단, 참여 그룹 수정'}
                      >
                        {isRunning ? <Lock className="w-3.5 h-3.5 text-slate-500" /> : <Edit3 className="w-3.5 h-3.5 text-indigo-400" />}
                        <span>활동 수정</span>
                      </button>

                      <button
                        onClick={() => handleOpenDuplicate(act)}
                        className={`flex items-center space-x-1 px-3 py-2 rounded-lg text-xs font-bold transition border shadow-sm ${
                          isRunning
                            ? 'bg-slate-800/40 text-slate-500 border-slate-700/50 cursor-not-allowed'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 cursor-pointer'
                        }`}
                        title={isRunning ? '수업 진행 중에는 활동을 복제할 수 없습니다 (수업 중지 필요)' : '이 활동의 모든 실습 단계를 완전 복제하여 새 활동으로 생성합니다'}
                      >
                        {isRunning ? <Lock className="w-3.5 h-3.5 text-slate-500" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                        <span>활동 복제</span>
                      </button>

                      <button
                        onClick={() => handleDeleteActivity(act)}
                        className={`p-2 rounded-lg transition border ${
                          isRunning
                            ? 'bg-slate-800/40 text-slate-500 border-slate-700/50 cursor-not-allowed'
                            : 'text-rose-400 hover:bg-rose-950/50 border-rose-900/40 cursor-pointer'
                        }`}
                        title={isRunning ? '수업 진행 중에는 활동을 삭제할 수 없습니다 (수업 중지 필요)' : '활동 삭제'}
                      >
                        {isRunning ? <Lock className="w-4 h-4 text-slate-500" /> : <Trash2 className="w-4 h-4" />}
                      </button>

                      <button
                        onClick={() => {
                          setExpandedActivityIds((prev) => {
                            const next = prev.includes(act.id) ? prev : [...prev, act.id];
                            try {
                              localStorage.setItem('turtle_admin_expanded_activity_ids', JSON.stringify(next));
                            } catch (_) {}
                            return next;
                          });
                          handleOpenAddLesson(act, act.lessons.length + 1);
                        }}
                        className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-bold transition border ${
                          isRunning
                            ? 'bg-slate-800/40 text-slate-500 border-slate-700/50 cursor-not-allowed'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-sm cursor-pointer'
                        }`}
                        title={isRunning ? '수업 진행 중에는 단계를 추가할 수 없습니다 (수업 중지 필요)' : '새로운 문제 단계 추가'}
                      >
                        {isRunning ? <Lock className="w-3.5 h-3.5 text-slate-500" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>문제 추가</span>
                      </button>

                      <button
                        onClick={() => toggleActivityExpanded(act.id)}
                        className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition border cursor-pointer ${
                          isExpanded 
                            ? 'bg-indigo-950/60 text-indigo-300 border-indigo-700' 
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                        }`}
                        title={isExpanded ? '단계 목록 접기' : '단계 목록 펼치기'}
                      >
                        <span>단계 목록 ({act.lessons.length})</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-indigo-400" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Options & Group Target Bar */}
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-400 gap-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center space-x-1.5 font-semibold text-slate-300">
                        <BookOpen className="w-4 h-4 text-indigo-400" />
                        <span>
                          총 {act.lessons.length}단계 (기본 {act.lessons.filter((l) => !l.optional).length} + 선택 {act.lessons.filter((l) => l.optional).length})
                        </span>
                      </div>

                      <div className="flex items-center space-x-1.5 font-semibold text-slate-300">
                        <Clock className="w-4 h-4 text-indigo-400" />
                        <span>{act.estimated_time || '약 30~40분 소요'}</span>
                      </div>

                      <div className="flex items-center space-x-1.5">
                        <Layers className="w-4 h-4 text-indigo-400" />
                        <span>
                          대상: {act.assigned_group_ids.length === 0 ? '전체 학생' : `${act.assigned_group_ids.length}개 그룹`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Lesson Management Panel */}
                  {isExpanded && (
                    <div className="mt-2 pt-4 border-t border-slate-800 flex flex-col space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-black text-indigo-300 flex items-center space-x-2">
                          <Code className="w-4 h-4" />
                          <span>실습 단계 목록 및 채점 기준 관리</span>
                        </h4>

                        <button
                          onClick={() => handleOpenAddLesson(act, act.lessons.length + 1)}
                          className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition shadow-sm ${
                            isRunning
                              ? 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750 cursor-not-allowed'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          }`}
                          title={isRunning ? '수업 진행 중에는 단계를 추가할 수 없습니다 (수업 중지 필요)' : undefined}
                        >
                          {isRunning ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{isRunning ? '문제 추가 (수업 중지 필요)' : '새 문제 추가'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5">
                        {act.lessons.length === 0 ? (
                          <p className="text-xs text-slate-500 py-3 text-center">등록된 실습 단계가 없습니다.</p>
                        ) : (
                          act.lessons.map((lesson, idx) => (
                            <div
                              key={lesson.id}
                              className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start sm:items-center space-x-3">
                                <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center font-bold text-xs text-indigo-300 shrink-0">
                                  {lesson.order_index}
                                </div>
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <h5 className="text-sm font-bold text-white mr-1">{lesson.title}</h5>
                                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold border ${
                                      lesson.execution_mode === 'text' 
                                        ? 'bg-amber-950 text-amber-300 border-amber-800' 
                                        : 'bg-cyan-950 text-cyan-300 border-cyan-800'
                                    }`}>
                                      {lesson.execution_mode === 'text' ? '📝 텍스트 모드' : '🎨 GUI 모드'}
                                    </span>
                                    {lesson.is_hidden && (
                                      <span className="text-[10px] bg-rose-950 text-rose-300 border border-rose-800 px-1.5 py-0.2 rounded font-bold flex items-center space-x-1">
                                        <EyeOff className="w-2.5 h-2.5" />
                                        <span>학생 숨김</span>
                                      </span>
                                    )}
                                    {lesson.require_prev_pass && (
                                      <span className="text-[10px] bg-amber-950/80 text-amber-300 border border-amber-800/80 px-1.5 py-0.2 rounded font-bold">
                                        ⛓️ 순차 진행
                                      </span>
                                    )}
                                    {lesson.solution_view_mode === 'ALWAYS' && (
                                      <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-1.5 py-0.2 rounded font-bold">
                                        모범답안: 상시
                                      </span>
                                    )}
                                    {lesson.solution_view_mode === 'PENALTY' && (
                                      <span className="text-[10px] bg-rose-950 text-rose-300 border border-rose-800 px-1.5 py-0.2 rounded font-bold">
                                        모범답안: 0점 감점
                                      </span>
                                    )}
                                    {lesson.solution_view_mode === 'NEVER' && (
                                      <span className="text-[10px] bg-slate-900 text-slate-400 border border-slate-700 px-1.5 py-0.2 rounded font-bold">
                                        모범답안: 열람 금지
                                      </span>
                                    )}
                                    {lesson.allow_free_creative && (
                                      <span className="text-[10px] bg-purple-950 text-purple-300 border border-purple-800 px-1.5 py-0.2 rounded font-bold">
                                        ✨ 자유 창작
                                      </span>
                                    )}
                                    {lesson.optional && (
                                      <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-1.5 py-0.2 rounded font-semibold">
                                        선택
                                      </span>
                                    )}
                                    {lesson.solution_code && (
                                      <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-1.5 py-0.2 rounded font-bold">
                                        정답 코드 ✓
                                      </span>
                                    )}
                                    {lesson.solution_image && (
                                      <span className="text-[10px] bg-cyan-950 text-cyan-300 border border-cyan-800 px-1.5 py-0.2 rounded font-bold">
                                        목표 그림 ✓
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                                    {lesson.description || '설명 없음'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center space-x-2 shrink-0">
                                <button
                                  onClick={() => handleOpenEditLesson(act, lesson)}
                                  className={`flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border transition ${
                                    isRunning
                                      ? 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-400 cursor-not-allowed'
                                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700 cursor-pointer'
                                  }`}
                                  title={isRunning ? '수업 진행 중에는 단계를 수정할 수 없습니다 (수업 중지 필요)' : undefined}
                                >
                                  {isRunning ? <Lock className="w-3 h-3 text-amber-500" /> : <Edit3 className="w-3.5 h-3.5" />}
                                  <span>문제 수정</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteLesson(act, lesson.id, lesson.title)}
                                  className={`p-1.5 rounded-lg transition border ${
                                    isRunning
                                      ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
                                      : 'bg-rose-950/50 hover:bg-rose-900 text-rose-400 border-rose-900/50 cursor-pointer'
                                  }`}
                                  title={isRunning ? '수업 진행 중에는 단계를 삭제할 수 없습니다 (수업 중지 필요)' : '단계 삭제'}
                                >
                                  {isRunning ? <Lock className="w-3.5 h-3.5 text-slate-600" /> : <Trash2 className="w-3.5 h-3.5" />}
                                </button>

                                {/* Distinct vertical divider with generous breathing room */}
                                <div className="w-[1px] h-6 bg-slate-700 mx-2 sm:mx-2.5 shrink-0" />

                                {/* Order Reorder Buttons (Up / Down) at the far right */}
                                <div className="flex flex-col space-y-0.5 shrink-0">
                                  <button
                                    onClick={() => handleMoveLesson(act, idx, 'up')}
                                    disabled={idx === 0 || isRunning}
                                    className={`p-1 rounded transition border ${
                                      idx === 0 || isRunning
                                        ? 'bg-slate-900/50 text-slate-600 border-slate-850 cursor-not-allowed'
                                        : 'bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white border-slate-700 shadow-sm cursor-pointer'
                                    }`}
                                    title={
                                      isRunning
                                        ? '수업 진행 중에는 순서를 변경할 수 없습니다 (수업 중지 필요)'
                                        : idx === 0
                                        ? '맨 첫 번째 단계입니다'
                                        : '순서 위로 이동 (▲)'
                                    }
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    onClick={() => handleMoveLesson(act, idx, 'down')}
                                    disabled={idx === act.lessons.length - 1 || isRunning}
                                    className={`p-1 rounded transition border ${
                                      idx === act.lessons.length - 1 || isRunning
                                        ? 'bg-slate-900/50 text-slate-600 border-slate-850 cursor-not-allowed'
                                        : 'bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white border-slate-700 shadow-sm cursor-pointer'
                                    }`}
                                    title={
                                      isRunning
                                        ? '수업 진행 중에는 순서를 변경할 수 없습니다 (수업 중지 필요)'
                                        : idx === act.lessons.length - 1
                                        ? '맨 마지막 단계입니다'
                                        : '순서 아래로 이동 (▼)'
                                    }
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>

      {/* Create Activity Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <FolderKanban className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">새 활동 만들기</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">활동명과 상세 설명, 참여 대상 그룹을 설정합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseCreateModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <form onSubmit={handleCreateActivity} className="flex-1 flex flex-col overflow-hidden min-h-0">
              {/* Modal Body - Scrollable */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">활동 제목</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="예: Python Turtle Art / 기초 제어문과 그래픽"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm sm:text-base text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">활동 상세 설명 및 안내</label>
                  <textarea
                    rows={3}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="학생들이 보게 될 전체 수업 안내, 학습 목표, 유의사항 등을 상세히 적어주세요. (줄바꿈 지원)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">예상 소요 시간</label>
                  <input
                    type="text"
                    value={newEstimatedTime}
                    onChange={(e) => setNewEstimatedTime(e.target.value)}
                    placeholder="예: 약 30~40분 소요, 45분 (1차시), 90분 (2차시) 등"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <p className="text-xs text-slate-300 mt-1 font-medium">학생 활동 화면 상단 안내 카드에 표시되는 소요 시간입니다.</p>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">초기 상태</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="WAITING">수업 대기 (WAITING)</option>
                    <option value="RUNNING">바로 시작 (RUNNING)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className={`p-3 sm:p-3.5 rounded-xl border transition cursor-pointer flex items-start space-x-2.5 select-none ${
                    newIsPublished
                      ? 'bg-emerald-950/30 border-emerald-600/60 ring-1 ring-emerald-500/20'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}>
                    <input
                      type="checkbox"
                      checked={newIsPublished}
                      onChange={(e) => setNewIsPublished(e.target.checked)}
                      className="mt-0.5 rounded border-slate-700 text-emerald-500 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white">학생에게 공개</span>
                        <span className={`text-xs px-2 py-0.5 rounded font-black ${
                          newIsPublished ? 'bg-emerald-900/80 text-emerald-300 border border-emerald-700' : 'bg-slate-800 text-slate-300'
                        }`}>
                          {newIsPublished ? '공개 중' : '비공개 초안'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-300 mt-1 block leading-relaxed font-medium">
                        {newIsPublished ? '생성 즉시 학생 목록에 노출됩니다.' : '학생 목록에 노출되지 않으며 비공개 초안으로 생성됩니다.'}
                      </span>
                    </div>
                  </label>

                  <label className={`p-3 sm:p-3.5 rounded-xl border transition cursor-pointer flex items-start space-x-2.5 select-none ${
                    newBlockExternalPaste
                      ? 'bg-cyan-950/30 border-cyan-600/60 ring-1 ring-cyan-500/20'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}>
                    <input
                      type="checkbox"
                      checked={newBlockExternalPaste}
                      onChange={(e) => setNewBlockExternalPaste(e.target.checked)}
                      className="mt-0.5 rounded border-slate-700 text-cyan-500 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white">외부 복붙(OCR) 차단</span>
                        <span className="text-xs bg-cyan-950 text-cyan-300 border border-cyan-700 px-2 py-0.5 rounded font-black">
                          기본값: 활성
                        </span>
                      </div>
                      <span className="text-xs text-slate-300 mt-1 block leading-relaxed font-medium">
                        {newBlockExternalPaste
                          ? '외부 복붙을 차단하고 직접 타이핑하도록 유도합니다. (에디터 내 복붙은 정상 허용)'
                          : '외부 코드 복사/붙여넣기를 허용합니다.'}
                      </span>
                    </div>
                  </label>
                </div>

                {groups.length > 0 && (
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">참여 대상 그룹 (다중 선택 가능)</label>
                    <div className="flex flex-wrap gap-2">
                      {groups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          onClick={() => toggleAssignedGroup(g.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition border ${
                            newAssignedGroups.includes(g.id)
                              ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                              : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 sm:py-3.5 border-t border-slate-800 flex items-center justify-end space-x-2.5 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseCreateModal}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 sm:px-6 sm:py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                >
                  활동 생성하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Activity Modal */}
      {showEditActivityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <Edit3 className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">활동 정보 및 상세 설명 수정</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">활동 제목, 전체 설명, 소요 시간 및 참여 그룹을 변경합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseEditActivityModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveEditActivity} className="flex-1 flex flex-col overflow-hidden min-h-0">
              {/* Modal Body - Scrollable */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">활동 제목</label>
                  <input
                    type="text"
                    required
                    value={editActivityTitle}
                    onChange={(e) => setEditActivityTitle(e.target.value)}
                    placeholder="예: Python Turtle Art"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm sm:text-base text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">활동 상세 설명 및 수업 안내</label>
                  <textarea
                    rows={4}
                    value={editActivityDesc}
                    onChange={(e) => setEditActivityDesc(e.target.value)}
                    placeholder="학생들이 보게 될 전체 수업 안내, 학습 목표, 유의사항 등을 상세히 적어주세요. (줄바꿈 지원)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">예상 소요 시간</label>
                  <input
                    type="text"
                    value={editActivityEstimatedTime}
                    onChange={(e) => setEditActivityEstimatedTime(e.target.value)}
                    placeholder="예: 약 30~40분 소요, 45분 (1차시), 90분 (2차시) 등"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <p className="text-xs text-slate-300 mt-1 font-medium">학생 활동 화면 상단 안내 카드에 표시되는 소요 시간입니다.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className={`p-3 sm:p-3.5 rounded-xl border transition cursor-pointer flex items-start space-x-2.5 select-none ${
                    editActivityIsPublished
                      ? 'bg-emerald-950/30 border-emerald-600/60 ring-1 ring-emerald-500/20'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}>
                    <input
                      type="checkbox"
                      checked={editActivityIsPublished}
                      onChange={(e) => setEditActivityIsPublished(e.target.checked)}
                      className="mt-0.5 rounded border-slate-700 text-emerald-500 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white">학생에게 활동 공개</span>
                        <span className={`text-xs px-2 py-0.5 rounded font-black ${
                          editActivityIsPublished ? 'bg-emerald-900/80 text-emerald-300 border border-emerald-700' : 'bg-slate-800 text-slate-300'
                        }`}>
                          {editActivityIsPublished ? '공개 중' : '비공개 초안'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-300 mt-1 block leading-relaxed font-medium">
                        {editActivityIsPublished ? '학생 홈 화면 및 활동 목록에 즉시 노출됩니다.' : '학생 홈 화면에서 감춰지며 비공개(초안) 상태로 전환됩니다.'}
                      </span>
                    </div>
                  </label>

                  <label className={`p-3 sm:p-3.5 rounded-xl border transition cursor-pointer flex items-start space-x-2.5 select-none ${
                    editActivityBlockExternalPaste
                      ? 'bg-cyan-950/30 border-cyan-600/60 ring-1 ring-cyan-500/20'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}>
                    <input
                      type="checkbox"
                      checked={editActivityBlockExternalPaste}
                      onChange={(e) => setEditActivityBlockExternalPaste(e.target.checked)}
                      className="mt-0.5 rounded border-slate-700 text-cyan-500 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white">외부 복붙(OCR) 차단</span>
                        <span className="text-xs bg-cyan-950 text-cyan-300 border border-cyan-700 px-2 py-0.5 rounded font-black">
                          기본값: 활성
                        </span>
                      </div>
                      <span className="text-xs text-slate-300 mt-1 block leading-relaxed font-medium">
                        {editActivityBlockExternalPaste
                          ? '외부 복붙을 차단하고 직접 타이핑하도록 유도합니다. (에디터 내 복붙은 정상 허용)'
                          : '외부 코드 복사/붙여넣기를 허용합니다.'}
                      </span>
                    </div>
                  </label>
                </div>

                {groups.length > 0 && (
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">참여 대상 그룹 (다중 선택 가능)</label>
                    <div className="flex flex-wrap gap-2">
                      {groups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          onClick={() => toggleEditAssignedGroup(g.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition border ${
                            editActivityAssignedGroups.includes(g.id)
                              ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                              : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 sm:py-3.5 border-t border-slate-800 flex items-center justify-end space-x-2.5 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseEditActivityModal}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 sm:px-6 sm:py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                >
                  수정 저장하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lesson Add/Edit & Solution Grading Modal */}
      {showLessonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-6xl xl:max-w-7xl w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <FolderKanban className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">
                    {editingLessonId ? '문제 및 채점 기준 수정' : '새 실습 문제(Lesson) 및 채점 기준 추가'}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">학생에게 제공할 기본 코드와 정답 코드를 입력하고 실행 결과를 확인하여 저장합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseLessonModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveLesson} className="flex-1 flex flex-col overflow-hidden min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="col-span-1">
                  <label className="block text-sm font-bold text-slate-300 mb-2">단계 번호 (순서)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={lessonOrderIndex}
                    onChange={(e) => setLessonOrderIndex(parseInt(e.target.value, 10) || 1)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-sm font-bold text-slate-300 mb-2">문제 제목</label>
                  <input
                    type="text"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="예: 01 기본 이동과 정사각형 그리기"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>
              </div>

              {/* Problem Execution Mode Toggle (GUI vs CLI) */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-black text-slate-200">
                    문제 실행 모드 선택 <span className="text-xs text-indigo-400 font-normal">(과제 유형에 맞게 선택)</span>
                  </label>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-slate-900 text-slate-300 border border-slate-700">
                    현재 모드: {lessonExecutionMode === 'gui' ? '🖥️ GUI (터틀 그래픽)' : '💻 CLI (텍스트 콘솔)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setLessonExecutionMode('gui');
                      if (!lessonStarterCode.includes('turtle') && (!lessonStarterCode || lessonStarterCode.includes('# 텍스트 콘솔') || lessonStarterCode.includes('# 콘솔 입출력'))) {
                        setLessonStarterCode('import turtle\n\nt = turtle.Turtle()\nt.pensize(2)\nt.color("#38bdf8")\n\n# 파이썬 터틀 코드를 작성하세요\n');
                      }
                      if (!lessonSolutionCode.includes('turtle') && (!lessonSolutionCode || lessonSolutionCode.includes('# 정답 콘솔'))) {
                        setLessonSolutionCode('import turtle\n\nt = turtle.Turtle()\nt.pensize(2)\nt.color("#38bdf8")\n\n# 정답 터틀 코드를 작성하세요\n');
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left flex items-start space-x-3 transition ${
                      lessonExecutionMode === 'gui'
                        ? 'bg-cyan-950/60 border-cyan-500 shadow-md ring-1 ring-cyan-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-2xl mt-0.5">🖥️</span>
                    <div>
                      <div className="font-black text-sm text-cyan-300 flex items-center space-x-1.5">
                        <span>GUI 모드 (터틀 그래픽)</span>
                        {lessonExecutionMode === 'gui' && <Check className="w-4 h-4 text-cyan-400" />}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        터틀 캔버스 그림 그리기 과제입니다. 학생 화면에 <strong>[🎯 목표 그림 보기]</strong>가 제공됩니다.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLessonExecutionMode('text');
                      if (lessonStarterCode.includes('import turtle')) {
                        setLessonStarterCode('# 텍스트 콘솔 입출력 과제\n# print() 문 등을 활용하여 코드를 작성하세요\n');
                      }
                      if (lessonSolutionCode.includes('import turtle') || lessonSolutionCode.includes('turtle.')) {
                        setLessonSolutionCode('# 정답 콘솔 출력 코드\nprint("hello")\n');
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left flex items-start space-x-3 transition ${
                      lessonExecutionMode === 'text'
                        ? 'bg-emerald-950/60 border-emerald-500 shadow-md ring-1 ring-emerald-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-2xl mt-0.5">💻</span>
                    <div>
                      <div className="font-black text-sm text-emerald-300 flex items-center space-x-1.5">
                        <span>CLI 모드 (텍스트 / 콘솔 출력)</span>
                        {lessonExecutionMode === 'text' && <Check className="w-4 h-4 text-emerald-400" />}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        print(), input() 등 텍스트 콘솔 과제입니다. 학생 화면에 <strong>[🎯 목표 출력(글) 보기]</strong>가 제공됩니다.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-300 mb-2">문제 미션 및 설명</label>
                <textarea
                  rows={3}
                  value={lessonDesc}
                  onChange={(e) => setLessonDesc(e.target.value)}
                  placeholder="학생들에게 보여줄 문제 미션 내용을 작성하세요."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-4 text-sm sm:text-base text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed font-medium"
                />
              </div>

              {/* Hints Box */}
              <div className="bg-amber-950/20 border border-amber-900/60 rounded-xl p-4 space-y-2">
                <div className="flex items-center space-x-2">
                  <Lightbulb className="w-4 h-4 text-amber-400" />
                  <label className="block text-sm font-bold text-amber-300">힌트 (Hint) 설정 <span className="text-xs text-amber-400/80 font-normal">(선택)</span></label>
                  <span className="text-xs text-amber-400/80 font-normal">
                    (작성 시에만 학생 에디터에 '💡 힌트 보기' 버튼이 표시됩니다)
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={lessonHints}
                  onChange={(e) => setLessonHints(e.target.value)}
                  placeholder="예: turtle.circle(50) 함수를 이용해 원을 그려보세요. / 반복문 for i in range(4): 를 사용하세요."
                  className="w-full bg-slate-950 border border-amber-800/60 rounded-xl p-3 text-sm text-white placeholder-amber-700/50 focus:outline-none focus:ring-2 focus:ring-amber-500 leading-relaxed font-medium"
                />
              </div>

              {/* Input & Output Examples Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center space-x-1.5 mb-2">
                    <LogIn className="w-4 h-4 text-cyan-400" />
                    <label className="block text-sm font-bold text-cyan-300">입력 예시 (Input Example)</label>
                    <span className="text-xs text-slate-500">(선택)</span>
                  </div>
                  <textarea
                    rows={3}
                    value={lessonInputExample}
                    onChange={(e) => setLessonInputExample(e.target.value)}
                    placeholder="예: 4 (반복 횟수)&#10;100 (이동 거리)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-cyan-200 focus:outline-none focus:ring-2 focus:ring-cyan-500 leading-relaxed"
                  />
                </div>

                <div>
                  <div className="flex items-center space-x-1.5 mb-2">
                    <LogOut className="w-4 h-4 text-emerald-400" />
                    <label className="block text-sm font-bold text-emerald-300">
                      {lessonExecutionMode === 'text' ? '🎯 목표 출력 예시 (글 / Console Output)' : '출력 예시 (Output Example)'}
                    </label>
                    <span className="text-xs text-slate-500">(선택)</span>
                  </div>
                  <textarea
                    rows={3}
                    value={lessonOutputExample}
                    onChange={(e) => setLessonOutputExample(e.target.value)}
                    placeholder={
                      lessonExecutionMode === 'text'
                        ? "예: Hello Python!\n합계는 15입니다."
                        : "예: 한 변이 100인 파란색 사각형 출력"
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 leading-relaxed"
                  />
                </div>
              </div>

              {/* Code Inputs: Starter Code & Solution Code Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* 1. Starter Code */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-bold text-slate-300">학생 제공 기본 코드 (Starter) <span className="text-xs text-slate-500 font-normal">(선택)</span></label>
                    <span className="text-xs text-slate-500 font-mono"># 설명 주석 포함 가능</span>
                  </div>
                  <textarea
                    rows={8}
                    value={lessonStarterCode}
                    onChange={(e) => setLessonStarterCode(e.target.value)}
                    placeholder="# 학생이 에디터에서 처음 보게 될 기본 코드를 작성하세요 (미작성 시 빈 화면 제공)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3.5 font-mono text-xs sm:text-sm text-cyan-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                  />
                </div>

                {/* 2. Solution Code */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-bold text-emerald-300">정답 코드 (Solution) <span className="text-xs text-emerald-400 font-bold">(권장)</span></label>
                    <span className="text-xs text-emerald-400 font-mono"># 채점 및 모범답안</span>
                  </div>
                  <textarea
                    rows={8}
                    value={lessonSolutionCode}
                    onChange={(e) => setLessonSolutionCode(e.target.value)}
                    placeholder="# 정답 파이썬 코드를 작성하세요 (미작성 시 본 단계는 채점 없는 자율 실습 단계로 진행됩니다)"
                    className="w-full bg-slate-950 border border-emerald-800/80 rounded-xl p-3.5 font-mono text-xs sm:text-sm text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 leading-relaxed"
                  />
                  {!lessonSolutionCode.trim() ? (
                    <p className="text-[11px] text-amber-400/90 mt-1.5 font-medium flex items-center space-x-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      <span>입력이 없을 시 채점 시스템이 작동하지 않습니다. (자율 실습 모드로 전환)</span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-400 mt-1.5 font-semibold flex items-center space-x-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      <span>정답 코드가 등록되었습니다. (학생 제출 시 자동 채점 및 모범 답안으로 적용)</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Mode-Specific Solution Test Run & Preview Section */}
              {lessonExecutionMode === 'gui' ? (
                /* GUI Mode: Turtle Canvas Preview & Snapshot */
                <div className="p-4 bg-slate-950 rounded-2xl border border-cyan-900/60 space-y-3">
                  <div className="relative z-30 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center space-x-2">
                        <ImageIcon className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm font-bold text-white">🖥️ GUI 정답 실행 결과 및 목표 그림 미리보기 <span className="text-xs text-cyan-400 font-bold">(권장)</span></span>
                      </div>
                      <p className="text-xs text-cyan-300/80 mt-1">
                        💡 정답 코드를 실행하여 캡처를 완료해야 학생 실습 화면에 <strong>[🎯 목표 그림 보기]</strong> 버튼이 활성화됩니다.
                      </p>
                    </div>

                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <ZoomControl
                        zoom={solutionZoom}
                        onZoomIn={() => solutionTurtleRef.current?.zoomIn()}
                        onZoomOut={() => solutionTurtleRef.current?.zoomOut()}
                        onZoomReset={() => solutionTurtleRef.current?.zoomReset()}
                        onZoomFit={() => solutionTurtleRef.current?.zoomFit()}
                        onSetZoom={(z) => {
                          setSolutionZoom(z);
                          solutionTurtleRef.current?.setZoom(z);
                        }}
                      />

                      {/* Visual Divider */}
                      <div className="w-[1px] h-5 bg-slate-700/80 mx-1.5 hidden sm:block" />

                      <button
                        type="button"
                        onClick={handleTestRunSolution}
                        className="flex items-center space-x-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>정답 코드 실행 & 결과 캡처</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Enlarged Test Canvas */}
                    <div className="h-72 sm:h-80 bg-[#070a13] rounded-xl border border-slate-800 overflow-hidden relative">
                      <TurtleCanvas
                        ref={solutionTurtleRef}
                        onZoomChange={setSolutionZoom}
                        onDone={() => {
                          setIsTestingSolution(false);
                          if (solutionTurtleRef.current) {
                            solutionTurtleRef.current.capture();
                          }
                        }}
                        onStopped={() => {
                          setIsTestingSolution(false);
                        }}
                        onError={(err) => {
                          setIsTestingSolution(false);
                          setNoticeModal({
                            isOpen: true,
                            type: 'error',
                            title: '정답 코드 실행 오류',
                            message: err,
                          });
                        }}
                        onCaptured={(dataUrl) => {
                          setLessonSolutionImage(dataUrl);
                        }}
                      />
                    </div>

                    {/* Captured Target Art Snapshot */}
                    <div className="h-72 sm:h-80 bg-slate-900 rounded-xl border border-slate-800 p-2 flex flex-col items-center justify-center relative overflow-hidden">
                      {lessonSolutionImage ? (
                        <div className="w-full h-full flex flex-col items-center justify-center">
                          <img
                            src={lessonSolutionImage}
                            alt="정답 결과 미리보기"
                            className="max-h-64 sm:max-h-72 object-contain rounded-lg shadow-md"
                          />
                          <span className="text-[10px] text-emerald-400 font-bold mt-1">✓ 정답 이미지 저장 준비 완료</span>
                        </div>
                      ) : (
                        <div className="text-center text-slate-500 p-4">
                          <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-40" />
                          <p className="text-xs">상단의 [정답 코드 실행 & 결과 캡처] 버튼을 누르면 목표 그림이 자동 생성됩니다.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* CLI Mode: Text Output Setup & Test Run */
                <div className="p-4 bg-slate-950 rounded-2xl border border-emerald-900/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Terminal className="w-5 h-5 text-emerald-400" />
                        <span className="text-sm font-bold text-white">💻 CLI 정답 목표 글 (Console Text Output) 설정</span>
                      </div>
                      <p className="text-xs text-emerald-300/80 mt-1">
                        💡 학생이 실습할 때 <strong>[🎯 목표 출력(글) 보기]</strong> 버튼을 누르면 아래 등록된 예상 출력 글이 표시됩니다.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLessonOutputExample('');
                        handleTestRunSolution();
                      }}
                      className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>정답 실행 & 출력 글 자동 채우기</span>
                    </button>
                  </div>

                  {/* Offscreen canvas to run CLI code safely and capture stdout */}
                  <div className="absolute w-0 h-0 opacity-0 pointer-events-none -z-50 overflow-hidden">
                    <TurtleCanvas
                      ref={solutionTurtleRef}
                      onStdout={(txt) => {
                        setLessonOutputExample((prev) => (prev ? prev + txt : txt));
                      }}
                      onDone={() => setIsTestingSolution(false)}
                      onStopped={() => setIsTestingSolution(false)}
                      onError={(err) => {
                        setIsTestingSolution(false);
                        setNoticeModal({
                          isOpen: true,
                          type: 'error',
                          title: '정답 코드 실행 오류',
                          message: err,
                        });
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      학생에게 제공될 목표 텍스트 출력 내용 (직접 입력 또는 상단 자동 실행으로 생성)
                    </label>
                    <textarea
                      rows={4}
                      value={lessonOutputExample}
                      onChange={(e) => setLessonOutputExample(e.target.value)}
                      placeholder="예:&#10;안녕하세요! 파이썬 터틀 랩입니다.&#10;1부터 10까지의 합은 55입니다."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3.5 font-mono text-xs sm:text-sm text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 leading-relaxed"
                    />
                  </div>
                </div>
              )}

              {/* Solution View Mode & Progress Restriction Settings */}
              <div className="p-4 bg-slate-950 rounded-2xl border border-indigo-900/60 space-y-4">
                <div className="flex items-center space-x-2">
                  <ShieldAlert className="w-5 h-5 text-indigo-400" />
                  <span className="text-sm font-bold text-white">모범 답안 열람 및 진행 제어 설정</span>
                </div>

                {/* Solution View Mode */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    모범 답안 열람 허용 기준
                  </label>
                  <select
                    value={lessonSolutionViewMode}
                    onChange={(e) => setLessonSolutionViewMode(e.target.value as any)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="AFTER_PASS">통과(합격) 후 열람 허용 (기본값 - 통과 전에는 잠금)</option>
                    <option value="ALWAYS">언제나 즉시 열람 허용 (감점 없이 자유롭게 코드 열람 가능)</option>
                    <option value="PENALTY">열람 시 0점 감점 처리 (열람 전 안내 경고 팝업 표시)</option>
                    <option value="NEVER">모범 답안 열람 전면 금지 (정답 코드를 학생에게 절대 비공개)</option>
                  </select>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed font-medium">
                    {lessonSolutionViewMode === 'AFTER_PASS' && '💡 학생이 문제를 성공적으로 해결(100점/95점)한 뒤에만 [정답 코드 비교]가 열립니다.'}
                    {lessonSolutionViewMode === 'ALWAYS' && '💡 통과 여부와 상관없이 학생이 원할 때 언제든 정답 코드를 볼 수 있습니다.'}
                    {lessonSolutionViewMode === 'PENALTY' && '💡 미통과 학생이 정답 코드를 열람하면 0점 처리됩니다 (이미 통과한 학생은 감점 없음).'}
                    {lessonSolutionViewMode === 'NEVER' && '💡 학생 화면에서 모범 답안 보기 버튼이 완전히 숨겨집니다.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                  {/* Hide problem checkbox */}
                  <label className="flex items-start space-x-2.5 cursor-pointer bg-slate-900/80 p-3 rounded-xl border border-slate-800 hover:border-slate-700 transition">
                    <input
                      type="checkbox"
                      checked={lessonIsHidden}
                      onChange={(e) => setLessonIsHidden(e.target.checked)}
                      className="rounded border-slate-700 text-rose-600 focus:ring-0 w-4 h-4 mt-0.5 cursor-pointer"
                    />
                    <div className="text-xs sm:text-sm">
                      <span className="font-bold text-slate-100 block mb-0.5">🔒 학생에게 이 단계 숨기기 (비공개)</span>
                      <span className="text-slate-300 text-xs leading-relaxed font-medium">체크 시 학생 에디터 목록에 노출되지 않아 문제 유출/선행 풀이를 막습니다.</span>
                    </div>
                  </label>

                  {/* Require Prev Pass checkbox */}
                  <label className="flex items-start space-x-2.5 cursor-pointer bg-slate-900/80 p-3 rounded-xl border border-slate-800 hover:border-slate-700 transition">
                    <input
                      type="checkbox"
                      checked={lessonRequirePrevPass}
                      onChange={(e) => setLessonRequirePrevPass(e.target.checked)}
                      className="rounded border-slate-700 text-amber-600 focus:ring-0 w-4 h-4 mt-0.5 cursor-pointer"
                    />
                    <div className="text-xs sm:text-sm">
                      <span className="font-bold text-slate-100 block mb-0.5">⛓️ 이전 단계 통과 필수 (순차 진행 강제)</span>
                      <span className="text-slate-300 text-xs leading-relaxed font-medium">앞선 단계를 합격하지 않으면 학생이 이 단계로 건너뛸 수 없습니다.</span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Free Creative Mode Checkbox */}
              <label className="flex items-start space-x-3 cursor-pointer bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-indigo-700/60 transition">
                <input
                  type="checkbox"
                  checked={lessonAllowFreeCreative}
                  onChange={(e) => setLessonAllowFreeCreative(e.target.checked)}
                  className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 mt-0.5 cursor-pointer"
                />
                <div className="text-xs leading-relaxed">
                  <span className="text-sm font-bold text-slate-200 block">✨ 나만의 코드로 자유롭게 창작하기 허용</span>
                  <span className="text-slate-400">
                    체크 시 학생이 정형화된 정답 코드 대신 나만의 독창적인 코드를 작성해도 <strong>100점으로 채점 및 인정</strong>됩니다.
                  </span>
                </div>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-slate-700 transition">
                <input
                  type="checkbox"
                  checked={lessonOptional}
                  onChange={(e) => setLessonOptional(e.target.checked)}
                  className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4"
                />
                <span className="text-sm font-bold text-slate-200">선택 과제 (심화 또는 더 해보고 싶은 학생용)</span>
              </label>

              </div>

              {/* Modal Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 sm:py-3.5 border-t border-slate-800 flex items-center justify-end space-x-2.5 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseLessonModal}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 sm:px-7 sm:py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                >
                  {editingLessonId ? '문제 저장하기' : '문제 추가 저장하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Activity Modal (Enlarged 1.2x) */}
      {showDuplicateModal && duplicateTargetAct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header - Fixed */}
            <div className="flex items-center justify-between px-6 sm:px-7 py-4 sm:py-4.5 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-800 text-cyan-400 flex items-center justify-center shadow-inner">
                  <Copy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">활동 전체 완전 복제 (Deep Copy)</h3>
                  <p className="text-xs text-slate-400 mt-0.5">원본 활동의 모든 단계와 캔버스 목표 그림을 완벽히 복제합니다</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseDuplicateModal}
                className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleConfirmDuplicate} className="flex-1 flex flex-col overflow-hidden min-h-0">
              {/* Body - Scrollable */}
              <div className="flex-1 overflow-y-auto px-6 sm:px-7 py-5 space-y-4.5">
                <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-xs sm:text-sm space-y-1.5 shadow-inner">
                  <div className="flex items-center space-x-2 text-slate-300">
                    <span className="font-bold text-slate-400">원본 활동:</span>
                    <span className="font-bold text-white truncate">{duplicateTargetAct.title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 text-slate-300 text-xs">
                    <span>• 포함된 문제: <strong className="text-cyan-300 font-mono text-sm">{duplicateTargetAct.lessons.length}</strong>단계</span>
                    <span>• 목표 정답 그림 100% 무손실 복사</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    새 활동 제목 <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={duplicateTitle}
                    onChange={(e) => setDuplicateTitle(e.target.value)}
                    placeholder="예: [복사본] 파이썬 터틀 기초 완성반"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm sm:text-base text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 font-bold"
                  />
                </div>

                <label className="flex items-start space-x-3 cursor-pointer bg-slate-950 p-3.5 rounded-2xl border border-slate-800 hover:border-slate-700 transition select-none">
                  <input
                    type="checkbox"
                    checked={duplicateCopyGroups}
                    onChange={(e) => setDuplicateCopyGroups(e.target.checked)}
                    className="rounded border-slate-700 text-cyan-600 focus:ring-0 w-4.5 h-4.5 mt-0.5 cursor-pointer"
                  />
                  <div className="text-sm leading-relaxed">
                    <span className="text-slate-100 font-bold block mb-0.5">원본의 대상 그룹 설정도 함께 복사</span>
                    <span className="text-slate-300 text-xs sm:text-sm font-medium">체크 해제 시 새 활동은 '전체 학생 대상'으로 생성됩니다.</span>
                  </div>
                </label>
              </div>

              {/* Footer - Fixed */}
              <div className="px-6 sm:px-7 py-3.5 border-t border-slate-800 flex items-center justify-end space-x-3 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseDuplicateModal}
                  className="px-4.5 py-2.5 text-sm font-bold text-slate-300 hover:text-white rounded-xl transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isDuplicating || !duplicateTitle.trim()}
                  className="flex items-center space-x-2 px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-black rounded-xl shadow-md transition cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>{isDuplicating ? '복제 중...' : '완벽 복제하기'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Dialog Modals */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
      <ConfirmModal modal={confirmModal} onClose={() => setConfirmModal(null)} />
    </div>
  );
};

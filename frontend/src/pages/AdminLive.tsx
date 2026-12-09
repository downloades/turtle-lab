import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { 
  LiveStudentItem, 
  Group, 
  CodeRevision, 
  StudentWork, 
  Submission, 
  Activity,
  StudentAllWorksResponse,
  StudentLessonWorkDetail,
  SecurityStatus,
  LockedDeviceItem,
  LoginAttemptFeedItem
} from '../types';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { formatTimeKST, formatDateTimeKST, splitDateTimeKST, formatKoreanDuration } from '../utils/date';
import { NoticeModal, NoticeModalState } from '../components/AppDialogModal';
import { ExcelDownloadProgressModal } from '../components/ExcelDownloadProgressModal';
import { TurtleCanvas, TurtleCanvasRef } from '../components/TurtleCanvas';
import { ZoomControl } from '../components/ZoomControl';
import { 
  Radio, 
  Code, 
  History, 
  Send, 
  CheckCircle2, 
  AlertCircle,
  AlertTriangle,
  X, 
  Search,
  FileSpreadsheet,
  Megaphone,
  ChevronDown,
  FolderKanban,
  Download,
  Filter,
  Users,
  Check,
  Globe,
  FileCode,
  Copy,
  Sparkles,
  Layers,
  Award,
  Play,
  Square,
  RotateCcw,
  MonitorPlay,
  Terminal,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Laptop,
  Info,
  Lock,
  ShieldAlert,
  Clock
} from 'lucide-react';

const getSessionItem = <T,>(key: string, defaultValue: T): T => {
  try {
    const val = sessionStorage.getItem(key);
    if (val !== null && val !== undefined) {
      return JSON.parse(val);
    }
  } catch {}
  return defaultValue;
};


// Helper function to process static DB canvas image with custom resolution scale and transparent background
async function processStaticCanvasImage(
  base64Src: string,
  scale: number,
  transparent: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const baseWidth = img.naturalWidth || 640;
      const baseHeight = img.naturalHeight || 480;
      const targetWidth = baseWidth * scale;
      const targetHeight = baseHeight * scale;

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: base64Src, width: baseWidth, height: baseHeight });
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (!transparent) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      if (transparent) {
        try {
          const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
          const data = imgData.data;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            // Match turtle lab background #0f172a (r=15, g=23, b=42) or very dark
            if (
              (Math.abs(r - 15) <= 12 && Math.abs(g - 23) <= 12 && Math.abs(b - 42) <= 12) ||
              (r <= 18 && g <= 25 && b <= 45)
            ) {
              data[i + 3] = 0;
            }
          }
          ctx.putImageData(imgData, 0, 0);
        } catch (e) {
          console.warn('Failed to make transparent:', e);
        }
      }

      const outDataUrl = canvas.toDataURL('image/png');
      resolve({ dataUrl: outDataUrl, width: targetWidth, height: targetHeight });
    };
    img.onerror = () => {
      resolve({ dataUrl: base64Src, width: 640, height: 480 });
    };
    img.src = base64Src;
  });
}

export const AdminLive: React.FC = () => {
  const { admin } = useAuth();
  const isSuperAdmin = admin?.role === 'SUPERADMIN' || admin?.role === 'admin' || admin?.username === 'admin' || (admin && admin.role !== 'TEACHER');
  const [students, setStudents] = useState<LiveStudentItem[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | 'all'>(() => 
    getSessionItem<number | 'all'>('admin_live_selectedGroupId', 'all')
  );
  const [selectedActivityId, setSelectedActivityId] = useState<number | 'all'>(() => 
    getSessionItem<number | 'all'>('admin_live_selectedActivityId', 'all')
  );
  const [searchQuery, setSearchQuery] = useState<string>(() => 
    getSessionItem<string>('admin_live_searchQuery', '')
  );

  // In-App Notice Modal
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);

  // Inspection modal
  const [inspectedStudent, setInspectedStudent] = useState<LiveStudentItem | null>(null);
  const [inspectActivityId, setInspectActivityId] = useState<number | null>(null);
  const [studentAllWorks, setStudentAllWorks] = useState<StudentAllWorksResponse | null>(null);
  const [selectedWorkLessonId, setSelectedWorkLessonId] = useState<number | null>(null);
  const [studentRevisions, setStudentRevisions] = useState<CodeRevision[]>([]);
  const [selectedRevision, setSelectedRevision] = useState<CodeRevision | null>(null);
  const [studentSubmission, setStudentSubmission] = useState<Submission | null>(null);
  const [activeTab, setActiveTab] = useState<'result' | 'code' | 'revisions' | 'solution' | 'submission'>('result');
  const [modalLoading, setModalLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUuid, setCopiedUuid] = useState<string | null>(null);

  // Teacher Sandbox Runner state
  const teacherTurtleRef = useRef<TurtleCanvasRef>(null);
  const [isTeacherRunning, setIsTeacherRunning] = useState(false);
  const [teacherZoom, setTeacherZoom] = useState<number>(1.0);
  const [teacherStdout, setTeacherStdout] = useState('');
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const [hasTeacherExecutedCanvas, setHasTeacherExecutedCanvas] = useState<boolean>(false);
  const [teacherCapturedPreview, setTeacherCapturedPreview] = useState<string | null>(null);

  // Turtle Image Export Modal States (identical options to student)
  const [showImageExportModal, setShowImageExportModal] = useState<boolean>(false);
  const [imageExportScale, setImageExportScale] = useState<number>(2); // 1x, 2x, 3x, 4x
  const [imageExportMode, setImageExportMode] = useState<'current_view' | 'full_original'>('current_view');
  const [imageExportTransparent, setImageExportTransparent] = useState<boolean>(false);
  const [imageExportFileName, setImageExportFileName] = useState<string>('');
  const [imageExportedPreviewData, setImageExportedPreviewData] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    scaleFactor: number;
    transparentBg: boolean;
    mode: string;
  } | null>(null);
  const [isImageExportLoading, setIsImageExportLoading] = useState<boolean>(false);
  const [imageExportSource, setImageExportSource] = useState<'teacher' | 'student'>('teacher');

  // Excel / CSV Export Modal (Persistent temporary settings)
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportActivityId, setExportActivityId] = useState<number | null>(() => 
    getSessionItem<number | null>('admin_live_exportActivityId', null)
  );
  const [exportScope, setExportScope] = useState<'all' | 'group' | 'students'>(() => 
    getSessionItem<'all' | 'group' | 'students'>('admin_live_exportScope', 'all')
  );
  const [exportGroupId, setExportGroupId] = useState<number | null>(() => 
    getSessionItem<number | null>('admin_live_exportGroupId', null)
  );
  const [exportSelectedStudentIds, setExportSelectedStudentIds] = useState<number[]>(() => 
    getSessionItem<number[]>('admin_live_exportSelectedStudentIds', [])
  );
  const [exportStudentSearch, setExportStudentSearch] = useState<string>(() => 
    getSessionItem<string>('admin_live_exportStudentSearch', '')
  );
  const [isExporting, setIsExporting] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [showProgressModal, setShowProgressModal] = useState<boolean>(false);
  const exportAbortControllerRef = useRef<AbortController | null>(null);


  // Sync state changes to sessionStorage
  useEffect(() => {
    try { sessionStorage.setItem('admin_live_selectedGroupId', JSON.stringify(selectedGroupId)); } catch {}
  }, [selectedGroupId]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_selectedActivityId', JSON.stringify(selectedActivityId)); } catch {}
  }, [selectedActivityId]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_searchQuery', JSON.stringify(searchQuery)); } catch {}
  }, [searchQuery]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_exportActivityId', JSON.stringify(exportActivityId)); } catch {}
  }, [exportActivityId]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_exportScope', JSON.stringify(exportScope)); } catch {}
  }, [exportScope]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_exportGroupId', JSON.stringify(exportGroupId)); } catch {}
  }, [exportGroupId]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_exportSelectedStudentIds', JSON.stringify(exportSelectedStudentIds)); } catch {}
  }, [exportSelectedStudentIds]);

  useEffect(() => {
    try { sessionStorage.setItem('admin_live_exportStudentSearch', JSON.stringify(exportStudentSearch)); } catch {}
  }, [exportStudentSearch]);

  const studentsRef = useRef<LiveStudentItem[]>([]);
  const inspectedStudentRef = useRef<LiveStudentItem | null>(null);
  const selectedWorkLessonIdRef = useRef<number | null>(null);
  const inspectActivityIdRef = useRef<number | null>(null);

  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);

  useEffect(() => {
    inspectedStudentRef.current = inspectedStudent;
  }, [inspectedStudent]);

  useEffect(() => {
    selectedWorkLessonIdRef.current = selectedWorkLessonId;
  }, [selectedWorkLessonId]);

  useEffect(() => {
    inspectActivityIdRef.current = inspectActivityId;
  }, [inspectActivityId]);

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Date.now() / 1000), 1000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchLiveData();
        if (inspectedStudentRef.current) {
          refreshInspectedStudent(inspectedStudentRef.current.student_id);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, []);

  const formatBlurDuration = (sec: number) => {
    return formatKoreanDuration(sec);
  };

  const fetchTimeoutRef = useRef<any>(null);
  const debouncedFetchLiveData = () => {
    if (fetchTimeoutRef.current) clearTimeout(fetchTimeoutRef.current);
    fetchTimeoutRef.current = setTimeout(() => {
      fetchLiveData();
    }, 400);
  };

  const fetchLiveData = async () => {
    try {
      const gId = selectedGroupId === 'all' ? undefined : selectedGroupId;
      const actId = selectedActivityId === 'all' ? undefined : selectedActivityId;
      const [liveList, grpList, actList] = await Promise.all([
        api.getLiveStudents(gId, actId),
        api.getGroups(),
        api.getAllActivities(),
      ]);
      setStudents((prev) => {
        const prevMap = new Map(prev.map((p) => [p.student_id, p]));
        return liveList.map((fresh) => {
          const prevStudent = prevMap.get(fresh.student_id);
          const merged = { ...fresh };
          // Preserve blur_since if still blurred, but always respect authoritative fresh tab_status from server
          if (fresh.tab_status === 'blurred') {
            merged.blur_since = fresh.blur_since || prevStudent?.blur_since || (Date.now() / 1000);
          } else {
            merged.blur_since = null;
          }
          return merged;
        });
      });
      setGroups(grpList);
      setActivities(actList);
      if (actList.length > 0 && exportActivityId === null) {
        setExportActivityId(actList[0].id);
      }
    } catch (err) {
      console.error('Failed to fetch live data:', err);
    }
  };

  const refreshTimeoutRef = useRef<any>(null);
  const debouncedRefreshInspectedStudent = (studentId: number) => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    refreshTimeoutRef.current = setTimeout(() => {
      refreshInspectedStudent(studentId);
    }, 500);
  };

  const refreshInspectedStudent = async (studentId: number) => {
    const currentInspected = inspectedStudentRef.current;
    if (!currentInspected || currentInspected.student_id !== studentId) return;
    const targetActId = inspectActivityIdRef.current || currentInspected.activity_id || 1;
    const currentLessonId = selectedWorkLessonIdRef.current;

    try {
      const [allWorks, sub] = await Promise.all([
        api.getStudentAllWorksForAdmin(studentId, targetActId),
        api.getAllSubmissionsForAdmin(targetActId).then((subs) => subs.find((x) => x.student_id === studentId) || null),
      ]);
      setStudentAllWorks(allWorks);
      setStudentSubmission(sub);
      if (currentLessonId) {
        loadLessonRevisions(studentId, targetActId, currentLessonId);
      }
    } catch (err) {
      console.error('Failed to silently refresh inspected student:', err);
    }
  };

  useEffect(() => {
    fetchLiveData();

    const unsub = wsService.on('*', (event) => {
      if (event.type === 'student_activity_switch') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true, // Activity switch proves student is actively connected!
                    activity_title: event.activity_title || item.activity_title,
                    activity_id: event.activity_id || item.activity_id,
                    current_lesson_id: event.lesson_id !== undefined ? event.lesson_id : item.current_lesson_id,
                    current_lesson_title: event.lesson_display || event.lesson_title || item.current_lesson_title,
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_tab_changed') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true,
                    tab_status: event.tab_status,
                    blur_since: event.blur_since,
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_tab_blurred') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true,
                    tab_status: 'blurred',
                    blur_since: event.timestamp || (Date.now() / 1000),
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_tab_focused') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true,
                    tab_status: 'focused',
                    blur_since: null,
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_grace_period') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true,
                    is_reconnecting: true,
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_connected') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true,
                    is_reconnecting: false,
                    client_ip: event.client_ip || item.client_ip,
                    activity_id: event.activity_id || item.activity_id,
                    current_lesson_id: event.lesson_id || item.current_lesson_id,
                    tab_status: event.tab_status || item.tab_status || 'focused',
                    blur_since: event.blur_since !== undefined ? event.blur_since : (item.tab_status === 'blurred' ? item.blur_since : null),
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_disconnected') {
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: false,
                    is_reconnecting: false,
                    blur_since: null,
                  }
                : item
            )
          );
        }
      }

      if (event.type === 'student_lesson_changed' || event.type === 'student_step_enter') {
        // Immediate local state update for zero-latency step column change
        if (event.student_id) {
          setStudents((prev) =>
            prev.map((item) =>
              item.student_id === event.student_id
                ? {
                    ...item,
                    online: true, // Step view proves student is actively connected!
                    current_lesson_id: event.lesson_id ?? null,
                    current_lesson_title: event.lesson_display || event.lesson_title || (event.lesson_id ? item.current_lesson_title : '-'),
                    activity_id: event.activity_id || item.activity_id,
                    activity_title: event.activity_title || item.activity_title,
                  }
                : item
            )
          );
        }
      }

      if (['student_run', 'student_save', 'student_graded', 'student_viewed_solution'].includes(event.type)) {
        if (event.student_id) {
          const newTime = event.last_run || new Date().toISOString();
          setStudents((prev) =>
            prev.map((item) => {
              if (item.student_id !== event.student_id) return item;

              // ONLY update/increment run_count on actual execution (student_run)!
              // On student_save, student_graded, student_viewed_solution: keep total run_count strictly consistent!
              let newRunCount = item.run_count;
              if (event.type === 'student_run') {
                if (event.total_run_count !== undefined) {
                  newRunCount = event.total_run_count;
                } else if (event.run_count !== undefined && event.run_count >= item.run_count) {
                  newRunCount = event.run_count;
                } else {
                  newRunCount = (item.run_count || 0) + 1;
                }
              } else if (event.total_run_count !== undefined && event.total_run_count >= item.run_count) {
                newRunCount = event.total_run_count;
              }

              return {
                ...item,
                online: true,
                last_run: newTime,
                run_count: newRunCount,
                activity_id: event.activity_id || item.activity_id,
                activity_title: event.activity_title || item.activity_title,
                current_lesson_id: event.lesson_id || item.current_lesson_id,
                current_lesson_title: event.lesson_display || item.current_lesson_title,
                passed_count: event.passed ? (item.passed_count || 0) + 1 : item.passed_count,
              };
            })
          );
        }
      }

      // Debounced live data sync to prevent rapid race condition flickers
      debouncedFetchLiveData();

      // Real-time inspection modal instant state update
      if (event.student_id && inspectedStudentRef.current?.student_id === event.student_id) {
        if (event.type === 'paste_blocked_alert' && event.lesson_id) {
          setStudentAllWorks((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              lessons: prev.lessons.map((les) =>
                les.lesson_id === event.lesson_id
                  ? { ...les, paste_blocked_count: (les.paste_blocked_count || 0) + 1 }
                  : les
              ),
            };
          });
        } else if (['student_save', 'student_run'].includes(event.type) && event.lesson_id) {
          // Instant 0ms in-memory update for code, canvas, stdout, and error!
          setStudentAllWorks((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              lessons: prev.lessons.map((les) => {
                if (les.lesson_id === event.lesson_id) {
                  const newCode = event.code !== undefined ? event.code : les.current_code;
                  return {
                    ...les,
                    current_code: newCode,
                    has_code: newCode ? newCode.trim().length > 0 : les.has_code,
                    canvas_image: event.canvas_image !== undefined ? event.canvas_image : les.canvas_image,
                    stdout: event.stdout !== undefined ? event.stdout : les.stdout,
                    last_error: event.last_error !== undefined ? event.last_error : les.last_error,
                    run_count: event.lesson_run_count !== undefined 
                      ? event.lesson_run_count 
                      : event.type === 'student_run' 
                        ? (les.run_count + 1) 
                        : les.run_count,
                    updated_at: event.last_run || event.formatted_time || les.updated_at,
                  };
                }
                return les;
              }),
            };
          });
        }
        debouncedRefreshInspectedStudent(event.student_id);
      }
    });

    return () => unsub();
  }, [selectedGroupId, selectedActivityId]);

  const loadLessonRevisions = async (studentId: number, actId: number, lessonId: number) => {
    try {
      const revs = await api.getStudentRevisionsForAdmin(studentId, actId, lessonId);
      setStudentRevisions(revs);
      setSelectedRevision(revs[0] || null);
    } catch (err) {
      console.error('Failed to load student revisions:', err);
    }
  };

  const handleInspectStudent = async (s: LiveStudentItem) => {
    setInspectedStudent(s);
    setActiveTab('result');
    if (teacherTurtleRef.current) {
      teacherTurtleRef.current.stop();
      teacherTurtleRef.current.reset();
    }
    setIsTeacherRunning(false);
    setTeacherStdout('');
    setTeacherError(null);
    setHasTeacherExecutedCanvas(false);
    setTeacherCapturedPreview(null);

    const targetActId = s.activity_id || (selectedActivityId !== 'all' ? selectedActivityId : (activities[0]?.id || 1));
    setInspectActivityId(targetActId);
    setModalLoading(true);

    try {
      const [allWorks, sub] = await Promise.all([
        api.getStudentAllWorksForAdmin(s.student_id, targetActId),
        api.getAllSubmissionsForAdmin(targetActId).then((subs) => subs.find((x) => x.student_id === s.student_id) || null),
      ]);
      setStudentAllWorks(allWorks);
      setStudentSubmission(sub);

      const targetLessonId = s.current_lesson_id || allWorks.lessons[0]?.lesson_id || 1;
      setSelectedWorkLessonId(targetLessonId);
      await loadLessonRevisions(s.student_id, targetActId, targetLessonId);
    } catch (err) {
      console.error('Failed to load student inspection data:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const handleInspectActivityChange = async (newActId: number) => {
    if (!inspectedStudent) return;
    setInspectActivityId(newActId);
    if (teacherTurtleRef.current) {
      teacherTurtleRef.current.stop();
      teacherTurtleRef.current.reset();
    }
    setIsTeacherRunning(false);
    setTeacherStdout('');
    setTeacherError(null);
    setModalLoading(true);
    try {
      const [allWorks, sub] = await Promise.all([
        api.getStudentAllWorksForAdmin(inspectedStudent.student_id, newActId),
        api.getAllSubmissionsForAdmin(newActId).then((subs) => subs.find((x) => x.student_id === inspectedStudent.student_id) || null),
      ]);
      setStudentAllWorks(allWorks);
      setStudentSubmission(sub);

      const targetLessonId = allWorks.lessons[0]?.lesson_id || 1;
      setSelectedWorkLessonId(targetLessonId);
      await loadLessonRevisions(inspectedStudent.student_id, newActId, targetLessonId);
    } catch (err) {
      console.error('Failed to switch inspect activity:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const handleSelectLessonWork = async (lessonId: number) => {
    if (!inspectedStudent || !inspectActivityId) return;
    setSelectedWorkLessonId(lessonId);
    if (teacherTurtleRef.current) {
      teacherTurtleRef.current.stop();
      teacherTurtleRef.current.reset();
    }
    setIsTeacherRunning(false);
    setTeacherStdout('');
    setTeacherError(null);
    setHasTeacherExecutedCanvas(false);
    setTeacherCapturedPreview(null);
    await loadLessonRevisions(inspectedStudent.student_id, inspectActivityId, lessonId);
  };

  // Re-render export preview when options change (with debounce & fallback timeout)
  useEffect(() => {
    if (!showImageExportModal) return;

    if (imageExportSource === 'teacher') {
      if (!teacherTurtleRef.current) return;
      setIsImageExportLoading(true);

      const debounceTimer = setTimeout(() => {
        if (teacherTurtleRef.current) {
          teacherTurtleRef.current.exportImage({
            scaleFactor: imageExportScale,
            transparentBg: imageExportTransparent,
            mode: imageExportMode,
          });
        }
      }, 80);

      const fallbackTimer = setTimeout(() => {
        setIsImageExportLoading(false);
      }, 3500);

      return () => {
        clearTimeout(debounceTimer);
        clearTimeout(fallbackTimer);
      };
    } else {
      // Process student static DB image with scale and transparency!
      const curWork = studentAllWorks?.lessons.find((l) => l.lesson_id === selectedWorkLessonId) || studentAllWorks?.lessons[0];
      if (!curWork?.canvas_image) return;

      setIsImageExportLoading(true);
      processStaticCanvasImage(curWork.canvas_image, imageExportScale, imageExportTransparent).then((res) => {
        setImageExportedPreviewData({
          dataUrl: res.dataUrl,
          width: res.width,
          height: res.height,
          scaleFactor: imageExportScale,
          transparentBg: imageExportTransparent,
          mode: 'full_original',
        });
        setIsImageExportLoading(false);
      });
    }
  }, [showImageExportModal, imageExportSource, imageExportScale, imageExportMode, imageExportTransparent, selectedWorkLessonId]);

  const handleOpenTeacherExportModal = () => {
    if (!inspectedStudent) return;
    if (isTeacherRunning) return;
    if (!hasTeacherExecutedCanvas && !teacherCapturedPreview) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '그림 저장 안내',
        message: '💡 먼저 [▶ 직접 실행] 버튼을 눌러 거북이 그림을 그린 후에 이미지를 저장할 수 있습니다.',
      });
      return;
    }

    const curWork = studentAllWorks?.lessons.find((l) => l.lesson_id === selectedWorkLessonId) || studentAllWorks?.lessons[0];
    const lessonPart = curWork?.order_index ? `${curWork.order_index}단계` : '실습';
    setImageExportSource('teacher');
    setImageExportFileName(`${inspectedStudent.student_number}_${inspectedStudent.name}_${lessonPart}_선생님실행`);

    if (teacherCapturedPreview && (!imageExportedPreviewData || !imageExportedPreviewData.dataUrl)) {
      setImageExportedPreviewData({
        dataUrl: teacherCapturedPreview,
        width: 640,
        height: 480,
        scaleFactor: 1,
        transparentBg: false,
        mode: 'current_view',
      });
    }

    setIsImageExportLoading(true);
    setShowImageExportModal(true);
  };

  const handleOpenStudentExportModal = () => {
    const curWork = studentAllWorks?.lessons.find((l) => l.lesson_id === selectedWorkLessonId) || studentAllWorks?.lessons[0];
    if (!inspectedStudent || !curWork || !curWork.canvas_image) {
      setNoticeModal({
        isOpen: true,
        type: 'info',
        title: '그림 저장 안내',
        message: '💡 학생의 저장된 실행 캔버스 스냅샷이 없습니다.',
      });
      return;
    }

    const lessonPart = curWork.order_index ? `${curWork.order_index}단계` : '실습';
    setImageExportSource('student');
    setImageExportFileName(`${inspectedStudent.student_number}_${inspectedStudent.name}_${lessonPart}_학생작품`);

    setIsImageExportLoading(true);
    processStaticCanvasImage(curWork.canvas_image, imageExportScale, imageExportTransparent).then((res) => {
      setImageExportedPreviewData({
        dataUrl: res.dataUrl,
        width: res.width,
        height: res.height,
        scaleFactor: imageExportScale,
        transparentBg: imageExportTransparent,
        mode: 'full_original',
      });
      setIsImageExportLoading(false);
    });

    setShowImageExportModal(true);
  };

  const handleDownloadImageExport = () => {
    if (!imageExportedPreviewData || !imageExportedPreviewData.dataUrl) return;

    let cleanName = imageExportFileName.trim() || `turtle_art_${Date.now()}`;
    if (!cleanName.toLowerCase().endsWith('.png')) {
      cleanName += '.png';
    }

    const a = document.createElement('a');
    a.href = imageExportedPreviewData.dataUrl;
    a.download = cleanName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setNoticeModal({
      isOpen: true,
      type: 'success',
      title: '이미지 저장 완료',
      message: `🎉 '${cleanName}' 파일이 정상적으로 다운로드되었습니다!
(${imageExportedPreviewData.width} × ${imageExportedPreviewData.height} px 고화질 PNG)`,
    });
    setShowImageExportModal(false);
  };

  const handleOpenExportModal = () => {
    const targetActId = selectedActivityId !== 'all' ? selectedActivityId : (activities[0]?.id || null);
    setExportActivityId(targetActId);
    setExportScope('all');
    setExportGroupId(selectedGroupId !== 'all' ? selectedGroupId : (groups[0]?.id || null));
    setExportSelectedStudentIds([]);
    setExportStudentSearch('');
    setShowExportModal(true);
  };

  const handleCancelExport = () => {
    if (exportAbortControllerRef.current) {
      exportAbortControllerRef.current.abort();
      exportAbortControllerRef.current = null;
    }
    setShowProgressModal(false);
    setIsExporting(false);
    setDownloadProgress(0);
  };

  const handleExecuteExport = async () => {
    if (!exportActivityId) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '활동 선택 필요',
        message: '다운로드할 활동을 선택해주세요.',
      });
      return;
    }

    if (exportScope === 'group' && !exportGroupId) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '그룹 선택 필요',
        message: '대상 그룹을 선택해주세요.',
      });
      return;
    }

    if (exportScope === 'students' && exportSelectedStudentIds.length === 0) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '학생 선택 필요',
        message: '다운로드할 학생을 최소 1명 이상 선택해주세요.',
      });
      return;
    }

    setIsExporting(true);
    setDownloadProgress(0);
    setShowExportModal(false);
    setShowProgressModal(true);

    const controller = new AbortController();
    exportAbortControllerRef.current = controller;

    try {
      if (exportScope === 'all') {
        await api.downloadActivityReport(
          exportActivityId,
          undefined,
          undefined,
          (pct) => setDownloadProgress(pct),
          controller.signal
        );
      } else if (exportScope === 'group') {
        await api.downloadActivityReport(
          exportActivityId,
          exportGroupId!,
          undefined,
          (pct) => setDownloadProgress(pct),
          controller.signal
        );
      } else if (exportScope === 'students') {
        await api.downloadActivityReport(
          exportActivityId,
          undefined,
          exportSelectedStudentIds,
          (pct) => setDownloadProgress(pct),
          controller.signal
        );
      }

      setShowProgressModal(false);
      setDownloadProgress(100);
      setNoticeModal({
        isOpen: true,
        type: 'success',
        title: '다운로드 완료',
        message: '🎉 실습 보고서 엑셀 파일이 성공적으로 다운로드되었습니다.',
      });
    } catch (err: any) {
      setShowProgressModal(false);
      if (err.message && err.message.includes('취소')) {
        return;
      }
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '다운로드 실패',
        message: err.message || '실습 보고서 다운로드 중 오류가 발생했습니다.',
      });
    } finally {
      setIsExporting(false);
      exportAbortControllerRef.current = null;
    }
  };

  const filteredStudents = students.filter((s) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        s.student_number.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeOnlineStudents = students.filter((s) => s.online && !s.is_reconnecting);
  const reconnectingStudents = students.filter((s) => s.online && s.is_reconnecting);
  const onlineCount = activeOnlineStudents.length;
  const reconnectingCount = reconnectingStudents.length;
  const blurredCount = activeOnlineStudents.filter((s) => s.tab_status === 'blurred').length;

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col select-none">
      <Navbar />

      <main className="flex-1 max-w-[1750px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col">
        {/* Header & Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center space-x-2 text-xs font-black text-emerald-400">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>실시간 모니터링 (LIVE)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-1 tracking-tight">실시간 학생 현황</h1>
            <div className="flex flex-wrap items-center gap-2.5 text-sm text-slate-400 mt-0.5">
              <span>
                접속 중인 학생 <span className="text-emerald-400 font-bold">{onlineCount}</span>명 / 전체 <span className="font-bold text-white">{students.length}</span>명
              </span>
              {reconnectingCount > 0 && (
                <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/90 text-amber-300 border border-amber-600 text-xs font-black animate-pulse shadow-md">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  <span>탭 닫힘 대기: {reconnectingCount}명</span>
                </span>
              )}
              {blurredCount > 0 && (
                <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-rose-950/90 text-rose-300 border border-rose-600 text-xs font-black animate-pulse shadow-md">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                  <span>딴짓/이탈 감지: {blurredCount}명</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="5자리 학번/이름 검색..."
                className="bg-slate-900 border border-slate-700 rounded-lg pl-9 pr-8 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                  title="검색어 초기화"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Activity Filter Dropdown */}
            <div className="relative shrink-0">
              <select
                value={selectedActivityId}
                onChange={(e) => setSelectedActivityId(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))}
                className="bg-slate-900 border border-slate-700 rounded-lg pl-3.5 pr-8 py-2 text-xs sm:text-sm text-indigo-300 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm appearance-none cursor-pointer w-auto min-w-[210px] max-w-full"
              >
                <option value="all">📂 전체 활동 (기본/진행 중)</option>
                {activities.map((act) => (
                  <option key={act.id} value={act.id} title={act.title}>
                    📂 {act.title} {act.status === 'RUNNING' ? '(진행 중)' : act.status === 'ENDED' ? '(중지/종료)' : '(대기)'}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-indigo-400 absolute right-2.5 top-3 pointer-events-none" />
            </div>

            {/* Group Filter Dropdown */}
            <div className="relative shrink-0">
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))}
                className="bg-slate-900 border border-slate-700 rounded-lg pl-3.5 pr-8 py-2 text-xs sm:text-sm text-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm appearance-none cursor-pointer w-auto min-w-[130px] max-w-full"
              >
                <option value="all">👥 전체 그룹</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id} title={g.name}>
                    👥 {g.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-3 pointer-events-none" />
            </div>

            {/* Enhanced Excel/CSV Export Button */}
            <button
              onClick={handleOpenExportModal}
              className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white border border-emerald-600 rounded-lg text-xs sm:text-sm font-black shadow-md transition"
              title="활동별 / 그룹별 / 특정 학생별 상세 엑셀 보고서 다운로드"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>보고서 엑셀 다운로드</span>
            </button>
          </div>
        </div>

        {/* Live Table */}
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-200">
              <thead className="bg-slate-950 text-slate-400 uppercase text-xs font-bold border-b border-slate-800 tracking-wider">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap leading-snug">
                    실시간 접속 &amp; 마지막 접속
                    <br />
                    <span className="text-slate-400 font-medium text-[11px]">&amp; IP</span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">활동 (마지막 활동)</th>
                  <th className="py-3.5 px-4">학번</th>
                  <th className="py-3.5 px-4">이름</th>
                  <th className="py-3.5 px-4">그룹</th>
                  <th className="py-3.5 px-4">현재 열람 단계</th>
                  <th className="py-3.5 px-4 text-center">실행 횟수</th>
                  <th className="py-3.5 px-4">최종 실행/저장</th>
                  <th className="py-3.5 px-4 text-center">과제 채점 현황</th>
                  <th className="py-3.5 px-4 text-right">상세 조회</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-500 text-sm">
                      해당하는 학생이 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr
                      key={s.student_id}
                      className="hover:bg-slate-800/40 transition"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {s.online ? (
                          <div className="flex flex-col items-start gap-1">
                            {s.is_reconnecting ? (
                              <span 
                                className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-amber-950 text-amber-300 text-xs font-black border border-amber-500 shadow-md animate-pulse ring-1 ring-amber-500/60"
                                title="학생이 브라우저 창/탭을 닫았거나 새로고침 중입니다. 3초 내 재접속하지 않으면 자동으로 오프라인 전환됩니다."
                              >
                                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                                <span>🚪 탭 닫힘 대기 (3초)</span>
                              </span>
                            ) : s.tab_status === 'blurred' ? (
                              <span 
                                className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-rose-950 text-rose-300 text-xs font-black border border-rose-500 shadow-md animate-pulse ring-1 ring-rose-500/60"
                                title="학생이 다른 화면(인스타그램, 유튜브, 게임, 다른 프로그램 등)으로 탭을 이탈한 상태입니다."
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                <span>
                                  🚨 탭 이탈 {s.blur_since ? `(${formatBlurDuration(nowSec - s.blur_since)})` : ''}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-400 text-xs font-black border border-emerald-800 shadow-sm">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                <span>접속 중</span>
                              </span>
                            )}
                            {s.client_ip && (
                              <span className={`text-[11px] font-mono pl-1 tracking-tight flex items-center space-x-1 ${s.is_reconnecting ? 'text-amber-400/80' : (s.tab_status === 'blurred' ? 'text-rose-400/80' : 'text-emerald-300/80')}`}>
                                <Globe className={`w-3 h-3 ${s.is_reconnecting ? 'text-amber-400' : (s.tab_status === 'blurred' ? 'text-rose-400' : 'text-emerald-400')}`} />
                                <span>{s.client_ip}</span>
                              </span>
                            )}
                            {s.device_id && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(s.device_id!);
                                  setCopiedUuid(s.device_id!);
                                  setTimeout(() => setCopiedUuid(null), 2000);
                                }}
                                className="text-[10px] font-mono text-slate-400 hover:text-cyan-300 pl-1 tracking-tight flex items-center space-x-1 cursor-pointer transition text-left"
                                title={`기기 고유 UUID: ${s.device_id} (클릭하여 복사)`}
                              >
                                <Laptop className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                                <span className="truncate max-w-[140px]">
                                  {copiedUuid === s.device_id ? '✓ UUID 복사됨' : `UUID: ${s.device_id}`}
                                </span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-slate-950 text-slate-400 text-xs font-medium border border-slate-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                              <span>오프라인</span>
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 pl-1">
                              {s.last_seen ? formatTimeKST(s.last_seen) : '-'}
                            </span>
                            {s.client_ip && (
                              <span className="text-[11px] font-mono text-slate-400 pl-1 tracking-tight flex items-center space-x-1">
                                <Globe className="w-3 h-3 text-slate-500" />
                                <span>{s.client_ip}</span>
                              </span>
                            )}
                            {s.device_id && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(s.device_id!);
                                  setCopiedUuid(s.device_id!);
                                  setTimeout(() => setCopiedUuid(null), 2000);
                                }}
                                className="text-[10px] font-mono text-slate-500 hover:text-cyan-300 pl-1 tracking-tight flex items-center space-x-1 cursor-pointer transition text-left"
                                title={`기기 고유 UUID: ${s.device_id} (클릭하여 복사)`}
                              >
                                <Laptop className="w-2.5 h-2.5 text-slate-600 shrink-0" />
                                <span className="truncate max-w-[140px]">
                                  {copiedUuid === s.device_id ? '✓ UUID 복사됨' : `UUID: ${s.device_id}`}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {s.activity_title && s.activity_title !== '-' ? (
                          <span className="px-2.5 py-1 rounded bg-indigo-950/80 text-indigo-300 text-xs border border-indigo-800 font-bold">
                            {s.activity_title}
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono text-xs">-</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold text-white whitespace-nowrap">
                        {s.student_number}
                      </td>

                      <td className="py-3.5 px-4 font-extrabold text-slate-100 whitespace-nowrap">
                        {s.name}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded bg-slate-950 text-slate-300 text-xs border border-slate-800 font-semibold">
                          {s.group_name || '미배정'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {s.current_lesson_title && s.current_lesson_title !== '-' && s.current_lesson_title !== '시작 전' ? (
                          <span className="font-bold text-cyan-300 bg-cyan-950/70 border border-cyan-800/80 px-2.5 py-1 rounded-lg text-xs">
                            {s.current_lesson_title}
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono text-xs">-</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-black text-indigo-400">
                          {s.run_count}회
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {(() => {
                          const parts = splitDateTimeKST(s.last_run);
                          if (!parts) return <span className="text-slate-500 font-mono text-xs">-</span>;
                          return (
                            <div className="flex flex-col items-start leading-tight gap-0.5">
                              <span className="text-slate-400 font-mono text-[11px] tracking-tight">{parts.date}</span>
                              <span className="text-cyan-300 font-mono text-xs font-bold tracking-tight">{parts.time}</span>
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center justify-center">
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-black border shadow-sm ${
                              (s.passed_count || 0) >= (s.total_lessons_count || 10) && (s.total_lessons_count || 10) > 0
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                : (s.passed_count || 0) > 0
                                ? 'bg-cyan-950 text-cyan-300 border-cyan-800'
                                : 'bg-slate-950 text-slate-400 border-slate-800'
                            }`}
                          >
                            통과: {s.passed_count || 0} / {s.total_lessons_count || 10}단계
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInspectStudent(s);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-indigo-950 hover:bg-indigo-900 text-indigo-200 hover:text-white text-xs font-black transition border border-indigo-700/70 shadow-sm"
                        >
                          🔍 문제별 코드 조회
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Comprehensive Multi-Problem Inspection Modal */}
      {inspectedStudent && (() => {
        const liveInspectedStudent = students.find((x) => x.student_id === inspectedStudent.student_id) || inspectedStudent;
        const currentInspectAct = activities.find((a) => a.id === inspectActivityId) || activities[0];
        const selectedLessonWork = studentAllWorks?.lessons.find((l) => l.lesson_id === selectedWorkLessonId) || studentAllWorks?.lessons[0];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 md:p-6 overflow-hidden animate-in fade-in duration-150">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-[97vw] xl:max-w-[1560px] 2xl:max-w-[1720px] w-full shadow-2xl flex flex-col h-[92vh] min-h-[92vh] max-h-[92vh] overflow-hidden">
              {/* Modal Top Header */}
              <div className="flex items-center justify-between p-4 sm:p-5 pb-3 border-b border-slate-800 shrink-0">
                <div className="flex items-center space-x-3">
                  <span
                    className={`w-3.5 h-3.5 rounded-full ${
                      liveInspectedStudent.online ? 'bg-emerald-400 shadow-sm animate-pulse' : 'bg-slate-600'
                    }`}
                  />
                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-white flex items-center space-x-2">
                      <span>{liveInspectedStudent.name}</span>
                      <span className="text-slate-400 font-mono text-base font-normal">({liveInspectedStudent.student_number})</span>
                      <span className="text-xs px-2.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800 font-bold">{liveInspectedStudent.group_name || '미배정'}</span>
                      {liveInspectedStudent.client_ip && (
                        <span className="text-xs px-2.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono font-bold flex items-center space-x-1">
                          <Globe className="w-3 h-3" />
                          <span>IP: {liveInspectedStudent.client_ip}</span>
                        </span>
                      )}
                      {liveInspectedStudent.device_id && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(liveInspectedStudent.device_id!);
                            setCopiedUuid(liveInspectedStudent.device_id!);
                            setTimeout(() => setCopiedUuid(null), 2000);
                          }}
                          className="text-xs px-2.5 py-0.5 rounded bg-slate-900 text-slate-200 hover:text-cyan-300 border border-slate-700 hover:border-cyan-500/50 font-mono flex items-center space-x-1.5 cursor-pointer transition shadow-sm"
                          title={`기기 고유 UUID: ${liveInspectedStudent.device_id} (클릭하여 전체 복사)`}
                        >
                          <Laptop className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="select-all font-semibold tracking-wide">UUID: {liveInspectedStudent.device_id}</span>
                          {copiedUuid === liveInspectedStudent.device_id ? (
                            <span className="text-emerald-400 text-[11px] font-sans font-bold flex items-center ml-1 shrink-0">
                              <Check className="w-3 h-3 mr-0.5" /> 복사됨
                            </span>
                          ) : (
                            <Copy className="w-3 h-3 text-slate-400 hover:text-cyan-300 ml-0.5 shrink-0" />
                          )}
                        </button>
                      )}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 flex items-center space-x-2">
                      <span>
                        접속:{' '}
                        <strong
                          className={
                            !liveInspectedStudent.online
                              ? 'text-slate-400'
                              : liveInspectedStudent.tab_status === 'blurred'
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                          }
                        >
                          {!liveInspectedStudent.online
                            ? '⚪ 오프라인'
                            : liveInspectedStudent.tab_status === 'blurred'
                            ? `🚨 탭 이탈 중 ${liveInspectedStudent.blur_since ? `(${formatBlurDuration(nowSec - liveInspectedStudent.blur_since)})` : ''}`
                            : '🟢 실시간 접속 중'}
                        </strong>
                      </span>
                      <span>•</span>
                      <span>과제 통과: <strong className="text-cyan-300">{studentAllWorks?.passed_count || 0} / {studentAllWorks?.total_count || 10}단계 완료</strong></span>
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setInspectedStudent(null)}
                  className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 pt-3 flex flex-col min-h-0 space-y-3">
                {/* Activity Selector Strip */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-400 whitespace-nowrap">📂 활동(프로젝트):</span>
                  <select
                    value={inspectActivityId || ''}
                    onChange={(e) => handleInspectActivityChange(parseInt(e.target.value, 10))}
                    className="bg-slate-900 border border-slate-700 rounded-lg pl-3 pr-8 py-1.5 text-xs sm:text-sm text-indigo-300 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer w-auto min-w-[200px] max-w-full sm:max-w-md shadow-sm"
                  >
                    {activities.map((a) => (
                      <option key={a.id} value={a.id} title={a.title}>
                        {a.title} {a.status === 'RUNNING' ? '(진행 중)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center space-x-2 text-xs">
                  {liveInspectedStudent?.current_lesson_id && (
                    <button
                      type="button"
                      onClick={() => handleSelectLessonWork(liveInspectedStudent.current_lesson_id!)}
                      className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/80 transition font-bold text-[11px] shadow-sm cursor-pointer"
                      title="학생이 현재 머무르고 있는 문제로 즉시 이동합니다"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>
                        학생 현재 위치: {(() => {
                          const curL = studentAllWorks?.lessons.find(x => x.lesson_id === liveInspectedStudent.current_lesson_id);
                          return curL ? `${curL.order_index}단계 바로보기` : '바로보기';
                        })()}
                      </span>
                    </button>
                  )}
                  <span className="text-slate-400">전체 문제 수:</span>
                  <span className="font-bold text-white bg-slate-900 px-2 py-0.5 rounded border border-slate-700 font-mono">
                    {studentAllWorks?.total_count || 10}문제
                  </span>
                </div>
              </div>

              {/* Problem Selection Strip (Tabs for all 10 problems) */}
              <div className="mt-3 flex overflow-x-auto pb-2 gap-1.5 shrink-0 border-b border-slate-800">
                {studentAllWorks?.lessons.map((l) => {
                  const isSelected = selectedWorkLessonId === l.lesson_id;
                  const isStudentHere = Boolean(liveInspectedStudent?.current_lesson_id && liveInspectedStudent.current_lesson_id === l.lesson_id);
                  const isUnattempted = !l.has_code && l.run_count === 0 && !l.passed && (l.score === null || l.score === undefined) && !l.viewed_solution;
                  let badgeColor = 'bg-slate-900 text-slate-500 border-slate-800';
                  let statusText = '미실습';

                  if (l.passed) {
                    badgeColor = 'bg-emerald-950 text-emerald-300 border-emerald-800 font-bold';
                    statusText = '100점 통과';
                  } else if (l.score !== null && l.score !== undefined) {
                    badgeColor = 'bg-amber-950 text-amber-300 border-amber-800 font-bold';
                    statusText = `${l.score}점`;
                  } else if (l.viewed_solution) {
                    badgeColor = 'bg-violet-950 text-violet-300 border-violet-800 font-bold';
                    statusText = '정답 열람';
                  } else if (l.has_code || l.run_count > 0) {
                    badgeColor = 'bg-cyan-950 text-cyan-300 border-cyan-800 font-bold';
                    statusText = '실습 중';
                  }

                  let containerClasses = 'px-3 py-2 rounded-xl text-xs font-bold transition flex flex-col items-start min-w-[125px] shrink-0 border cursor-pointer relative ';
                  if (isSelected && isStudentHere) {
                    // 선생님 조회 중 + 학생 실시간 위치 일치 (이중 링)
                    containerClasses += 'bg-slate-800 text-white border-cyan-400 ring-2 ring-emerald-400 shadow-lg shadow-emerald-950/50';
                  } else if (isStudentHere) {
                    // 학생 실시간 위치 (에메랄드 펄스 링)
                    containerClasses += 'bg-slate-900/95 text-slate-100 border-emerald-500 ring-2 ring-emerald-500/70 shadow-md shadow-emerald-950/40 hover:bg-slate-800';
                  } else if (isSelected) {
                    // 선생님 조회 중
                    containerClasses += 'bg-slate-800 text-white border-cyan-500 shadow-md ring-1 ring-cyan-500/50';
                  } else if (isUnattempted) {
                    containerClasses += 'bg-slate-950 text-slate-500 border-slate-800/60 hover:bg-slate-900 hover:text-slate-300';
                  } else {
                    containerClasses += 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-900 hover:text-slate-200';
                  }

                  return (
                    <button
                      key={l.lesson_id}
                      onClick={() => handleSelectLessonWork(l.lesson_id)}
                      className={containerClasses}
                      title={isStudentHere ? `학생이 현재 머물며 실습 중인 단계입니다 (${l.order_index}단계)` : undefined}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className={`truncate text-left font-black ${isStudentHere ? 'text-emerald-300' : isSelected ? 'text-white' : ''}`}>
                          {l.order_index}단계: {l.title.split('-')[0].trim()}
                        </span>
                        {isStudentHere && (
                          <span
                            className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 animate-pulse shrink-0 ml-1 shadow-sm"
                            title="학생이 현재 화면에 띄워두고 실습 중인 단계입니다"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>학생</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between w-full mt-0.5">
                        <div className="flex items-center space-x-1">
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border ${badgeColor}`}>
                            {statusText}
                          </span>
                          <span className="text-[9px] font-bold text-slate-400 px-1 py-0.2 rounded bg-slate-900 border border-slate-800">
                            {l.execution_mode === 'text' ? '💻 CLI' : '🐢 GUI'}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1 ml-1 shrink-0">
                          {(l.paste_blocked_count || 0) > 0 && (
                            <span
                              className="text-[9px] font-black text-rose-300 bg-rose-950/90 border border-rose-800/80 px-1.5 py-0.5 rounded shadow-sm"
                              title={`외부 Ctrl+V 붙여넣기 시도 ${l.paste_blocked_count}회 차단됨`}
                            >
                              차단 {l.paste_blocked_count}회
                            </span>
                          )}
                          {isSelected && isStudentHere ? (
                            <span className="text-[9px] font-bold text-cyan-300 bg-cyan-950/80 px-1.5 py-0.5 rounded border border-cyan-800/80">
                              동시 조회
                            </span>
                          ) : isSelected ? (
                            <span className="text-[9px] font-bold text-cyan-300 bg-cyan-950/80 px-1.5 py-0.5 rounded border border-cyan-800/80">
                              조회 중
                            </span>
                          ) : isStudentHere ? (
                            <span className="text-[9px] font-bold text-emerald-400">
                              실시간 위치
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Main Content Area */}
              <div className="flex-1 overflow-y-auto mt-3 flex flex-col min-h-0">
                {modalLoading ? (
                  <div className="flex-1 flex items-center justify-center py-20">
                    <div className="w-9 h-9 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : selectedLessonWork ? (() => {
                  const isUnattempted = !selectedLessonWork.has_code && selectedLessonWork.run_count === 0 && !selectedLessonWork.passed && (selectedLessonWork.score === null || selectedLessonWork.score === undefined) && !selectedLessonWork.viewed_solution;

                  if (isUnattempted) {
                    return (
                      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-8 sm:p-12 flex flex-col items-center justify-center text-center flex-1 h-full min-h-[380px] my-auto">
                        <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400 mb-4 shadow-inner">
                          <FileCode className="w-8 h-8" />
                        </div>
                        <h4 className="text-xl font-black text-slate-200">아직 실습을 시작하지 않은 단계입니다</h4>
                        <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-md leading-relaxed font-medium">
                          학생이 이 문제에 진입하여 코드를 작성하거나 실행하면<br />
                          실시간으로 작성 코드와 실행 캔버스가 이 화면에 즉시 표시됩니다.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                          <div className="px-4 py-1.5 bg-slate-900 rounded-full border border-slate-800 text-xs text-slate-300 font-mono font-bold">
                            미착수 (미실습)
                          </div>
                          {(selectedLessonWork.paste_blocked_count || 0) > 0 && (
                            <div className="px-4 py-1.5 bg-rose-950/90 rounded-full border border-rose-800 text-xs text-rose-300 font-bold flex items-center space-x-1.5 shadow-sm">
                              <span>🛡️ 외부 붙여넣기(Ctrl+V) 시도 {selectedLessonWork.paste_blocked_count}회 차단됨</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="flex flex-col flex-1 space-y-3">
                      {/* Selected Problem Header Info Card */}
                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h4 className="text-base font-black text-white flex flex-wrap items-center gap-2">
                            <span>{selectedLessonWork.order_index}단계: {selectedLessonWork.title}</span>
                            {selectedLessonWork.execution_mode === 'text' ? (
                              <span className="text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold flex items-center space-x-1">
                                <span>💻 CLI (콘솔 텍스트)</span>
                              </span>
                            ) : (
                              <span className="text-xs px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 font-bold flex items-center space-x-1">
                                <span>🐢 GUI (터틀 그래픽)</span>
                              </span>
                            )}
                            {selectedLessonWork.optional && (
                              <span className="text-xs px-2 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-800 font-bold">선택 과제</span>
                            )}
                            {(selectedLessonWork.paste_blocked_count || 0) > 0 && (
                              <span
                                className="text-xs px-2.5 py-0.5 rounded-lg bg-rose-950 text-rose-300 border border-rose-800 font-bold flex items-center space-x-1 shadow-sm"
                                title="외부에서 복사한 코드의 붙여넣기(Ctrl+V) 시도를 차단한 횟수입니다."
                              >
                                <span>🛡️ 외부 붙여넣기 차단:</span>
                                <span className="font-mono text-rose-200 font-black">{selectedLessonWork.paste_blocked_count}회</span>
                              </span>
                            )}
                          </h4>
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-400">
                          <span>
                            채점 상태:{' '}
                            <strong className={
                              selectedLessonWork.passed
                                ? 'text-emerald-400'
                                : selectedLessonWork.viewed_solution
                                ? 'text-violet-400 font-bold'
                                : selectedLessonWork.score !== null
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }>
                              {selectedLessonWork.passed
                                ? '🎉 100점 (통과 완료)'
                                : selectedLessonWork.viewed_solution
                                ? '💡 0점 (정답 열람)'
                                : selectedLessonWork.score !== null
                                ? `⚠️ ${selectedLessonWork.score}점 (보완 필요)`
                                : '실습 중 (미채점)'}
                            </strong>
                          </span>
                          <span>•</span>
                          <span>실행(RUN) 횟수: <strong className="text-indigo-400">{selectedLessonWork.run_count}회</strong></span>
                          {(selectedLessonWork.paste_blocked_count || 0) > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-rose-400">
                                외부 Ctrl+V 차단: <strong className="text-rose-300 font-bold">{selectedLessonWork.paste_blocked_count}회</strong>
                              </span>
                            </>
                          )}
                          <span>•</span>
                          <span>최종 저장: <strong className="text-slate-200">{selectedLessonWork.updated_at ? formatDateTimeKST(selectedLessonWork.updated_at) : '-'}</strong></span>
                        </div>
                      </div>

                      {/* Top Action Tabs */}
                      <div className="flex items-center space-x-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800 overflow-x-auto">
                        <button
                          onClick={() => setActiveTab('result')}
                          className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                            activeTab === 'result' ? 'bg-cyan-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <MonitorPlay className="w-3.5 h-3.5" />
                          <span>실행 결과 캔버스</span>
                          {selectedLessonWork.canvas_image && (
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                          )}
                        </button>
                        <button
                          onClick={() => setActiveTab('code')}
                          className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                            activeTab === 'code' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5" />
                          <span>학생 코드</span>
                        </button>
                        <button
                          onClick={() => setActiveTab('revisions')}
                          className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                            activeTab === 'revisions' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>실행 기록 ({studentRevisions.length})</span>
                        </button>
                        {selectedLessonWork.solution_code && (
                          <button
                            onClick={() => setActiveTab('solution')}
                            className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                              activeTab === 'solution' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>모범 정답</span>
                          </button>
                        )}
                        {studentSubmission && (
                          <button
                            onClick={() => setActiveTab('submission')}
                            className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                              activeTab === 'submission' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <Award className="w-3.5 h-3.5" />
                            <span>제출 작품</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Tab Content Display */}
                    <div className="flex-1 flex flex-col min-h-0">
                      {activeTab === 'result' ? (
                        selectedLessonWork.execution_mode === 'text' ? (
                          /* Dedicated CLI Side-by-Side View */
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
                            {/* Left: Student Console Execution Result & Comparison */}
                            <div className="bg-slate-950 rounded-2xl border border-emerald-950/80 flex flex-col overflow-hidden flex-1 min-h-[440px] max-h-full">
                              <div className="bg-slate-900/90 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-bold shrink-0">
                                <span className="text-emerald-300 flex items-center space-x-1.5 font-black">
                                  <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                                  <span>💻 학생 콘솔 실행 결과 (DB 저장본)</span>
                                </span>
                                {selectedLessonWork.stdout ? (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-semibold shrink-0">
                                    출력 결과 있음
                                  </span>
                                ) : (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-normal shrink-0">
                                    출력 없음
                                  </span>
                                )}
                              </div>

                              <div className="flex-1 min-h-0 p-3 bg-[#0a0f1d] flex flex-col overflow-y-auto space-y-3 font-mono text-xs">
                                {/* If expected output exists, show comparison banner */}
                                {selectedLessonWork.output_example && (
                                  <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 space-y-2">
                                    <div className="flex items-center justify-between text-xs font-sans">
                                      <span className="text-emerald-400 font-bold flex items-center space-x-1">
                                        <span>🎯 문제 목표 예상 출력:</span>
                                      </span>
                                      {selectedLessonWork.stdout && (
                                        selectedLessonWork.stdout.trim() === selectedLessonWork.output_example.trim() ? (
                                          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
                                            ✓ 정답 출력과 일치
                                          </span>
                                        ) : (
                                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-bold">
                                            ⚠️ 출력 차이 있음
                                          </span>
                                        )
                                      )}
                                    </div>
                                    <pre className="text-emerald-300/90 whitespace-pre-wrap bg-black/50 p-2.5 rounded-lg border border-emerald-900/40 text-xs font-bold leading-relaxed">
                                      {selectedLessonWork.output_example.trim()}
                                    </pre>
                                  </div>
                                )}

                                {/* Student Stdout */}
                                <div className="flex-1 min-h-0 flex flex-col">
                                  <div className="text-slate-400 font-sans font-bold text-xs mb-1">학생 코드 실제 출력:</div>
                                  <div className="flex-1 min-h-[140px] bg-black/70 p-3 rounded-xl border border-slate-800 text-slate-100 whitespace-pre-wrap overflow-y-auto leading-relaxed">
                                    {selectedLessonWork.stdout ? (
                                      selectedLessonWork.stdout
                                    ) : (
                                      <span className="text-slate-600 font-sans italic">
                                        학생이 아직 코드를 실행하지 않아 콘솔 출력이 없습니다.
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Student Error if any */}
                                {selectedLessonWork.last_error && (
                                  <div className="p-3 bg-rose-950/70 border border-rose-800 rounded-xl text-rose-300">
                                    <div className="flex items-center space-x-1.5 font-bold font-sans text-xs mb-1">
                                      <AlertCircle className="w-4 h-4 text-rose-400" />
                                      <span>학생 실행 중 발생한 오류:</span>
                                    </div>
                                    <pre className="whitespace-pre-wrap font-mono text-xs bg-black/40 p-2 rounded border border-rose-900/60 text-rose-200">
                                      {selectedLessonWork.last_error}
                                    </pre>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Right: Teacher Realtime CLI Runner */}
                            <div className="bg-slate-950 rounded-2xl border border-slate-800 flex flex-col overflow-hidden flex-1 min-h-[440px] max-h-full">
                              <div className="shrink-0 bg-slate-900/90 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap text-xs">
                                <span className="text-indigo-300 font-bold flex items-center space-x-1.5">
                                  <Terminal className="w-4 h-4 text-indigo-400" />
                                  <span>💻 선생님 실시간 CLI 터미널 실행기</span>
                                </span>

                                <div className="flex items-center space-x-1.5">
                                  <button
                                    onClick={() => {
                                      if (!selectedLessonWork.current_code) return;
                                      setIsTeacherRunning(true);
                                      setTeacherStdout('');
                                      setTeacherError(null);
                                      if (teacherTurtleRef.current) {
                                        teacherTurtleRef.current.runCode(selectedLessonWork.current_code, 15000);
                                      }
                                    }}
                                    disabled={isTeacherRunning || !selectedLessonWork.current_code}
                                    className="flex items-center space-x-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold rounded-lg text-xs transition shadow-sm cursor-pointer"
                                    title="학생의 코드를 선생님 화면에서 즉시 실행"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-white" />
                                    <span>{isTeacherRunning ? '실행 중...' : '▶ 직접 실행'}</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (teacherTurtleRef.current) {
                                        teacherTurtleRef.current.stop();
                                      }
                                      setIsTeacherRunning(false);
                                    }}
                                    disabled={!isTeacherRunning}
                                    className="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 font-bold rounded-lg text-xs transition border border-slate-700 cursor-pointer"
                                    title="실행 중지"
                                  >
                                    <Square className="w-3 h-3 text-rose-400 fill-rose-400" />
                                    <span>중지</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      setTeacherStdout('');
                                      setTeacherError(null);
                                    }}
                                    className="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-lg text-xs transition border border-slate-700 cursor-pointer"
                                    title="터미널 콘솔 화면 지우기"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>지우기</span>
                                  </button>
                                </div>
                              </div>

                              {/* Offscreen TurtleCanvas to run Skulpt Python code safely */}
                              <div className="absolute w-0 h-0 opacity-0 pointer-events-none -z-50 overflow-hidden">
                                <TurtleCanvas
                                  key={`teacher-cli-canvas-${inspectedStudent.student_id}-${selectedWorkLessonId}`}
                                  ref={teacherTurtleRef}
                                  onDone={() => setIsTeacherRunning(false)}
                                  onStopped={() => setIsTeacherRunning(false)}
                                  onError={(err) => {
                                    setIsTeacherRunning(false);
                                    setTeacherError(err);
                                  }}
                                  onStdout={(txt) => setTeacherStdout((prev) => prev + txt)}
                                />
                              </div>

                              {/* Live Terminal Output Console */}
                              <div className="flex-1 min-h-0 bg-[#070a13] p-4 font-mono text-xs sm:text-sm overflow-y-auto flex flex-col justify-start leading-relaxed">
                                {isTeacherRunning && !teacherStdout && (
                                  <div className="text-emerald-400 font-sans flex items-center space-x-2 animate-pulse mb-2">
                                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                                    <span>코드를 실행 중입니다...</span>
                                  </div>
                                )}
                                {teacherError && (
                                  <div className="mb-3 p-3 bg-rose-950/80 border border-rose-800 rounded-xl text-rose-300">
                                    <div className="font-sans font-bold flex items-center space-x-1.5 text-xs text-rose-400 mb-1">
                                      <AlertCircle className="w-4 h-4 shrink-0" />
                                      <span>실행 오류 (Execution Error):</span>
                                    </div>
                                    <pre className="whitespace-pre-wrap font-mono text-xs">{teacherError}</pre>
                                  </div>
                                )}
                                {teacherStdout ? (
                                  <div className="text-slate-100 whitespace-pre-wrap flex-1">{teacherStdout}</div>
                                ) : !isTeacherRunning && !teacherError ? (
                                  <div className="flex-1 flex flex-col items-center justify-center text-slate-500 font-sans text-xs">
                                    <Terminal className="w-10 h-10 text-slate-700 mb-2" />
                                    <p className="font-bold">선생님 CLI 터미널 콘솔</p>
                                    <p className="text-[11px] text-slate-600 mt-1">상단의 [▶ 직접 실행] 버튼을 누르면 학생의 콘솔 프로그램이 실행됩니다.</p>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
                          {/* Left: Saved Canvas Snapshot & Output */}
                          <div className="bg-slate-950 rounded-2xl border border-slate-800 flex flex-col overflow-hidden flex-1 min-h-[440px] max-h-full">
                            <div className="bg-slate-900/80 px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs font-bold shrink-0">
                              <div className="min-w-0 pr-2">
                                <span className="text-cyan-300 flex items-center space-x-1.5 font-black">
                                  <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                                  <span>학생 화면 실행 캔버스 (DB 저장본)</span>
                                </span>
                                <p className="text-[10px] text-slate-400 font-normal mt-0.5 tracking-tight leading-tight">
                                  💡 <strong>학생이 마지막으로 [▶ 실행]을 완료한 시점의 결과</strong>입니다. (코드를 수정한 뒤 실행하지 않은 경우 이전 결과가 유지될 수 있으므로, 최신 코드는 우측 샌드박스에서 직접 실행해보세요)
                                </p>
                              </div>
                              {selectedLessonWork.canvas_image ? (
                                <div className="flex items-center space-x-2 shrink-0">
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 font-semibold shrink-0">
                                    스냅샷 저장됨
                                  </span>
                                  <button
                                    type="button"
                                    onClick={handleOpenStudentExportModal}
                                    className="px-2.5 py-0.5 rounded-lg bg-cyan-950/90 hover:bg-cyan-900 text-cyan-300 font-bold border border-cyan-800 transition shadow-sm cursor-pointer text-[11px]"
                                    title="학생이 제출/실행한 캔버스 결과를 고화질 PNG로 저장"
                                  >
                                    그림 저장
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-normal shrink-0">
                                  스냅샷 없음
                                </span>
                              )}
                            </div>

                            <div className="flex-1 min-h-0 bg-[#0b1120] flex flex-col items-center justify-center p-3 relative overflow-hidden">
                              {selectedLessonWork.canvas_image ? (
                                <div className="w-full h-full flex items-center justify-center bg-slate-900/60 rounded-xl overflow-hidden border border-slate-800/80">
                                  <img
                                    src={selectedLessonWork.canvas_image}
                                    alt="학생 터틀 실행 결과"
                                    className="max-h-full max-w-full object-contain rounded-lg shadow-md"
                                  />
                                </div>
                              ) : (
                                <div className="text-center p-6 text-slate-500">
                                  <MonitorPlay className="w-10 h-10 text-slate-600 mx-auto mb-2 opacity-50" />
                                  <p className="text-xs font-bold text-slate-400">저장된 캔버스 스냅샷이 없습니다.</p>
                                  <p className="text-[11px] text-slate-500 mt-1 max-w-xs leading-relaxed">
                                    학생이 아직 코드를 실행하지 않았거나, 우측 실시간 실행기에서 직접 실행해볼 수 있습니다.
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Student console stdout & error */}
                            {(selectedLessonWork.stdout || selectedLessonWork.last_error) && (
                              <div className="shrink-0 bg-slate-950 border-t border-slate-800 p-3 max-h-40 overflow-y-auto font-mono text-xs">
                                {selectedLessonWork.last_error && (
                                  <div className="text-rose-300 flex items-start space-x-2 mb-1.5 p-2 bg-rose-950/70 border border-rose-700/80 rounded-lg">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                                    <div className="flex-1 min-w-0">
                                      <span className="font-black text-xs text-rose-300 block mb-0.5">학생 실행 오류 (Error):</span>
                                      <pre className="whitespace-pre-wrap text-xs text-rose-300 font-bold leading-relaxed break-words font-mono">{selectedLessonWork.last_error}</pre>
                                    </div>
                                  </div>
                                )}
                                {selectedLessonWork.stdout && (
                                  <div className="text-slate-200 whitespace-pre-wrap text-xs">
                                    <span className="text-slate-500 font-bold">&gt; 학생 콘솔 출력:</span> {selectedLessonWork.stdout}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Right: Live Teacher Runner */}
                          <div className="bg-slate-950 rounded-2xl border border-slate-800 flex flex-col overflow-hidden flex-1 min-h-[440px] max-h-full">
                            <div className="shrink-0 relative z-30 bg-slate-900/80 px-4 py-2 border-b border-slate-800 rounded-t-2xl flex items-center justify-between gap-2 flex-wrap text-xs">
                              <span className="text-indigo-300 font-bold flex items-center space-x-1.5">
                                <Terminal className="w-4 h-4 text-indigo-400" />
                                <span>선생님 실시간 실행기</span>
                              </span>

                              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                                <ZoomControl
                                  zoom={teacherZoom}
                                  onZoomIn={() => teacherTurtleRef.current?.zoomIn()}
                                  onZoomOut={() => teacherTurtleRef.current?.zoomOut()}
                                  onZoomReset={() => teacherTurtleRef.current?.zoomReset()}
                                  onZoomFit={() => teacherTurtleRef.current?.zoomFit()}
                                  onSetZoom={(z) => {
                                    setTeacherZoom(z);
                                    teacherTurtleRef.current?.setZoom(z);
                                  }}
                                />

                                {/* Visual Divider between Zoom & Execution Controls */}
                                <div className="w-[1px] h-5 bg-slate-700/80 mx-1.5 hidden sm:block" />

                                <div className="flex items-center space-x-1.5">
                                  <button
                                    onClick={() => {
                                      if (!selectedLessonWork.current_code) return;
                                      setIsTeacherRunning(true);
                                      setTeacherStdout('');
                                      setTeacherError(null);
                                      if (teacherTurtleRef.current) {
                                        teacherTurtleRef.current.runCode(selectedLessonWork.current_code, 15000);
                                      }
                                    }}
                                    disabled={isTeacherRunning || !selectedLessonWork.current_code}
                                    className="flex items-center space-x-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold rounded-lg text-xs transition shadow-sm cursor-pointer"
                                    title="학생의 코드를 선생님 화면에서 즉시 실행"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-white" />
                                    <span>{isTeacherRunning ? '실행 중...' : '▶ 직접 실행'}</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (teacherTurtleRef.current) {
                                        teacherTurtleRef.current.stop();
                                      }
                                      setIsTeacherRunning(false);
                                    }}
                                    disabled={!isTeacherRunning}
                                    className="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 font-bold rounded-lg text-xs transition border border-slate-700 cursor-pointer"
                                    title="실행 중지"
                                  >
                                    <Square className="w-3 h-3 text-rose-400 fill-rose-400" />
                                    <span>중지</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (teacherTurtleRef.current) {
                                        teacherTurtleRef.current.reset();
                                      }
                                      setIsTeacherRunning(false);
                                      setTeacherStdout('');
                                      setTeacherError(null);
                                      setHasTeacherExecutedCanvas(false);
                                      setTeacherCapturedPreview(null);
                                    }}
                                    className="flex items-center space-x-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-lg text-xs transition border border-slate-700 cursor-pointer"
                                    title="캔버스 초기화"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleOpenTeacherExportModal}
                                    disabled={isTeacherRunning || (!hasTeacherExecutedCanvas && !teacherCapturedPreview)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition border cursor-pointer ${
                                      isTeacherRunning || (!hasTeacherExecutedCanvas && !teacherCapturedPreview)
                                        ? 'bg-slate-900/60 text-slate-500 border-slate-800 opacity-50 cursor-not-allowed'
                                        : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 hover:text-cyan-200 border-slate-700'
                                    }`}
                                    title={
                                      isTeacherRunning
                                        ? '실행 중에는 저장할 수 없습니다'
                                        : (!hasTeacherExecutedCanvas && !teacherCapturedPreview)
                                        ? '먼저 코드를 실행하여 그림을 그린 후 저장할 수 있습니다'
                                        : '선생님이 직접 실행한 캔버스 결과를 고화질 PNG로 저장'
                                    }
                                  >
                                    그림 저장
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="flex-1 min-h-0 relative bg-[#0f172a] overflow-hidden flex flex-col">
                              <TurtleCanvas
                                key={`teacher-canvas-${inspectedStudent.student_id}-${selectedWorkLessonId}`}
                                ref={teacherTurtleRef}
                                onZoomChange={setTeacherZoom}
                                onDone={() => {
                                  setIsTeacherRunning(false);
                                  setHasTeacherExecutedCanvas(true);
                                  if (teacherTurtleRef.current) {
                                    teacherTurtleRef.current.capture();
                                  }
                                }}
                                onStopped={() => {
                                  setIsTeacherRunning(false);
                                }}
                                onError={(err) => {
                                  setIsTeacherRunning(false);
                                  setTeacherError(err);
                                }}
                                onStdout={(txt) => setTeacherStdout((prev) => prev + txt)}
                                onCaptured={(dataUrl) => {
                                  if (dataUrl) setTeacherCapturedPreview(dataUrl);
                                }}
                                onExported={(data) => {
                                  setImageExportedPreviewData(data);
                                  setIsImageExportLoading(false);
                                }}
                                onExportFailed={() => {
                                  setIsImageExportLoading(false);
                                }}
                              />
                            </div>

                            {(teacherError || teacherStdout) && (
                              <div className="shrink-0 bg-slate-950 border-t border-slate-800 p-3 max-h-48 overflow-y-auto font-mono text-xs">
                                {teacherError && (
                                  <div className="text-rose-300 flex items-start space-x-2 mb-2 p-2.5 bg-rose-950/70 border border-rose-700/80 rounded-xl shadow-md">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center justify-between mb-1">
                                        <span className="font-black text-xs text-rose-300 flex items-center space-x-1">
                                          <span>⚠️ 실행 오류 (Error):</span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => setTeacherError(null)}
                                          className="text-[10px] text-rose-300 hover:text-white px-2 py-0.5 rounded bg-rose-900/80 hover:bg-rose-800 transition font-bold"
                                        >
                                          오류 닫기
                                        </button>
                                      </div>
                                      <pre className="whitespace-pre-wrap text-xs text-rose-300 font-bold leading-relaxed break-words font-mono bg-black/40 p-2 rounded-lg border border-rose-900/60 max-h-28 overflow-y-auto">
                                        {teacherError}
                                      </pre>
                                    </div>
                                  </div>
                                )}
                                {teacherStdout && (
                                  <div className="text-slate-200 whitespace-pre-wrap text-xs p-2 bg-slate-900 rounded-lg border border-slate-800">
                                    <span className="text-slate-400 font-bold">&gt; 출력:</span> {teacherStdout}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        )
                      ) : activeTab === 'code' ? (
                        selectedLessonWork.has_code || selectedLessonWork.current_code.trim() ? (
                          <div className="flex-1 min-h-0 flex flex-col space-y-2">
                            <div className="flex items-center justify-between text-xs text-slate-300 px-1 font-medium">
                              <div className="flex items-center space-x-2.5">
                                <span className="font-black text-cyan-300 text-sm">👤 학생이 작성한 파이썬 코드</span>
                                <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/80 text-xs font-bold shadow-sm">
                                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                  <span>실시간 자동 저장 동기화 중</span>
                                </span>
                                {selectedLessonWork.updated_at && (
                                  <span className="text-slate-400 font-mono text-xs hidden sm:inline">
                                    (최근 저장: {formatDateTimeKST(selectedLessonWork.updated_at)})
                                  </span>
                                )}
                              </div>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(selectedLessonWork.current_code);
                                  setCopiedCode(true);
                                  setTimeout(() => setCopiedCode(false), 2000);
                                }}
                                className="flex items-center space-x-1 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold transition border border-slate-700 cursor-pointer shadow-sm"
                              >
                                {copiedCode ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    <span className="text-emerald-400">복사 완료!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>코드 복사</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="flex-1 min-h-0 bg-slate-950 p-5 rounded-2xl border border-slate-800 font-mono text-xs sm:text-sm text-cyan-200 overflow-y-auto whitespace-pre leading-relaxed shadow-inner">
                              {selectedLessonWork.current_code}
                            </pre>
                          </div>
                        ) : (
                          <div className="flex-1 min-h-0 bg-slate-950 rounded-2xl border border-slate-800 flex flex-col items-center justify-center text-center p-8 my-auto">
                            <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400 mb-3 shadow-inner">
                              <FileCode className="w-7 h-7 text-slate-400" />
                            </div>
                            <h4 className="text-base sm:text-lg font-bold text-slate-200">⚠️ 아직 풀지 않은 단계입니다</h4>
                            <p className="text-xs sm:text-sm text-slate-400 mt-1.5 max-w-sm leading-relaxed font-medium">
                              해당 학생은 이 문제를 아직 시작하지 않았거나 작성/저장된 코드가 없습니다.
                            </p>
                          </div>
                        )
                      ) : activeTab === 'revisions' ? (
                        <div className="grid grid-cols-3 gap-4 flex-1 min-h-[260px]">
                          <div className="col-span-1 border-r border-slate-800 pr-3 overflow-y-auto space-y-2">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                              {selectedLessonWork.order_index}단계 실행 이력 ({studentRevisions.length}건)
                            </div>
                            {studentRevisions.length === 0 ? (
                              <div className="p-4 bg-slate-950 rounded-xl text-center text-xs text-slate-500 border border-slate-800/80">
                                실행(RUN) 기록이 없습니다.
                              </div>
                            ) : (
                              studentRevisions.map((rev) => (
                                <button
                                  key={rev.id}
                                  onClick={() => setSelectedRevision(rev)}
                                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs sm:text-sm transition ${
                                    selectedRevision?.id === rev.id
                                      ? 'bg-indigo-950 text-indigo-300 border border-indigo-800 font-black'
                                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800/60'
                                  }`}
                                >
                                  <div className="font-bold flex items-center justify-between">
                                    <span>RUN #{rev.run_number}</span>
                                    <span className="text-[11px] font-normal text-indigo-400/80">
                                      {formatTimeKST(rev.created_at)}
                                    </span>
                                  </div>
                                </button>
                              ))
                            )}
                          </div>
                          <div className="col-span-2 flex flex-col h-full space-y-2">
                            {selectedRevision ? (
                              <>
                                <div className="text-xs text-slate-400 flex items-center justify-between">
                                  <span className="font-bold text-indigo-300">실행 기록 #{selectedRevision.run_number}</span>
                                  <span>시각: {formatDateTimeKST(selectedRevision.created_at)}</span>
                                </div>
                                <div className="flex-1 flex flex-col lg:flex-row gap-3 min-h-0 overflow-hidden">
                                  <div className="flex-1 flex flex-col min-h-0 space-y-2">
                                    <pre className="flex-1 bg-slate-950 p-4 rounded-2xl border border-slate-800 font-mono text-xs sm:text-sm text-slate-100 overflow-y-auto whitespace-pre leading-relaxed shadow-inner">
                                      {selectedRevision.code}
                                    </pre>
                                    {selectedRevision.stdout && (
                                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 font-mono text-xs">
                                        <span className="text-slate-500 font-bold block mb-0.5">&gt; 콘솔 출력 (stdout):</span>
                                        <pre className="text-slate-200 whitespace-pre-wrap text-[11px]">{selectedRevision.stdout}</pre>
                                      </div>
                                    )}
                                  </div>
                                  {selectedRevision.canvas_image && (
                                    <div className="w-full lg:w-48 bg-slate-950 p-2 rounded-2xl border border-slate-800 flex flex-col items-center justify-center shrink-0">
                                      <span className="text-[10px] text-slate-400 mb-1 font-bold">실행 시 캔버스</span>
                                      <img
                                        src={selectedRevision.canvas_image}
                                        alt={`RUN #${selectedRevision.run_number} 캔버스`}
                                        className="max-h-36 max-w-full object-contain rounded-lg border border-slate-800"
                                      />
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <div className="flex-1 bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-center text-sm text-slate-500">
                                좌측에서 조회할 실행 번호(RUN)를 선택해주세요.
                              </div>
                            )}
                          </div>
                        </div>
                      ) : activeTab === 'solution' ? (
                        <div className="flex-1 flex flex-col space-y-2 min-h-[260px]">
                          <div className="text-xs text-violet-300 font-bold px-1 flex items-center space-x-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>선생님 모범 정답 코드</span>
                          </div>
                          <pre className="flex-1 bg-slate-950 p-5 rounded-2xl border border-violet-900/60 font-mono text-xs sm:text-sm text-violet-200 overflow-y-auto whitespace-pre leading-relaxed shadow-inner">
                            {selectedLessonWork.solution_code}
                          </pre>
                        </div>
                      ) : (
                        studentSubmission && (
                          <div className="grid grid-cols-2 gap-5 flex-1 min-h-[260px]">
                            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center justify-center">
                              {studentSubmission.preview_url ? (
                                <img
                                  src={studentSubmission.preview_url}
                                  alt={studentSubmission.title}
                                  className="max-h-80 object-contain rounded-xl"
                                />
                              ) : (
                                <span className="text-sm text-slate-500">캡처 미리보기 없음</span>
                              )}
                            </div>
                            <div className="flex flex-col">
                              <h4 className="text-lg font-black text-white">{studentSubmission.title}</h4>
                              <p className="text-xs sm:text-sm text-slate-400 mt-1 mb-3">{studentSubmission.description}</p>
                              <pre className="flex-1 bg-slate-950 p-4 rounded-2xl border border-slate-800 font-mono text-xs sm:text-sm text-slate-200 overflow-y-auto whitespace-pre leading-relaxed">
                                {studentSubmission.code}
                              </pre>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                  );
                })() : (
                  <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                    문제를 선택해주세요.
                  </div>
                )}
              </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Advanced Excel/CSV Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between p-5 sm:p-6 pb-4 border-b border-slate-800 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-emerald-600/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-white">실습 보고서 엑셀 다운로드</h3>
                  <p className="text-xs text-slate-400 mt-0.5">활동별 / 문제별 시트가 포함된 상세 엑셀(.xlsx)을 다운로드합니다.</p>
                </div>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto flex-1 p-5 sm:p-6 py-4">
              {/* Activity select */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  1. 대상 활동(프로젝트) 선택
                </label>
                <select
                  value={exportActivityId || ''}
                  onChange={(e) => setExportActivityId(parseInt(e.target.value, 10))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {activities.map((a) => (
                    <option key={a.id} value={a.id}>
                      📂 {a.title} ({a.status === 'RUNNING' ? '진행 중' : a.status === 'ENDED' ? '종료됨' : '대기'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Scope select */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  2. 다운로드 범위 선택
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition ${
                      exportScope === 'all'
                        ? 'bg-emerald-950 border-emerald-600 text-emerald-300 shadow-sm'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    전체 학생
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope('group')}
                    className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition ${
                      exportScope === 'group'
                        ? 'bg-emerald-950 border-emerald-600 text-emerald-300 shadow-sm'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    특정 그룹
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope('students')}
                    className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition ${
                      exportScope === 'students'
                        ? 'bg-emerald-950 border-emerald-600 text-emerald-300 shadow-sm'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    직접 학생 선택
                  </button>
                </div>
              </div>

              {/* Sub option: Group select */}
              {exportScope === 'group' && (
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                    대상 그룹 선택
                  </label>
                  <select
                    value={exportGroupId || ''}
                    onChange={(e) => setExportGroupId(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        👥 {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Sub option: Student multi-select */}
              {exportScope === 'students' && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      학생 개별 선택 ({exportSelectedStudentIds.length}명 선택됨)
                    </label>
                    <div className="space-x-2">
                      <button
                        type="button"
                        onClick={() => setExportSelectedStudentIds(students.map((s) => s.student_id))}
                        className="text-xs text-emerald-400 hover:underline font-bold"
                      >
                        전체 선택
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportSelectedStudentIds([])}
                        className="text-xs text-slate-400 hover:underline"
                      >
                        선택 해제
                      </button>
                    </div>
                  </div>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={exportStudentSearch}
                      onChange={(e) => setExportStudentSearch(e.target.value)}
                      placeholder="학생 검색..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3 pr-7 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    {exportStudentSearch && (
                      <button
                        type="button"
                        onClick={() => setExportStudentSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                        title="검색어 초기화"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl p-2 space-y-1">
                    {students
                      .filter(
                        (s) =>
                          !exportStudentSearch ||
                          s.name.includes(exportStudentSearch) ||
                          s.student_number.includes(exportStudentSearch)
                      )
                      .map((s) => {
                        const isChecked = exportSelectedStudentIds.includes(s.student_id);
                        return (
                          <label
                            key={s.student_id}
                            className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${
                              isChecked ? 'bg-emerald-950/60 text-emerald-300' : 'hover:bg-slate-900 text-slate-300'
                            }`}
                          >
                            <span className="font-mono font-bold">
                              {s.student_number} {s.name} ({s.group_name || '미배정'})
                            </span>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setExportSelectedStudentIds((prev) => [...prev, s.student_id]);
                                } else {
                                  setExportSelectedStudentIds((prev) =>
                                    prev.filter((id) => id !== s.student_id)
                                  );
                                }
                              }}
                              className="rounded border-slate-700 text-emerald-600 focus:ring-emerald-500"
                            />
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}
              {/* Export Modal Notice */}
              <div className="bg-slate-900/95 border-2 border-slate-700/80 rounded-2xl p-4 sm:p-5 text-sm space-y-2.5 mt-4 shadow-xl">
                <div className="flex items-center space-x-2 text-cyan-300 font-extrabold text-sm sm:text-base">
                  <Info className="w-5 h-5 shrink-0 text-cyan-400" />
                  <span>💡 엑셀 보고서 다운로드 및 거북이 그림(사진) 안내</span>
                </div>
                <div className="space-y-2 text-slate-200 pl-7 text-xs sm:text-sm leading-relaxed font-medium">
                  <p>
                    • <strong className="text-white font-bold">거북이 그림 사진 안내:</strong> 수십 명 학생의 고화질 그래픽 이미지를 엑셀 파일 안에 모두 포함할 경우, <strong className="text-amber-300 font-bold">파일 용량이 수백 MB로 급증하여 다운로드가 멈추거나 지연되는 현상</strong>이 발생합니다. 따라서 엑셀 보고서에는 학생별 점수, 진행률, 실행 횟수, 작성 코드가 선명하고 신속하게 정리되어 제공됩니다.
                  </p>
                  <p>
                    • 학생들의 실제 <strong className="text-white font-bold">거북이 완성 그림</strong>은 실시간 모니터링의 <strong className="text-cyan-300 font-bold">[문제별 코드 조회]</strong> 창에서 고화질로 바로 확인하시거나, <strong className="text-emerald-300 font-bold">[그림 저장]</strong> 버튼을 통해 필요할 때 개별 다운로드하실 수 있습니다.
                  </p>
                  <p className="text-slate-300 font-medium">
                    • <strong className="text-white font-bold">보고서 서식:</strong> 웹 화면과 동일하게 100점 통과(초록), 20점 등 부분 점수(노랑), 정답 열람(보라), 미실습(-)이 직관적인 색상으로 구분되어 출력됩니다.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 p-4 sm:p-6 pt-3 border-t border-slate-800 shrink-0">
              <button
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-sm transition"
              >
                취소
              </button>
              <button
                onClick={handleExecuteExport}
                disabled={isExporting}
                className="flex items-center space-x-1.5 px-6 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black rounded-xl text-sm transition shadow-md"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? '생성 중...' : '보고서 다운로드 (.xlsx)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-time Download Progress Modal */}
      <ExcelDownloadProgressModal
        isOpen={showProgressModal}
        progress={downloadProgress}
        onCancel={handleCancelExport}
      />

            {/* High-Resolution PNG Image Export Modal (Student & Teacher identical settings) */}
      {showImageExportModal && (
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
                      {imageExportSource === 'teacher' ? '선생님 실행기 저장' : '학생 DB 저장본'}
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    {imageExportSource === 'teacher'
                      ? '선생님이 실행한 화면의 배율, 뷰포트, 투명 배경을 학생 화면과 똑같이 설정하여 저장할 수 있습니다.'
                      : '학생이 제출한 완성 캔버스를 원하는 단계, 해상도 배율, 투명 배경으로 선택하여 저장할 수 있습니다.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowImageExportModal(false)}
                className="text-slate-400 hover:text-white p-2.5 rounded-2xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Body: Preview (Left) + Options (Right) */}
            <div className="p-5 sm:p-8 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 min-h-0">
              {/* Left Column: Realtime High-Res Preview */}
              <div className="lg:col-span-7 flex flex-col space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-bold text-slate-200 flex items-center space-x-2">
                    <ImageIcon className="w-4 h-4 text-sky-400" />
                    <span>실시간 저장 미리보기</span>
                  </span>
                  {imageExportedPreviewData && (
                    <span className="text-xs font-mono text-sky-300 bg-sky-950/90 px-2.5 py-1 rounded-lg border border-sky-800 font-bold">
                      {imageExportedPreviewData.width} × {imageExportedPreviewData.height} px
                    </span>
                  )}
                </div>

                <div
                  className={`relative rounded-2xl border border-slate-700/80 flex items-center justify-center min-h-[340px] sm:min-h-[440px] lg:min-h-[480px] overflow-hidden shadow-2xl ${
                    imageExportTransparent
                      ? 'bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:20px_20px]'
                      : 'bg-[#0f172a]'
                  }`}
                >
                  {isImageExportLoading && (
                    <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center z-10">
                      <div className="flex items-center space-x-2.5 text-xs sm:text-sm font-bold text-sky-300 bg-slate-900/90 px-4 py-2 rounded-xl border border-slate-700 shadow-xl">
                        <div className="w-4 h-4 sm:w-5 sm:h-5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                        <span>고화질 렌더링 중...</span>
                      </div>
                    </div>
                  )}

                  {imageExportedPreviewData?.dataUrl ? (
                    <img
                      src={imageExportedPreviewData.dataUrl}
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
                  <span>📌 적용 영역: {imageExportSource === 'teacher' ? (imageExportMode === 'current_view' ? `현재 화면 배율(${teacherZoom}x) 및 위치 그대로` : '캔버스 원본 전체 (640×480)') : '캔버스 원본 전체 (640×480)'}</span>
                  <span className="text-sky-400 font-black">{imageExportScale}배 고화질</span>
                </div>
              </div>

              {/* Right Column: Export Settings & Filename */}
              <div className="lg:col-span-5 flex flex-col space-y-5 justify-between">
                <div className="flex flex-col space-y-4">
                  {/* Option: If student DB source, let teacher choose which step/lesson to export! */}
                  {imageExportSource === 'student' && studentAllWorks && studentAllWorks.lessons.length > 1 && (
                    <div>
                      <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                        📂 저장할 실습 단계 선택 (일부 선택 가능)
                      </label>
                      <select
                        value={selectedWorkLessonId || studentAllWorks.lessons[0].lesson_id}
                        onChange={(e) => {
                          const lid = parseInt(e.target.value, 10);
                          setSelectedWorkLessonId(lid);
                          const lWork = studentAllWorks.lessons.find((l) => l.lesson_id === lid);
                          const lPart = lWork?.order_index ? `${lWork.order_index}단계` : '실습';
                          setImageExportFileName(`${inspectedStudent?.student_number}_${inspectedStudent?.name}_${lPart}_학생작품`);
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-cyan-300 font-bold focus:outline-none focus:ring-1 focus:ring-cyan-500"
                      >
                        {studentAllWorks.lessons.map((lw) => (
                          <option key={lw.lesson_id} value={lw.lesson_id}>
                            {lw.order_index}단계: {lw.title} {lw.execution_mode === 'text' ? '(💻 콘솔 과제)' : lw.canvas_image ? '(스냅샷 있음)' : '(스냅샷 없음)'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* 1. Viewport / Frame Mode */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                      📐 캡처 영역 (화면 확대/이동 상태)
                    </label>
                    {imageExportSource === 'teacher' ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setImageExportMode('current_view')}
                          className={`p-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex flex-col cursor-pointer ${
                            imageExportMode === 'current_view'
                              ? 'bg-sky-950 text-sky-200 border-sky-500 shadow-md ring-1 ring-sky-500/40'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-850 hover:text-white'
                          }`}
                        >
                          <span className="font-extrabold flex items-center space-x-1.5">
                            <span>🔘 현재 화면 그대로</span>
                            <span className="text-xs bg-sky-500 text-slate-950 px-2 py-0.5 rounded font-black">추천</span>
                          </span>
                          <span className="text-xs text-slate-300 mt-1 font-medium">확대/축소 및 이동된 화면 그대로 저장</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setImageExportMode('full_original')}
                          className={`p-3 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex flex-col cursor-pointer ${
                            imageExportMode === 'full_original'
                              ? 'bg-sky-950 text-sky-200 border-sky-500 shadow-md ring-1 ring-sky-500/40'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-850 hover:text-white'
                          }`}
                        >
                          <span className="font-extrabold">캔버스 원본 전체</span>
                          <span className="text-xs text-slate-300 mt-1 font-medium">640×480 원본 좌표계 기준 저장</span>
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-slate-200 flex items-center justify-between">
                        <span className="font-extrabold flex items-center space-x-1.5">
                          <span>🔘 캔버스 원본 전체 (640×480)</span>
                          <span className="text-xs bg-cyan-900 text-cyan-200 px-2 py-0.5 rounded font-black">학생 제출 원본</span>
                        </span>
                        <span className="text-xs text-slate-300 font-medium">학생이 완성한 캔버스 전체 영역 기준</span>
                      </div>
                    )}
                  </div>

                  {/* 2. Resolution Scale Factor */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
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
                          onClick={() => setImageExportScale(item.scale)}
                          className={`p-2.5 sm:p-3 rounded-2xl text-center transition border flex flex-col items-center justify-center cursor-pointer ${
                            imageExportScale === item.scale
                              ? 'bg-indigo-950 text-indigo-200 border-indigo-500 shadow-md ring-1 ring-indigo-500/40'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-850 hover:text-white'
                          }`}
                        >
                          <span className="text-sm sm:text-base font-black">{item.label}</span>
                          <span className="text-xs text-slate-300 mt-0.5 font-medium">{item.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Background Style */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                      🎨 배경 스타일
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setImageExportTransparent(false)}
                        className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex items-center space-x-2.5 cursor-pointer ${
                          !imageExportTransparent
                            ? 'bg-slate-800 text-slate-100 border-slate-500 shadow-md ring-1 ring-slate-500/30'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-[#0f172a] border border-slate-500 shrink-0" />
                        <span>기본 배경색 (#0f172a)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setImageExportTransparent(true)}
                        className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition border text-left flex items-center space-x-2.5 cursor-pointer ${
                          imageExportTransparent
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
                    <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                      🏷️ 저장 파일명 (자유롭게 수정 가능)
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={imageExportFileName}
                        onChange={(e) => setImageExportFileName(e.target.value)}
                        placeholder="예: 20101_김철수_1단계_작품"
                        className="w-full bg-slate-950 border border-slate-700 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-white rounded-2xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm font-bold pr-14 transition"
                      />
                      <span className="absolute right-4 text-xs sm:text-sm text-slate-500 font-mono pointer-events-none">
                        .png
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-950 px-6 sm:px-8 py-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-400 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span>기기 자체 메모리에서 즉시 렌더링되어 서버 요청 없이 1초 만에 다운로드됩니다.</span>
              </div>

              <div className="flex items-center space-x-3 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowImageExportModal(false)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-2xl text-xs sm:text-sm transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleDownloadImageExport}
                  disabled={!imageExportedPreviewData?.dataUrl || isImageExportLoading}
                  className="px-6 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black rounded-2xl text-xs sm:text-sm transition shadow-lg shadow-sky-950/50 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Download className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>💾 PNG 이미지 다운로드</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* In-App Notice Modal */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
    </div>
  );
};

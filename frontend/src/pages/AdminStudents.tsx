import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Student, Group, LiveStudentItem } from '../types';
import { Navbar } from '../components/Navbar';
import { NoticeModal, ConfirmModal, NoticeModalState, ConfirmModalState } from '../components/AppDialogModal';
import { 
  Users, 
  UserPlus, 
  Upload, 
  Trash2, 
  Edit2, 
  Search, 
  Check, 
  X, 
  AlertCircle,
  FileSpreadsheet,
  Download,
  Layers,
  Plus,
  Shuffle,
  ArrowRightLeft,
  CheckCircle2,
  LogOut,
  Radio,
  Sparkles,
  Lock,
  ShieldCheck,
  Laptop,
  FileText
} from 'lucide-react';
import { StudentDeviceDiagnosticsModal } from '../components/StudentDeviceDiagnosticsModal';

interface ParsedStudentRow {
  rowNum: number;
  student_number: string;
  name: string;
  group_name?: string;
  status: 'valid' | 'duplicate' | 'error';
  remark: string;
}

interface AdminStudentsProps {
  initialTab?: 'students' | 'groups';
}

const getSessionItem = <T,>(key: string, defaultValue: T): T => {
  try {
    const val = sessionStorage.getItem(key);
    if (val !== null && val !== undefined) {
      return JSON.parse(val);
    }
  } catch {}
  return defaultValue;
};

export const AdminStudents: React.FC<AdminStudentsProps> = ({ initialTab }) => {
  const [activeTab, setActiveTab] = useState<'students' | 'groups'>(() => {
    if (initialTab) return initialTab;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'groups') return 'groups';
    if (params.get('tab') === 'students') return 'students';
    return getSessionItem<'students' | 'groups'>('admin_students_activeTab', 'students');
  });

  const handleSwitchTab = (tab: 'students' | 'groups') => {
    setActiveTab(tab);
    try {
      sessionStorage.setItem('admin_students_activeTab', JSON.stringify(tab));
    } catch {}
    const url = new URL(window.location.href);
    url.pathname = '/admin/students';
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url.toString());
  };
  const [students, setStudents] = useState<Student[]>([]);
  const [liveStudents, setLiveStudents] = useState<LiveStudentItem[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [search, setSearch] = useState<string>(() => 
    getSessionItem<string>('admin_students_search', '')
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      sessionStorage.setItem('admin_students_search', JSON.stringify(search));
    } catch {}
  }, [search]);

  // In-App Dialog Modals
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  // Student Diagnostics Modal
  const [diagnosticsStudentId, setDiagnosticsStudentId] = useState<number | null>(null);

  // New Student Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newNumber, setNewNumber] = useState('');
  const [newNumberWarning, setNewNumberWarning] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newNameWarning, setNewNameWarning] = useState<string | null>(null);
  const [newGroupId, setNewGroupId] = useState<number | undefined>(undefined);

  // Edit Student Modal
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editNumber, setEditNumber] = useState('');
  const [editNumberWarning, setEditNumberWarning] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNameWarning, setEditNameWarning] = useState<string | null>(null);
  const [editGroupId, setEditGroupId] = useState<number | undefined>(undefined);
  const [editActive, setEditActive] = useState<boolean>(true);
  const [editMemo, setEditMemo] = useState<string>('');

  // CSV Import Modal & Validation State
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);

  // Tab 1: Student List Selection State
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);

  // Tab 2: Group Management Selection State (Completely Independent)
  const [selectedGroupStudentIds, setSelectedGroupStudentIds] = useState<number[]>([]);
  const [targetGroupId, setTargetGroupId] = useState<number | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [splitCount, setSplitCount] = useState(2);
  const [isSplitting, setIsSplitting] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = async () => {
    try {
      const [stuList, liveList, grpList] = await Promise.all([
        api.getAllStudents(),
        api.getLiveStudents(),
        api.getGroups(),
      ]);
      setStudents(stuList);
      setLiveStudents(liveList);
      setGroups(grpList);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || '데이터 로드 실패' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    const unsub = wsService.on('*', (event) => {
      if (event.type === 'student_connected') {
        if (event.student_id) {
          setLiveStudents((prev) => {
            const exists = prev.some((x) => x.student_id === event.student_id);
            if (exists) {
              return prev.map((x) => (x.student_id === event.student_id ? { ...x, online: true } : x));
            }
            return [...prev, { student_id: event.student_id, online: true } as any];
          });
        }
        api.getLiveStudents().then(setLiveStudents).catch(() => {});
      } else if (event.type === 'student_disconnected') {
        if (event.student_id) {
          setLiveStudents((prev) =>
            prev.map((x) => (x.student_id === event.student_id ? { ...x, online: false } : x))
          );
        }
        api.getLiveStudents().then(setLiveStudents).catch(() => {});
      } else if (
        event.type === 'student_run' ||
        event.type === 'student_submitted'
      ) {
        api.getLiveStudents().then(setLiveStudents).catch(() => {});
      }
    });

    return () => unsub();
  }, []);

  // Student Edit Memo Textarea Ref for smooth auto-scroll & focus
  const memoTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Live info map & Online status map
  const liveMap = new Map<number, LiveStudentItem>();
  const onlineMap = new Map<number, boolean>();
  liveStudents.forEach((ls) => {
    liveMap.set(ls.student_id, ls);
    onlineMap.set(ls.student_id, ls.online);
  });

  const handleOpenEditWithMemo = (s: Student) => {
    setEditingStudent(s);
    setEditNumber(s.student_number);
    setEditName(s.name);
    setEditGroupId(s.group_id || undefined);
    setEditActive(s.active);
    setEditMemo(s.memo || '');
    setTimeout(() => {
      if (memoTextareaRef.current) {
        memoTextareaRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        memoTextareaRef.current.focus();
      }
    }, 120);
  };

  const handleRequestCloseAddModal = () => {
    if (newNumber.trim() || newName.trim()) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 학생 추가 취소 확인',
        message: '입력 중인 학생 정보가 등록되지 않았습니다.\n등록하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (등록 안 함)',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowAddModal(false);
          setNewNumber('');
          setNewName('');
          setNewGroupId(undefined);
        }
      });
    } else {
      setShowAddModal(false);
    }
  };

  const handleRequestCloseEditModal = () => {
    if (!editingStudent) {
      setEditingStudent(null);
      return;
    }
    const isDirty = (
      editNumber.trim() !== editingStudent.student_number ||
      editName.trim() !== editingStudent.name ||
      (editGroupId || undefined) !== (editingStudent.group_id || undefined) ||
      editActive !== editingStudent.active ||
      editMemo.trim() !== (editingStudent.memo || '').trim()
    );
    if (isDirty) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ 학생 정보 수정 취소 확인',
        message: '수정 중인 학생 정보 또는 메모가 저장되지 않았습니다.\n저장하지 않고 닫으시겠습니까?',
        confirmText: '닫기 (저장 안 함)',
        cancelText: '계속 작성',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setEditingStudent(null);
        }
      });
    } else {
      setEditingStudent(null);
    }
  };

  const handleRequestCloseCsvModal = () => {
    if (csvFile || parsedRows.length > 0) {
      setConfirmModal({
        isOpen: true,
        title: '⚠️ CSV 명렬표 등록 취소 확인',
        message: '불러온 명렬표 데이터가 아직 DB에 최종 등록되지 않았습니다.\n창을 닫으시겠습니까?',
        confirmText: '닫기 (등록 취소)',
        cancelText: '계속 진행',
        isDestructive: true,
        onConfirm: () => {
          setConfirmModal(null);
          setShowCsvModal(false);
          setCsvFile(null);
          setParsedRows([]);
          setCsvErrors([]);
        }
      });
    } else {
      setShowCsvModal(false);
      setCsvFile(null);
      setParsedRows([]);
      setCsvErrors([]);
    }
  };

  // --- Input Handlers with Strict Validation ---
  const handleNewNumberChange = (val: string) => {
    let clean = val.replace(/[^0-9]/g, '');
    if (clean.length > 5) {
      clean = clean.slice(0, 5);
      setNewNumberWarning('학번은 5자리 숫자만 입력 가능합니다.');
    } else if (/[^0-9]/.test(val)) {
      setNewNumberWarning('학번은 숫자만 입력 가능합니다.');
    } else if (clean.length > 0 && clean.length < 5) {
      setNewNumberWarning('5자리 학번을 입력해주세요.');
    } else {
      setNewNumberWarning(null);
    }
    setNewNumber(clean);
  };

  const handleNewNameChange = (val: string) => {
    if (/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/.test(val)) {
      setNewNameWarning('이름은 한글 및 영문만 입력 가능합니다.');
      const clean = val.replace(/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/g, '');
      setNewName(clean);
    } else {
      setNewNameWarning(null);
      setNewName(val);
    }
  };

  const handleEditNumberChange = (val: string) => {
    let clean = val.replace(/[^0-9]/g, '');
    if (clean.length > 5) {
      clean = clean.slice(0, 5);
      setEditNumberWarning('학번은 5자리 숫자만 입력 가능합니다.');
    } else if (/[^0-9]/.test(val)) {
      setEditNumberWarning('학번은 숫자만 입력 가능합니다.');
    } else if (clean.length > 0 && clean.length < 5) {
      setEditNumberWarning('5자리 학번을 입력해주세요.');
    } else {
      setEditNumberWarning(null);
    }
    setEditNumber(clean);
  };

  const handleEditNameChange = (val: string) => {
    if (/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/.test(val)) {
      setEditNameWarning('이름은 한글 및 영문만 입력 가능합니다.');
      const clean = val.replace(/[^a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']/g, '');
      setEditName(clean);
    } else {
      setEditNameWarning(null);
      setEditName(val);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = newNumber.trim();
    const cleanNm = newName.replace(/\s+/g, ' ').trim();

    if (!cleanNum || !cleanNm) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '입력 확인',
        message: '학번과 이름을 모두 입력해주세요.',
      });
      return;
    }
    if (!/^\d{5}$/.test(cleanNum)) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '학번 형식 오류',
        message: '학번은 반드시 5자리 숫자여야 합니다. (예: 20101)',
      });
      return;
    }
    if (!/^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$/.test(cleanNm) || !/[a-zA-Z가-힣]/.test(cleanNm)) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '이름 형식 오류',
        message: '이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)',
      });
      return;
    }

    try {
      await api.createStudent({
        student_number: cleanNum,
        name: cleanNm,
        group_id: newGroupId,
      });
      setShowAddModal(false);
      setNewNumber('');
      setNewName('');
      setNewGroupId(undefined);
      setMessage({ type: 'success', text: `학생(${cleanNum} ${cleanNm})이 추가되었습니다.` });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '학생 추가 실패',
        message: err.message || '학생 추가 중 오류가 발생했습니다.',
      });
    }
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    const cleanNum = editNumber.trim();
    const cleanNm = editName.replace(/\s+/g, ' ').trim();

    if (!cleanNum || !cleanNm) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '입력 확인',
        message: '학번과 이름을 입력해주세요.',
      });
      return;
    }
    if (!/^\d{5}$/.test(cleanNum)) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '학번 형식 오류',
        message: '학번은 반드시 5자리 숫자여야 합니다. (예: 20101)',
      });
      return;
    }
    if (!/^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$/.test(cleanNm) || !/[a-zA-Z가-힣]/.test(cleanNm)) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '이름 형식 오류',
        message: '이름은 한글 또는 영문이 반드시 포함되어야 합니다. (숫자만으로는 등록 불가)',
      });
      return;
    }

    try {
      const updated = await api.updateStudent(editingStudent.id, {
        student_number: cleanNum,
        name: cleanNm,
        group_id: editGroupId || 0,
        active: editActive,
        memo: editMemo.trim(),
      });
      setStudents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingStudent(null);
      setMessage({
        type: 'success',
        text: `학생(${cleanNum} ${cleanNm}) 정보 및 선생님 메모가 저장되었습니다.`
      });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '학생 수정 실패',
        message: err.message || '학생 정보 수정 중 오류가 발생했습니다.',
      });
    }
  };


  const handleDeleteStudent = async (id: number, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: '학생 삭제 확인',
      message: `정말 ${name} 학생을 삭제하시겠습니까?\n※ 주의: 관련 실습 기록도 함께 삭제됩니다.`,
      confirmText: '삭제하기',
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.deleteStudent(id);
          setMessage({ type: 'success', text: '학생이 삭제되었습니다.' });
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '삭제 실패',
            message: err.message || '학생 삭제 중 오류가 발생했습니다.',
          });
        }
      }
    });
  };

  const handleForceLogoutStudent = async (studentId: number, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: '강제 로그아웃 확인',
      message: `정말 [${name}] 학생을 즉시 강제 로그아웃시키겠습니까?`,
      confirmText: '강제 로그아웃',
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.forceLogoutStudent(studentId);
          setMessage({ type: 'success', text: `[${name}] 학생에게 즉시 로그아웃 신호를 전송했습니다.` });
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '강제 로그아웃 실패',
            message: err.message || '강제 로그아웃 처리에 실패했습니다.',
          });
        }
      }
    });
  };

  const handleForceLogoutSelected = () => {
    if (selectedStudentIds.length === 0) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '선택된 학생 없음',
        message: '강제 로그아웃할 학생을 먼저 체크박스로 선택해주세요.',
      });
      return;
    }
    const count = selectedStudentIds.length;
    const selectedStudentsInfo = students.filter((s) => selectedStudentIds.includes(s.id));
    const onlineSelectedCount = selectedStudentsInfo.filter((s) => onlineMap.get(s.id)).length;
    const offlineSelectedCount = count - onlineSelectedCount;

    setConfirmModal({
      isOpen: true,
      title: '선택 학생 강제 로그아웃 확인',
      message: `선택한 ${count}명의 학생을 강제 로그아웃 처리하시겠습니까?\n\n• 실시간 접속 중: ${onlineSelectedCount}명 (즉시 접속 종료)\n• 미접속(오프라인): ${offlineSelectedCount}명 (기존 세션 토큰 무효화)`,
      details: selectedStudentsInfo.map((s) => `${s.student_number} ${s.name}`),
      detailsTitle: '강제 로그아웃 대상',
      confirmText: `${count}명 즉시 로그아웃`,
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const res = await api.batchForceLogoutStudents(selectedStudentIds);
          setNoticeModal({
            isOpen: true,
            type: res.failed_count > 0 ? 'warning' : 'info',
            title: '강제 로그아웃 처리 결과',
            message: `[강제 로그아웃 처리 완료]\n\n• 요청 학생: 총 ${res.total_requested}명\n• 실시간 접속 차단: ${res.online_logged_out_count}명 (화면 즉시 차단)\n• 오프라인 세션 만료: ${res.offline_cleared_count}명${res.failed_count > 0 ? `\n• 실패(미존재): ${res.failed_count}명` : ''}`,
            details: res.logged_out_names,
            detailsTitle: '로그아웃 완료 학생 명단',
          });
          setMessage({
            type: 'success',
            text: `총 ${res.total_requested}명 강제 로그아웃 처리 완료 (접속 중 ${res.online_logged_out_count}명 즉시 차단, 세션 ${res.offline_cleared_count}명 정리)`
          });
          setSelectedStudentIds([]);
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '강제 로그아웃 실패',
            message: err.message || '강제 로그아웃 처리에 실패했습니다.',
          });
        }
      }
    });
  };

  // --- Group Name Sanitizer (e.g. "'2-1'" -> "2-1") ---
  const normalizeExcelGroupName = (raw: string): string => {
    if (!raw) return '';
    return raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  };

  // --- CSV Template Download & Validation ---
  const handleDownloadCsvTemplate = () => {
    const csvContent = '학번,이름,그룹\n';
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'turtle_lab_students_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const processCsvFile = (file: File) => {
    setCsvFile(file);
    setParsedRows([]);
    setCsvErrors([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const buffer = evt.target?.result as ArrayBuffer;
      let text = '';
      try {
        // 1. Try strict UTF-8 (supports standard UTF-8 and UTF-8 with BOM)
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch (_) {
        try {
          // 2. Fallback to EUC-KR / CP949 for CSV files saved from Korean Microsoft Excel
          text = new TextDecoder('euc-kr').decode(buffer);
        } catch (_) {
          text = new TextDecoder('utf-8').decode(buffer);
        }
      }
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
      
      if (lines.length === 0) {
        setCsvErrors(['CSV 파일 내용이 비어있습니다.']);
        return;
      }

      const rows: ParsedStudentRow[] = [];
      const errs: string[] = [];
      const seenNumbers = new Set<string>();
      const existingNumbers = new Set(students.map((s) => s.student_number));

      const firstLine = lines[0].toLowerCase();
      // Smart delimiter detection (supports comma, tab from Hancell/Excel copy, and semicolon)
      let delimiter = ',';
      if (!lines[0].includes(',') && lines[0].includes('\t')) delimiter = '\t';
      else if (!lines[0].includes(',') && lines[0].includes(';')) delimiter = ';';

      const cleanField = (val: string) => {
        if (!val) return '';
        return val.trim().replace(/^['"]+|['"]+$/g, '').trim();
      };

      const hasHeader = firstLine.includes('student') || firstLine.includes('학번') || firstLine.includes('name') || firstLine.includes('이름');
      const startIdx = hasHeader ? 1 : 0;

      for (let i = startIdx; i < lines.length; i++) {
        const lineNum = i + 1;
        const parts = lines[i].split(delimiter).map(cleanField);
        const sNum = parts[0] || '';
        const sName = parts[1] ? parts[1].replace(/\s+/g, ' ').trim() : '';
        const rawGroup = parts[2] || '';
        const sGroup = normalizeExcelGroupName(rawGroup);

        let status: 'valid' | 'duplicate' | 'error' = 'valid';
        let remark = '정상 (등록 예정)';

        if (!sNum) {
          status = 'error';
          remark = '학번 누락';
          errs.push(`${lineNum}행: 학번이 비어있습니다.`);
        } else if (!/^\d{5}$/.test(sNum)) {
          status = 'error';
          remark = '학번 오류 (5자리 숫자만 가능)';
          errs.push(`${lineNum}행: 학번 '${sNum}'은(는) 5자리 숫자여야 합니다.`);
        } else if (seenNumbers.has(sNum)) {
          status = 'duplicate';
          remark = '파일 내 중복 (제외됨)';
        } else if (existingNumbers.has(sNum)) {
          status = 'duplicate';
          remark = '이미 등록된 학번 (제외됨)';
        } else if (!sName) {
          status = 'error';
          remark = '이름 누락';
          errs.push(`${lineNum}행: 이름이 비어있습니다.`);
        } else if (!/[a-zA-Z가-힣]/.test(sName)) {
          status = 'error';
          remark = '이름 오류 (한글/영문 필수)';
          errs.push(`${lineNum}행: 이름 '${sName}'에 한글 또는 영문이 반드시 포함되어야 합니다.`);
        } else if (!/^[a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ0-9\s\.\-_']+$/.test(sName)) {
          status = 'error';
          remark = '이름 오류 (특수문자 불가)';
          errs.push(`${lineNum}행: 이름 '${sName}'에 사용할 수 없는 특수문자가 포함되어 있습니다.`);
        }

        if (status === 'valid') {
          seenNumbers.add(sNum);
        }

        rows.push({
          rowNum: lineNum,
          student_number: sNum,
          name: sName,
          group_name: sGroup,
          status,
          remark,
        });
      }

      setParsedRows(rows);
      setCsvErrors(errs);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processCsvFile(file);
  };

  const handleConfirmBatchUpload = async () => {
    const validRows = parsedRows.filter((r) => r.status === 'valid');
    if (validRows.length === 0) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '등록 데이터 없음',
        message: '등록 가능한 정상 학생 데이터가 없습니다.\n5자리 학번 및 한글/영문 이름을 확인해주세요.',
      });
      return;
    }

    setIsImporting(true);
    try {
      const payload = validRows.map((r) => ({
        student_number: r.student_number,
        name: r.name,
        group_name: r.group_name || undefined,
      }));

      const res = await api.batchCreateStudents(payload);
      const duplicateCount = parsedRows.filter((r) => r.status === 'duplicate').length;
      const errorCount = parsedRows.filter((r) => r.status === 'error').length;
      
      let msgText = `총 ${res.created_count}명의 학생이 성공적으로 등록되었습니다.`;
      const excludedParts: string[] = [];
      if (duplicateCount > 0) {
        excludedParts.push(`동일 학번 ${duplicateCount}명`);
      }
      if (errorCount > 0) {
        excludedParts.push(`형식 오류 ${errorCount}명`);
      }
      if (excludedParts.length > 0) {
        msgText += ` (${excludedParts.join(', ')} 제외됨)`;
      }
      setMessage({ type: 'success', text: msgText });
      setShowCsvModal(false);
      setCsvFile(null);
      setParsedRows([]);
      setCsvErrors([]);
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '일괄 등록 실패',
        message: err.message || '일괄 등록 처리 중 오류가 발생했습니다.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  // --- Group Management Handlers ---
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await api.createGroup(newGroupName.trim());
      setNewGroupName('');
      setMessage({ type: 'success', text: '그룹이 생성되었습니다.' });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '그룹 생성 실패',
        message: err.message || '그룹 생성에 실패했습니다.',
      });
    }
  };

  const handleDeleteGroup = async (id: number, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: '그룹 삭제 확인',
      message: `정말 '${name}' 그룹을 삭제하시겠습니까?\n소속된 학생은 [그룹 미지정]으로 자동 변경됩니다.`,
      confirmText: '삭제하기',
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.deleteGroup(id);
          setMessage({ type: 'success', text: '그룹이 삭제되었습니다.' });
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '그룹 삭제 실패',
            message: err.message || '그룹 삭제에 실패했습니다.',
          });
        }
      }
    });
  };

  // --- Group Split Distribution Calculations ---
  const getDistributionBreakdown = (total: number, k: number) => {
    if (total < k || k <= 0) return '';
    const base = Math.floor(total / k);
    const remainder = total % k;
    const parts: string[] = [];
    for (let i = 0; i < k; i++) {
      const groupLabel = String.fromCharCode(65 + i);
      const count = i < remainder ? base + 1 : base;
      parts.push(`${groupLabel}: ${count}명`);
    }
    return parts.join(', ');
  };

  const activeStudents = students.filter((s) => s.active);
  const totalActiveCount = activeStudents.length;

  const maxGroups = Math.min(totalActiveCount, 8);
  const availableSplitCounts: number[] = [];
  if (totalActiveCount >= 2) {
    for (let i = 2; i <= maxGroups; i++) {
      availableSplitCounts.push(i);
    }
  }

  const handleRandomSplit = async () => {
    if (totalActiveCount < 2) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '학생 수 부족',
        message: '그룹 분배를 위해 최소 2명 이상의 활성 학생이 필요합니다.',
      });
      return;
    }
    const breakdown = getDistributionBreakdown(totalActiveCount, splitCount);
    setConfirmModal({
      isOpen: true,
      title: '무작위 그룹 균등 분배',
      message: `전체 ${totalActiveCount}명의 학생을 ${splitCount}개 그룹으로 무작위 균등 분배하시겠습니까?\n\n[예상 분배]\n${breakdown}`,
      confirmText: '분배 실행',
      cancelText: '취소',
      onConfirm: async () => {
        setIsSplitting(true);
        try {
          const res = await api.randomSplitStudents(splitCount);
          setMessage({ type: 'success', text: res.message });
          setSelectedGroupStudentIds([]);
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '랜덤 분배 실패',
            message: err.message || '무작위 그룹 분배에 실패했습니다.',
          });
        } finally {
          setIsSplitting(false);
        }
      }
    });
  };

  // --- Tab 1: Student List Handlers ---
  const toggleSelectAll = () => {
    if (filteredStudents.length === 0) return;
    const allFilteredSelected = filteredStudents.every((s) => selectedStudentIds.includes(s.id));
    if (allFilteredSelected) {
      const filteredIdSet = new Set(filteredStudents.map((s) => s.id));
      setSelectedStudentIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      const newIds = filteredStudents.map((s) => s.id);
      setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...newIds])));
    }
  };

  const toggleSelectStudent = (id: number) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedStudentIds.length === 0) return;
    const selectedStudentsInfo = students.filter((s) => selectedStudentIds.includes(s.id));
    setConfirmModal({
      isOpen: true,
      title: '선택 학생 일괄 삭제 확인',
      message: `정말 선택한 ${selectedStudentIds.length}명의 학생을 일괄 삭제하시겠습니까?\n※ 주의: 관련 실습 기록도 함께 삭제됩니다.`,
      details: selectedStudentsInfo.map((s) => `${s.student_number} ${s.name}`),
      detailsTitle: '삭제 대상 학생',
      confirmText: `${selectedStudentIds.length}명 삭제하기`,
      cancelText: '취소',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await Promise.all(selectedStudentIds.map((id) => api.deleteStudent(id)));
          setMessage({ type: 'success', text: `선택한 ${selectedStudentIds.length}명의 학생이 성공적으로 삭제되었습니다.` });
          setSelectedStudentIds([]);
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '일괄 삭제 실패',
            message: err.message || '일괄 삭제 처리 중 오류가 발생했습니다.',
          });
        }
      }
    });
  };

  const handleBulkSetAccess = (active: boolean) => {
    if (selectedStudentIds.length === 0) return;
    const count = selectedStudentIds.length;
    const title = active ? '실습실 로그인 일괄 허용' : '실습실 로그인 일괄 차단';
    const message = active
      ? `선택한 ${count}명의 학생 계정을 [🟢 로그인 허용(활성화)] 상태로 일괄 변경하시겠습니까?`
      : `선택한 ${count}명의 학생 계정을 [🔒 로그인 차단(보관/비활성화)] 상태로 일괄 변경하시겠습니까?\n※ 비활성화 시 현재 실습실에 접속 중인 해당 학생들은 안전하게 즉시 로그아웃 처리됩니다.`;

    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmText: `${count}명 ${active ? '허용하기' : '차단하기'}`,
      cancelText: '취소',
      isDestructive: !active,
      onConfirm: async () => {
        try {
          const res = await api.batchSetStudentsActive(selectedStudentIds, active);
          setMessage({
            type: 'success',
            text: `선택한 ${res.updated_count}명의 실습실 접근 권한이 [${active ? '🟢 로그인 허용' : '🔒 로그인 차단'}]으로 일괄 변경되었습니다.`
          });
          setSelectedStudentIds([]);
          fetchData();
        } catch (err: any) {
          setNoticeModal({
            isOpen: true,
            type: 'error',
            title: '권한 변경 실패',
            message: err.message || '실습실 접근 권한 일괄 변경 중 오류가 발생했습니다.',
          });
        }
      }
    });
  };

  // --- Tab 2: Group Management Selection & Handlers (Completely Isolated) ---
  const toggleSelectAllGroupStudents = () => {
    if (students.length === 0) return;
    if (selectedGroupStudentIds.length === students.length) {
      setSelectedGroupStudentIds([]);
    } else {
      setSelectedGroupStudentIds(students.map((s) => s.id));
    }
  };

  const toggleSelectGroupStudent = (id: number) => {
    setSelectedGroupStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectGroupBlock = (studentIds: number[]) => {
    if (studentIds.length === 0) return;
    const allSelected = studentIds.every((id) => selectedGroupStudentIds.includes(id));
    if (allSelected) {
      setSelectedGroupStudentIds((prev) => prev.filter((id) => !studentIds.includes(id)));
    } else {
      setSelectedGroupStudentIds((prev) => Array.from(new Set([...prev, ...studentIds])));
    }
  };

  const handleBatchMove = async () => {
    if (selectedGroupStudentIds.length === 0) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '선택 확인',
        message: '이동할 학생을 먼저 선택해주세요.',
      });
      return;
    }
    try {
      await api.batchMoveStudents(selectedGroupStudentIds, targetGroupId);
      setSelectedGroupStudentIds([]);
      setMessage({ type: 'success', text: '선택한 학생들의 그룹이 변경되었습니다.' });
      fetchData();
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '그룹 이동 실패',
        message: err.message || '그룹 이동 처리에 실패했습니다.',
      });
    }
  };

  const filteredStudents = students.filter((s) => {
    const q = search.toLowerCase();
    return s.student_number.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
  });

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col select-none">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col">
        {/* Top Header & Sub-Tab Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center space-x-2.5 tracking-tight">
              <Users className="w-7 h-7 text-indigo-400" />
              <span>학생 및 그룹 관리</span>
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              학생 계정 관리, 5자리 학번 검증 등록 및 그룹 자동 배정
            </p>
          </div>

          {/* Sub-Tab Switcher */}
          <div className="flex items-center bg-slate-900 border border-slate-800 p-1.5 rounded-xl shadow-sm">
            <button
              onClick={() => handleSwitchTab('students')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-black transition ${
                activeTab === 'students'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>학생 명단 관리 ({students.length}명)</span>
            </button>
            <button
              onClick={() => handleSwitchTab('groups')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-black transition ${
                activeTab === 'groups'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>그룹 관리 & 분할 ({groups.length}개)</span>
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`mb-6 p-4 rounded-xl text-sm font-bold flex items-center justify-between shadow-sm ${
              message.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                : 'bg-rose-950/80 text-rose-300 border border-rose-800'
            }`}
          >
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="p-1 hover:bg-slate-800 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* --- TAB 1: Student List Management --- */}
        {activeTab === 'students' && (
          <div className="flex-1 flex flex-col space-y-4">
            {/* Action & Search Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <div className="relative w-full sm:w-64 md:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="5자리 학번 또는 이름 검색..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-10 pr-8 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                      title="검색어 초기화"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* 선택 시 나타나는 일괄 관리 버튼 그룹 (검색창 바로 옆 좌측에 깔끔하게 정렬) */}
                {selectedStudentIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                    <span className="text-xs sm:text-sm text-indigo-300 font-bold bg-indigo-950/80 px-3 py-1.5 rounded-lg border border-indigo-800 shadow-sm flex items-center space-x-1">
                      <span>선택:</span>
                      <strong className="text-indigo-400 font-black">{selectedStudentIds.length}</strong>
                      <span>명</span>
                    </span>

                    <button
                      onClick={() => setSelectedStudentIds([])}
                      className="text-xs text-slate-400 hover:text-white underline cursor-pointer px-1.5 py-1 transition"
                    >
                      선택 해제
                    </button>

                    <button
                      onClick={handleBulkDeleteSelected}
                      className="flex items-center space-x-1.5 px-3 py-2 bg-rose-950/90 hover:bg-rose-900 text-rose-300 border border-rose-700 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="선택한 학생들을 영구 일괄 삭제합니다"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{selectedStudentIds.length}명 일괄 삭제</span>
                    </button>

                    <button
                      onClick={() => handleBulkSetAccess(true)}
                      className="flex items-center space-x-1.5 px-3 py-2 bg-emerald-950/90 hover:bg-emerald-900 text-emerald-300 border border-emerald-700 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="선택한 학생들의 실습실 접근 권한을 '로그인 허용'으로 일괄 변경합니다"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{selectedStudentIds.length}명 로그인 허용</span>
                    </button>

                    <button
                      onClick={() => handleBulkSetAccess(false)}
                      className="flex items-center space-x-1.5 px-3 py-2 bg-amber-950/90 hover:bg-amber-900 text-amber-300 border border-amber-700 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="선택한 학생들의 실습실 접근 권한을 '로그인 차단(보관)'으로 일괄 변경합니다"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>{selectedStudentIds.length}명 로그인 차단</span>
                    </button>

                    <button
                      onClick={handleForceLogoutSelected}
                      className="flex items-center space-x-1.5 px-3 py-2 bg-rose-950/90 hover:bg-rose-900 text-rose-300 border border-rose-700 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                      title="선택한 학생들을 즉시 강제 로그아웃시킵니다"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-400" />
                      <span>{selectedStudentIds.length}명 강제 로그아웃</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right Side Buttons (Anchored right without moving) */}
              <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
                <button
                  onClick={() => setShowCsvModal(true)}
                  className="flex items-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-bold rounded-lg border border-slate-700 transition shadow-sm"
                >
                  <Upload className="w-4 h-4 text-emerald-400" />
                  <span>CSV 일괄 검증 & 등록</span>
                </button>

                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center space-x-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black rounded-lg shadow-md transition"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>학생 개별 추가</span>
                </button>
              </div>
            </div>

            {/* Students Table */}
            <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm flex flex-col">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-200">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-xs font-bold border-b border-slate-800 tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4 w-24">
                        <div className="flex items-center space-x-2">
                          <input
                            type="checkbox"
                            checked={filteredStudents.length > 0 && filteredStudents.every((s) => selectedStudentIds.includes(s.id))}
                            onChange={toggleSelectAll}
                            className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer"
                            title="전체 학생 선택/해제"
                          />
                          <span>#</span>
                        </div>
                      </th>
                      <th className="py-3.5 px-4">학번</th>
                      <th className="py-3.5 px-4">이름</th>
                      <th className="py-3.5 px-4">배정 그룹</th>
                      <th className="py-3.5 px-4">실시간 접속</th>
                      <th className="py-3.5 px-4">계정 상태</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">실습 진도</th>
                      <th className="py-3.5 px-4">선생님 메모</th>
                      <th className="py-3.5 px-4 text-right">관리</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-500 text-sm">
                          등록된 학생이 없습니다.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((s, idx) => {
                        const isOnline = onlineMap.get(s.id) || false;
                        const isSelected = selectedStudentIds.includes(s.id);
                        return (
                          <tr
                            key={s.id}
                            onClick={() => toggleSelectStudent(s.id)}
                            className={`hover:bg-slate-800/50 transition cursor-pointer select-none ${
                              isSelected ? 'bg-indigo-950/30' : ''
                            }`}
                          >
                            <td className="py-3.5 px-4 text-slate-500 font-mono">
                              <div className="flex items-center space-x-2.5">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {}}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSelectStudent(s.id);
                                  }}
                                  className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer"
                                />
                                <span className="font-sans">{idx + 1}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-white text-base">
                              {s.student_number}
                            </td>
                            <td className="py-3.5 px-4 font-extrabold text-slate-100 text-base">
                              {s.name}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="px-3 py-1 rounded-md bg-slate-950 text-indigo-300 border border-slate-800 text-xs font-bold">
                                {s.group_name || '미지정'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {isOnline ? (
                                <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-950 text-emerald-300 border border-emerald-800">
                                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                  <span>접속 중</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-950 text-slate-500 border border-slate-800">
                                  <span className="w-2 h-2 rounded-full bg-slate-600" />
                                  <span>오프라인</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div
                                className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-black border shadow-sm select-none ${
                                  s.active
                                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/80'
                                    : 'bg-rose-950/80 text-rose-300 border-rose-700/80'
                                }`}
                                title={s.active ? '로그인 허용 (활성 상태) - 상태 변경은 우측 연필(수정) 버튼을 눌러주세요' : '로그인 차단 (비활성 상태) - 상태 변경은 우측 연필(수정) 버튼을 눌러주세요'}
                              >
                                {s.active ? (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>로그인 허용</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="w-3.5 h-3.5 text-rose-400" />
                                    <span>로그인 차단(보관)</span>
                                  </>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {(() => {
                                const liveInfo = liveMap.get(s.id);
                                if (!liveInfo || (liveInfo.passed_count === undefined && !liveInfo.current_lesson_title)) {
                                  return <span className="text-slate-600 text-xs">-</span>;
                                }
                                const passed = liveInfo.passed_count || 0;
                                const total = liveInfo.total_lessons_count || 0;
                                const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
                                return (
                                  <div className="flex flex-col space-y-0.5">
                                    <div className="flex items-center space-x-1.5 text-xs font-bold">
                                      <span className={passed > 0 ? 'text-cyan-300' : 'text-slate-400'}>
                                        {passed > 0 ? `${passed}단계 완료` : '실습 진행 중'}
                                      </span>
                                      {total > 0 && (
                                        <span className="text-[11px] text-slate-500 font-mono">
                                          ({passed}/{total}, {pct}%)
                                        </span>
                                      )}
                                    </div>
                                    {liveInfo.current_lesson_title && (
                                      <span className="text-[11px] text-slate-400 truncate max-w-[140px]" title={liveInfo.current_lesson_title}>
                                        {liveInfo.current_lesson_title}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-4 max-w-[280px]">
                              {s.memo ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEditWithMemo(s);
                                  }}
                                  className="w-full text-left py-1.5 px-2.5 rounded-lg bg-indigo-950/40 hover:bg-indigo-900/60 border border-indigo-800/60 hover:border-indigo-500 text-indigo-200 text-xs transition cursor-pointer flex items-center space-x-1.5 group max-w-full shadow-sm"
                                  title={`선생님 메모 (클릭하여 수정 / 전체 보기):\n${s.memo}`}
                                >
                                  <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0 group-hover:text-indigo-300" />
                                  <span className="truncate flex-1 font-medium">{s.memo}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEditWithMemo(s);
                                  }}
                                  className="text-xs text-slate-500 hover:text-indigo-300 transition flex items-center space-x-1 py-1 px-2 rounded hover:bg-slate-800/60 cursor-pointer"
                                  title="클릭하여 학생 특이사항 메모 작성"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>메모 추가</span>
                                </button>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDiagnosticsStudentId(s.id);
                                }}
                                className="p-2 rounded-lg bg-cyan-950/60 hover:bg-cyan-900 text-cyan-300 transition border border-cyan-800 cursor-pointer shadow-sm"
                                title="📋 기기 식별 UUID, 하드웨어 스펙 및 네트워크·실습 정밀 진단"
                              >
                                <Laptop className="w-4 h-4 pointer-events-none" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleForceLogoutStudent(s.id, s.name);
                                }}
                                className="p-2 rounded-lg bg-amber-950/60 hover:bg-amber-900 text-amber-300 transition border border-amber-800 cursor-pointer shadow-sm"
                                title="해당 학생 즉시 강제 로그아웃"
                              >
                                <LogOut className="w-4 h-4 pointer-events-none" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingStudent(s);
                                  setEditNumber(s.student_number);
                                  setEditName(s.name);
                                  setEditGroupId(s.group_id || undefined);
                                  setEditActive(s.active);
                                  setEditMemo(s.memo || '');
                                }}
                                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition border border-slate-700 cursor-pointer shadow-sm"
                                title="학생 정보 및 로그인 권한 수정"
                              >
                                <Edit2 className="w-4 h-4 pointer-events-none" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteStudent(s.id, s.name);
                                }}
                                className="p-2 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 transition border border-rose-800 cursor-pointer shadow-sm"
                                title="학생 계정 영구 삭제"
                              >
                                <Trash2 className="w-4 h-4 pointer-events-none" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 2: Group Management & Split --- */}
        {activeTab === 'groups' && (
          <div className="flex-1 flex flex-col space-y-6">
            {/* Top Control Cards: Group Creation & Random Split */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Create Group Box */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
                <h3 className="text-base font-black text-white mb-3 flex items-center space-x-2">
                  <Plus className="w-5 h-5 text-indigo-400" />
                  <span>새 그룹 추가</span>
                </h3>
                <form onSubmit={handleCreateGroup} className="flex gap-3">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="예: A그룹, B그룹, 심화반"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black rounded-lg transition shadow-md shrink-0"
                  >
                    추가
                  </button>
                </form>
              </div>

              {/* Random Split Box */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
                <h3 className="text-base font-black text-white mb-3 flex items-center space-x-2">
                  <Shuffle className="w-5 h-5 text-indigo-400" />
                  <span>균등 무작위 자동 분할</span>
                </h3>
                {totalActiveCount < 2 ? (
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs text-amber-400 font-semibold flex items-center space-x-2">
                    <span>⚠ 등록된 활성 학생이 2명 이상이어야 분배할 수 있습니다 (현재: {totalActiveCount}명).</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center space-x-2">
                      <span className="text-sm text-slate-300 font-medium shrink-0">분할 그룹 수:</span>
                      <select
                        value={splitCount}
                        onChange={(e) => setSplitCount(parseInt(e.target.value, 10))}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {availableSplitCounts.map((k) => (
                          <option key={k} value={k}>
                            {k}개 그룹 ({getDistributionBreakdown(totalActiveCount, k)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={handleRandomSplit}
                      disabled={isSplitting}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black rounded-lg transition shadow-md disabled:opacity-50"
                    >
                      {isSplitting ? '분배 중...' : '자동 분할 실행'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Batch Move Action Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center space-x-2.5 cursor-pointer bg-slate-950 px-3.5 py-2 rounded-lg border border-slate-800 hover:border-slate-700 transition">
                  <input
                    type="checkbox"
                    checked={students.length > 0 && selectedGroupStudentIds.length === students.length}
                    onChange={toggleSelectAllGroupStudents}
                    className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer"
                  />
                  <span className="text-white font-black text-xs sm:text-sm">전체 학생 선택</span>
                </label>

                <div className="text-xs sm:text-sm text-slate-300 font-bold flex items-center space-x-2">
                  <span>선택된 학생: <strong className="text-indigo-400 font-black text-sm sm:text-base">{selectedGroupStudentIds.length}</strong> / {students.length}명</span>
                  {selectedGroupStudentIds.length > 0 && (
                    <button
                      onClick={() => setSelectedGroupStudentIds([])}
                      className="text-xs text-slate-400 hover:text-white underline pl-1 cursor-pointer"
                    >
                      (선택 초기화)
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs sm:text-sm text-slate-400 font-bold">이동 대상 그룹:</span>
                <select
                  value={targetGroupId === null ? '' : targetGroupId}
                  onChange={(e) => setTargetGroupId(e.target.value === '' ? null : parseInt(e.target.value, 10))}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="">미지정 (그룹 해제)</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleBatchMove}
                  disabled={selectedGroupStudentIds.length === 0}
                  className="flex items-center space-x-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-lg transition disabled:opacity-40 shadow-md cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>{selectedGroupStudentIds.length > 0 ? `${selectedGroupStudentIds.length}명 일괄 이동` : '일괄 이동'}</span>
                </button>
              </div>
            </div>

            {/* Groups Grid with Assigned Students - Uniform Equal Height Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
              {groups.map((grp) => {
                const groupStudents = students.filter((s) => s.group_id === grp.id);
                const isAllGroupSelected = groupStudents.length > 0 && groupStudents.every((s) => selectedGroupStudentIds.includes(s.id));
                return (
                  <div
                    key={grp.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between h-full min-h-[200px] hover:border-slate-700 transition"
                  >
                    {/* Top Group Title Bar */}
                    <div className="p-3.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between shrink-0">
                      <div className="flex items-center space-x-2 min-w-0 pr-2">
                        <span className="w-3 h-3 rounded-full bg-indigo-500 shadow-sm shrink-0" />
                        <h4 className="font-extrabold text-white text-sm truncate">{grp.name}</h4>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <span className="text-xs bg-indigo-950 px-2 py-0.5 rounded-lg text-indigo-300 font-bold border border-indigo-800">
                          {groupStudents.length}명
                        </span>
                        <button
                          onClick={() => handleDeleteGroup(grp.id, grp.name)}
                          className="p-1 text-slate-500 hover:text-rose-400 rounded transition"
                          title="그룹 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Group Content Body */}
                    {groupStudents.length > 0 ? (
                      <div className="flex flex-col flex-1 p-3">
                        <div className="p-2 bg-indigo-950/70 border border-indigo-700/80 rounded-xl flex items-center justify-between shadow-inner mb-2 shrink-0">
                          <label className="flex items-center space-x-2 cursor-pointer w-full">
                            <input
                              type="checkbox"
                              checked={isAllGroupSelected}
                              onChange={() => toggleSelectGroupBlock(groupStudents.map((s) => s.id))}
                              className="rounded border-indigo-400 text-indigo-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer accent-indigo-500"
                            />
                            <span className="text-indigo-200 text-xs font-black flex items-center space-x-1 truncate">
                              <span>📌 [{grp.name}] 전체 선택</span>
                              <span className="text-indigo-400 font-normal">({groupStudents.length}명)</span>
                            </span>
                          </label>
                        </div>

                        {/* Students list */}
                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1 flex-1">
                          {groupStudents.map((s) => (
                            <label
                              key={s.id}
                              className={`flex items-center space-x-2 p-1.5 rounded-lg border text-xs font-medium cursor-pointer transition ${
                                selectedGroupStudentIds.includes(s.id)
                                  ? 'bg-indigo-950/60 border-indigo-600 text-white'
                                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/60'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selectedGroupStudentIds.includes(s.id)}
                                onChange={() => toggleSelectGroupStudent(s.id)}
                                className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer shrink-0"
                              />
                              <span className="font-mono font-bold text-indigo-300">{s.student_number}</span>
                              <span className="font-bold truncate text-white">{s.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="m-3 flex-1 flex items-center justify-center p-4 bg-slate-950/60 text-slate-500 text-xs text-center rounded-xl border border-slate-800/80">
                        배정된 학생이 없습니다
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Unassigned Students Group Card */}
              {(() => {
                const unassignedStudents = students.filter((s) => !s.group_id);
                const isAllUnassignedSelected = unassignedStudents.length > 0 && unassignedStudents.every((s) => selectedGroupStudentIds.includes(s.id));
                return (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between h-full min-h-[200px] hover:border-slate-700 transition">
                    <div className="p-3.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between shrink-0">
                      <div className="flex items-center space-x-2 min-w-0 pr-2">
                        <span className="w-3 h-3 rounded-full bg-slate-500 shrink-0" />
                        <h4 className="font-extrabold text-slate-300 text-sm truncate">미지정 학생</h4>
                      </div>
                      <span className="text-xs bg-slate-950 px-2 py-0.5 rounded-lg text-slate-400 font-bold border border-slate-800 shrink-0">
                        {unassignedStudents.length}명
                      </span>
                    </div>

                    {unassignedStudents.length > 0 ? (
                      <div className="flex flex-col flex-1 p-3">
                        <div className="p-2 bg-slate-950 border border-slate-700 rounded-xl flex items-center justify-between shadow-inner mb-2 shrink-0">
                          <label className="flex items-center space-x-2 cursor-pointer w-full">
                            <input
                              type="checkbox"
                              checked={isAllUnassignedSelected}
                              onChange={() => toggleSelectGroupBlock(unassignedStudents.map((s) => s.id))}
                              className="rounded border-slate-600 text-indigo-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span className="text-slate-200 text-xs font-black flex items-center space-x-1 truncate">
                              <span>📌 [미지정] 전체 선택</span>
                              <span className="text-slate-400 font-normal">({unassignedStudents.length}명)</span>
                            </span>
                          </label>
                        </div>

                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1 flex-1">
                          {unassignedStudents.map((s) => (
                            <label
                              key={s.id}
                              className={`flex items-center space-x-2 p-1.5 rounded-lg border text-xs font-medium cursor-pointer transition ${
                                selectedGroupStudentIds.includes(s.id)
                                  ? 'bg-indigo-950/60 border-indigo-600 text-white'
                                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/60'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selectedGroupStudentIds.includes(s.id)}
                                onChange={() => toggleSelectGroupStudent(s.id)}
                                className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer shrink-0"
                              />
                              <span className="font-mono font-bold text-slate-400">{s.student_number}</span>
                              <span className="font-bold truncate text-white">{s.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="m-3 flex-1 flex items-center justify-center p-4 bg-slate-950/60 text-slate-500 text-xs text-center rounded-xl border border-slate-800/80">
                        미지정 학생이 없습니다
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </main>

      {/* Add Student Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <UserPlus className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">새 학생 개별 등록</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">5자리 숫자 학번과 한글/영문 이름을 입력합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseAddModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <form onSubmit={handleCreateStudent} className="flex-1 flex flex-col overflow-hidden min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-300">
                      학번 (5자리 숫자)
                    </label>
                    {newNumberWarning && (
                      <span className="text-[11px] font-bold text-amber-400 animate-pulse">⚠ {newNumberWarning}</span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={5}
                    required
                    value={newNumber}
                    onChange={(e) => handleNewNumberChange(e.target.value)}
                    placeholder="예: 20101 (5자리 숫자만)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">* 학번은 5자리 숫자만 등록할 수 있습니다.</p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-300">이름 (한글/영문)</label>
                    {newNameWarning && (
                      <span className="text-[11px] font-bold text-amber-400 animate-pulse">⚠ {newNameWarning}</span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => handleNewNameChange(e.target.value)}
                    placeholder="예: 김민수"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">그룹 배정 (선택)</label>
                  <select
                    value={newGroupId || ''}
                    onChange={(e) => setNewGroupId(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="">미지정</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Modal Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 sm:py-3.5 border-t border-slate-800 flex items-center justify-end space-x-2.5 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseAddModal}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 sm:px-6 sm:py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                >
                  등록하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <Edit2 className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">학생 정보 수정</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">5자리 학번, 이름 및 소속 그룹을 변경합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseEditModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <form onSubmit={handleUpdateStudent} className="flex-1 flex flex-col overflow-hidden min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-300">학번 (5자리 숫자)</label>
                    {editNumberWarning && (
                      <span className="text-[11px] font-bold text-amber-400 animate-pulse">⚠ {editNumberWarning}</span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={5}
                    required
                    value={editNumber}
                    onChange={(e) => handleEditNumberChange(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-300">이름 (한글/영문)</label>
                    {editNameWarning && (
                      <span className="text-[11px] font-bold text-amber-400 animate-pulse">⚠ {editNameWarning}</span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => handleEditNameChange(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">그룹 배정</label>
                  <select
                    value={editGroupId || ''}
                    onChange={(e) => setEditGroupId(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="">미지정</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-300 mb-1.5">실습실 로그인 접근 권한</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setEditActive(true)}
                      className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border font-bold text-xs sm:text-sm transition ${
                        editActive
                          ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/30'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>🟢 로그인 허용 (활성)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditActive(false)}
                      className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border font-bold text-xs sm:text-sm transition ${
                        !editActive
                          ? 'bg-rose-950/80 border-rose-500 text-rose-300 ring-2 ring-rose-500/30'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-rose-400" />
                      <span>🔒 로그인 차단 (명단 보관)</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                    * [로그인 차단] 상태인 학생은 명단에는 남아있지만 실습실에 로그인할 수 없으며, 접근 제한 안내가 표시됩니다.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-300 flex items-center space-x-1.5">
                      <FileText className="w-4 h-4 text-indigo-400" />
                      <span>선생님 메모 (학생 특이사항 / 지도 기록)</span>
                    </label>
                    <span className={`text-[11px] font-mono font-bold ${editMemo.length >= 550 ? 'text-amber-400' : 'text-slate-400'}`}>
                      {editMemo.length} / 600자
                    </span>
                  </div>
                  <textarea
                    ref={memoTextareaRef}
                    rows={3}
                    maxLength={600}
                    value={editMemo}
                    onChange={(e) => setEditMemo(e.target.value)}
                    placeholder="학생 특이사항이나 지도 내용, 진도 주의사항 등을 메모하세요. (최대 600자)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium resize-none leading-relaxed"
                  />
                </div>
              </div>

              {/* Modal Footer - Fixed */}
              <div className="px-5 sm:px-6 py-3 sm:py-3.5 border-t border-slate-800 flex items-center justify-end space-x-2.5 shrink-0 bg-slate-950/80">
                <button
                  type="button"
                  onClick={handleRequestCloseEditModal}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 sm:px-6 sm:py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition"
                >
                  수정 완료
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header - Fixed */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 shrink-0 bg-slate-900">
              <div className="flex items-center space-x-3">
                <div className="p-2 sm:p-2.5 bg-emerald-600/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                  <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">학생 명단 CSV 일괄 검증 & 등록</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">5자리 학번과 한글/영문 이름을 일괄 검증하여 등록합니다.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestCloseCsvModal}
                className="text-slate-400 hover:text-white p-1.5 sm:p-2 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
              {/* Top 2-Column Grid: Download/Upload on Left, Excel & Group Guidance on Right */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: Template Download & File Select */}
                <div className="space-y-3">
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-white">빈 표준 양식 다운로드</h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        열 구성: <code className="bg-slate-900 px-1.5 py-0.5 rounded text-emerald-400 font-mono font-bold">학번(5자리),이름,그룹</code>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-bold rounded-xl border border-slate-700 transition shadow-sm w-full"
                    >
                      <Download className="w-4 h-4 text-cyan-400" />
                      <span>표준 CSV 다운로드</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      작성한 CSV 파일 업로드
                    </label>
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingCsv(true);
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingCsv(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingCsv(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingCsv(false);
                        const files = e.dataTransfer.files;
                        if (files && files.length > 0) {
                          const file = files[0];
                          if (!file.name.toLowerCase().endsWith('.csv')) {
                            setNoticeModal({
                              isOpen: true,
                              type: 'warning',
                              title: '파일 형식 안내',
                              message: 'CSV 확장자(.csv) 파일만 업로드 가능합니다.',
                            });
                            return;
                          }
                          processCsvFile(file);
                        }
                      }}
                      onClick={() => document.getElementById('csv-file-input')?.click()}
                      className={`relative border-2 border-dashed rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200 select-none ${
                        isDraggingCsv
                          ? 'border-cyan-400 bg-cyan-950/60 scale-[1.02] shadow-xl ring-2 ring-cyan-500/60'
                          : csvFile
                          ? 'border-emerald-500/80 bg-emerald-950/20 hover:bg-emerald-950/30'
                          : 'border-slate-700 bg-slate-950 hover:border-indigo-500/70 hover:bg-slate-900/60'
                      }`}
                    >
                      <input
                        id="csv-file-input"
                        type="file"
                        accept=".csv"
                        onChange={handleCsvFileChange}
                        className="hidden"
                      />

                      {csvFile ? (
                        <div className="flex flex-col items-center space-y-1.5">
                          <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-700/80 flex items-center justify-center text-emerald-400 shadow-sm">
                            <FileSpreadsheet className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-emerald-300">
                              {csvFile.name}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                              {(csvFile.size / 1024).toFixed(1)} KB • 정상 파싱 완료 (클릭하거나 파일을 다시 끌어놓아 변경)
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center space-y-1.5">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                            isDraggingCsv ? 'bg-cyan-600 text-white shadow-md' : 'bg-slate-900 border border-slate-800 text-slate-400'
                          }`}>
                            <Upload className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-slate-200">
                              {isDraggingCsv ? '📂 여기에 파일을 놓아주세요!' : 'CSV 파일을 여기로 드래그 앤 드롭 하거나 클릭'}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              .csv 파일 지원 (컴퓨터에서 마우스로 끌어다 놓으세요)
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: CSV Format Rules & Excel Group Name Tip Card */}
                <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl flex flex-col justify-start space-y-3 text-xs text-slate-200 shadow-sm">
                  <div className="flex items-center space-x-2 text-indigo-300 font-bold text-sm pb-2 border-b border-slate-800">
                    <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>CSV 작성 규칙 및 엑셀 팁</span>
                  </div>

                  <div className="space-y-2 text-[11px] sm:text-xs leading-relaxed text-slate-300">
                    <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800">
                      <p className="font-bold text-slate-200 mb-1">📋 항목별 필수 입력 기준</p>
                      <ul className="space-y-1 text-slate-400">
                        <li>• <strong className="text-slate-200">학번</strong>: 5자리 숫자 (예: <code className="text-indigo-300 font-mono">20101</code>)</li>
                        <li>• <strong className="text-slate-200">이름</strong>: 한글 또는 영문 필수 (예: <code className="text-indigo-300">김민수</code>, <code className="text-indigo-300">Alice</code>)</li>
                        <li>• <strong className="text-slate-200">그룹</strong>: 선택 사항 (비워두면 '미지정' 처리)</li>
                      </ul>
                    </div>

                    <div className="p-3 bg-indigo-950/40 rounded-xl border border-indigo-800/60">
                      <p className="font-bold text-indigo-300 mb-1">✏️ 엑셀(Excel) '2-1' 분반 입력 팁</p>
                      <p className="text-slate-300">
                        엑셀에서 분반 입력 시 <code className="text-emerald-300 font-mono font-bold">'2-1</code> (앞에 작은따옴표)을 붙여 입력하시면, 엑셀의 날짜 자동 변환 방지와 함께 원하는 그룹명 그대로 정확히 등록됩니다.
                      </p>
                    </div>
                  </div>
                </div>
              </div>


              {parsedRows.length > 0 && (() => {
                const validCount = parsedRows.filter((r) => r.status === 'valid').length;
                const duplicateCount = parsedRows.filter((r) => r.status === 'duplicate').length;
                const errorCount = parsedRows.filter((r) => r.status === 'error').length;

                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 bg-slate-950 border border-slate-800 rounded-xl mb-3 shadow-inner">
                      <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
                        <span className="text-slate-300">총 감지: <strong className="text-white font-black">{parsedRows.length}</strong>명</span>
                        <span className="text-emerald-400">✓ 등록 가능: <strong className="font-black">{validCount}</strong>명</span>
                        {duplicateCount > 0 && (
                          <span className="text-rose-400">✕ 제외: <strong className="font-black">{duplicateCount}</strong>명</span>
                        )}
                        {errorCount > 0 && (
                          <span className="text-amber-400">⚠ 형식 오류: <strong className="font-black">{errorCount}</strong>명</span>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-inner">
                      <table className="w-full text-left text-sm text-slate-200">
                        <thead className="bg-slate-900 text-slate-400 font-bold border-b border-slate-800 sticky top-0 z-10">
                          <tr>
                            <th className="py-3 px-4 w-14">#</th>
                            <th className="py-3 px-4">학번</th>
                            <th className="py-3 px-4">이름</th>
                            <th className="py-3 px-4">배정 그룹</th>
                            <th className="py-3 px-4">검증 상태</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 font-mono">
                          {parsedRows.map((r, i) => (
                            <tr
                              key={i}
                              className={
                                r.status === 'duplicate'
                                  ? 'bg-rose-950/20 hover:bg-rose-950/30'
                                  : r.status === 'error'
                                  ? 'bg-amber-950/20 hover:bg-amber-950/30'
                                  : 'hover:bg-slate-900/50'
                              }
                            >
                              <td className="py-2.5 px-4 text-slate-500 font-sans">{r.rowNum}</td>
                              <td className="py-2.5 px-4 font-bold text-white text-base">{r.student_number}</td>
                              <td className="py-2.5 px-4 font-sans font-bold text-slate-200 text-base">{r.name}</td>
                              <td className="py-2.5 px-4 text-indigo-300 font-semibold">{r.group_name || '미지정'}</td>
                              <td className="py-2.5 px-4 font-sans text-xs sm:text-sm">
                                {r.status === 'duplicate' ? (
                                  <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 font-bold">
                                    동일하여 제외함
                                  </span>
                                ) : r.status === 'error' ? (
                                  <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-bold">
                                    ⚠ {r.remark}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
                                    ✓ 정상
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-5 sm:px-6 py-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 bg-slate-950/80">
              {(() => {
                const validCount = parsedRows.filter((r) => r.status === 'valid').length;
                return (
                  <>
                    <span className="text-xs sm:text-sm text-slate-300 font-semibold">
                      {parsedRows.length > 0 ? `등록 예정: ${validCount}명` : 'CSV 파일을 선택해주세요'}
                    </span>

                    <div className="flex items-center space-x-2.5">
                      <button
                        type="button"
                        onClick={handleRequestCloseCsvModal}
                        className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-400 hover:text-white rounded-xl transition"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmBatchUpload}
                        disabled={!csvFile || validCount === 0 || isImporting}
                        className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition disabled:opacity-40"
                      >
                        {isImporting ? '등록 처리 중...' : `등록 완료하기 (${validCount}명 등록)`}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Student Device Diagnostics Modal */}
      <StudentDeviceDiagnosticsModal
        isOpen={!!diagnosticsStudentId}
        studentId={diagnosticsStudentId}
        onClose={() => setDiagnosticsStudentId(null)}
        onForceLogout={(id, name) => handleForceLogoutStudent(id, name)}
      />

      {/* In-App Dialog Modals */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
      <ConfirmModal modal={confirmModal} onClose={() => setConfirmModal(null)} />
    </div>
  );
};

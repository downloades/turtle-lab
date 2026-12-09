import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Group, Student } from '../types';
import { Navbar } from '../components/Navbar';
import { NoticeModal, ConfirmModal, NoticeModalState, ConfirmModalState } from '../components/AppDialogModal';
import { 
  Layers, 
  Plus, 
  Trash2, 
  Shuffle, 
  ArrowRightLeft, 
  CheckCircle2, 
  X,
  Users,
  Check
} from 'lucide-react';

export const AdminGroups: React.FC = () => {
  const [groups, setGroups] = useState<Group[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [targetGroupId, setTargetGroupId] = useState<number | null>(null);
  
  // Create Group
  const [newGroupName, setNewGroupName] = useState('');
  
  // Random Split
  const [splitCount, setSplitCount] = useState(2);
  const [isSplitting, setIsSplitting] = useState(false);
  
  // In-App Dialog Modals
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = async () => {
    try {
      const [grpList, stuList] = await Promise.all([
        api.getGroups(),
        api.getAllStudents(),
      ]);
      setGroups(grpList);
      setStudents(stuList);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || '데이터 로드 실패' });
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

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

  const handleBatchMove = async () => {
    if (selectedStudentIds.length === 0) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '선택 확인',
        message: '이동할 학생을 먼저 선택해주세요.',
      });
      return;
    }
    try {
      await api.batchMoveStudents(selectedStudentIds, targetGroupId);
      setSelectedStudentIds([]);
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

  useEffect(() => {
    if (totalActiveCount >= 2 && !availableSplitCounts.includes(splitCount)) {
      setSplitCount(2);
    }
  }, [totalActiveCount]);

  const handleRandomSplit = async () => {
    if (totalActiveCount < 2) {
      setNoticeModal({
        isOpen: true,
        type: 'warning',
        title: '학생 수 부족',
        message: '그룹 분배를 위해 최소 2명 이상의 학생이 등록되어 있어야 합니다.',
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

  const toggleSelectStudent = (id: number) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedStudentIds.length === students.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(students.map((s) => s.id));
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col select-none">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center space-x-2.5 tracking-tight">
            <Layers className="w-7 h-7 text-indigo-400 shrink-0" />
            <span>학생 그룹 관리</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            수업 운영을 위해 학생들을 A그룹/B그룹 등 유연하게 분할 및 일괄 배정합니다.
          </p>
        </div>

        {message && (
          <div
            className={`mb-6 p-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-between shadow-sm ${
              message.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                : 'bg-rose-950/80 text-rose-300 border border-rose-800'
            }`}
          >
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="p-1 hover:bg-slate-800 rounded transition">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top Control Cards: Group Creation & Random Split */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-6">
          {/* Create Group Box */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-black text-white mb-2 flex items-center space-x-2">
                <Plus className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>새 그룹 추가</span>
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                학급 분반 또는 프로젝트 팀 구분을 위한 새 그룹을 생성합니다.
              </p>
            </div>
            <form onSubmit={handleCreateGroup} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="예: C그룹, 심화반, 1모둠"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
              />
              <button
                type="submit"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold rounded-xl transition shadow-md whitespace-nowrap shrink-0"
              >
                그룹 생성
              </button>
            </form>
          </div>

          {/* Random Split Box */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-black text-white mb-2 flex items-center space-x-2">
                <Shuffle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>전체 학생 무작위 N개 그룹 균등 분배</span>
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                등록된 활성 학생들을 지정한 개수의 그룹으로 자동 분할 배정합니다.
              </p>
            </div>
            {totalActiveCount < 2 ? (
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-amber-400 font-medium flex items-center space-x-2">
                <span>⚠ 등록된 활성 학생이 2명 이상이어야 분배할 수 있습니다 (현재: {totalActiveCount}명).</span>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center space-x-2 text-xs sm:text-sm text-slate-300 flex-1">
                  <span className="font-bold shrink-0">그룹 수:</span>
                  <select
                    value={splitCount}
                    onChange={(e) => setSplitCount(parseInt(e.target.value, 10))}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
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
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold rounded-xl transition shadow-md disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSplitting ? '분배 중...' : '랜덤 분배 실행'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Existing Groups Overview Cards */}
        <div className="mb-6">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
            생성된 그룹 목록 ({groups.length}개)
          </h3>
          <div className="flex flex-wrap gap-3.5">
            {groups.length === 0 ? (
              <div className="text-xs text-slate-500 py-3">생성된 그룹이 없습니다. 상단에서 새 그룹을 추가해주세요.</div>
            ) : (
              groups.map((g) => {
                const memberCount = students.filter((s) => s.group_id === g.id && s.active).length;
                return (
                  <div
                    key={g.id}
                    className="w-full sm:w-64 max-w-xs bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between shadow-sm hover:border-slate-700 transition"
                  >
                    <div className="min-w-0 pr-2">
                      <h4 className="text-sm font-black text-white truncate">{g.name}</h4>
                      <p className="text-xs text-indigo-300 font-semibold mt-0.5">소속: {memberCount}명</p>
                    </div>
                    <button
                      onClick={() => handleDeleteGroup(g.id, g.name)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition shrink-0"
                      title="그룹 삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Batch Student Assignment Section */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col flex-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div className="flex items-center space-x-3">
              <label className="flex items-center space-x-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedStudentIds.length === students.length && students.length > 0}
                  onChange={toggleSelectAll}
                  className="rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer accent-indigo-500"
                />
                <span className="text-xs sm:text-sm font-black text-white">
                  전체 선택 <span className="text-indigo-400 font-normal">({selectedStudentIds.length}/{students.length}명)</span>
                </span>
              </label>
            </div>

            <div className="flex items-center space-x-2.5">
              <select
                value={targetGroupId || ''}
                onChange={(e) => setTargetGroupId(e.target.value ? parseInt(e.target.value, 10) : null)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">미지정으로 이동</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}(으)로 이동
                  </option>
                ))}
              </select>

              <button
                onClick={handleBatchMove}
                disabled={selectedStudentIds.length === 0}
                className="flex items-center space-x-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs sm:text-sm font-black rounded-xl transition shadow-md whitespace-nowrap shrink-0"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{selectedStudentIds.length > 0 ? `${selectedStudentIds.length}명 일괄 이동` : '일괄 이동'}</span>
              </button>
            </div>
          </div>

          {/* Student Cards (Compact card width so 1 or 2 students stay a neat standard size) */}
          <div className="mt-4 flex flex-wrap gap-3 overflow-y-auto max-h-[500px] p-1">
            {students.length === 0 ? (
              <div className="w-full py-12 text-center text-slate-500 text-xs sm:text-sm">
                등록된 학생이 없습니다. [학생 관리] 메뉴에서 학생을 먼저 추가해주세요.
              </div>
            ) : (
              students.map((s) => {
                const isSelected = selectedStudentIds.includes(s.id);
                return (
                  <div
                    key={s.id}
                    onClick={() => toggleSelectStudent(s.id)}
                    className={`w-full sm:w-[240px] max-w-xs p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between shadow-sm select-none ${
                      isSelected
                        ? 'bg-indigo-950/90 border-indigo-500 ring-2 ring-indigo-500/50 text-white shadow-indigo-950/50'
                        : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex flex-col space-y-1 min-w-0 pr-2">
                      <span className="font-mono font-black text-xs sm:text-sm text-indigo-300 tracking-tight">
                        {s.student_number}
                      </span>
                      <span className="font-extrabold text-sm sm:text-base text-white truncate">
                        {s.name}
                      </span>
                      <span className="inline-block text-[11px] font-semibold text-cyan-400 bg-slate-900/90 border border-slate-700/60 px-2 py-0.5 rounded w-fit">
                        {s.group_name || '미지정'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="w-4 h-4 rounded border-slate-700 text-indigo-600 focus:ring-0 cursor-pointer pointer-events-none shrink-0 ml-2 accent-indigo-500"
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      </main>

      {/* In-App Dialog Modals */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
      <ConfirmModal modal={confirmModal} onClose={() => setConfirmModal(null)} />
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { Submission } from '../types';
import { Navbar } from '../components/Navbar';
import { NoticeModal, NoticeModalState } from '../components/AppDialogModal';
import { ExcelDownloadProgressModal } from '../components/ExcelDownloadProgressModal';
import { 
  Image as ImageIcon, 
  Eye, 
  EyeOff, 
  Code, 
  CheckCircle2, 
  User, 
  Calendar, 
  X,
  Sparkles,
  FileSpreadsheet
} from 'lucide-react';

export const AdminSubmissions: React.FC = () => {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [loading, setLoading] = useState(true);
  const [noticeModal, setNoticeModal] = useState<NoticeModalState | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [showProgressModal, setShowProgressModal] = useState<boolean>(false);
  const exportAbortControllerRef = useRef<AbortController | null>(null);

  const fetchSubmissions = async () => {
    try {
      const data = await api.getAllSubmissionsForAdmin();
      setSubmissions(data);
    } catch (err) {
      console.error('Failed to load submissions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubmissions();
  }, []);

  const handleTogglePublish = async (submissionId: number) => {
    try {
      const res = await api.togglePublishSubmission(submissionId);
      setSubmissions((prev) =>
        prev.map((s) => (s.id === submissionId ? { ...s, published: res.published } : s))
      );
      if (selectedSub && selectedSub.id === submissionId) {
        setSelectedSub((prev) => (prev ? { ...prev, published: res.published } : null));
      }
    } catch (err: any) {
      setNoticeModal({
        isOpen: true,
        type: 'error',
        title: '공개 상태 변경 실패',
        message: err.message || '공개 상태 변경에 실패했습니다.',
      });
    }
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

  const handleDownloadSubmissionsReport = async () => {
    try {
      const act = await api.getCurrentActivity();
      if (!act) {
        setNoticeModal({
          isOpen: true,
          type: 'warning',
          title: '활동 없음',
          message: '다운로드할 활동이 없습니다.',
        });
        return;
      }

      setIsExporting(true);
      setDownloadProgress(0);
      setShowProgressModal(true);

      const controller = new AbortController();
      exportAbortControllerRef.current = controller;

      await api.downloadActivityReport(
        act.id,
        undefined,
        undefined,
        (pct) => setDownloadProgress(pct),
        controller.signal
      );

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
        message: err.message || '다운로드 중 오류가 발생했습니다.',
      });
    } finally {
      setIsExporting(false);
      exportAbortControllerRef.current = null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center space-x-2.5 tracking-tight">
              <ImageIcon className="w-7 h-7 text-indigo-400" />
              <span>학생 제출 작품 관리</span>
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              학생들이 제출한 코드를 검토하고 엑셀 보고서로 내려받습니다 (총 <span className="font-bold text-white">{submissions.length}</span>건)
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleDownloadSubmissionsReport}
              disabled={isExporting}
              className="flex items-center space-x-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-md transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{isExporting ? '보고서 생성 중...' : '전체 학생 실습 & 제출 엑셀(CSV) 다운로드'}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center">
            <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center max-w-md mx-auto my-12">
            <ImageIcon className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-base font-bold text-white mb-1">제출된 작품이 없습니다</h3>
            <p className="text-xs text-slate-400">학생들이 작품을 제출하면 여기에 목록이 나타납니다.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow flex flex-col justify-between"
              >
                {/* Thumbnail */}
                <div
                  onClick={() => setSelectedSub(sub)}
                  className="w-full h-44 bg-slate-950 flex items-center justify-center p-2 cursor-pointer relative group"
                >
                  {sub.preview_url ? (
                    <img
                      src={sub.preview_url}
                      alt={sub.title}
                      className="max-h-full max-w-full object-contain rounded transition group-hover:scale-105"
                    />
                  ) : (
                    <span className="text-xs text-slate-500">캡처 없음</span>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-xs font-bold text-white">
                    코드 및 상세 보기
                  </div>
                </div>

                {/* Content */}
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className="text-sm font-bold text-white line-clamp-1">{sub.title}</h3>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                          sub.published
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {sub.published ? '공개 중' : '비공개'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {sub.description || '설명 없음'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300">
                      {sub.student_name} ({sub.student_number})
                    </span>

                    <button
                      onClick={() => handleTogglePublish(sub.id)}
                      className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-bold transition ${
                        sub.published
                          ? 'bg-amber-950/60 text-amber-300 hover:bg-amber-900/60 border border-amber-800'
                          : 'bg-emerald-600 text-white hover:bg-emerald-500'
                      }`}
                    >
                      {sub.published ? (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>비공개 전환</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>갤러리에 공개</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal */}
      {selectedSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-white">{selectedSub.title}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  제작자: {selectedSub.student_name} ({selectedSub.student_number})
                </p>
              </div>
              <button onClick={() => setSelectedSub(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex items-center justify-center min-h-[250px]">
                {selectedSub.preview_url ? (
                  <img
                    src={selectedSub.preview_url}
                    alt={selectedSub.title}
                    className="max-h-72 object-contain rounded"
                  />
                ) : (
                  <span className="text-xs text-slate-500">이미지 없음</span>
                )}
              </div>

              <div className="flex flex-col">
                <span className="text-xs font-semibold text-slate-300 mb-2 flex items-center space-x-1">
                  <Code className="w-3.5 h-3.5 text-indigo-400" />
                  <span>제출된 Python 코드</span>
                </span>
                <pre className="flex-1 bg-slate-950 p-3 rounded-lg border border-slate-800 font-mono text-xs text-slate-200 overflow-y-auto max-h-72 whitespace-pre">
                  {selectedSub.code}
                </pre>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center">
              <span className="text-xs text-slate-400">
                제출일시: {new Date(selectedSub.submitted_at).toLocaleString('ko-KR')}
              </span>

              <button
                onClick={() => handleTogglePublish(selectedSub.id)}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                  selectedSub.published
                    ? 'bg-amber-950 text-amber-300 border border-amber-800'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                {selectedSub.published ? '비공개로 전환' : '학생 갤러리에 공개하기'}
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

      {/* In-App Notice Modal */}
      <NoticeModal modal={noticeModal} onClose={() => setNoticeModal(null)} />
    </div>
  );
};

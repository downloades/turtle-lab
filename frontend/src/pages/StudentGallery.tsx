import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { wsService } from '../services/ws';
import { Submission } from '../types';
import { Navbar } from '../components/Navbar';
import { Image as ImageIcon, Code, User, Calendar, X, Sparkles } from 'lucide-react';

export const StudentGallery: React.FC = () => {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    wsService.send({ type: 'lesson_view', lesson_id: null, is_menu: true });

    const fetchGallery = async () => {
      try {
        const data = await api.getPublicGallery();
        setSubmissions(data);
      } catch (err) {
        console.error('Failed to fetch gallery:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchGallery();
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex items-center space-x-2 text-xs font-black text-cyan-400 uppercase tracking-wider mb-2">
            <Sparkles className="w-4 h-4" />
            <span>작품 전시관</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Python Art Gallery</h1>
          <p className="text-sm text-slate-300 mt-1">
            학생들이 Python으로 완성한 창의적인 예술 작품들을 감상해보세요.
          </p>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center">
            <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center max-w-md mx-auto my-12">
            <ImageIcon className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-base font-bold text-white mb-1">아직 공개된 작품이 없습니다</h3>
            <p className="text-xs text-slate-400">
              Free Lab에서 작품을 제출하고 선생님의 공개 승인을 받으면 여기에 표시됩니다.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                onClick={() => setSelectedSubmission(sub)}
                className="group bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg hover:border-cyan-500/60 hover:shadow-cyan-950/40 transition cursor-pointer flex flex-col"
              >
                {/* Preview Thumbnail */}
                <div className="w-full h-48 bg-slate-950 flex items-center justify-center p-2 relative overflow-hidden">
                  {sub.preview_url ? (
                    <img
                      src={sub.preview_url}
                      alt={sub.title}
                      className="max-h-full max-w-full object-contain rounded transition group-hover:scale-105 duration-200"
                    />
                  ) : (
                    <div className="flex flex-col items-center text-slate-600">
                      <ImageIcon className="w-8 h-8 mb-1" />
                      <span className="text-[11px]">미리보기 없음</span>
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-cyan-400 transition line-clamp-1">
                      {sub.title}
                    </h3>
                    {sub.description && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {sub.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                    <div className="flex items-center space-x-1 text-slate-400">
                      <User className="w-3.5 h-3.5" />
                      <span>{sub.student_name}</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Calendar className="w-3 h-3" />
                      <span>{new Date(sub.submitted_at).toLocaleDateString('ko-KR')}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Submission Detail Modal */}
      {selectedSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-slate-800 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">{selectedSubmission.title}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  제작자: {selectedSubmission.student_name} ({selectedSubmission.student_number})
                </p>
              </div>
              <button
                onClick={() => setSelectedSubmission(null)}
                className="text-slate-400 hover:text-white p-1.5 hover:bg-slate-800 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-4 pt-3 pr-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Preview */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-center min-h-[220px] sm:min-h-[250px]">
                  {selectedSubmission.preview_url ? (
                    <img
                      src={selectedSubmission.preview_url}
                      alt={selectedSubmission.title}
                      className="max-h-72 max-w-full object-contain rounded-lg"
                    />
                  ) : (
                    <span className="text-xs text-slate-500">이미지 없음</span>
                  )}
                </div>

                {/* Code */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-300 flex items-center space-x-1">
                      <Code className="w-3.5 h-3.5 text-cyan-400" />
                      <span>작품 Python 코드</span>
                    </span>
                  </div>
                  <div className="flex-1 bg-slate-950 p-3 rounded-xl border border-slate-800 font-mono text-xs text-slate-200 overflow-y-auto max-h-72 whitespace-pre leading-relaxed">
                    {selectedSubmission.code}
                  </div>
                </div>
              </div>

              {selectedSubmission.description && (
                <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/60 text-xs text-slate-300">
                  <span className="font-semibold text-slate-400 block mb-1">작품 설명:</span>
                  {selectedSubmission.description}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

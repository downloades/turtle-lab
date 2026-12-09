import React, { useState } from 'react';
import { Send, Image as ImageIcon, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import confetti from 'canvas-confetti';

interface SubmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (title: string, description: string, previewBase64?: string) => Promise<void>;
  previewDataUrl?: string | null;
  initialTitle?: string;
  initialDescription?: string;
}

export const SubmissionModal: React.FC<SubmissionModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  previewDataUrl,
  initialTitle = '',
  initialDescription = '',
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('작품명을 입력해주세요.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(title.trim(), description.trim(), previewDataUrl || undefined);
      // Trigger celebration confetti!
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch (_) {}
      onClose();
    } catch (err: any) {
      setError(err.message || '제출에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-xl w-full p-7 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shadow-md">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-black text-white">최종 작품 제출</h3>
              <p className="text-xs text-slate-400 mt-0.5">선생님과 다른 학생들에게 공유할 작품을 제출합니다.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 hover:bg-slate-800 rounded-xl transition cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3.5 bg-rose-950/60 border border-rose-800 text-rose-200 rounded-xl text-sm flex items-center space-x-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
            <span className="font-semibold">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4.5">
          <div>
            <label className="block text-sm font-bold text-slate-200 mb-1.5">
              작품명 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 은하수 나선 예술, 무지개 꽃"
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-medium"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-200 mb-1.5">
              한 줄 설명 (선택)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="작품의 아이디어, 사용한 기법 등을 적어주세요."
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 resize-none font-medium"
            />
          </div>

          {previewDataUrl ? (
            <div>
              <label className="block text-sm font-bold text-slate-200 mb-1.5">
                캔버스 캡처 미리보기
              </label>
              <div className="w-full h-44 bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden flex items-center justify-center p-2 shadow-inner">
                <img
                  src={previewDataUrl}
                  alt="Canvas Snapshot"
                  className="max-h-full max-w-full object-contain rounded-lg"
                />
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-slate-800/60 border border-slate-700 rounded-xl text-xs sm:text-sm text-slate-300 flex items-center space-x-2.5">
              <ImageIcon className="w-5 h-5 text-slate-400 shrink-0" />
              <span>실행된 Turtle 캔버스가 제출 이미지로 자동 첨부됩니다.</span>
            </div>
          )}

          <div className="pt-4 border-t border-slate-800 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center space-x-2 px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm sm:text-base rounded-xl shadow-lg shadow-emerald-900/30 transition cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4.5 h-4.5" />
              <span>{isSubmitting ? '제출 중...' : '작품 제출하기'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

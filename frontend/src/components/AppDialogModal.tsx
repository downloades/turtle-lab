import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, HelpCircle, X } from 'lucide-react';

export interface NoticeModalState {
  isOpen: boolean;
  type?: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  details?: string[];
  detailsTitle?: string;
  onClose?: () => void;
}

export interface ConfirmModalState {
  isOpen: boolean;
  title: string;
  message: string;
  details?: string[];
  detailsTitle?: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

export const NoticeModal: React.FC<{
  modal: NoticeModalState | null;
  onClose: () => void;
}> = ({ modal, onClose }) => {
  if (!modal || !modal.isOpen) return null;

  const type = modal.type || 'info';

  const handleClose = () => {
    if (modal.onClose) modal.onClose();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-[580px] w-full p-6 sm:p-8 shadow-2xl flex flex-col max-h-[88vh] transform animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center space-x-3.5">
            <div
              className={`p-2.5 rounded-2xl border ${
                type === 'error'
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                  : type === 'warning'
                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                  : type === 'success'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
              }`}
            >
              {type === 'error' && <AlertCircle className="w-5.5 h-5.5" />}
              {type === 'warning' && <AlertTriangle className="w-5.5 h-5.5" />}
              {type === 'success' && <CheckCircle2 className="w-5.5 h-5.5" />}
              {type === 'info' && <Info className="w-5.5 h-5.5" />}
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">{modal.title}</h3>
          </div>
          <button
            onClick={handleClose}
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="py-5 text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line overflow-y-auto custom-scrollbar flex-1 pr-1 font-medium">
          {modal.message}

          {modal.details && modal.details.length > 0 && (
            <div className="mt-4 p-3.5 bg-slate-950 border border-slate-800 rounded-2xl">
              <div className="text-xs sm:text-sm text-slate-400 font-bold mb-2 flex items-center justify-between">
                <span>{modal.detailsTitle || '대상 명단'} ({modal.details.length}명)</span>
                <span className="text-xs text-slate-500 font-normal">스크롤하여 확인</span>
              </div>
              <div className="max-h-40 overflow-y-auto custom-scrollbar pr-1 flex flex-wrap gap-2">
                {modal.details.map((item, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 text-xs sm:text-sm rounded-lg bg-slate-800 text-slate-200 border border-slate-700 font-mono shadow-sm"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-3.5 border-t border-slate-800 shrink-0">
          <button
            onClick={handleClose}
            className={`px-6 py-3 rounded-xl font-black text-sm sm:text-base transition shadow-md cursor-pointer ${
              type === 'error'
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : type === 'warning'
                ? 'bg-amber-600 hover:bg-amber-500 text-slate-950'
                : type === 'success'
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            }`}
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};

export const ConfirmModal: React.FC<{
  modal: ConfirmModalState | null;
  onClose: () => void;
}> = ({ modal, onClose }) => {
  if (!modal || !modal.isOpen) return null;

  const handleCancel = () => {
    if (modal.onCancel) modal.onCancel();
    onClose();
  };

  const handleConfirm = () => {
    modal.onConfirm();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border-2 border-slate-700/80 rounded-3xl max-w-[580px] w-full p-6 sm:p-8 shadow-2xl flex flex-col max-h-[88vh] transform animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center space-x-3.5">
            <div
              className={`p-2.5 rounded-2xl border ${
                modal.isDestructive
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                  : 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30'
              }`}
            >
              {modal.isDestructive ? <AlertTriangle className="w-5.5 h-5.5" /> : <HelpCircle className="w-5.5 h-5.5" />}
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">{modal.title}</h3>
          </div>
          <button
            onClick={handleCancel}
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="py-5 text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line overflow-y-auto custom-scrollbar flex-1 pr-1 font-medium">
          {modal.message}

          {modal.details && modal.details.length > 0 && (
            <div className="mt-4 p-3.5 bg-slate-950 border border-slate-800 rounded-2xl">
              <div className="text-xs sm:text-sm text-slate-400 font-bold mb-2 flex items-center justify-between">
                <span>{modal.detailsTitle || '선택 대상 명단'} ({modal.details.length}명)</span>
                <span className="text-xs text-slate-500 font-normal">스크롤하여 확인</span>
              </div>
              <div className="max-h-40 overflow-y-auto custom-scrollbar pr-1 flex flex-wrap gap-2">
                {modal.details.map((item, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 text-xs sm:text-sm rounded-lg bg-slate-800 text-slate-200 border border-slate-700 font-mono shadow-sm"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end space-x-3 pt-3.5 border-t border-slate-800 shrink-0">
          <button
            onClick={handleCancel}
            className="px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-sm sm:text-base transition cursor-pointer"
          >
            {modal.cancelText || '취소'}
          </button>
          <button
            onClick={handleConfirm}
            className={`px-6 py-3 font-black rounded-xl text-sm sm:text-base transition shadow-md cursor-pointer ${
              modal.isDestructive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {modal.confirmText || '확인'}
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { FileSpreadsheet, AlertTriangle, XCircle, ArrowDownCircle } from 'lucide-react';

interface ExcelDownloadProgressModalProps {
  isOpen: boolean;
  progress: number;
  onCancel: () => void;
  title?: string;
  subtitle?: string;
}

export const ExcelDownloadProgressModal: React.FC<ExcelDownloadProgressModalProps> = ({
  isOpen,
  progress,
  onCancel,
  title = '실습 보고서 엑셀 다운로드 중...',
  subtitle = '학생별 제출 코드와 채점 데이터를 취합하여 엑셀(.xlsx) 파일로 변환 중입니다.',
}) => {
  if (!isOpen) return null;

  const getStageInfo = (pct: number) => {
    if (pct < 35) {
      return {
        stage: '1단계',
        text: '학생별 코드 및 채점 데이터 집계 중...',
        badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        textColor: 'text-amber-400',
      };
    }
    if (pct < 75) {
      return {
        stage: '2단계',
        text: '문제별 개별 시트 및 캔버스 스냅샷 구성 중...',
        badgeBg: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
        textColor: 'text-sky-400',
      };
    }
    if (pct < 98) {
      return {
        stage: '3단계',
        text: '엑셀(.xlsx) 파일 패키징 및 데이터 전송 중...',
        badgeBg: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        textColor: 'text-indigo-400',
      };
    }
    return {
      stage: '완료',
      text: '완료! 브라우저로 엑셀 파일을 전송하여 저장합니다.',
      badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      textColor: 'text-emerald-400',
    };
  };

  const stageInfo = getStageInfo(progress);
  const clampedProgress = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border-2 border-emerald-500/50 rounded-3xl max-w-xl w-full p-7 sm:p-8 shadow-2xl flex flex-col ring-2 ring-emerald-500/20 transform animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center space-x-3.5 pb-4 border-b border-slate-800">
          <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30 shrink-0 shadow-md">
            <FileSpreadsheet className="w-7 h-7 animate-pulse" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center space-x-2">
              <span>{title}</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">{subtitle}</p>
          </div>
        </div>

        {/* Progress Bar & Stage Indicator */}
        <div className="py-5 space-y-3">
          <div className="flex items-center justify-between text-sm font-bold gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              <span className={`px-2.5 py-1 text-xs font-black rounded-md border shrink-0 ${stageInfo.badgeBg}`}>
                {stageInfo.stage}
              </span>
              <span className={`text-xs sm:text-sm font-extrabold truncate ${stageInfo.textColor}`}>
                {stageInfo.text}
              </span>
            </div>
            <span className="font-mono text-lg font-black text-white shrink-0">
              {clampedProgress}%
            </span>
          </div>

          {/* Progress Track */}
          <div className="w-full bg-slate-950 rounded-full h-4 p-0.5 border border-slate-800 overflow-hidden shadow-inner">
            <div
              className="bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 h-full rounded-full transition-all duration-300 shadow-sm"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>

          {/* Stepper overview */}
          <div className="grid grid-cols-3 gap-2 pt-1 text-xs text-center font-medium">
            <div className={`p-2 rounded-lg border transition ${clampedProgress < 35 ? 'bg-amber-950/40 border-amber-500/50 text-amber-300 font-bold' : clampedProgress >= 35 ? 'bg-slate-950/60 border-slate-800 text-slate-300' : 'text-slate-500'}`}>
              1. 데이터 취합
            </div>
            <div className={`p-2 rounded-lg border transition ${clampedProgress >= 35 && clampedProgress < 75 ? 'bg-sky-950/40 border-sky-500/50 text-sky-300 font-bold' : clampedProgress >= 75 ? 'bg-slate-950/60 border-slate-800 text-slate-300' : 'text-slate-500'}`}>
              2. 시트 및 결과 구성
            </div>
            <div className={`p-2 rounded-lg border transition ${clampedProgress >= 75 ? 'bg-indigo-950/40 border-indigo-500/50 text-indigo-300 font-bold' : 'text-slate-500'}`}>
              3. 패키징 및 전송
            </div>
          </div>
        </div>

        {/* Caution Notice Box */}
        <div className="bg-amber-950/40 border-2 border-amber-500/50 rounded-xl p-4 space-y-2 mb-5 shadow-lg">
          <div className="flex items-start space-x-2 text-amber-300 text-sm font-black">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>다운로드 중 주의사항</span>
          </div>
          <ul className="text-xs sm:text-sm text-slate-200 space-y-1.5 pl-6 list-disc leading-relaxed font-medium">
            <li>
              <strong className="text-amber-200 font-bold">다운로드가 완료될 때까지 브라우저 창을 닫거나 컴퓨터를 종료하지 마세요.</strong> (중간에 닫으면 다운로드가 중단됩니다)
            </li>
            <li>
              학생 수 및 제출된 코드 데이터 양이 많은 경우 파일 생성에 수 초 정도 소요될 수 있습니다.
            </li>
          </ul>
        </div>

        {/* Actions: ONLY Cancel button at the bottom */}
        <div className="flex justify-end pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="w-full sm:w-auto flex items-center justify-center space-x-1.5 px-6 py-2.5 bg-slate-800 hover:bg-rose-950/70 text-slate-300 hover:text-rose-200 font-bold rounded-xl text-sm transition border border-slate-700 hover:border-rose-500/50 shadow-sm cursor-pointer"
          >
            <XCircle className="w-4 h-4" />
            <span>다운로드 취소</span>
          </button>
        </div>
      </div>
    </div>
  );
};

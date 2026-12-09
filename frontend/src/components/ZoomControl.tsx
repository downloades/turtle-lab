import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ZoomIn, ZoomOut, Maximize2, RotateCcw, Check, ChevronDown, Sliders } from 'lucide-react';

interface ZoomControlProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onZoomFit: () => void;
  onSetZoom?: (zoom: number) => void;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
}

export const ZoomControl: React.FC<ZoomControlProps> = ({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onZoomFit,
  onSetZoom,
  className = '',
  compact = false,
  disabled = false,
}) => {
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; right: number } | null>(null);

  const percent = Math.round(zoom * 100);

  const updateCoords = () => {
    if (dropdownRef.current) {
      const rect = dropdownRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
  };

  // Close dropdown on outside click, window blur (e.g. clicking iframe), or Escape key
  useEffect(() => {
    if (!showDropdown || disabled) return;

    updateCoords();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowDropdown(false);
      }
    };

    const handleWindowBlur = () => {
      setShowDropdown(false);
    };

    const handleClickOutside = (e: Event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };

    const handleResizeOrScroll = () => {
      updateCoords();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [showDropdown, disabled]);

  // Wheel listener to scroll/rotate zoom percentage directly on the badge
  const handleWheel = (e: React.WheelEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (!onSetZoom) {
      if (e.deltaY < 0) onZoomIn();
      else onZoomOut();
      return;
    }
    const step = e.shiftKey ? 0.02 : 0.05;
    const delta = e.deltaY < 0 ? step : -step;
    const newZoom = Math.min(Math.max(+(zoom + delta).toFixed(2), 0.15), 3.0);
    onSetZoom(newZoom);
  };

  const PRESETS = [
    { label: '15% (최소)', value: 0.15 },
    { label: '50%', value: 0.5 },
    { label: '75%', value: 0.75 },
    { label: '100% (기본)', value: 1.0 },
    { label: '150%', value: 1.5 },
    { label: '200%', value: 2.0 },
    { label: '250%', value: 2.5 },
    { label: '300% (최대)', value: 3.0 },
  ];

  const handleStepZoom = (delta: number) => {
    if (disabled) return;
    if (onSetZoom) {
      const next = Math.min(Math.max(+(zoom + delta).toFixed(2), 0.15), 3.0);
      onSetZoom(next);
    } else {
      if (delta > 0) onZoomIn();
      else onZoomOut();
    }
  };

  return (
    <div
      ref={dropdownRef}
      className={`relative inline-flex items-center rounded-lg p-0.5 shadow-sm text-xs select-none backdrop-blur-sm transition-all duration-200 ${
        disabled
          ? 'bg-slate-900/50 border border-slate-800 opacity-40 grayscale cursor-not-allowed pointer-events-none'
          : 'bg-slate-900/95 border border-slate-700/90'
      } ${className}`}
      onWheel={disabled ? undefined : handleWheel}
      title={disabled ? '코드를 실행하면 캔버스 확대/축소 및 자동 맞춤이 활성화됩니다' : '배율 조절 (클릭하여 슬라이더 조절 / 휠로 즉시 조절)'}
    >
      {/* Zoom Out Button */}
      <button
        type="button"
        disabled={disabled || zoom <= 0.15}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleStepZoom(-0.15);
        }}
        className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        title="축소 (Zoom Out)"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </button>

      {/* Percentage Badge & Dropdown Trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) {
            updateCoords();
            setShowDropdown((prev) => !prev);
          }
        }}
        className={`px-1.5 py-0.5 min-w-[54px] text-center font-mono font-bold rounded transition flex items-center justify-center space-x-0.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          showDropdown ? 'bg-slate-800 text-white ring-1 ring-slate-600' : 'text-slate-200 hover:text-white hover:bg-slate-800'
        }`}
        title={disabled ? '실행 후 사용 가능' : '클릭하여 실시간 배율 슬라이더 & 프리셋 열기'}
      >
        <span>{percent}%</span>
        <ChevronDown className={`w-2.5 h-2.5 opacity-60 ml-0.5 transition-transform duration-150 ${showDropdown ? 'rotate-180' : ''}`} />
      </button>

      {/* Zoom In Button */}
      <button
        type="button"
        disabled={disabled || zoom >= 3.0}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleStepZoom(0.15);
        }}
        className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        title="확대 (Zoom In)"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </button>

      <div className="w-[1px] h-3.5 bg-slate-800 mx-0.5" />

      {/* Auto-Fit Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (disabled) return;
          onZoomFit();
          setShowDropdown(false);
        }}
        className="px-2 py-1 text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 rounded transition flex items-center space-x-1 font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        title={disabled ? '실행 후 자동 맞춤 가능' : '그림 크기에 맞춰 최적 배율로 자동 맞춤 (Auto-Fit)'}
      >
        <Maximize2 className="w-3 h-3" />
        {!compact && <span className="hidden sm:inline">화면 맞춤</span>}
      </button>

      {/* Preset & Real-Time Slider Dropdown Popup */}
      {showDropdown && !disabled && typeof document !== 'undefined' && createPortal(
        <>
          {/* Transparent full-screen backdrop to immediately catch clicks on canvas iframe, editor, or anywhere on screen */}
          <div
            className="fixed inset-0 z-[99998] bg-transparent cursor-default"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowDropdown(false);
            }}
            onTouchStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowDropdown(false);
            }}
          />
          <div
            style={{
              position: 'fixed',
              top: coords?.top ?? 60,
              right: coords?.right ?? 16,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="z-[99999] w-72 sm:w-80 max-w-[calc(100vw-16px)] bg-slate-900/98 border border-slate-700 rounded-2xl shadow-2xl p-4 animate-in fade-in zoom-in-95 duration-100 backdrop-blur-md"
          >
          {/* Header with live percentage */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
            <div className="flex items-center space-x-1.5 text-slate-300 font-bold text-xs">
              <Sliders className="w-3.5 h-3.5 text-slate-400" />
              <span>실시간 배율 조절</span>
            </div>
            <span className="text-xs font-mono font-bold text-slate-200 bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-700 shadow-sm">
              {percent}%
            </span>
          </div>

          {/* Real-time Interactive Drag Slider */}
          {onSetZoom && (
            <div className="mb-3 px-1">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleStepZoom(-0.05);
                  }}
                  className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition cursor-pointer"
                  title="5% 축소"
                >
                  <ZoomOut className="w-3 h-3" />
                </button>
                <div className="flex-1 relative flex flex-col justify-center">
                  <input
                    type="range"
                    min="0.15"
                    max="3.0"
                    step="0.05"
                    value={zoom}
                    onInput={(e) => {
                      e.stopPropagation();
                      onSetZoom(parseFloat((e.target as HTMLInputElement).value));
                    }}
                    onChange={(e) => {
                      e.stopPropagation();
                      onSetZoom(parseFloat(e.target.value));
                    }}
                    className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-slate-300"
                  />
                  {/* Exact math-positioned tick marks and percentage labels with uniform neutral styling */}
                  <div className="relative w-full text-[10px] font-mono mt-1.5 h-4 select-none">
                    <span 
                      className="absolute left-0 text-slate-400 cursor-pointer hover:text-white transition"
                      onClick={() => onSetZoom(0.15)}
                      title="15% 최소 배율"
                    >
                      15%
                    </span>
                    <span
                      className="absolute -translate-x-1/2 flex flex-col items-center cursor-pointer text-slate-400 hover:text-white transition"
                      style={{ left: `${((1.0 - 0.15) / (3.0 - 0.15)) * 100}%` }}
                      onClick={() => onSetZoom(1.0)}
                      title="100% 기본 배율"
                    >
                      100%
                    </span>
                    <span 
                      className="absolute right-0 text-slate-400 cursor-pointer hover:text-white transition"
                      onClick={() => onSetZoom(3.0)}
                      title="300% 최대 배율"
                    >
                      300%
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleStepZoom(0.05);
                  }}
                  className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition cursor-pointer"
                  title="5% 확대"
                >
                  <ZoomIn className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {/* Preset Buttons Grid */}
          <div className="grid grid-cols-2 gap-1 mb-3">
            {PRESETS.map((p) => {
              const isSelected = Math.abs(zoom - p.value) < 0.03;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (onSetZoom) onSetZoom(p.value);
                    else if (p.value === 1.0) onZoomReset();
                  }}
                  className={`px-2 py-1.5 rounded-lg text-left text-[11px] font-mono transition flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-600 text-white font-bold shadow-sm'
                      : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span>{p.label}</span>
                  {isSelected && <Check className="w-3 h-3 text-white" />}
                </button>
              );
            })}
          </div>

          {/* Bottom Actions */}
          <div className="pt-2.5 border-t border-slate-800 flex items-center space-x-2">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onZoomReset();
              }}
              className="flex-1 py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>100% 리셋</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onZoomFit();
              }}
              className="flex-1 py-1.5 px-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1 shadow-md cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>자동 맞춤</span>
            </button>
          </div>
        </div>
      </>,
      document.body
    )}
  </div>
  );
};

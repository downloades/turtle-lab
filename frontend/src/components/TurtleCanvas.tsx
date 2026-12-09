import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback } from 'react';

export interface TurtleCanvasRef {
  runCode: (code: string, timeoutMs?: number) => void;
  stop: () => void;
  reset: () => void;
  capture: () => void;
  exportImage: (options?: { scaleFactor?: number; transparentBg?: boolean; mode?: 'current_view' | 'full_original' }) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  zoomFit: () => void;
  setZoom: (zoom: number) => void;
}

interface TurtleCanvasProps {
  onStdout?: (text: string) => void;
  onError?: (error: string) => void;
  onDone?: () => void;
  onStopped?: () => void;
  onCaptured?: (dataUrl: string) => void;
  onExported?: (data: { dataUrl: string; width: number; height: number; scaleFactor: number; transparentBg: boolean; mode: string }) => void;
  onExportFailed?: (error?: string) => void;
  onResetDone?: () => void;
  onReady?: () => void;
  onZoomChange?: (zoom: number) => void;
}

export const TurtleCanvas = forwardRef<TurtleCanvasRef, TurtleCanvasProps>(({
  onStdout,
  onError,
  onDone,
  onStopped,
  onCaptured,
  onExported,
  onExportFailed,
  onResetDone,
  onReady,
  onZoomChange,
}, ref) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const isReadyRef = useRef(false);
  const [iframeKey, setIframeKey] = useState(0);
  const pendingRunRef = useRef<{ code: string; timeoutMs: number } | null>(null);
  const stopWatchdogRef = useRef<any>(null);
  const runWatchdogRef = useRef<any>(null);

  const clearWatchdogs = useCallback(() => {
    if (stopWatchdogRef.current) {
      clearTimeout(stopWatchdogRef.current);
      stopWatchdogRef.current = null;
    }
    if (runWatchdogRef.current) {
      clearTimeout(runWatchdogRef.current);
      runWatchdogRef.current = null;
    }
  }, []);

  const forceReloadIframe = useCallback(() => {
    clearWatchdogs();
    isReadyRef.current = false;
    setIframeKey((prev) => prev + 1);
  }, [clearWatchdogs]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Cross-talk protection: ensure message originates from this iframe
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }

      // Origin check for sandboxed iframe (opaque origin 'null' or same origin)
      if (event.origin !== 'null' && event.origin !== window.location.origin && event.origin !== '') {
        return;
      }

      const data = event.data;
      if (!data || typeof data !== 'object') return;

      const ALLOWED_TYPES = [
        'sandbox_ready', 'stdout', 'error', 'done',
        'stopped', 'captured', 'zoom_changed', 'capture_failed', 'reset_done',
        'exported_image', 'export_failed', 'sandbox_security_action'
      ];
      if (!ALLOWED_TYPES.includes(data.type)) return;

      if (data.type === 'sandbox_security_action') {
        if (data.action === 'contextmenu') {
          window.dispatchEvent(new CustomEvent('security_toast', {
            detail: {
              keyLabel: '마우스 우클릭',
              reason: '코드 및 실습 환경 보호를 위해 마우스 오른쪽 버튼 메뉴가 제한됩니다.'
            }
          }));
        } else if (data.action === 'blocked_key') {
          window.dispatchEvent(new CustomEvent('security_toast', {
            detail: {
              keyLabel: data.keyLabel || '단축키 제한',
              reason: data.reason || '실습 보안 정책에 따라 사용할 수 없습니다.'
            }
          }));
        }
        return;
      }

      if (data.type === 'sandbox_ready') {
        isReadyRef.current = true;
        onReady?.();
        if (pendingRunRef.current) {
          const { code, timeoutMs } = pendingRunRef.current;
          pendingRunRef.current = null;
          iframeRef.current?.contentWindow?.postMessage({
            action: 'run',
            code,
            timeout: timeoutMs,
          }, '*');
        }
      } else if (data.type === 'stdout') {
        if (typeof data.text === 'string') {
          onStdout?.(data.text.slice(0, 32768));
        }
      } else if (data.type === 'error') {
        clearWatchdogs();
        if (typeof data.error === 'string') {
          onError?.(data.error.slice(0, 4096));
        }
      } else if (data.type === 'done') {
        clearWatchdogs();
        onDone?.();
      } else if (data.type === 'stopped') {
        clearWatchdogs();
        onStopped?.();
      } else if (data.type === 'captured') {
        if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
          if (data.dataUrl.length > 6 * 1024 * 1024) {
            clearWatchdogs();
            onError?.('캡처 이미지 크기 초과: 6MB 이하의 이미지만 허용됩니다.');
          } else {
            onCaptured?.(data.dataUrl);
          }
        } else if (data.dataUrl === null || data.dataUrl === '') {
          onCaptured?.('');
        }
      } else if (data.type === 'exported_image') {
        if (typeof data.dataUrl === 'string') {
          onExported?.({
            dataUrl: data.dataUrl,
            width: data.width || 640,
            height: data.height || 480,
            scaleFactor: data.scaleFactor || 1,
            transparentBg: !!data.transparentBg,
            mode: data.mode || 'current_view'
          });
        }
      } else if (data.type === 'zoom_changed') {
        if (typeof data.zoom === 'number' && !isNaN(data.zoom)) {
          const clampedZoom = Math.min(Math.max(data.zoom, 0.15), 3.0);
          onZoomChange?.(clampedZoom);
        }
      } else if (data.type === 'reset_done') {
        clearWatchdogs();
        onResetDone?.();
      } else if (data.type === 'capture_failed' || data.type === 'export_failed') {
        clearWatchdogs();
        if (data.type === 'export_failed') {
          onExportFailed?.(typeof data.error === 'string' ? data.error : undefined);
        }
        if (typeof data.error === 'string') {
          onError?.(data.error);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      clearWatchdogs();
    };
  }, [onStdout, onError, onDone, onStopped, onCaptured, onExported, onExportFailed, onResetDone, onReady, onZoomChange, clearWatchdogs]);

  useImperativeHandle(ref, () => ({
    runCode: (code: string, timeoutMs: number = 15000) => {
      clearWatchdogs();
      
      // Strict pre-validation and boundary limits on code and timeout
      const safeCode = typeof code === 'string' ? code.slice(0, 65536) : '';
      const safeTimeout = Math.min(Math.max(timeoutMs || 15000, 1000), 30000);

      // Set run watchdog in case iframe freezes completely
      runWatchdogRef.current = setTimeout(() => {
        forceReloadIframe();
        onError?.('실행 시간 초과: 브라우저 응답이 지연되어 캔버스를 초기화했습니다.');
      }, safeTimeout + 3000);

      if (!isReadyRef.current || !iframeRef.current?.contentWindow) {
        pendingRunRef.current = { code: safeCode, timeoutMs: safeTimeout };
        return;
      }

      iframeRef.current.contentWindow.postMessage({
        action: 'run',
        code: safeCode,
        timeout: safeTimeout,
      }, '*');
    },
    stop: () => {
      clearWatchdogs();
      // Watchdog: If iframe is frozen in a tight loop, reload after 800ms
      stopWatchdogRef.current = setTimeout(() => {
        forceReloadIframe();
        onStopped?.();
      }, 800);

      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'stop' }, '*');
      } else {
        onStopped?.();
      }
    },
    reset: () => {
      clearWatchdogs();
      pendingRunRef.current = null;
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'reset' }, '*');
      }
    },
    capture: () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'capture' }, '*');
      }
    },
    exportImage: (options?: { scaleFactor?: number; transparentBg?: boolean; mode?: 'current_view' | 'full_original' }) => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'export_image', options: options || {} }, '*');
      }
    },
    zoomIn: () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'zoom_in' }, '*');
      }
    },
    zoomOut: () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'zoom_out' }, '*');
      }
    },
    zoomReset: () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'zoom_reset' }, '*');
      }
    },
    zoomFit: () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'zoom_fit' }, '*');
      }
    },
    setZoom: (zoom: number) => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ action: 'set_zoom', zoom }, '*');
      }
    },
  }));

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#0f172a] flex flex-col">
      <iframe
        key={iframeKey}
        ref={iframeRef}
        src="/runner-sandbox.html"
        title="Turtle Sandbox Canvas"
        className="w-full h-full border-0 flex-1 bg-[#0f172a] block"
        sandbox="allow-scripts"
      />
    </div>
  );
});

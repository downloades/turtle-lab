import React, { useState, useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudentLogin } from './pages/StudentLogin';
import { StudentActivity } from './pages/StudentActivity';
import { StudentEditor } from './pages/StudentEditor';
import { StudentGallery } from './pages/StudentGallery';
import { AdminLogin } from './pages/AdminLogin';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminLive } from './pages/AdminLive';
import { AdminStudents } from './pages/AdminStudents';
import { AdminGroups } from './pages/AdminGroups';
import { AdminActivities } from './pages/AdminActivities';
import { AdminSubmissions } from './pages/AdminSubmissions';
import { AdminServerStatus } from './pages/AdminServerStatus';
import { AdminGuide } from './pages/AdminGuide';
import { AdminTeachers } from './pages/AdminTeachers';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';

import { ShieldAlert, X, Lock, MousePointerClick, AlertTriangle, Sparkles, Bot, LayoutGrid, Maximize2 } from 'lucide-react';

import { AdminNotificationProvider } from './context/AdminNotificationContext';
import { StudentLoginApprovalToast } from './components/StudentLoginApprovalToast';

interface SecurityToast {
  id: number;
  keyLabel: string;
  reason: string;
}

type SecurityBlockType = 'security_violation' | 'devtools' | 'side_panel' | 'split_screen' | null;

const SecurityGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [securityBlockType, setSecurityBlockType] = useState<SecurityBlockType>(null);
  const [isAdminPath, setIsAdminPath] = useState(
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/admin') : false
  );
  const [securityToast, setSecurityToast] = useState<SecurityToast | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerToastRef = useRef<(keyLabel: string, reason: string) => void>(() => {});

  useEffect(() => {
    triggerToastRef.current = (keyLabel: string, reason: string) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setSecurityToast({
        id: Date.now(),
        keyLabel,
        reason,
      });
      toastTimerRef.current = setTimeout(() => {
        setSecurityToast(null);
      }, 3500);
    };
  });

  // Monitor route changes to ensure teachers on /admin are never blocked
  useEffect(() => {
    const handleRouteChange = () => {
      const isAdmin = window.location.pathname.startsWith('/admin');
      setIsAdminPath(isAdmin);
      if (isAdmin) {
        setSecurityBlockType(null);
        setSecurityToast(null);
      }
    };

    const handleSecurityToastEvent = (e: any) => {
      if (window.location.pathname.startsWith('/admin')) return;
      if (e.detail?.keyLabel && e.detail?.reason) {
        triggerToastRef.current(e.detail.keyLabel, e.detail.reason);
      }
    };

    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('security_toast', handleSecurityToastEvent);
    const pathInterval = setInterval(handleRouteChange, 500);

    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('security_toast', handleSecurityToastEvent);
      clearInterval(pathInterval);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 1. Keyboard and Context Menu Interception (Korean IME compatible)
  useEffect(() => {
    if (isAdminPath) return;

    const getBlockedKeyInfo = (e: KeyboardEvent): { keyLabel: string; reason: string } | null => {
      if (window.location.pathname.startsWith('/admin')) return null;

      const code = e.code || '';
      const keyCode = e.keyCode || e.which || 0;
      const key = (e.key || '').toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      // F12 (DevTools)
      if (code === 'F12' || keyCode === 123 || key === 'f12') {
        return {
          keyLabel: 'F12',
          reason: '개발자 도구(F12) 단축키는 실습 및 평가 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // DevTools combinations: Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+Shift+K, Ctrl+Shift+E
      // Checking code ensures that Korean IME mode ('ㅑ', 'ㅓ', 'ㅊ', 'ㅏ', 'ㄷ' or 'Process') cannot bypass this
      if (ctrlOrMeta && (e.shiftKey || e.altKey)) {
        if (code === 'KeyI' || keyCode === 73 || key === 'i' || key === 'ㅑ') {
          return {
            keyLabel: 'Ctrl + Shift + I',
            reason: '요소 검사 및 개발자 도구 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
          };
        }
        if (code === 'KeyJ' || keyCode === 74 || key === 'j' || key === 'ㅓ') {
          return {
            keyLabel: 'Ctrl + Shift + J',
            reason: '콘솔창 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
          };
        }
        if (code === 'KeyC' || keyCode === 67 || key === 'c' || key === 'ㅊ') {
          return {
            keyLabel: 'Ctrl + Shift + C',
            reason: '요소 선택 검사기 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
          };
        }
        if (code === 'KeyK' || keyCode === 75 || key === 'k' || key === 'ㅏ') {
          return {
            keyLabel: 'Ctrl + Shift + K',
            reason: '개발자 콘솔 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
          };
        }
        if (code === 'KeyE' || keyCode === 69 || key === 'e' || key === 'ㄷ') {
          return {
            keyLabel: 'Ctrl + Shift + E',
            reason: '네트워크 검사 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
          };
        }
      }

      // View Source: Ctrl+U
      if (ctrlOrMeta && (code === 'KeyU' || keyCode === 85 || key === 'u' || key === 'ㅕ')) {
        return {
          keyLabel: 'Ctrl + U',
          reason: '페이지 소스 보기 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // Find: Ctrl+F (or Cmd+F)
      if (ctrlOrMeta && (code === 'KeyF' || keyCode === 70 || key === 'f' || key === 'ㄹ')) {
        return {
          keyLabel: 'Ctrl + F',
          reason: '찾기(Ctrl + F) 기능은 실습 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // Find Next / Go to Line: Ctrl+G (or Cmd+G)
      if (ctrlOrMeta && (code === 'KeyG' || keyCode === 71 || key === 'g' || key === 'ㅎ')) {
        return {
          keyLabel: 'Ctrl + G',
          reason: '찾기 및 이동(Ctrl + G) 기능은 실습 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // Browser Find Next / Previous: F3 / Shift+F3
      if (code === 'F3' || keyCode === 114 || key === 'f3') {
        return {
          keyLabel: 'F3',
          reason: '찾기(F3) 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // Save Page: Ctrl+S (prevent saving source code to disk)
      if (ctrlOrMeta && (code === 'KeyS' || keyCode === 83 || key === 's' || key === 'ㄴ')) {
        return {
          keyLabel: 'Ctrl + S',
          reason: '페이지 저장 단축키는 제한됩니다. (작성하신 코드는 자동으로 안전하게 저장됩니다)',
        };
      }

      // Context Menu shortcut: Shift+F10 or ContextMenu key
      if ((e.shiftKey && (code === 'F10' || keyCode === 121)) || code === 'ContextMenu' || key === 'contextmenu') {
        return {
          keyLabel: 'Shift + F10 / 바로가기 키',
          reason: '바로가기 메뉴 단축키는 실습 보안 정책에 따라 사용할 수 없습니다.',
        };
      }

      // 1. Refresh / Reload: Ctrl+R, Ctrl+Shift+R, F5, Ctrl+F5
      if (
        (ctrlOrMeta && (code === 'KeyR' || keyCode === 82 || key === 'r' || key === 'ㄱ')) ||
        code === 'F5' || keyCode === 116 || key === 'f5'
      ) {
        return {
          keyLabel: 'Ctrl + R / F5 (새로고침)',
          reason: '실시간 동기화 실습 환경이므로 새로고침 단축키가 제한됩니다.',
        };
      }

      // 2. Print / PDF Export: Ctrl+P
      if (ctrlOrMeta && (code === 'KeyP' || keyCode === 80 || key === 'p' || key === 'ㅔ')) {
        return {
          keyLabel: 'Ctrl + P (인쇄)',
          reason: '문제 지문 및 실습 내용 인쇄(PDF 저장)는 보안 정책에 따라 제한됩니다.',
        };
      }

      // 3. New Window / Incognito / New Tab: Ctrl+N, Ctrl+Shift+N, Ctrl+T
      if (ctrlOrMeta && (code === 'KeyN' || keyCode === 78 || key === 'n' || key === 'ㅜ')) {
        return {
          keyLabel: e.shiftKey ? 'Ctrl + Shift + N (시크릿 창)' : 'Ctrl + N (새 창)',
          reason: '실습 집중을 위해 새 창/시크릿 창 단축키가 제한됩니다.',
        };
      }
      if (ctrlOrMeta && (code === 'KeyT' || keyCode === 84 || key === 't' || key === 'ㅅ')) {
        return {
          keyLabel: 'Ctrl + T (새 탭)',
          reason: '실습 집중을 위해 새 탭 열기 단축키가 제한됩니다.',
        };
      }

      // 4. Browser History Navigation: Alt + Left / Right Arrow
      if (e.altKey && (code === 'ArrowLeft' || code === 'ArrowRight' || key === 'arrowleft' || key === 'arrowright')) {
        return {
          keyLabel: 'Alt + ← / → (화면 이동)',
          reason: '실습 화면 이탈을 방지하기 위해 브라우저 뒤로/앞으로 단축키가 제한됩니다.',
        };
      }

      // 5. Browser Zoom / Scaling: Ctrl + (+, -, 0)
      if (
        ctrlOrMeta &&
        (code === 'Equal' ||
          code === 'Minus' ||
          code === 'Digit0' ||
          code === 'NumpadAdd' ||
          code === 'NumpadSubtract' ||
          code === 'Numpad0' ||
          key === '+' ||
          key === '-' ||
          key === '=' ||
          key === '_' ||
          key === '0')
      ) {
        return {
          keyLabel: 'Ctrl + 배율 조절',
          reason: '정확한 보안 및 사이드 패널 감지를 위해 브라우저 화면 배율 변경이 제한됩니다.',
        };
      }

      // 6. Local File Open: Ctrl+O
      if (ctrlOrMeta && (code === 'KeyO' || keyCode === 79 || key === 'o' || key === 'ㅐ')) {
        return {
          keyLabel: 'Ctrl + O (파일 열기)',
          reason: '외부 파일 열기 단축키는 실습 보안 정책에 따라 제한됩니다.',
        };
      }

      // 7. Downloads Window: Ctrl+J
      if (ctrlOrMeta && (code === 'KeyJ' || keyCode === 74 || key === 'j' || key === 'ㅓ')) {
        return {
          keyLabel: 'Ctrl + J (다운로드 기록)',
          reason: '다운로드 기록 창 단축키는 보안 정책에 따라 제한됩니다.',
        };
      }

      // 8. History Window: Ctrl+H
      if (ctrlOrMeta && (code === 'KeyH' || keyCode === 72 || key === 'h' || key === 'ㅗ')) {
        return {
          keyLabel: 'Ctrl + H (방문 기록)',
          reason: '방문 기록 창 단축키는 보안 정책에 따라 제한됩니다.',
        };
      }

      // 9. Address Bar Search Jump: Ctrl+K, Ctrl+E, Alt+D
      if (
        (ctrlOrMeta && (code === 'KeyK' || code === 'KeyE' || key === 'k' || key === 'e' || key === 'ㅏ' || key === 'ㄷ')) ||
        (e.altKey && (code === 'KeyD' || key === 'd' || key === 'ㅇ'))
      ) {
        return {
          keyLabel: 'Ctrl + K / Alt + D (검색 점프)',
          reason: '외부 검색창 이동 단축키는 보안 정책에 따라 제한됩니다.',
        };
      }

      // 10. Screen Capture: PrintScreen
      if (code === 'PrintScreen' || keyCode === 44 || key === 'printscreen') {
        try {
          navigator.clipboard.writeText('');
        } catch (_) {}
        return {
          keyLabel: 'PrintScreen (화면 캡처)',
          reason: '문제 유출 방지를 위해 화면 캡처가 제한되며 클립보드가 초기화되었습니다.',
        };
      }

      // External Paste: Ctrl+V (or Cmd+V) outside editor
      if (ctrlOrMeta && (code === 'KeyV' || keyCode === 86 || key === 'v' || key === 'ㅍ')) {
        const activeEl = document.activeElement;
        const isMonaco = activeEl && (
          activeEl.classList?.contains('inputarea') ||
          Boolean(activeEl.closest?.('.monaco-editor'))
        );
        if (!isMonaco) {
          return {
            keyLabel: 'Ctrl + V (외부 붙여넣기)',
            reason: '외부 코드 붙여넣기는 실습 보안 정책에 따라 차단됩니다. 직접 코드를 타이핑해 주세요!',
          };
        }
      }

      return null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const blocked = getBlockedKeyInfo(e);
      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        triggerToastRef.current(blocked.keyLabel, blocked.reason);
        return false;
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (window.location.pathname.startsWith('/admin')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      triggerToastRef.current(
        '마우스 우클릭',
        '코드 및 실습 환경 보호를 위해 마우스 오른쪽 버튼 메뉴가 제한됩니다.'
      );
      return false;
    };

    const handleWheel = (e: WheelEvent) => {
      if (window.location.pathname.startsWith('/admin')) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        triggerToastRef.current('Ctrl + 휠 줌', '브라우저 화면 배율 변경이 제한됩니다.');
      }
    };

    // Attach in capture phase on both window and document
    window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
    document.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
    window.addEventListener('contextmenu', handleContextMenu, { capture: true, passive: false });
    document.addEventListener('contextmenu', handleContextMenu, { capture: true, passive: false });
    window.addEventListener('wheel', handleWheel, { capture: true, passive: false });

    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true } as any);
      document.removeEventListener('keydown', handleKeyDown, { capture: true } as any);
      window.removeEventListener('contextmenu', handleContextMenu, { capture: true } as any);
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true } as any);
      window.removeEventListener('wheel', handleWheel, { capture: true } as any);
    };
  }, [isAdminPath]);

  // 2. Comprehensive Security Detection: DevTools, Browser Side Panels (Gemini AI), Window Snapping
  useEffect(() => {
    if (isAdminPath) {
      setSecurityBlockType(null);
      return;
    }

    const checkSecurity = () => {
      if (window.location.pathname.startsWith('/admin')) {
        setSecurityBlockType(null);
        return;
      }

      // 브라우저 화면 배율(Zoom 110%~125%)에 따른 오탐을 방지하기 위해 DPR(Device Pixel Ratio) 보정 적용
      const dpr = window.devicePixelRatio || 1;
      const effectiveWidthDiff = Math.max(0, window.outerWidth / dpr - window.innerWidth);
      const effectiveHeightDiff = Math.max(0, window.outerHeight / dpr - window.innerHeight);

      // 실제 외부 패널(Gemini 사이드 패널 또는 우측/하단 개발자 도구)은 최소 300px 이상을 차지함
      // 110% 확대 배율이나 스크롤바 오차 등은 안전하게 통과시키고 실제 패널 열림만 정확히 감지
      const isSideOrBottomOccupied = effectiveWidthDiff >= 300 || effectiveHeightDiff >= 180;

      // 데스크톱 환경에서 창을 반으로 쪼개서 사용하는 화면 분할(스냅) 감지
      const isSplitScreen = window.screen.availWidth >= 1200 && window.innerWidth < 768;

      let detectedType: SecurityBlockType = null;
      if (isSideOrBottomOccupied || isSplitScreen) {
        detectedType = 'security_violation';
      }

      setSecurityBlockType((prev) => (prev !== detectedType ? detectedType : prev));
    };

    // 1. Instant trigger on window resize
    window.addEventListener('resize', checkSecurity);

    // 2. Polling fallback (200ms)
    const intervalId = setInterval(checkSecurity, 200);

    // Run check immediately on mount
    checkSecurity();

    return () => {
      window.removeEventListener('resize', checkSecurity);
      clearInterval(intervalId);
    };
  }, [isAdminPath]);

  // When security block is active, override document.title so AI context cannot extract title hints
  useEffect(() => {
    if (securityBlockType && !isAdminPath) {
      const prevTitle = document.title;
      document.title = '보안 경고 - Python Lab';
      return () => {
        document.title = prevTitle;
      };
    }
  }, [securityBlockType, isAdminPath]);

  return (
    <>
      {securityBlockType && !isAdminPath && (
        <div className="fixed inset-0 z-[999999] bg-slate-950/95 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center select-none animate-in fade-in duration-200">
          <div className="relative mb-6">
            <div className="w-24 h-24 rounded-3xl bg-rose-500/10 border-2 border-rose-500/30 flex items-center justify-center shadow-2xl shadow-rose-500/20 animate-pulse">
              <ShieldAlert className="w-12 h-12 text-rose-500" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-slate-900 border border-rose-500/40 flex items-center justify-center">
              <Lock className="w-4 h-4 text-rose-400" />
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold mb-3">
            <span>🚨 실습 및 평가 보안 정책</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-3">
            보안 경고: 외부 도구 및 보조 패널 감지됨
          </h2>

          <div className="max-w-md space-y-3 mb-8">
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
              공정한 코딩 실습 및 평가 환경 보호를 위해 <strong className="text-rose-400">개발자 도구(F12)</strong> 및 <strong className="text-indigo-300">브라우저 사이드 패널(Gemini 등 AI 도우미)</strong>의 사용이 엄격히 제한됩니다.
            </p>
            <p className="text-slate-400 text-xs sm:text-sm">
              화면을 계속 이용하시려면 열려 있는 <span className="text-rose-300 font-semibold underline underline-offset-4">개발자 도구 또는 사이드 패널 창을 닫아주세요.</span>
            </p>
          </div>

          <div className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-300 text-xs shadow-lg">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
            <span>외부 창이나 패널을 닫으면 자동으로 원래 실습 화면으로 복귀합니다.</span>
          </div>
        </div>
      )}

      {/* Top Security Notification Banner for Blocked Keys / Actions */}
      {securityToast && !isAdminPath && (
        <div
          key={securityToast.id}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[999998] w-[92%] max-w-lg pointer-events-auto transition-all animate-in slide-in-from-top-3 fade-in duration-200"
          role="alert"
        >
          <div className="bg-slate-900/95 backdrop-blur-xl border border-amber-500/50 shadow-2xl shadow-amber-500/20 rounded-2xl p-3.5 sm:p-4 text-white flex items-start gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0 text-amber-400 mt-0.5 shadow-inner">
              <AlertTriangle className="w-5 h-5 animate-bounce" />
            </div>

            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 font-mono font-bold text-amber-300 text-xs shadow-sm">
                  {securityToast.keyLabel}
                </span>
                <span className="text-xs font-bold text-amber-400 tracking-wide">
                  단축키 사용 제한 안내
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-200 font-medium leading-snug">
                {securityToast.reason}
              </p>
            </div>

            <button
              onClick={() => setSecurityToast(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0 -mr-1 -mt-1"
              title="닫기"
              type="button"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div
        style={
          securityBlockType && !isAdminPath
            ? { display: 'none', visibility: 'hidden' }
            : undefined
        }
        aria-hidden={securityBlockType && !isAdminPath ? true : undefined}
        className={
          securityBlockType && !isAdminPath
            ? 'pointer-events-none select-none blur-2xl transition-all duration-300 filter'
            : ''
        }
      >
        {children}
      </div>
    </>
  );
};

export const navigate = (url: string) => {
  const current = window.location.pathname + window.location.search;
  if (current === url) return;
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

const Router: React.FC = () => {
  const { student, admin, loading } = useAuth();
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    const handleLocationChange = () => {
      setPath(window.location.pathname);
    };

    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const isSuperAdmin = admin?.role === 'SUPERADMIN' || admin?.role === 'admin' || admin?.username === 'admin' || (admin && admin.role !== 'TEACHER');

  useEffect(() => {
    if (path.startsWith('/admin')) {
      document.title = isSuperAdmin ? 'Python Lab - 최고 관리자' : 'Python Lab - 교사';
    } else {
      document.title = 'Python Lab - 학생';
    }
  }, [path, isSuperAdmin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // --- Strict Student Boundary: Block logged-in students from viewing or accessing /admin ---
  if (student && !admin && path.startsWith('/admin')) {
    navigate('/');
    return <StudentActivity />;
  }

  // --- Strict Mandatory Password Change for Initial / Reset Accounts ---
  if (admin && admin.must_change_password) {
    return <ForcePasswordChangeModal username={admin.username} name={admin.name} />;
  }

  // --- Admin Routes ---

  if (path === '/admin') {
    if (admin) {
      if (isSuperAdmin) {
        navigate('/admin/teachers');
        return <AdminTeachers />;
      }
      navigate('/admin/dashboard');
      return <AdminDashboard />;
    }
    return <AdminLogin />;
  }

  if (path.startsWith('/admin')) {
    if (!admin) {
      navigate('/admin');
      return <AdminLogin />;
    }

    // Regular Teacher isolation: Cannot access /admin/teachers or /admin/network
    if (!isSuperAdmin && (path === '/admin/teachers' || path === '/admin/network')) {
      navigate('/admin/dashboard');
      return <AdminDashboard />;
    }

    // SuperAdmin exclusive management routes
    if (path === '/admin/teachers') return <AdminTeachers />;
    if (path === '/admin/network') return <AdminTeachers initialTab="network" />;

    // Shared routes (Accessible by both SuperAdmin and Teachers)
    if (path === '/admin/dashboard') return <AdminDashboard />;
    if (path === '/admin/live') return <AdminLive />;
    if (path === '/admin/students') return <AdminStudents />;
    if (path === '/admin/groups') return <AdminStudents initialTab="groups" />;
    if (path === '/admin/activities') return <AdminActivities />;
    if (path === '/admin/guide') return <AdminGuide />;
    if (path === '/admin/server-status') return <AdminServerStatus />;
    if (path === '/admin/submissions') {
      navigate('/admin/dashboard');
      return <AdminDashboard />;
    }
    return <AdminDashboard />;
  }

  // --- Student Routes ---
  if (path === '/gallery') {
    navigate('/');
    return <StudentActivity />;
  }

  if (!student) {
    return <StudentLogin />;
  }

  if (path === '/' || path === '/activity') {
    return <StudentActivity />;
  }

  if (path === '/editor') {
    return <StudentEditor />;
  }

  return <StudentActivity />;
};

export default function App() {
  return (
    <AuthProvider>
      <AdminNotificationProvider>
        <SecurityGuard>
          <Router />
          <StudentLoginApprovalToast />
        </SecurityGuard>
      </AdminNotificationProvider>
    </AuthProvider>
  );
}


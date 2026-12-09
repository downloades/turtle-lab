import React, { useState, useEffect } from 'react';
import { wsService } from '../services/ws';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { 
  ShieldAlert, 
  X, 
  Check, 
  ChevronRight, 
  ChevronLeft, 
  Clock, 
  Laptop, 
  Globe, 
  AlertTriangle 
} from 'lucide-react';

interface LoginApprovalRequest {
  ticket_id: string;
  attempt_ip: string;
  attempt_uuid: string;
  expires_at: number;
  timeout_seconds: number;
}

export const StudentLoginApprovalToast: React.FC = () => {
  const { student, logoutStudent } = useAuth();
  const [request, setRequest] = useState<LoginApprovalRequest | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Listen for WebSocket approval requests (No sound as requested)
  useEffect(() => {
    if (!student) {
      setRequest(null);
      return;
    }

    const unsubRequest = wsService.on('student_login_approval_request', (data: any) => {
      if (!data || !data.ticket_id) return;
      const now = Date.now() / 1000;
      const expiresAt = data.expires_at || (now + 30);
      const remaining = Math.max(1, Math.round(expiresAt - now));

      setRequest({
        ticket_id: data.ticket_id,
        attempt_ip: data.attempt_ip || '알 수 없음',
        attempt_uuid: data.attempt_uuid || '식별자 없음',
        expires_at: expiresAt,
        timeout_seconds: remaining,
      });
      setRemainingSeconds(remaining);
      setIsCollapsed(false);
    });

    const unsubCancel = wsService.on('student_login_approval_cancelled', (_data: any) => {
      // Dismiss approval request card immediately upon cancellation by the other device
      setRequest(null);
      setIsCollapsed(false);
    });

    return () => {
      unsubRequest();
      unsubCancel();
    };
  }, [student, request?.ticket_id]);

  // 1-second countdown timer (auto dismiss on timeout)
  useEffect(() => {
    if (!request) return;

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setRequest(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [request]);

  const handleRespond = async (action: 'approved' | 'rejected') => {
    if (!request || isSubmitting) return;
    try {
      setIsSubmitting(true);
      await api.respondStudentLoginApproval(request.ticket_id, action);
      setRequest(null);
      if (action === 'approved') {
        // Safe logout since session was transferred
        await logoutStudent();
      }
    } catch (err: any) {
      alert(err.message || '요청 처리에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!request) return null;

  // Collapsed state: Compact pill on right edge ("본인이 닫고 열고 가능하게")
  if (isCollapsed) {
    return (
      <div className="fixed right-4 bottom-6 z-[99999] animate-in slide-in-from-right duration-200">
        <button
          onClick={() => setIsCollapsed(false)}
          className="flex items-center space-x-2 px-4 py-2.5 bg-amber-950/95 hover:bg-amber-900 border-2 border-amber-500 rounded-2xl text-amber-200 font-bold text-xs sm:text-sm shadow-2xl backdrop-blur-md cursor-pointer transition hover:scale-105"
          title="로그인 승인 요청 창 펼치기"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
          <span>다른 기기 로그인 요청 ({remainingSeconds}초)</span>
          <ChevronLeft className="w-4 h-4 text-amber-400" />
        </button>
      </div>
    );
  }

  // Expanded state: Persistent floating card on right edge
  const progressPercent = Math.max(0, Math.min(100, (remainingSeconds / (request.timeout_seconds || 30)) * 100));

  return (
    <div className="fixed right-4 sm:right-6 bottom-6 z-[99999] max-w-sm sm:max-w-md w-full animate-in slide-in-from-right duration-200">
      <div className="bg-slate-900/95 border-2 border-amber-500/80 rounded-3xl p-5 sm:p-6 shadow-2xl backdrop-blur-lg text-slate-100 flex flex-col relative overflow-hidden">
        
        {/* Top Progress Countdown Bar */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-800">
          <div 
            className="h-full bg-amber-400 transition-all duration-1000 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Header with Title and Collapse/Close Button */}
        <div className="flex items-start justify-between gap-3 mb-3 pt-1">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-950/90 border border-amber-700/80 flex items-center justify-center text-amber-400 shrink-0 shadow-md">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-1.5">
                <h4 className="font-black text-white text-base tracking-tight">다른 기기 로그인 요청</h4>
              </div>
              <span className="text-[11px] text-amber-400 font-bold flex items-center space-x-1">
                <Clock className="w-3 h-3 inline" />
                <span>남은 시간: {remainingSeconds}초</span>
              </span>
            </div>
          </div>

          {/* User can collapse/close card at any time */}
          <button
            onClick={() => setIsCollapsed(true)}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
            title="알림 창 접기 (우측 하단 작은 버튼으로 축소)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed mb-3">
          다른 컴퓨터나 브라우저에서 내 계정으로 로그인을 시도하고 있습니다. 본인이 맞습니까?
        </p>

        {/* IP and UUID Information Card */}
        <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-3 mb-4 space-y-1.5 text-xs font-mono shadow-inner">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-sans flex items-center space-x-1">
              <Globe className="w-3 h-3 text-cyan-400 inline" />
              <span>시도 IP 주소:</span>
            </span>
            <span className="font-bold text-cyan-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
              {request.attempt_ip}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-sans flex items-center space-x-1">
              <Laptop className="w-3 h-3 text-amber-400 inline" />
              <span>기기 UUID:</span>
            </span>
            <span 
              className="font-bold text-amber-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 truncate max-w-[170px]" 
              title={request.attempt_uuid}
            >
              {request.attempt_uuid}
            </span>
          </div>
        </div>

        {/* Action Buttons: [🚫 거부] vs [✅ 승인] */}
        <div className="flex items-center space-x-2 pt-1">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleRespond('rejected')}
            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-200 hover:text-rose-300 border border-slate-700 hover:border-rose-800 font-bold text-xs sm:text-sm transition flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm disabled:opacity-50"
            title="내가 아닙니다. 로그인을 차단합니다."
          >
            <X className="w-4 h-4 text-rose-400" />
            <span>🚫 거부 (내가 아님)</span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleRespond('approved')}
            className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm transition shadow-lg shadow-emerald-600/30 flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
            title="내가 맞습니다. 현재 기기를 종료하고 새 기기로 전환합니다."
          >
            <Check className="w-4 h-4 text-white" />
            <span>✅ 승인 (새 기기 전환)</span>
          </button>
        </div>
      </div>
    </div>
  );
};

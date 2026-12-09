import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { wsService } from '../services/ws';
import { AdminSettingsModal } from './AdminSettingsModal';
import { AdminLogModal } from './AdminLogModal';
import { 
  Terminal, 
  LogOut, 
  Users, 
  Layers, 
  FolderKanban, 
  Activity as ActivityIcon,
  Radio, 
  Menu,
  X,
  Code2,
  KeyRound,
  Globe,
  Bell,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Award,
  Sparkles,
  Code,
  Calendar,
  ChevronRight,
  BookOpen,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Copy,
  ExternalLink,
  UserX,
  Lock,
} from 'lucide-react';

import { api } from '../services/api';
import { formatTimeKST } from '../utils/date';
import { navigate } from '../App';
import { useAdminNotification } from '../context/AdminNotificationContext';

interface NavbarProps {
  currentStepInfo?: string;
}

export const Navbar: React.FC<NavbarProps> = ({ currentStepInfo }) => {
  const { student, admin, logoutStudent, logoutAdmin } = useAuth();
  const [wsConnected, setWsConnected] = useState(wsService.isConnected);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showLogModal, setShowLogModal] = useState(false);
  const [adminIp, setAdminIp] = useState<string | null>(admin?.client_ip || null);

  // Global Notification state from AdminNotificationContext
  const {
    notificationsEnabled,
    toggleNotifications,
    eventLogs,
    unreadCount,
    markAllAsRead,
    clearAllLogs,
  } = useAdminNotification();

  const [isBellOpen, setIsBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setWsConnected(wsService.isConnected);

    const unsubConn = wsService.on('connection_change', (data) => {
      setWsConnected(data.connected);
    });

    const handleClickOutside = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setIsBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      unsubConn();
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);


  const path = window.location.pathname;
  const isAdminRoute = path.startsWith('/admin');

  useEffect(() => {
    if (isAdminRoute && admin) {
      if (admin.client_ip) {
        setAdminIp(admin.client_ip);
      } else {
        api.getAdminMe().then((res) => {
          if (res.client_ip) setAdminIp(res.client_ip);
        }).catch(() => {});
      }
    }
  }, [isAdminRoute, admin]);

  // --- Admin Navigation Bar ---
  if (isAdminRoute && admin) {
    const isSuperAdmin = admin?.role === 'SUPERADMIN' || admin?.role === 'admin' || admin?.username === 'admin' || (admin && admin.role !== 'TEACHER');

    return (
      <header className="bg-slate-900 border-b border-slate-800 text-slate-200 px-4 sm:px-6 lg:px-8 py-3 select-none sticky top-0 z-40 shadow-sm">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center space-x-6 sm:space-x-8">
            <a
              href={isSuperAdmin ? '/admin/teachers' : '/admin/dashboard'}
              onClick={(e) => {
                e.preventDefault();
                navigate(isSuperAdmin ? '/admin/teachers' : '/admin/dashboard');
              }}
              className="flex items-center space-x-2.5 sm:space-x-3 text-white font-bold text-base sm:text-lg hover:opacity-90 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <div className={`w-8 h-8 rounded-lg ${isSuperAdmin ? 'bg-amber-600' : 'bg-indigo-600'} flex items-center justify-center text-white text-sm font-black shadow-md shrink-0`}>
                PL
              </div>
              <span className="tracking-tight font-black text-slate-100 text-base sm:text-lg whitespace-nowrap shrink-0">
                Python Lab <span className={`${isSuperAdmin ? 'text-amber-400' : 'text-indigo-400'} font-bold text-xs sm:text-sm ml-1 whitespace-nowrap`}>
                  {isSuperAdmin ? '- 최고 관리자' : '- 교사'}
                </span>
              </span>
            </a>

            {/* Desktop Admin Nav */}
            <nav className="hidden lg:flex items-center space-x-1.5 xl:space-x-2">
              {isSuperAdmin ? (
                /* SuperAdmin Only Dedicated Menus */
                <>
                  <a
                    href="/admin/teachers?tab=teachers"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/teachers?tab=teachers');
                    }}
                    className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      (path === '/admin/teachers' && (!window.location.search || window.location.search.includes('tab=teachers'))) || path === '/admin'
                        ? 'bg-amber-950/90 text-amber-300 border border-amber-700/80 shadow-sm font-black'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="whitespace-nowrap">교사 계정 관리</span>
                  </a>

                  <a
                    href="/admin/teachers?tab=network"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/teachers?tab=network');
                    }}
                    className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      (path === '/admin/teachers' && window.location.search.includes('tab=network')) || path === '/admin/network'
                        ? 'bg-cyan-950/90 text-cyan-300 border border-cyan-700/80 shadow-sm font-black'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="whitespace-nowrap">네트워크 &amp; 로그인</span>
                  </a>

                  <a
                    href="/admin/server-status"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/server-status');
                    }}
                    className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/server-status' || (path === '/admin/teachers' && window.location.search.includes('tab=server'))
                        ? 'bg-slate-800 text-cyan-300 border border-cyan-800/80 shadow-sm font-black'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <ActivityIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="whitespace-nowrap">서버 상태</span>
                  </a>
                </>
              ) : (
                /* Regular Teacher Classroom Menus */
                <>
                  <a
                    href="/admin/dashboard"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/dashboard');
                    }}
                    className={`px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/dashboard'
                        ? 'bg-slate-800 text-white shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    대시보드
                  </a>
                  <a
                    href="/admin/live"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/live');
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/live'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800 shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
                    <span className="whitespace-nowrap">실시간 현황</span>
                  </a>
                  <a
                    href="/admin/students"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/students');
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/students' || path === '/admin/groups'
                        ? 'bg-slate-800 text-white shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">학생 관리</span>
                  </a>
                  <a
                    href="/admin/activities"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/activities');
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/activities'
                        ? 'bg-slate-800 text-white shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <FolderKanban className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">활동 관리</span>
                  </a>
                  <a
                    href="/admin/server-status"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/server-status');
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/server-status'
                        ? 'bg-slate-800 text-cyan-300 border border-cyan-800/60 shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <ActivityIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="whitespace-nowrap">서버 상태</span>
                  </a>
                  <a
                    href="/admin/guide"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/guide');
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      path === '/admin/guide'
                        ? 'bg-amber-950/80 text-amber-300 border border-amber-700/80 shadow-inner font-black'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="whitespace-nowrap">시스템 설명</span>
                  </a>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-2.5 shrink-0">
            {/* Superadmin / Teacher Role Badge */}
            {isSuperAdmin ? (
              <span className="inline-flex items-center space-x-1 text-xs font-black text-amber-300 bg-amber-950/80 border border-amber-700/80 px-2.5 py-1.5 rounded-lg shadow-sm whitespace-nowrap shrink-0">
                <span>👑 최고 관리자</span>
              </span>
            ) : (
              <span className="inline-flex items-center space-x-1 text-xs font-black text-indigo-300 bg-indigo-950/80 border border-indigo-700/80 px-2.5 py-1.5 rounded-lg shadow-sm whitespace-nowrap shrink-0 max-w-[280px]">
                <span className="truncate">👨‍🏫 교사 [ {(admin?.name || admin?.username || '').replace(/\[+([^\]]+)\]+/g, '$1').trim()} ]</span>
              </span>
            )}

            {/* Admin IP Display */}
            {adminIp && (
              <div 
                className="flex items-center space-x-1.5 text-xs text-cyan-300 bg-slate-950 px-2.5 sm:px-3 py-1.5 rounded-lg border border-cyan-800/60 font-mono font-bold shadow-sm shrink-0 whitespace-nowrap"
                title="현재 접속 중인 관리자/교사 IP 주소"
              >
                <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-slate-400 font-sans font-medium text-[11px] hidden sm:inline">내 IP:</span>
                <span>{adminIp}</span>
              </div>
            )}

            {/* Live Connection Status Button */}
            <button
              type="button"
              onClick={() => {
                if (!wsConnected) {
                  wsService.reconnect();
                }
              }}
              className={`flex items-center space-x-2 text-xs px-3 py-1.5 rounded-lg border font-medium transition select-none shrink-0 whitespace-nowrap ${
                wsConnected 
                  ? 'text-slate-300 bg-slate-950 border-slate-800 cursor-default' 
                  : 'text-amber-300 bg-amber-950/60 border-amber-800/80 hover:bg-amber-900/60 cursor-pointer shadow-sm'
              }`}
              title={wsConnected ? '실시간 서버와 정상 연결되어 있습니다.' : '실시간 연결 대기 중입니다. 클릭하면 즉시 재연결을 시도합니다.'}
            >
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="whitespace-nowrap">{wsConnected ? '실시간 연결됨' : '연결 준비 중'}</span>
            </button>

            {/* Live Event History Bell Notification */}
            <div className="relative shrink-0" ref={bellRef}>
              <button
                onClick={() => {
                  const nextState = !isBellOpen;
                  setIsBellOpen(nextState);
                  if (nextState) {
                    markAllAsRead();
                  }
                }}
                className={`relative p-1.5 sm:p-2 rounded-lg transition border flex items-center justify-center cursor-pointer shrink-0 ${
                  isBellOpen 
                    ? 'bg-indigo-950 text-cyan-300 border-cyan-500/60 shadow-md ring-1 ring-cyan-500/30' 
                    : 'bg-slate-950 text-slate-300 hover:text-white border-slate-800 hover:bg-slate-900'
                }`}
                title="실시간 알림 및 활동 기록"
              >
                <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-amber-400' : 'text-slate-300'}`} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] text-[10px] font-black text-white bg-rose-500 rounded-full flex items-center justify-center animate-pulse shadow-md border border-slate-900">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Popover Dropdown */}
              {isBellOpen && (
                <div className="absolute right-0 mt-2 w-[340px] sm:w-[400px] bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[500px]">
                  {/* Dropdown Header */}
                  <div className="p-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between shrink-0">
                    <div className="flex items-center space-x-2">
                      <div className="p-1.5 rounded-lg bg-indigo-950 border border-indigo-800/80 text-cyan-300">
                        <Bell className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs sm:text-sm font-black text-white">최근 알림 로그</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      {eventLogs.length > 0 && (
                        <button
                          onClick={clearAllLogs}
                          className="text-[11px] text-slate-400 hover:text-rose-400 flex items-center space-x-1 px-2 py-1 rounded hover:bg-slate-800 transition cursor-pointer"
                          title="최근 기록 지우기"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>비우기</span>
                        </button>
                      )}
                      <button
                        onClick={() => setIsBellOpen(false)}
                        className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Notification ON/OFF Control Panel */}
                  <div className="px-3.5 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between shrink-0">
                    <div className="flex flex-col pr-2">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-slate-200">실시간 팝업 알림</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-black tracking-wide ${
                          notificationsEnabled 
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' 
                            : 'bg-rose-950 text-rose-300 border border-rose-800'
                        }`}>
                          {notificationsEnabled ? 'ON (수신 중)' : 'OFF (차단됨)'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {notificationsEnabled 
                          ? '화면 하단에 실시간 플로팅 알림창이 팝업됩니다.' 
                          : '화면 알림창을 끄고 벨 로그에만 조용히 수집합니다.'}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={notificationsEnabled}
                      onClick={toggleNotifications}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                        notificationsEnabled ? 'bg-cyan-600' : 'bg-slate-700'
                      }`}
                      title={notificationsEnabled ? '실시간 팝업 알림 끄기' : '실시간 팝업 알림 켜기'}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Event Log List (Visible height fits ~3 items, scrollable up to 10) */}
                  <div className="divide-y divide-slate-800/80 overflow-y-auto max-h-[220px] p-1">
                    {eventLogs.length === 0 ? (
                      <div className="py-8 px-4 text-center text-slate-500 text-xs">
                        <Bell className="w-8 h-8 text-slate-700 mx-auto mb-2 opacity-40" />
                        수신된 최근 알림이 없습니다.
                      </div>
                    ) : (
                      eventLogs.map((log) => (
                        <div key={log.id} className="p-2.5 hover:bg-slate-800/50 rounded-xl transition flex items-start space-x-2.5">
                          <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                            log.type === 'connect' || log.type === 'tab_focused' ? 'bg-emerald-500/20 text-emerald-400' :
                            log.type === 'tab_blurred' ? 'bg-rose-500/25 text-rose-400' :
                            log.type === 'security_alert' ? 'bg-rose-500/30 text-rose-300 border border-rose-500/50' :
                            log.type === 'paste_alert' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40' :
                            log.type === 'duplicate_attempt' ? 'bg-amber-500/20 text-amber-400' :
                            log.type === 'force_login' ? 'bg-purple-500/20 text-purple-400' :
                            log.type === 'admin_login' ? (log.title.includes('최고 관리자') ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30') :
                            log.type === 'admin_logout' ? (log.title.includes('최고 관리자') ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-slate-700/40 text-slate-300 border border-slate-600/40') :
                            log.type === 'admin_force_logout' ? 'bg-rose-500/30 text-rose-300 border border-rose-500/40' :
                            log.type === 'student_force_logout' ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' :
                            log.type === 'teacher_alert' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' :
                            log.type === 'password_change' ? (log.title.includes('최고 관리자') ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40') :
                            log.type === 'password_reset' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' :
                            log.type === 'disconnect' ? 'bg-rose-500/20 text-rose-400' :
                            log.type === 'grade' ? 'bg-amber-500/20 text-amber-400' :
                            log.type === 'submit' ? 'bg-indigo-500/20 text-indigo-400' :
                            log.type === 'step_enter' ? 'bg-blue-500/20 text-blue-400' :
                            'bg-cyan-500/20 text-cyan-400'
                          }`}>
                            {(log.type === 'connect' || log.type === 'tab_focused') && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {log.type === 'security_alert' && <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
                            {log.type === 'paste_alert' && <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                            {(log.type === 'duplicate_attempt' || log.type === 'tab_blurred') && <AlertTriangle className="w-3.5 h-3.5" />}
                            {log.type === 'force_login' && <RotateCcw className="w-3.5 h-3.5" />}
                            {log.type === 'admin_login' && (
                              log.title.includes('최고 관리자') ? <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> : <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                            )}
                            {log.type === 'admin_logout' && (
                              log.title.includes('최고 관리자') ? <LogOut className="w-3.5 h-3.5 text-amber-400" /> : <LogOut className="w-3.5 h-3.5 text-slate-300" />
                            )}
                            {log.type === 'admin_force_logout' && <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
                            {log.type === 'student_force_logout' && <UserX className="w-3.5 h-3.5 text-purple-400" />}
                            {log.type === 'teacher_alert' && <Users className="w-3.5 h-3.5 text-cyan-400" />}
                            {log.type === 'password_change' && (
                              log.title.includes('최고 관리자') ? <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> : <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                            )}
                            {log.type === 'password_reset' && <RotateCcw className="w-3.5 h-3.5 text-purple-300" />}
                            {log.type === 'disconnect' && <AlertCircle className="w-3.5 h-3.5" />}
                            {log.type === 'grade' && <Award className="w-3.5 h-3.5" />}
                            {log.type === 'submit' && <Sparkles className="w-3.5 h-3.5" />}
                            {log.type === 'run' && <Code className="w-3.5 h-3.5" />}
                            {log.type === 'step_enter' && <BookOpen className="w-3.5 h-3.5" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-white truncate">{log.title}</span>
                              <span className="text-[10px] text-slate-500 font-mono ml-2 shrink-0">{log.timeStr}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{log.detail}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Dropdown Footer: Full Log Modal Trigger */}
                  <div className="p-2.5 bg-slate-950 border-t border-slate-800 shrink-0">
                    <button
                      onClick={() => {
                        setIsBellOpen(false);
                        markAllAsRead();
                        setShowLogModal(true);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white text-xs font-bold transition flex items-center justify-center space-x-2 border border-indigo-500/30"
                    >
                      <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                      <span>로그 전체 보기 (날짜별 조회)</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowSettingsModal(true)}
              className="flex items-center space-x-1.5 text-xs text-slate-200 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg font-bold transition border border-slate-700"
              title="관리자 비밀번호 변경"
            >
              <KeyRound className="w-4 h-4 text-indigo-400" />
              <span className="hidden sm:inline">비밀번호 변경</span>
            </button>

            <button
              onClick={() => {
                sessionStorage.removeItem('admin_toast_notifications_enabled');
                logoutAdmin();
              }}
              className="text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg font-bold transition border border-slate-700"
            >
              로그아웃
            </button>

            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white bg-slate-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown for Admin */}
        {mobileMenuOpen && (
          <div className="lg:hidden mt-3 pt-3 border-t border-slate-800 grid grid-cols-2 gap-2 pb-1">
            {isSuperAdmin ? (
              /* SuperAdmin Mobile Menus Only */
              <>
                <div className="col-span-2 text-[11px] font-black uppercase tracking-wider text-amber-400 px-1 pt-1">
                  👑 최고 관리자 전용
                </div>
                <a
                  href="/admin/teachers?tab=teachers"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/teachers?tab=teachers');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-xs text-amber-300 bg-amber-950/70 border border-amber-800/80 font-bold hover:bg-amber-900 flex items-center justify-center space-x-1.5 cursor-pointer text-center whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>교사 계정 관리</span>
                </a>
                <a
                  href="/admin/teachers?tab=network"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/teachers?tab=network');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-xs text-cyan-300 bg-cyan-950/70 border border-cyan-800/80 font-bold hover:bg-cyan-900 flex items-center justify-center space-x-1.5 cursor-pointer text-center whitespace-nowrap"
                >
                  <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>네트워크 &amp; 로그인</span>
                </a>
                <a
                  href="/admin/server-status"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/server-status');
                    setMobileMenuOpen(false);
                  }}
                  className="col-span-2 px-3.5 py-2.5 rounded-xl text-xs text-cyan-300 bg-slate-800 border border-slate-700 font-bold hover:bg-slate-700 flex items-center justify-center space-x-1.5 cursor-pointer text-center whitespace-nowrap"
                >
                  <ActivityIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>서버 상태 및 자원 모니터링</span>
                </a>
              </>
            ) : (
              /* Regular Teacher Mobile Menus */
              <>
                <a
                  href="/admin/dashboard"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/dashboard');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-sm text-slate-200 bg-slate-800 font-bold hover:bg-slate-700 cursor-pointer text-center whitespace-nowrap"
                >
                  대시보드
                </a>
                <a
                  href="/admin/live"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/live');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-sm text-emerald-300 bg-emerald-950 font-bold hover:bg-emerald-900 cursor-pointer text-center whitespace-nowrap"
                >
                  실시간 현황
                </a>
                <a
                  href="/admin/students"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/students');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-sm text-slate-200 bg-slate-800 font-bold hover:bg-slate-700 cursor-pointer text-center whitespace-nowrap"
                >
                  학생 관리
                </a>
                <a
                  href="/admin/activities"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/activities');
                    setMobileMenuOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-sm text-slate-200 bg-slate-800 font-bold hover:bg-slate-700 cursor-pointer text-center whitespace-nowrap"
                >
                  활동 관리
                </a>
                <a
                  href="/admin/server-status"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/server-status');
                    setMobileMenuOpen(false);
                  }}
                  className="col-span-2 px-3.5 py-2.5 rounded-xl text-sm text-cyan-300 bg-slate-800 font-bold hover:bg-slate-700 flex items-center justify-center space-x-1.5 cursor-pointer text-center whitespace-nowrap"
                >
                  <ActivityIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>서버 상태</span>
                </a>
                <a
                  href="/admin/guide"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/admin/guide');
                    setMobileMenuOpen(false);
                  }}
                  className="col-span-2 px-3.5 py-2.5 rounded-xl text-sm text-amber-300 bg-amber-950/70 border border-amber-800/80 font-bold hover:bg-amber-900 flex items-center justify-center space-x-1.5 cursor-pointer text-center whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>시스템 설명 & 운영 가이드</span>
                </a>
              </>
            )}
          </div>
        )}

        <AdminSettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
        />

        <AdminLogModal
          isOpen={showLogModal}
          onClose={() => setShowLogModal(false)}
        />
      </header>
    );
  }

  // --- Student Navigation Bar ---
  return (
    <header className="bg-slate-900 border-b border-slate-800 text-slate-200 px-4 sm:px-6 lg:px-8 py-3 select-none sticky top-0 z-40 shadow-sm w-full">
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center space-x-4 sm:space-x-8">
          <a
            href="/activity"
            onClick={(e) => {
              e.preventDefault();
              const savedActId = student ? localStorage.getItem(`turtle_selected_activity_${student.id}`) : null;
              navigate(savedActId ? `/activity?activity=${savedActId}` : '/activity');
            }}
            className="flex items-center space-x-2.5 text-white font-black text-lg hover:opacity-90 transition cursor-pointer"
            title="홈으로 이동"
          >
            <div className="w-8 h-8 rounded-lg bg-cyan-600 flex items-center justify-center text-white text-sm font-black shadow-md">
              <Code2 className="w-5 h-5 text-white" />
            </div>
            <span className="tracking-tight text-white font-extrabold text-base sm:text-lg">
              Python Lab <span className="text-cyan-400 font-bold text-xs sm:text-sm ml-1">- 학생</span>
            </span>
          </a>
        </div>

        {student && (
          <div className="flex items-center space-x-3 sm:space-x-4">
            {currentStepInfo && (
              <span className="text-xs bg-slate-950 text-cyan-300 border border-cyan-800/80 px-3 py-1 rounded-lg font-mono font-bold shadow-sm">
                {currentStepInfo}
              </span>
            )}

            <div className="flex items-center space-x-2 bg-slate-800 border border-slate-700 px-3.5 py-1.5 rounded-lg text-sm shadow-sm">
              <span className="font-extrabold text-slate-100">{student.name}</span>
              <span className="text-slate-400 text-xs">({student.student_number})</span>
              {student.group_name && (
                <span className="hidden sm:inline text-xs font-semibold bg-slate-900 text-cyan-400 px-2 py-0.5 rounded border border-slate-700 ml-1">
                  {student.group_name}
                </span>
              )}
            </div>

            <button
              onClick={logoutStudent}
              title="로그아웃"
              className="text-slate-400 hover:text-rose-400 p-2 hover:bg-slate-800 rounded-lg transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

    </header>
  );
};

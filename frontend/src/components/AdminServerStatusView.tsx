import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { SystemStatus } from '../types';
import { 
  Activity as ActivityIcon, 
  Cpu, 
  HardDrive, 
  Database, 
  Server, 
  Zap, 
  Info
} from 'lucide-react';

export const AdminServerStatusView: React.FC = () => {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const fetchStatus = async () => {
    try {
      const data = await api.getSystemStatus();
      setStatus(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || '서버 상태를 불러올 수 없습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(() => {
      fetchStatus();
      setTick((t) => t + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const getUsageColor = (pct: number) => {
    if (pct >= 85) return 'text-rose-400 bg-rose-950/80 border-rose-800';
    if (pct >= 60) return 'text-amber-400 bg-amber-950/80 border-amber-800';
    return 'text-emerald-400 bg-emerald-950/80 border-emerald-800';
  };

  const getProgressColor = (pct: number) => {
    if (pct >= 85) return 'bg-gradient-to-r from-amber-500 to-rose-500';
    if (pct >= 60) return 'bg-gradient-to-r from-cyan-500 to-amber-500';
    return 'bg-gradient-to-r from-emerald-500 to-cyan-500';
  };

  return (
    <div className="space-y-6">
      {/* Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black text-emerald-400 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>실시간 1초 모니터링 활성화됨</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center space-x-2.5 tracking-tight">
            <ActivityIcon className="w-6 h-6 text-cyan-400" />
            <span>서버 상태 및 자원 모니터링</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 flex items-center space-x-1.5">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <span>본 정보는 Python Lab 호스트 서버의 실시간 하드웨어 및 내부 자원 점유율입니다.</span>
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-950/60 border border-rose-800 text-rose-300 rounded-xl text-sm font-bold">
          {error}
        </div>
      )}

      {/* Server Specification Overview Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 border border-slate-800 rounded-2xl p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-3 bg-cyan-600/20 text-cyan-400 rounded-xl border border-cyan-500/30">
            <Server className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-white">서버 사양</h3>
            <p className="text-xs text-slate-400 mt-0.5">실제 호스트 서버 하드웨어 실시간 사양</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-mono font-black text-cyan-300 shadow-sm">
            CPU: {status ? `${status.cpu_count} Core` : '불러오는 중...'}
          </span>
          <span className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-mono font-black text-indigo-300 shadow-sm">
            RAM: {status ? `${status.ram_total_gb.toFixed(2)} GB` : '불러오는 중...'}
          </span>
          <span className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-mono font-black text-emerald-300 shadow-sm">
            Storage: {status ? `${status.disk_total_gb.toFixed(2)} GB` : '불러오는 중...'}
          </span>
        </div>
      </div>

      {/* Realtime Usage Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. CPU Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-cyan-950 text-cyan-400 rounded-lg border border-cyan-800/60">
                  <Cpu className="w-5 h-5" />
                </div>
                <span className="font-extrabold text-white text-base">CPU 사용률</span>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-black border ${getUsageColor(status?.cpu_percent || 0)}`}>
                {status ? `${status.cpu_percent.toFixed(1)}%` : '0%'}
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-slate-950 h-3 rounded-full overflow-hidden p-0.5 border border-slate-800 mb-4">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${getProgressColor(status?.cpu_percent || 0)}`}
                style={{ width: `${Math.min(100, Math.max(2, status?.cpu_percent || 0))}%` }}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>코어 수</span>
            <span className="font-bold text-white font-mono">{status ? `${status.cpu_count} Core` : '-'}</span>
          </div>
        </div>

        {/* 2. RAM Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-indigo-950 text-indigo-400 rounded-lg border border-indigo-800/60">
                  <Database className="w-5 h-5" />
                </div>
                <span className="font-extrabold text-white text-base">RAM 사용률</span>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-black border ${getUsageColor(status?.ram_percent || 0)}`}>
                {status ? `${status.ram_percent.toFixed(1)}%` : '0%'}
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-slate-950 h-3 rounded-full overflow-hidden p-0.5 border border-slate-800 mb-4">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${getProgressColor(status?.ram_percent || 0)}`}
                style={{ width: `${Math.min(100, Math.max(2, status?.ram_percent || 0))}%` }}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>사용 중: <strong className="text-white font-mono">{status?.ram_used_gb || 0} GB</strong></span>
            <span>총 용량: <strong className="text-white font-mono">{status ? `${status.ram_total_gb} GB` : '-'}</strong></span>
          </div>
        </div>

        {/* 3. Disk Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-emerald-950 text-emerald-400 rounded-lg border border-emerald-800/60">
                  <HardDrive className="w-5 h-5" />
                </div>
                <span className="font-extrabold text-white text-base">디스크 사용률</span>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-black border ${getUsageColor(status?.disk_percent || 0)}`}>
                {status ? `${status.disk_percent.toFixed(1)}%` : '0%'}
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-slate-950 h-3 rounded-full overflow-hidden p-0.5 border border-slate-800 mb-4">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${getProgressColor(status?.disk_percent || 0)}`}
                style={{ width: `${Math.min(100, Math.max(2, status?.disk_percent || 0))}%` }}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>사용 중: <strong className="text-white font-mono">{status?.disk_used_gb || 0} GB</strong></span>
            <span>남은 용량: <strong className="text-emerald-400 font-mono">{status?.disk_free_gb || 0} GB</strong></span>
          </div>
        </div>
      </div>

      {/* Detailed Server Metrics List Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <h3 className="text-base font-black text-white mb-4 flex items-center space-x-2">
          <Zap className="w-5 h-5 text-indigo-400" />
          <span>서버 및 프로세스 상세 정보</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800/90 flex items-center justify-between">
            <span className="text-xs sm:text-sm text-slate-400 font-medium">서버 현재 시간</span>
            <span className="text-xs sm:text-sm font-black text-white font-mono">
              {status?.server_time || '-'}
            </span>
          </div>

          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800/90 flex items-center justify-between">
            <span className="text-xs sm:text-sm text-slate-400 font-medium">서버 업타임</span>
            <span className="text-xs sm:text-sm font-black text-cyan-300 font-mono">
              {status?.uptime_str || '-'}
            </span>
          </div>

          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800/90 flex items-center justify-between">
            <span className="text-xs sm:text-sm text-slate-400 font-medium">프로세스 ID (PID)</span>
            <span className="text-xs sm:text-sm font-black text-indigo-300 font-mono">
              {status?.pid || '-'}
            </span>
          </div>

          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800/90 flex items-center justify-between">
            <span className="text-xs sm:text-sm text-slate-400 font-medium">프로세스 메모리 점유</span>
            <span className="text-xs sm:text-sm font-black text-emerald-300 font-mono">
              {status ? `${status.process_memory_mb} MB` : '-'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

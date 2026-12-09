import React from 'react';
import { Navbar } from '../components/Navbar';
import { AdminServerStatusView } from '../components/AdminServerStatusView';

export const AdminServerStatus: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col select-none">
      <Navbar />
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex flex-col justify-start">
        <AdminServerStatusView />
      </main>
    </div>
  );
};


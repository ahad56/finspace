'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import {
  LayoutDashboard,
  Wallet,
  BookOpen,
  Bot,
  Bell,
  Calendar,
  Menu,
  X,
  LogOut,
  FileText,
  ClipboardCheck,
  UserCircle,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { auth } from '@/lib/firebase-client';
import { useAuth } from '@/context/AuthContext';

const PRIMARY_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/courses', label: 'Courses', icon: BookOpen },
  { href: '/ai-assistant', label: 'AI Study', icon: Bot },
  { href: '/tour-fund', label: 'Tour Fund', icon: Wallet },
];

const MORE_NAV = [
  { href: '/routine', label: 'Class Routine', icon: Calendar },
  { href: '/materials', label: 'Materials Library', icon: FileText },
  { href: '/attendance', label: 'Attendance', icon: ClipboardCheck },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/profile', label: 'My Profile', icon: UserCircle },
];

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const panelName =
    profile?.role === 'super_admin'
      ? 'FinSpace Admin'
      : profile?.role === 'shareholder'
      ? 'FinSpace Shareholder'
      : 'FinSpace Student';

  const handleLogout = async () => {
    await signOut(auth);
    router.replace('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F7F9FC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-slate-200 transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
          <Link href="/dashboard" className="flex items-center gap-2 overflow-hidden">
            {collapsed ? (
              <img
                src="/brand/finspace-emblem.png"
                alt="FinSpace"
                className="h-9 w-9 object-contain"
              />
            ) : (
              <img
                src="/brand/finspace-logo-full.png"
                alt="FinSpace"
                className="h-10 w-auto object-contain"
              />
            )}
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Toggle Sidebar"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {[...PRIMARY_NAV, ...MORE_NAV].map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#0A2259] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut size={18} />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/brand/finspace-emblem.png"
              alt="FinSpace"
              className="h-8 w-8 object-contain lg:hidden"
            />
            <div className="min-w-0">
              <h1 className="text-sm lg:text-base font-semibold text-[#0A2259] truncate">
                {title}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">{panelName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/notifications"
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell size={18} />
            </Link>
            {profile && (
              <div className="hidden sm:block text-right">
                <p className="text-xs font-medium text-slate-800">{profile.fullName}</p>
                <p className="text-[11px] text-slate-500">ID: {profile.studentId}</p>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 grid grid-cols-5 h-16">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active ? 'text-[#0A2259]' : 'text-slate-500'
              }`}
            >
              <Icon size={18} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500"
        >
          <Menu size={18} />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-slate-900/40 flex items-end">
          <div className="w-full bg-white rounded-t-2xl p-4 space-y-2 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="font-semibold text-[#0A2259]">FinSpace Menu</span>
              <button onClick={() => setMoreOpen(false)} className="p-1.5 text-slate-500">
                <X size={20} />
              </button>
            </div>
            {MORE_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut size={18} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

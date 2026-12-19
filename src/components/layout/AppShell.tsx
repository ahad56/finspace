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
  ShieldCheck,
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

const ACADEMIC_NAV = [
  { href: '/routine', label: 'Class Routine', icon: Calendar },
  { href: '/materials', label: 'Materials Library', icon: FileText },
  { href: '/attendance', label: 'Attendance', icon: ClipboardCheck },
];

const ACCOUNT_NAV = [
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/profile', label: 'My Profile', icon: UserCircle },
];

export function AppShell({ title, children }: { title: string; children: React.ReactNode }) {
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

  const roleNav = [
    ...(profile?.role === 'super_admin'
      ? [{ href: '/admin', label: 'Admin Control', icon: ShieldCheck }]
      : []),
    ...(profile?.role === 'shareholder'
      ? [{ href: '/shareholder', label: 'Shareholder Panel', icon: ShieldCheck }]
      : []),
  ];

  const allDrawerNav = [...ACADEMIC_NAV, ...ACCOUNT_NAV, ...roleNav];

  const initials = profile?.fullName
    ? profile.fullName
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
    : 'FS';

  const handleLogout = async () => {
    await signOut(auth);
    router.replace('/login');
  };

  const renderNavItem = (item: { href: string; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }) => {
    const Icon = item.icon;
    const active = pathname === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`group flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 ${
          active
            ? 'bg-[#0A2259] text-white shadow-sm'
            : 'text-slate-600 hover:bg-slate-100 hover:text-[#0A2259]'
        }`}
      >
        <Icon size={17} className={`shrink-0 ${active ? 'text-[#00A8E8]' : 'text-slate-400 group-hover:text-[#0A2259]'}`} />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-slate-200/90 transition-all duration-200 sticky top-0 h-screen ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80">
          <Link href="/dashboard" className="flex items-center gap-2 overflow-hidden">
            {collapsed ? (
              <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-9 w-9 object-contain" />
            ) : (
              <img src="/brand/finspace-logo-full.png" alt="FinSpace" className="h-10 w-auto object-contain" />
            )}
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Toggle Sidebar"
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Core Portal
              </p>
            )}
            {PRIMARY_NAV.map(renderNavItem)}
          </div>

          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Academics
              </p>
            )}
            {ACADEMIC_NAV.map(renderNavItem)}
          </div>

          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Account {roleNav.length > 0 ? '& Role' : ''}
              </p>
            )}
            {ACCOUNT_NAV.map(renderNavItem)}
            {roleNav.map(renderNavItem)}
          </div>
        </nav>

        <div className="p-3 border-t border-slate-200/80 space-y-2">
          {!collapsed && profile && (
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200/70">
              <div className="h-8 w-8 rounded-full bg-[#0A2259] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{profile.fullName}</p>
                <p className="text-[11px] text-slate-500 truncate">{profile.studentId}</p>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut size={17} />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="h-14 lg:h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/dashboard" className="lg:hidden shrink-0">
              <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-8 w-8 object-contain" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm lg:text-base font-bold text-[#0A2259] tracking-tight truncate">
                {title}
              </h1>
              <p className="text-[11px] font-medium text-slate-500 truncate">{panelName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/notifications"
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0A2259] transition-colors"
              aria-label="Notifications"
            >
              <Bell size={18} />
            </Link>
            {profile && (
              <Link
                href="/profile"
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-full bg-slate-100/80 hover:bg-slate-200/70 transition-colors"
              >
                <span className="h-6 w-6 rounded-full bg-[#0A2259] text-white text-[10px] font-bold flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-slate-800">
                  {profile.studentId}
                </span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-6xl w-full mx-auto animate-fs-in">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200/90 z-30 grid grid-cols-5 h-16 shadow-md">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-[#0A2259]' : 'text-slate-500'
              }`}
            >
              {active && <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#0A2259]" />}
              <Icon size={18} className={active ? 'text-[#0B5ED7]' : ''} />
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
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/40 flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl p-4 space-y-3 max-h-[82vh] overflow-y-auto animate-fs-drawer shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-1" />
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-6 w-6 object-contain" />
                <span className="text-sm font-bold text-[#0A2259]">FinSpace Menu</span>
              </div>
              <button onClick={() => setMoreOpen(false)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {allDrawerNav.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#0A2259] text-white border-[#0A2259]'
                        : 'bg-slate-50/70 text-slate-700 border-slate-200/80 hover:bg-slate-100'
                    }`}
                  >
                    <Icon size={16} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <button
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
            >
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

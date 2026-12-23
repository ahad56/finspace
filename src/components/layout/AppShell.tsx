'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import {
  LayoutDashboard, Wallet, BookOpen, Bot, Bell, Calendar, Menu, X, LogOut,
  FileText, ClipboardCheck, UserCircle, ShieldCheck, PanelLeftClose, PanelLeftOpen,
  Megaphone, ClipboardList, Award, Calculator, NotebookPen, HelpCircle, Languages,
  Sun, Moon, MessageCircle,
} from 'lucide-react';
import { auth } from '@/lib/firebase-client';
import { useAuth } from '@/context/AuthContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

interface NavEntry {
  href: string;
  labelKey: TranslationKey;
  shortEn?: string;
  shortBn?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const BOTTOM_NAV: NavEntry[] = [
  { href: '/dashboard', labelKey: 'nav.dashboard', shortEn: 'Home', shortBn: 'হোম', icon: LayoutDashboard },
  { href: '/courses', labelKey: 'nav.courses', shortEn: 'Courses', shortBn: 'কোর্স', icon: BookOpen },
  { href: '/materials', labelKey: 'nav.materials', shortEn: 'Materials', shortBn: 'লাইব্রেরি', icon: FileText },
  { href: '/messages', labelKey: 'nav.messages', shortEn: 'Messages', shortBn: 'মেসেজ', icon: MessageCircle },
];

const ESSENTIAL_NAV: NavEntry[] = [
  { href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/courses', labelKey: 'nav.courses', icon: BookOpen },
  { href: '/materials', labelKey: 'nav.materials', icon: FileText },
  { href: '/routine', labelKey: 'nav.routine', icon: Calendar },
  { href: '/ai-assistant', labelKey: 'nav.aiStudy', icon: Bot },
  { href: '/messages', labelKey: 'nav.messages', icon: MessageCircle },
  { href: '/tour-fund', labelKey: 'nav.tourFund', icon: Wallet },
];

const ACADEMIC_TOOLS_NAV: NavEntry[] = [
  { href: '/notices', labelKey: 'nav.notices', icon: Megaphone },
  { href: '/assignments', labelKey: 'nav.assignments', icon: ClipboardList },
  { href: '/exams', labelKey: 'nav.exams', icon: Award },
  { href: '/attendance', labelKey: 'nav.attendance', icon: ClipboardCheck },
  { href: '/cgpa', labelKey: 'nav.cgpa', icon: Calculator },
];

const PERSONAL_NAV: NavEntry[] = [
  { href: '/workspace', labelKey: 'nav.workspace', icon: NotebookPen },
  { href: '/notifications', labelKey: 'nav.notifications', icon: Bell },
  { href: '/profile', labelKey: 'nav.profile', icon: UserCircle },
  { href: '/help', labelKey: 'nav.help', icon: HelpCircle },
];

export function AppShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [navigating, setNavigating] = useState(false);

  // Stop top progress bar when route completes
  useEffect(() => {
    setNavigating(false);
  }, [pathname]);

  // Show top progress bar immediately when user taps any internal route link
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement | null)?.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (href && href.startsWith('/') && href !== pathname && !anchor.target) {
        setNavigating(true);
      }
    };
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [pathname]);

  useEffect(() => {
    if (!navigating) return;
    const tId = setTimeout(() => setNavigating(false), 7000);
    return () => clearTimeout(tId);
  }, [navigating]);

  const panelName =
    profile?.role === 'super_admin'
      ? t('panel.admin')
      : profile?.role === 'shareholder'
      ? t('panel.shareholder')
      : t('panel.student');

  const roleNav: NavEntry[] = [
    ...(profile?.role === 'super_admin'
      ? [{ href: '/admin', labelKey: 'nav.admin' as TranslationKey, icon: ShieldCheck }]
      : []),
    ...(profile?.role === 'shareholder'
      ? [{ href: '/shareholder', labelKey: 'nav.shareholder' as TranslationKey, icon: ShieldCheck }]
      : []),
  ];

  const drawerPriorityNav: NavEntry[] = [
    { href: '/tour-fund', labelKey: 'nav.tourFund', icon: Wallet },
    { href: '/ai-assistant', labelKey: 'nav.aiStudy', icon: Bot },
    { href: '/routine', labelKey: 'nav.routine', icon: Calendar },
  ];

  const drawerSecondaryNav: NavEntry[] = [
    ...ACADEMIC_TOOLS_NAV,
    ...PERSONAL_NAV,
    ...roleNav,
  ];

  const initials = profile?.fullName
    ? profile.fullName.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase()
    : 'FS';

  const handleLogout = async () => {
    await signOut(auth);
    router.replace('/login');
  };

  const renderAvatar = (sizeClass: string, textSize: string) =>
    profile?.photoURL ? (
      <img
        src={profile.photoURL}
        alt={profile.fullName}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-slate-200 dark:border-white/15`}
      />
    ) : (
      <span className={`${sizeClass} rounded-full bg-[#0A2259] text-white ${textSize} font-bold flex items-center justify-center shrink-0`}>
        {initials}
      </span>
    );

  const renderNavItem = (item: NavEntry) => {
    const Icon = item.icon;
    const active = pathname === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`group flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-150 ${
          active ? 'bg-[#0A2259] text-white' : 'text-slate-600 hover:bg-slate-100'
        }`}
      >
        <Icon size={17} className={`shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
        {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
      </Link>
    );
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex bg-[#F8FAFC] text-slate-900">
      {/* Instant Top Route Progress Bar (Visible on Slow Network Navigation) */}
      {navigating && (
        <div className="fixed top-0 inset-x-0 h-1 z-50 bg-teal-500/20 overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-r from-[#0D7366] via-[#14B8A6] to-[#0D7366] animate-fs-sheen" />
        </div>
      )}

      <aside className={`hidden lg:flex flex-col bg-white border-r border-slate-200/90 transition-all duration-200 sticky top-0 h-screen shrink-0 ${collapsed ? 'w-[74px]' : 'w-64'}`}>
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80">
          <Link href="/dashboard" className="flex items-center gap-2 overflow-hidden">
            {collapsed ? (
              <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-9 w-9 object-contain" />
            ) : (
              <img src="/brand/finspace-logo-full.png" alt="FinSpace" className="h-10 w-auto object-contain" />
            )}
          </Link>
          <button onClick={() => setCollapsed(!collapsed)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Toggle Sidebar">
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          <div className="space-y-1">
            {!collapsed && <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#0B5ED7]">{t('group.core')}</p>}
            {ESSENTIAL_NAV.map(renderNavItem)}
          </div>
          <div className="space-y-1">
            {!collapsed && <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('group.academics')}</p>}
            {ACADEMIC_TOOLS_NAV.map(renderNavItem)}
          </div>
          <div className="space-y-1">
            {!collapsed && <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('group.personal')}</p>}
            {PERSONAL_NAV.map(renderNavItem)}
            {roleNav.map(renderNavItem)}
          </div>
        </nav>

        <div className="p-3 border-t border-slate-200/80 space-y-2">
          {!collapsed && profile && (
            <Link href="/profile" className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-[#0D7366]/40">
              {renderAvatar('h-8 w-8', 'text-xs')}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{profile.fullName}</p>
                <p className="text-[11px] text-slate-500 truncate">{profile.studentId}</p>
              </div>
            </Link>
          )}
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30">
            <LogOut size={17} />
            {!collapsed && <span>{t('nav.signOut')}</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 w-full pb-20 lg:pb-0">
        <div className="sticky top-0 z-20 px-3 pt-2.5 lg:px-6 lg:pt-3">
          <header className="h-14 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-sm px-3.5 sm:px-4 flex items-center justify-between max-w-6xl mx-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link href="/dashboard" className="lg:hidden shrink-0">
                <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-8 w-8 object-contain" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-sm lg:text-base font-bold text-[#0A2259] tracking-tight truncate">{title}</h1>
                <p className="text-[11px] font-medium text-slate-500 truncate">{panelName}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                onClick={toggleTheme}
                className="h-9 w-9 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center text-amber-500 dark:text-amber-400 active:scale-95 transition-all"
                aria-label="Toggle Day/Night Mode"
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} className="text-[#0D7366]" />}
              </button>
              <button
                onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-semibold text-[#0A2259] active:scale-95 transition-all"
                aria-label="Switch Language"
              >
                <Languages size={14} />
                <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
              </button>
              <Link
                href="/notifications"
                className="h-9 w-9 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-600"
                aria-label="Notifications"
              >
                <Bell size={16} />
              </Link>
              {profile && (
                <Link
                  href="/profile"
                  className="flex items-center gap-2 p-1 sm:pl-1.5 sm:pr-2.5 rounded-full bg-slate-100/80 border border-slate-200"
                  aria-label="My Profile"
                >
                  {renderAvatar('h-7 w-7 sm:h-6 sm:w-6', 'text-[10px]')}
                  <span className="hidden sm:inline text-xs font-semibold text-slate-800">{profile.studentId}</span>
                </Link>
              )}
            </div>
          </header>
        </div>

        <main className="flex-1 min-w-0 p-3 sm:p-4 lg:p-6 max-w-6xl w-full mx-auto animate-fs-in">{children}</main>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 w-full bg-white border-t border-slate-200/90 z-30 grid grid-cols-5 h-16 shadow-md">
        {BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          const shortLabel = lang === 'bn' ? item.shortBn : item.shortEn;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative min-w-0 px-1 overflow-hidden flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
                active ? 'text-[#0B5ED7]' : 'text-slate-500'
              }`}
            >
              {active && <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#0B5ED7]" />}
              <Icon size={18} className="shrink-0" />
              <span className="w-full text-center truncate">{shortLabel ?? t(item.labelKey)}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className="min-w-0 px-1 overflow-hidden flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-slate-500"
        >
          <Menu size={18} className="shrink-0" />
          <span className="w-full text-center truncate">{lang === 'bn' ? 'আরও' : 'More'}</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/60 flex items-end" onClick={() => setMoreOpen(false)}>
          <div className="w-full bg-white rounded-t-2xl p-4 space-y-4 max-h-[84vh] overflow-y-auto animate-fs-drawer shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto" />
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <img src="/brand/finspace-emblem.png" alt="FinSpace" className="h-6 w-6 object-contain" />
                <span className="text-sm font-bold text-[#0A2259]">FinSpace Navigation</span>
              </div>
              <button onClick={() => setMoreOpen(false)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B5ED7]">Quick Access</p>
              <div className="grid grid-cols-3 gap-2">
                {drawerPriorityNav.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link key={item.href} href={item.href} onClick={() => setMoreOpen(false)} className={`flex flex-col items-center text-center gap-1.5 p-2.5 rounded-xl border text-[11px] font-semibold ${active ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-slate-50 text-[#0A2259] border-slate-200'}`}>
                      <Icon size={16} />
                      <span className="truncate w-full">{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">More Academic &amp; Account Tools</p>
              <div className="grid grid-cols-2 gap-2">
                {drawerSecondaryNav.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link key={item.href} href={item.href} onClick={() => setMoreOpen(false)} className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-medium ${active ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-slate-50/80 text-slate-700 border-slate-200/80'}`}>
                      <Icon size={15} />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <button onClick={handleLogout} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-500 bg-red-50 dark:bg-red-950/30">
              <LogOut size={16} />
              <span>{t('nav.signOut')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

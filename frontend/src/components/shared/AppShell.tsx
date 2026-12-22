'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import {
  Archive,
  BarChart3,
  Bell,
  CalendarRange,
  ClipboardList,
  CreditCard,
  FolderUp,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const employeeNav: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/claims/new', label: 'New Claim', icon: PlusCircle },
  { href: '/claims/batch', label: 'Batch Upload', icon: FolderUp },
  { href: '/vault', label: 'Draft Vault', icon: Archive },
];

const adminNav: NavItem[] = [
  { href: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/claims', label: 'All Claims', icon: ClipboardList },
  { href: '/admin/payments', label: 'Payments', icon: CreditCard },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/admin/windows', label: 'Upload Windows', icon: CalendarRange },
  { href: '/admin/limits', label: 'Spending Limits', icon: SlidersHorizontal },
  { href: '/admin/users', label: 'Users', icon: Users },
];

interface AppShellProps {
  children: React.ReactNode;
  unreadCount?: number;
}

export function AppShell({ children, unreadCount }: AppShellProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: notifsData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
    enabled: Boolean(session?.user),
  });
  const badgeCount = unreadCount ?? notifsData?.unreadCount ?? 0;
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'ADMIN';
  const navItems = isAdmin ? adminNav : employeeNav;

  const employeeBottomNav: NavItem[] = [
    { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
    { href: '/claims/new', label: 'New', icon: PlusCircle },
    { href: '/claims/batch', label: 'Batch', icon: FolderUp },
    { href: '/vault', label: 'Vault', icon: Archive },
  ];

  const adminBottomNav: NavItem[] = [
    { href: '/admin/dashboard', label: 'Home', icon: LayoutDashboard },
    { href: '/admin/claims', label: 'Claims', icon: ClipboardList },
    { href: '/admin/payments', label: 'Pay', icon: CreditCard },
    { href: '/admin/analytics', label: 'Stats', icon: BarChart3 },
  ];

  const bottomItems = isAdmin ? adminBottomNav : employeeBottomNav;

  const renderNavLinks = (onNavigate?: () => void) =>
    navItems.map((item) => {
      const Icon = item.icon;
      const active = pathname === item.href || pathname.startsWith(item.href + '/');
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          className={cn(
            'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            active
              ? 'bg-[#14213d] text-white'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
          )}
        >
          <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          {item.label}
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar - Desktop */}
      <aside className="hidden lg:flex flex-col w-60 bg-white border-r border-border fixed top-0 left-0 h-full z-30">
        <div className="p-5 border-b border-border/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#14213d] flex items-center justify-center">
              <Wallet className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-semibold text-sm text-stone-900 leading-none tracking-tight">ReimbursePro</h1>
              <p className="text-[11px] text-stone-500 mt-1">{isAdmin ? 'Finance Desk' : 'Team Expenses'}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {renderNavLinks()}
        </nav>

        <div className="p-3.5 border-t border-border/70">
          <div className="flex items-center gap-2.5 mb-2.5">
            {session?.user?.image ? (
              <img src={session.user.image} alt="" className="w-8 h-8 rounded-full border border-border" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-stone-100 border border-border flex items-center justify-center text-xs font-semibold text-stone-700">
                {session?.user?.name?.charAt(0) || 'U'}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-stone-900 truncate">{session?.user?.name}</p>
              <p className="text-[11px] text-stone-500 truncate">{session?.user?.email}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-stone-600 hover:text-rose-700 hover:bg-rose-50 min-h-[40px]"
            onClick={() => signOut({ callbackUrl: '/login' })}
          >
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-stone-950/40" onClick={() => setMobileOpen(false)}>
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-white p-5 shadow-xl flex flex-col safe-pb" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#14213d] flex items-center justify-center">
                  <Wallet className="w-4 h-4 text-white" aria-hidden="true" />
                </div>
                <span className="font-semibold text-stone-900 tracking-tight">ReimbursePro</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg text-stone-600 hover:bg-stone-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1 flex-1 overflow-y-auto" aria-label="Mobile navigation">
              {renderNavLinks(() => setMobileOpen(false))}
            </nav>
            <div className="pt-3 border-t border-border/70">
              <p className="text-xs font-medium text-stone-900 truncate px-2">{session?.user?.name}</p>
              <p className="text-[11px] text-stone-500 truncate px-2 mb-2">{session?.user?.email}</p>
              <Button
                variant="ghost"
                className="w-full justify-start text-stone-600 hover:text-rose-700 hover:bg-rose-50 min-h-[44px]"
                onClick={() => signOut({ callbackUrl: '/login' })}
              >
                <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:ml-60 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-border px-4 lg:px-8 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              aria-label="Open navigation menu"
              className="p-2 -ml-2 rounded-lg text-stone-700 hover:bg-stone-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-semibold text-sm text-stone-900 tracking-tight">ReimbursePro</span>
          </div>

          <div className="hidden lg:block text-xs font-medium text-stone-500">
            {isAdmin ? 'Finance Desk · Expense Review' : 'Expense Reimbursement Portal'}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/notifications"
              title="Notifications"
              aria-label={`Notifications${badgeCount > 0 ? ` (${badgeCount} unread)` : ''}`}
              className="relative p-2 rounded-lg text-stone-600 hover:bg-stone-100 min-w-[44px] min-h-[44px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Bell className="w-5 h-5" />
              {badgeCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-4 min-w-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center font-semibold">
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </Link>
            {session?.user?.image && (
              <img src={session.user.image} alt="" className="w-8 h-8 rounded-full border border-border" />
            )}
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8">{children}</main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-border safe-pb"
        >
          <div className={cn('grid', isAdmin ? 'grid-cols-5' : 'grid-cols-4')}>
            {bottomItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(item.href + '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 py-2 min-h-[52px] text-[11px] font-medium transition-colors',
                    active ? 'text-[#14213d]' : 'text-stone-500 active:text-stone-900'
                  )}
                >
                  <Icon className={cn('w-5 h-5', active && 'stroke-[2.25]')} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="flex flex-col items-center justify-center gap-0.5 py-2 min-h-[52px] text-[11px] font-medium text-stone-500 active:text-stone-900"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
                <span>More</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}

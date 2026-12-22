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
            'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
            active
              ? 'bg-blue-50 text-blue-700 border border-blue-200/80'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          )}
        >
          <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          {item.label}
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar - Desktop */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 fixed top-0 left-0 h-full z-30">
        <div className="p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-brand flex items-center justify-center shadow-sm">
              <Wallet className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-semibold text-slate-900 leading-none tracking-tight">ReimbursePro</h1>
              <p className="text-xs text-slate-500 mt-1">{isAdmin ? 'Finance Admin' : 'Employee Portal'}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {renderNavLinks()}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <div className="flex items-center gap-3 mb-3">
            {session?.user?.image ? (
              <img src={session.user.image} alt="" className="w-8 h-8 rounded-full border border-slate-200" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700">
                {session?.user?.name?.charAt(0) || 'U'}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{session?.user?.name}</p>
              <p className="text-xs text-slate-500 truncate">{session?.user?.email}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-slate-600 hover:text-red-600 hover:bg-red-50 min-h-[40px]"
            onClick={() => signOut({ callbackUrl: '/login' })}
          >
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs" onClick={() => setMobileOpen(false)}>
          <div className="absolute left-0 top-0 h-full w-72 bg-white p-5 shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <span className="font-semibold text-lg text-slate-900">ReimbursePro</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1 flex-1" aria-label="Mobile navigation">
              {renderNavLinks(() => setMobileOpen(false))}
            </nav>
            <Button
              variant="ghost"
              className="w-full justify-start text-slate-600 hover:text-red-600 min-h-[44px]"
              onClick={() => signOut({ callbackUrl: '/login' })}
            >
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:ml-64 min-w-0">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-8 py-2.5 flex items-center justify-between">
          <button
            type="button"
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden lg:block text-xs font-medium text-slate-500">
            Employee Expense Reimbursement Portal
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              title="Notifications"
              aria-label={`Notifications${badgeCount > 0 ? ` (${badgeCount} unread)` : ''}`}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Bell className="w-5 h-5" />
              {badgeCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center font-semibold">
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </Link>
            {session?.user?.image && (
              <img src={session.user.image} alt="" className="w-8 h-8 rounded-full border border-slate-200" />
            )}
          </div>
        </header>

        <main className="p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

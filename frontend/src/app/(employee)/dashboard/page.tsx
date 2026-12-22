'use client';

import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  Plus,
  TrendingUp,
  Clock,
  CheckCircle2,
  Banknote,
  Download,
  Lock,
  Radio,
  ArrowRight,
  ClipboardList,
} from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { CategoryBadge, StatusBadge } from '@/components/shared/Badges';
import { api, type UploadWindow } from '@/lib/api';
import { downloadCsv, formatCurrency, formatDate, getWindowCountdown } from '@/lib/utils';
import { Button } from '@/components/ui/button';

function UploadWindowBanner({ window }: { window: UploadWindow | null | undefined }) {
  if (!window) {
    return (
      <div className="window-closed rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-red-100 text-red-700 flex items-center justify-center flex-shrink-0">
          <Lock className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold text-sm">Upload Window Closed</p>
          <p className="text-xs opacity-85">Save receipts to your Draft Vault anytime — they will move to your queue when the next window opens.</p>
        </div>
        <Link href="/vault">
          <Button size="sm" variant="outline" className="border-red-300 text-red-700 hover:bg-red-100 min-h-[40px]">
            Open Vault
          </Button>
        </Link>
      </div>
    );
  }

  const countdown = getWindowCountdown(window.endDate);
  return (
    <div className="window-open rounded-xl p-4 flex flex-wrap items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
        <Radio className="w-4 h-4" aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-[200px]">
        <p className="font-semibold text-sm">Upload Window Open — {window.label}</p>
        <p className="text-xs opacity-85 tabular-nums">
          Closes {formatDate(window.endDate)} · <span className="font-semibold">{countdown}</span>
        </p>
      </div>
      <Link href="/claims/new">
        <Button size="sm" className="gradient-brand text-white min-h-[40px]">
          <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
          Submit Expenses
        </Button>
      </Link>
    </div>
  );
}

export default function EmployeeDashboard() {
  const { data: session } = useSession();

  const { data: summary } = useQuery({
    queryKey: ['claims-summary'],
    queryFn: () => api.getClaimsSummary(),
  });

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { data: claims, isError: claimsError } = useQuery({
    queryKey: ['my-claims'],
    queryFn: () => api.getClaims({ isDraft: 'false' }),
  });

  const { data: drafts } = useQuery({
    queryKey: ['vault-drafts'],
    queryFn: () => api.getClaims({ isDraft: 'true' }),
  });

  const { data: notifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
  });

  const stats = [
    { label: 'Submitted', amount: summary?.submitted || 0, icon: TrendingUp, color: 'text-blue-700 bg-blue-50' },
    { label: 'Under Review', amount: summary?.pending || 0, icon: Clock, color: 'text-amber-700 bg-amber-50' },
    { label: 'Approved', amount: summary?.approved || 0, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Total Paid', amount: summary?.paid || 0, icon: Banknote, color: 'text-indigo-700 bg-indigo-50' },
  ];

  const handleExportCsv = () => {
    if (!claims?.length) return;
    downloadCsv(
      `my-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Category', 'Description', 'Amount (INR)', 'Status'],
      claims.map((c) => [formatDate(c.expenseDate), c.category, c.description, Number(c.amount), c.status])
    );
  };

  return (
    <AppShell unreadCount={notifs?.unreadCount}>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Welcome back, {session?.user?.name?.split(' ')[0]}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Track your expense claims and reimbursements</p>
          </div>
          {claims && claims.length > 0 && (
            <Button variant="outline" size="sm" onClick={handleExportCsv} className="min-h-[40px]">
              <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Export CSV
            </Button>
          )}
        </div>

        <UploadWindowBanner window={activeWindow} />

        {/* Auto-transfer review prompt when window is open and drafts exist */}
        {activeWindow && drafts && drafts.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Review before submitting: {drafts.length} receipt(s) waiting in your Draft Vault
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Transfer your saved drafts into the active window and confirm submission.
              </p>
            </div>
            <Link href="/vault">
              <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white min-h-[40px]">
                Review Drafts
                <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="stat-card">
                <div className={`inline-flex p-2.5 rounded-lg ${stat.color} mb-3`}>
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">{formatCurrency(stat.amount)}</p>
                <p className="text-sm text-slate-500 mt-1">{stat.label}</p>
              </div>
            );
          })}
        </div>

        {/* Recent Claims */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">My Claims</h2>
            <Link href="/claims/new" className="text-sm text-blue-600 hover:text-blue-700 font-medium">
              Add claim
            </Link>
          </div>

          {claimsError ? (
            <div className="p-12 text-center text-red-600 text-sm">
              Could not load your claims. Please refresh or sign in again.
            </div>
          ) : !claims || claims.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" aria-hidden="true" />
              <p className="text-slate-600 font-medium">No claims submitted yet</p>
              <p className="text-slate-400 text-sm mt-1">Upload your first receipt to get started.</p>
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-border">
                {claims.slice(0, 15).map((claim) => (
                  <div key={claim.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-stone-900 leading-snug">{claim.description}</p>
                      <p className="text-sm font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(claim.amount)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                      <CategoryBadge category={claim.category} />
                      <StatusBadge status={claim.status} />
                      <span className="tabular-nums ml-auto">{formatDate(claim.expenseDate)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-stone-50/70">
                      <th className="text-left text-xs font-medium text-stone-500 uppercase tracking-wide px-5 py-3">Date</th>
                      <th className="text-left text-xs font-medium text-stone-500 uppercase tracking-wide px-5 py-3">Category</th>
                      <th className="text-left text-xs font-medium text-stone-500 uppercase tracking-wide px-5 py-3">Description</th>
                      <th className="text-right text-xs font-medium text-stone-500 uppercase tracking-wide px-5 py-3">Amount</th>
                      <th className="text-left text-xs font-medium text-stone-500 uppercase tracking-wide px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {claims.slice(0, 15).map((claim) => (
                      <tr key={claim.id} className="hover:bg-stone-50/60 transition-colors">
                        <td className="px-5 py-4 text-sm text-stone-600 tabular-nums">{formatDate(claim.expenseDate)}</td>
                        <td className="px-5 py-4"><CategoryBadge category={claim.category} /></td>
                        <td className="px-5 py-4 text-sm text-stone-800 max-w-[260px] truncate">{claim.description}</td>
                        <td className="px-5 py-4 text-sm font-semibold text-stone-900 text-right tabular-nums">
                          {formatCurrency(claim.amount)}
                        </td>
                        <td className="px-5 py-4"><StatusBadge status={claim.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  Plus,
  TrendingUp,
  Clock,
  CheckCircle2,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Radio,
  ArrowRight,
  ClipboardList,
} from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { CategoryBadge, StatusBadge } from '@/components/shared/Badges';
import { api, type Claim, type UploadWindow } from '@/lib/api';
import { downloadCsv, formatCurrency, formatDate, getWindowCountdown } from '@/lib/utils';
import { Button } from '@/components/ui/button';

function UploadWindowBanner({
  window,
  isLoading,
}: {
  window: UploadWindow | null | undefined;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="rounded-xl border border-border bg-white p-4 flex items-center gap-3">
        <div className="skeleton w-9 h-9 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-4 w-56 max-w-full" />
          <div className="skeleton h-3 w-40 max-w-full" />
        </div>
        <div className="skeleton h-10 w-32 rounded-lg hidden sm:block" />
      </div>
    );
  }

  if (!window) {
    return (
      <div className="window-closed rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center flex-shrink-0">
          <Lock className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold text-sm">Upload Window Closed</p>
          <p className="text-xs opacity-85">Save receipts to your Draft Vault anytime — they stay ready for the next window.</p>
        </div>
        <Link href="/vault">
          <Button size="sm" variant="outline" className="border-rose-300 text-rose-700 hover:bg-rose-100 min-h-[40px]">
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
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['claims-summary'],
    queryFn: () => api.getClaimsSummary(),
  });

  const { data: activeWindow, isLoading: windowLoading } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { data: claimsRes, isLoading: claimsLoading, isError: claimsError } = useQuery({
    queryKey: ['my-claims', page],
    queryFn: () => api.getClaimsPaginated({ isDraft: 'false', page: String(page), limit: String(pageSize) }),
  });

  const claims = claimsRes?.data ?? [];
  const pagination = claimsRes?.pagination ?? { page, limit: pageSize, total: 0, totalPages: 1 };

  const { data: drafts } = useQuery({
    queryKey: ['vault-drafts'],
    queryFn: () => api.getClaims({ isDraft: 'true' }),
  });

  const { data: notifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
  });

  const stats = [
    { label: 'Submitted', amount: summary?.submitted || 0, icon: TrendingUp },
    { label: 'Under Review', amount: summary?.pending || 0, icon: Clock },
    { label: 'Approved', amount: summary?.approved || 0, icon: CheckCircle2 },
    { label: 'Total Paid', amount: summary?.paid || 0, icon: Banknote },
  ];

  const handleExportCsv = async () => {
    if (!pagination.total) return;
    const all: Claim[] = [];
    let currentPage = 1;
    let totalPages = 1;
    while (currentPage <= totalPages) {
      const res = await api.getClaimsPaginated({ isDraft: 'false', page: String(currentPage), limit: '200' });
      all.push(...res.data);
      totalPages = res.pagination.totalPages;
      currentPage++;
    }
    if (!all.length) return;
    downloadCsv(
      `my-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Category', 'Description', 'Amount (INR)', 'Status'],
      all.map((c) => [formatDate(c.expenseDate), c.category, c.description, Number(c.amount), c.status])
    );
  };

  return (
    <AppShell unreadCount={notifs?.unreadCount}>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">
              Welcome back, {session?.user?.name?.split(' ')[0]}
            </h1>
            <p className="text-sm text-stone-500 mt-1">Track your expense claims and reimbursements.</p>
          </div>
          {pagination.total > 0 && (
            <Button variant="outline" size="sm" onClick={handleExportCsv} className="min-h-[40px]">
              <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Export CSV
            </Button>
          )}
        </div>

        <UploadWindowBanner window={activeWindow} isLoading={windowLoading} />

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
              <Button size="sm" className="bg-amber-700 hover:bg-amber-800 text-white min-h-[40px]">
                Review Drafts
                <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        )}

        {/* Quiet ledger KPI cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="stat-card">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-xs font-medium text-stone-500">{stat.label}</p>
                  <Icon className="w-4 h-4 text-stone-400 flex-shrink-0" aria-hidden="true" />
                </div>
                {summaryLoading ? (
                  <div className="skeleton h-8 w-24" />
                ) : (
                  <p className="text-2xl font-semibold text-stone-900 tracking-tight tabular-nums">
                    {formatCurrency(stat.amount)}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Recent Claims */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900 tabular-nums">My Claims ({pagination.total})</h2>
            <Link href="/claims/new" className="text-sm text-[#14213d] hover:underline font-medium">
              Add claim
            </Link>
          </div>

          {claimsLoading ? (
            <div className="divide-y divide-border" aria-label="Loading claims">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="px-5 py-4 flex items-center gap-4">
                  <div className="skeleton h-4 w-20 hidden md:block" />
                  <div className="skeleton h-6 w-20 rounded-md" />
                  <div className="skeleton h-4 flex-1 max-w-[240px]" />
                  <div className="skeleton h-4 w-16 ml-auto" />
                  <div className="skeleton h-6 w-20 rounded-full hidden sm:block" />
                </div>
              ))}
            </div>
          ) : claimsError ? (
            <div className="p-12 text-center text-rose-700 text-sm">
              Could not load your claims. Please refresh or sign in again.
            </div>
          ) : !claims || claims.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardList className="w-10 h-10 text-stone-300 mx-auto mb-3" aria-hidden="true" />
              <p className="text-stone-700 font-medium">No claims submitted yet</p>
              <p className="text-stone-500 text-sm mt-1">Upload a receipt to submit your first reimbursement.</p>
              <Link href="/claims/new" className="inline-block mt-4">
                <Button size="sm" className="gradient-brand text-white min-h-[40px]">
                  <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Submit First Receipt
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-border">
                {claims.map((claim) => (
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
                    {claims.map((claim) => (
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

              {pagination.total > 0 && (
                <div className="px-5 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3 text-sm text-stone-600">
                  <p className="tabular-nums">
                    Showing {(pagination.page - 1) * pagination.limit + 1}–
                    {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pagination.page <= 1 || claimsLoading}
                      onClick={() => setPage(pagination.page - 1)}
                      className="min-h-[36px]"
                    >
                      <ChevronLeft className="w-4 h-4 mr-1" aria-hidden="true" />
                      Previous
                    </Button>
                    <span className="px-2 text-xs font-medium text-stone-700 tabular-nums">
                      Page {pagination.page} of {pagination.totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pagination.page >= pagination.totalPages || claimsLoading}
                      onClick={() => setPage(pagination.page + 1)}
                      className="min-h-[36px]"
                    >
                      Next
                      <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

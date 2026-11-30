'use client';

import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Plus, TrendingUp, Clock, CheckCircle, DollarSign } from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, formatDate, getWindowCountdown, STATUS_CONFIG, CATEGORY_CONFIG } from '@/lib/utils';
import { Button } from '@/components/ui/button';

function UploadWindowBanner({ window }: { window: any }) {
  if (!window) {
    return (
      <div className="window-closed rounded-xl p-4 flex items-center gap-3">
        <span className="text-xl">🔴</span>
        <div>
          <p className="font-semibold text-sm">Upload Window Closed</p>
          <p className="text-xs opacity-80">Save receipts to your Draft Vault — they'll auto-transfer when the window opens.</p>
        </div>
        <Link href="/vault" className="ml-auto">
          <Button size="sm" variant="outline" className="border-red-300 text-red-700 hover:bg-red-50">
            Open Vault
          </Button>
        </Link>
      </div>
    );
  }

  const countdown = getWindowCountdown(window.endDate);
  return (
    <div className="window-open rounded-xl p-4 flex items-center gap-3">
      <span className="text-xl">🟢</span>
      <div>
        <p className="font-semibold text-sm">Upload Window Open — {window.label}</p>
        <p className="text-xs opacity-80">
          Closes {formatDate(window.endDate)} · <span className="font-medium">{countdown}</span>
        </p>
      </div>
      <Link href="/claims/new" className="ml-auto">
        <Button size="sm" className="gradient-brand text-white">
          <Plus className="w-4 h-4 mr-1" />Submit Expense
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

  const { data: claims } = useQuery({
    queryKey: ['my-claims'],
    queryFn: () => api.getClaims({ isDraft: 'false' }),
  });

  const { data: notifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
  });

  const stats = [
    { label: 'Submitted', amount: summary?.submitted || 0, icon: <TrendingUp className="w-5 h-5" />, color: 'text-blue-600 bg-blue-50' },
    { label: 'Under Review', amount: summary?.pending || 0, icon: <Clock className="w-5 h-5" />, color: 'text-yellow-600 bg-yellow-50' },
    { label: 'Approved', amount: summary?.approved || 0, icon: <CheckCircle className="w-5 h-5" />, color: 'text-green-600 bg-green-50' },
    { label: 'Total Paid', amount: summary?.paid || 0, icon: <DollarSign className="w-5 h-5" />, color: 'text-purple-600 bg-purple-50' },
  ];

  return (
    <AppShell unreadCount={notifs?.unreadCount}>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome back, {session?.user?.name?.split(' ')[0]} 👋
          </h1>
          <p className="text-gray-500 mt-1">Track your expense claims and reimbursements</p>
        </div>

        {/* Upload Window Banner */}
        <UploadWindowBanner window={activeWindow} />

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <div key={stat.label} className="stat-card">
              <div className={`inline-flex p-2 rounded-lg ${stat.color} mb-3`}>
                {stat.icon}
              </div>
              <p className="text-2xl font-bold text-gray-900">{formatCurrency(stat.amount)}</p>
              <p className="text-sm text-gray-500 mt-1">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Recent Claims */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Recent Claims</h2>
            <Link href="/claims" className="text-sm text-brand-600 hover:text-brand-700 font-medium">
              View all →
            </Link>
          </div>

          {!claims || claims.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-4xl mb-3">📋</p>
              <p className="text-gray-500 font-medium">No claims yet</p>
              <p className="text-gray-400 text-sm mt-1">Submit your first expense to get started.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Date</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Category</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Description</th>
                    <th className="text-right text-xs font-medium text-gray-500 uppercase px-5 py-3">Amount</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {claims.slice(0, 10).map((claim) => {
                    const status = STATUS_CONFIG[claim.status] || STATUS_CONFIG.DRAFT;
                    const category = CATEGORY_CONFIG[claim.category];
                    return (
                      <tr key={claim.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-5 py-4 text-sm text-gray-600">{formatDate(claim.expenseDate)}</td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium ${category?.color}`}>
                            {category?.icon} {category?.label}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700 max-w-[200px] truncate">{claim.description}</td>
                        <td className="px-5 py-4 text-sm font-semibold text-gray-900 text-right">{formatCurrency(claim.amount)}</td>
                        <td className="px-5 py-4">
                          <span className={`status-pill ${status.color}`}>
                            {status.icon} {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

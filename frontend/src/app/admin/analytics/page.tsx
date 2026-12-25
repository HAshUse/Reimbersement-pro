'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, CATEGORY_CONFIG } from '@/lib/utils';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line,
} from 'recharts';
import { Banknote, Clock, FileText, Users } from 'lucide-react';

const COLORS = ['#14213d', '#0f766e', '#b45309', '#475569', '#78716c', '#9f1239', '#3b6e8c'];

export default function AnalyticsPage() {
  const { data: overview, isLoading: overviewLoading } = useQuery({ queryKey: ['analytics-overview'], queryFn: () => api.getAnalyticsOverview() });
  const { data: byCategory, isLoading: categoryLoading } = useQuery({ queryKey: ['analytics-category'], queryFn: () => api.getAnalyticsByCategory() });
  const { data: trend, isLoading: trendLoading } = useQuery({ queryKey: ['analytics-trend'], queryFn: () => api.getMonthlyTrend() });
  const { data: topSpenders, isLoading: spendersLoading } = useQuery({ queryKey: ['analytics-spenders'], queryFn: () => api.getTopSpenders() });

  const categoryData = byCategory?.map((d) => ({
    name: CATEGORY_CONFIG[d.category]?.label || d.category,
    total: Number(d.total),
    count: d.count,
  })) || [];
  const categorySum = categoryData.reduce((s, d) => s + d.total, 0) || 1;

  const trendData = trend?.map((d) => ({
    month: d.month,
    total: Number(d.total),
  })) || [];

  const tooltipStyle = {
    borderRadius: '8px',
    border: '1px solid #e5e1d8',
    boxShadow: '0 2px 6px rgba(15,23,42,0.06)',
    fontSize: '12px',
  };

  return (
    <AppShell>
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Analytics</h1>
          <p className="text-sm text-stone-500 mt-1">Spending insights and expense trends.</p>
        </div>

        {/* Quiet ledger KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Claims', value: overview?.totalClaims || 0, icon: FileText },
            { label: 'Pending Review', value: overview?.pendingClaims || 0, icon: Clock },
            { label: 'Active Users', value: overview?.totalUsers || 0, icon: Users },
            { label: 'Total Paid Out', value: formatCurrency(overview?.totalPayout || 0), icon: Banknote },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="stat-card">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-xs font-medium text-stone-500">{s.label}</p>
                  <Icon className="w-4 h-4 text-stone-400 flex-shrink-0" aria-hidden="true" />
                </div>
                {overviewLoading ? (
                  <div className="skeleton h-8 w-20" />
                ) : (
                  <p className="text-2xl font-semibold text-stone-900 tracking-tight tabular-nums">{s.value}</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Spend by Category - Bar Chart */}
          <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5">
            <h2 className="text-base font-semibold text-stone-900 mb-4">Spend by Category</h2>
            {categoryLoading ? (
              <div className="skeleton h-[260px] w-full rounded-lg" />
            ) : categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={categoryData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#78716c' }} axisLine={{ stroke: '#e7e5e4' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#78716c' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [formatCurrency(v), 'Amount']} />
                  <Bar dataKey="total" fill="#14213d" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[260px] flex items-center justify-center text-sm text-stone-500">No approved spend yet</div>
            )}
          </div>

          {/* Category Pie + compact legend */}
          <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5">
            <h2 className="text-base font-semibold text-stone-900 mb-4">Category Breakdown</h2>
            {categoryLoading ? (
              <div className="skeleton h-[260px] w-full rounded-lg" />
            ) : categoryData.length > 0 ? (
              <div className="grid sm:grid-cols-2 gap-4 items-center min-h-[260px]">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={categoryData} dataKey="total" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={86} paddingAngle={2}>
                      {categoryData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatCurrency(v)} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-2 text-sm">
                  {categoryData.map((d, i) => (
                    <div key={d.name} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-stone-700 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} aria-hidden="true" />
                        <span className="truncate">{d.name}</span>
                      </span>
                      <span className="text-xs font-medium text-stone-600 tabular-nums whitespace-nowrap">
                        {Math.round((d.total / categorySum) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="h-[260px] flex items-center justify-center text-sm text-stone-500">No approved spend yet</div>
            )}
          </div>
        </div>

        {/* Monthly Trend */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5">
          <h2 className="text-base font-semibold text-stone-900 mb-4">Monthly Spend Trend</h2>
          {trendLoading ? (
            <div className="skeleton h-[240px] w-full rounded-lg" />
          ) : trendData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={trendData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#78716c' }} axisLine={{ stroke: '#e7e5e4' }} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#78716c' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [formatCurrency(v), 'Spend']} />
                <Line type="monotone" dataKey="total" stroke="#14213d" strokeWidth={2} dot={{ fill: '#14213d', r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[240px] flex items-center justify-center text-sm text-stone-500">No trend data yet</div>
          )}
        </div>

        {/* Top Spenders */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5">
          <h2 className="text-base font-semibold text-stone-900 mb-4">Top Spenders</h2>
          {spendersLoading ? (
            <div className="space-y-3" aria-label="Loading top spenders">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-4">
                  <div className="skeleton h-4 w-5" />
                  <div className="skeleton h-4 flex-1 max-w-[180px]" />
                  <div className="skeleton h-4 w-16 ml-auto" />
                </div>
              ))}
            </div>
          ) : !topSpenders || topSpenders.length === 0 ? (
            <p className="text-sm text-stone-500 text-center py-8">No spender data yet</p>
          ) : (
            <div className="space-y-3">
              {topSpenders.map(({ user, total }, i) => (
                <div key={user?.id || i} className="flex items-center gap-3 sm:gap-4">
                  <span className="text-sm font-medium text-stone-400 w-5 text-center tabular-nums">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-stone-900 truncate">{user?.name}</p>
                    <p className="text-xs text-stone-500 truncate">{user?.department || user?.email}</p>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                    {formatCurrency(total)}
                  </p>
                  <div className="hidden sm:block w-28 bg-stone-100 rounded-full h-1.5 flex-shrink-0">
                    <div
                      className="h-1.5 rounded-full bg-[#14213d]"
                      style={{ width: `${(Number(total) / (Number(topSpenders[0]?.total) || 1)) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

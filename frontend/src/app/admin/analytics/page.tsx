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

const COLORS = ['#667eea', '#764ba2', '#f093fb', '#f5576c', '#4facfe', '#43e97b', '#fa709a'];

export default function AnalyticsPage() {
  const { data: overview } = useQuery({ queryKey: ['analytics-overview'], queryFn: () => api.getAnalyticsOverview() });
  const { data: byCategory } = useQuery({ queryKey: ['analytics-category'], queryFn: () => api.getAnalyticsByCategory() });
  const { data: trend } = useQuery({ queryKey: ['analytics-trend'], queryFn: () => api.getMonthlyTrend() });
  const { data: topSpenders } = useQuery({ queryKey: ['analytics-spenders'], queryFn: () => api.getTopSpenders() });

  const categoryData = byCategory?.map(d => ({
    name: CATEGORY_CONFIG[d.category]?.label || d.category,
    total: Number(d.total),
    count: d.count,
  })) || [];

  const trendData = trend?.map(d => ({
    month: d.month,
    total: Number(d.total),
  })) || [];

  return (
    <AppShell>
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
          <p className="text-gray-500 mt-1">Spending insights and expense trends.</p>
        </div>

        {/* Overview KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Claims', value: overview?.totalClaims || 0, icon: FileText, color: 'text-blue-700 bg-blue-50' },
            { label: 'Pending Review', value: overview?.pendingClaims || 0, icon: Clock, color: 'text-amber-700 bg-amber-50' },
            { label: 'Active Users', value: overview?.totalUsers || 0, icon: Users, color: 'text-emerald-700 bg-emerald-50' },
            { label: 'Total Paid Out', value: formatCurrency(overview?.totalPayout || 0), icon: Banknote, color: 'text-indigo-700 bg-indigo-50' },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="stat-card">
                <div className={`inline-flex p-2.5 rounded-lg ${s.color} mb-3`}>
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">{s.value}</p>
                <p className="text-sm text-slate-500 mt-1">{s.label}</p>
              </div>
            );
          })}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Spend by Category - Bar Chart */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Spend by Category</h3>
            {categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={categoryData} margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => [formatCurrency(v), 'Amount']} />
                  <Bar dataKey="total" fill="#667eea" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[260px] flex items-center justify-center text-gray-400">No data yet</div>
            )}
          </div>

          {/* Category Pie */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Category Breakdown</h3>
            {categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={categoryData} dataKey="total" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                    {categoryData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[260px] flex items-center justify-center text-gray-400">No data yet</div>
            )}
          </div>
        </div>

        {/* Monthly Trend */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <h3 className="font-semibold text-gray-900 mb-4">Monthly Spend Trend</h3>
          {trendData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v: number) => [formatCurrency(v), 'Spend']} />
                <Line type="monotone" dataKey="total" stroke="#667eea" strokeWidth={2.5} dot={{ fill: '#667eea', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[240px] flex items-center justify-center text-gray-400">No trend data yet</div>
          )}
        </div>

        {/* Top Spenders */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <h3 className="font-semibold text-gray-900 mb-4">Top Spenders</h3>
          {!topSpenders || topSpenders.length === 0 ? (
            <p className="text-gray-400 text-center py-8">No data yet</p>
          ) : (
            <div className="space-y-3">
              {topSpenders.map(({ user, total }, i) => (
                <div key={user?.id || i} className="flex items-center gap-4">
                  <span className="text-lg font-bold text-gray-300 w-6 text-center">{i + 1}</span>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-900">{user?.name}</p>
                    <p className="text-xs text-gray-500">{user?.department || user?.email}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-gray-900">{formatCurrency(total)}</p>
                  </div>
                  <div className="w-32 bg-gray-100 rounded-full h-2">
                    <div
                      className="h-2 rounded-full gradient-brand"
                      style={{ width: `${(total / (topSpenders[0]?.total || 1)) * 100}%` }}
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

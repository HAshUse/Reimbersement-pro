'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, formatDate, STATUS_CONFIG, CATEGORY_CONFIG } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle, Eye, Users, FileText, TrendingUp, Clock } from 'lucide-react';

function StatCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  return (
    <div className="stat-card">
      <div className={`inline-flex p-2 rounded-lg ${color} mb-3`}>{icon}</div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-sm text-gray-500 mt-1">{label}</p>
    </div>
  );
}

export default function AdminDashboard() {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => api.getAnalyticsOverview(),
  });

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { data: claims, isLoading } = useQuery({
    queryKey: ['admin-claims', statusFilter, categoryFilter],
    queryFn: () => api.getClaims({
      ...(statusFilter && { status: statusFilter }),
      ...(categoryFilter && { category: categoryFilter }),
    }),
  });

  const { mutate: updateStatus } = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: string; notes?: string }) =>
      api.updateClaimStatus(id, status, notes),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-claims'] }),
  });

  const { mutate: bulkApprove } = useMutation({
    mutationFn: (ids: string[]) => api.bulkApproveClaims(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-claims'] });
      setSelectedIds([]);
    },
  });

  const { mutate: closeWindow } = useMutation({
    mutationFn: (id: string) => api.closeWindow(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['active-window'] }),
  });

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  return (
    <AppShell>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
            <p className="text-gray-500 mt-1">Review claims, manage windows, and process payments.</p>
          </div>
          <div className="flex gap-2">
            {activeWindow ? (
              <Button variant="outline" className="border-red-300 text-red-600 hover:bg-red-50"
                onClick={() => closeWindow(activeWindow.id)}>
                🔴 Close Window
              </Button>
            ) : (
              <Button className="gradient-brand text-white" onClick={() => window.location.href='/admin/windows'}>
                🟢 Open Window
              </Button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Claims" value={overview?.totalClaims || 0} icon={<FileText className="w-5 h-5" />} color="text-blue-600 bg-blue-50" />
          <StatCard label="Pending Review" value={overview?.pendingClaims || 0} icon={<Clock className="w-5 h-5" />} color="text-yellow-600 bg-yellow-50" />
          <StatCard label="Approved" value={overview?.approvedClaims || 0} icon={<CheckCircle className="w-5 h-5" />} color="text-green-600 bg-green-50" />
          <StatCard label="Total Paid Out" value={formatCurrency(overview?.totalPayout || 0)} icon={<TrendingUp className="w-5 h-5" />} color="text-purple-600 bg-purple-50" />
        </div>

        {/* Claims Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="p-5 border-b border-gray-100">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h2 className="font-semibold text-gray-900">All Claims</h2>
              <div className="flex items-center gap-2 flex-wrap">
                {selectedIds.length > 0 && (
                  <Button size="sm" className="bg-green-600 text-white hover:bg-green-700"
                    onClick={() => bulkApprove(selectedIds)}>
                    ✅ Approve Selected ({selectedIds.length})
                  </Button>
                )}
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                  className="text-sm border border-gray-300 rounded-lg px-3 py-1.5">
                  <option value="">All Status</option>
                  {Object.entries(STATUS_CONFIG).map(([v, c]) => (
                    <option key={v} value={v}>{c.label}</option>
                  ))}
                </select>
                <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
                  className="text-sm border border-gray-300 rounded-lg px-3 py-1.5">
                  <option value="">All Categories</option>
                  {Object.entries(CATEGORY_CONFIG).map(([v, c]) => (
                    <option key={v} value={v}>{c.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="px-4 py-3"><input type="checkbox" onChange={e => setSelectedIds(e.target.checked ? (claims || []).filter(c => c.status === 'SUBMITTED').map(c => c.id) : [])} /></th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Employee</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Category</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Description</th>
                  <th className="text-right text-xs font-medium text-gray-500 uppercase px-4 py-3">Amount</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Date</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Status</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr><td colSpan={8} className="text-center py-12 text-gray-400">Loading claims...</td></tr>
                ) : !claims || claims.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-12 text-gray-400">No claims found</td></tr>
                ) : (
                  claims.filter(c => !c.isDraftVault).map((claim) => {
                    const status = STATUS_CONFIG[claim.status] || STATUS_CONFIG.DRAFT;
                    const cat = CATEGORY_CONFIG[claim.category];
                    return (
                      <tr key={claim.id} className={`hover:bg-gray-50/50 transition-colors ${claim.isFlagged ? 'bg-red-50/30' : ''}`}>
                        <td className="px-4 py-4">
                          {claim.status === 'SUBMITTED' && (
                            <input type="checkbox" checked={selectedIds.includes(claim.id)}
                              onChange={() => toggleSelect(claim.id)} />
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-sm font-medium text-gray-900">{claim.employee?.name}</p>
                          <p className="text-xs text-gray-400">{claim.employee?.department || 'No dept'}</p>
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium ${cat?.color}`}>
                            {cat?.icon} {cat?.label}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-700 max-w-[160px] truncate">
                          {claim.isFlagged && <span className="text-red-500 mr-1">🚩</span>}
                          {claim.description}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-900 text-right">{formatCurrency(claim.amount)}</td>
                        <td className="px-4 py-4 text-sm text-gray-500">{formatDate(claim.expenseDate)}</td>
                        <td className="px-4 py-4">
                          <span className={`status-pill ${status.color}`}>{status.icon} {status.label}</span>
                        </td>
                        <td className="px-4 py-4">
                          {claim.status === 'SUBMITTED' && (
                            <div className="flex items-center gap-1">
                              <button title="Approve"
                                onClick={() => updateStatus({ id: claim.id, status: 'APPROVED' })}
                                className="p-1.5 rounded-lg text-green-600 hover:bg-green-50 transition-colors">
                                <CheckCircle className="w-4 h-4" />
                              </button>
                              <button title="Reject"
                                onClick={() => updateStatus({ id: claim.id, status: 'REJECTED', notes: 'Rejected by admin' })}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors">
                                <XCircle className="w-4 h-4" />
                              </button>
                              {claim.receiptUrl && (
                                <a href={claim.receiptUrl} target="_blank" rel="noopener noreferrer" title="View Receipt"
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors">
                                  <Eye className="w-4 h-4" />
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

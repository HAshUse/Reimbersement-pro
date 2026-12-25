'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  XCircle,
  Eye,
  FileText,
  TrendingUp,
  Clock,
  Flag,
  Download,
  Lock,
  Radio,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { CategoryBadge, StatusBadge } from '@/components/shared/Badges';
import { ReceiptPreview } from '@/components/claims/ReceiptPreview';
import { api, type Claim } from '@/lib/api';
import { CATEGORY_CONFIG, STATUS_CONFIG, downloadCsv, formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';

function StatCard({
  label,
  value,
  icon: Icon,
  isLoading,
}: {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  isLoading?: boolean;
}) {
  return (
    <div className="stat-card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs font-medium text-stone-500">{label}</p>
        <Icon className="w-4 h-4 text-stone-400 flex-shrink-0" aria-hidden="true" />
      </div>
      {isLoading ? (
        <div className="skeleton h-8 w-20" />
      ) : (
        <p className="text-2xl font-semibold text-stone-900 tracking-tight tabular-nums">{value}</p>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [viewingClaim, setViewingClaim] = useState<Claim | null>(null);
  const [noteModal, setNoteModal] = useState<{ claim: Claim; action: 'APPROVED' | 'REJECTED' } | null>(null);
  const [adminNote, setAdminNote] = useState('');

  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => api.getAnalyticsOverview(),
  });

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const filterParams = {
    isDraft: 'false',
    ...(statusFilter && { status: statusFilter }),
    ...(categoryFilter && { category: categoryFilter }),
    ...(deptFilter && { department: deptFilter }),
    ...(fromDate && { fromDate }),
    ...(toDate && { toDate }),
  };

  const { data: claimsRes, isLoading } = useQuery({
    queryKey: ['admin-claims', statusFilter, categoryFilter, deptFilter, fromDate, toDate, page],
    queryFn: () =>
      api.getClaimsPaginated({
        ...filterParams,
        page: String(page),
        limit: String(pageSize),
      }),
  });

  const claims = claimsRes?.data ?? [];
  const pagination = claimsRes?.pagination ?? { page, limit: pageSize, total: 0, totalPages: 1 };
  const departments = claimsRes?.departments ?? [];

  const updateFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
    setSelectedIds([]);
  };

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    setSelectedIds([]);
  };

  const { mutate: updateStatus, isPending: isUpdating } = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: string; notes?: string }) =>
      api.updateClaimStatus(id, status, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-claims'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      setNoteModal(null);
      setAdminNote('');
      toast({ title: 'Claim updated' });
    },
    onError: (err) => {
      toast({ title: 'Update failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const { mutate: bulkApprove } = useMutation({
    mutationFn: (ids: string[]) => api.bulkApproveClaims(ids),
    onSuccess: (res: { message?: string; skippedFlagged?: number }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-claims'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      setSelectedIds([]);
      toast({
        title: res?.message || 'Claims approved',
        description: res?.skippedFlagged ? `${res.skippedFlagged} flagged claim(s) skipped — review with a note.` : undefined,
      });
    },
    onError: (err) => {
      toast({ title: 'Bulk approve failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const { mutate: closeWindow } = useMutation({
    mutationFn: (id: string) => api.closeWindow(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-window'] });
      toast({ title: 'Upload window closed' });
    },
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const hasActiveFilters = Boolean(statusFilter || categoryFilter || deptFilter || fromDate || toDate);

  const clearFilters = () => {
    setStatusFilter('');
    setCategoryFilter('');
    setDeptFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
    setSelectedIds([]);
  };

  const handleApproveClick = (claim: Claim) => {
    if (claim.isFlagged) {
      setAdminNote(claim.adminNotes || '');
      setNoteModal({ claim, action: 'APPROVED' });
    } else {
      updateStatus({ id: claim.id, status: 'APPROVED' });
    }
  };

  const handleRejectClick = (claim: Claim) => {
    setAdminNote('');
    setNoteModal({ claim, action: 'REJECTED' });
  };

  const handleExportCsv = async () => {
    if (!pagination.total) return;
    const allFiltered: Claim[] = [];
    let currentPage = 1;
    let totalPages = 1;
    while (currentPage <= totalPages) {
      const res = await api.getClaimsPaginated({
        ...filterParams,
        page: String(currentPage),
        limit: '200',
      });
      allFiltered.push(...res.data);
      totalPages = res.pagination.totalPages;
      currentPage++;
    }
    if (!allFiltered.length) return;
    downloadCsv(
      `reimbursepro-claims-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Employee', 'Department', 'Category', 'Description', 'Amount (INR)', 'Flagged', 'Status'],
      allFiltered.map((c) => [
        formatDate(c.expenseDate),
        c.employee?.name || '',
        c.employee?.department || '',
        c.category,
        c.description,
        Number(c.amount),
        c.isFlagged ? 'Yes' : 'No',
        c.status,
      ])
    );
  };

  return (
    <AppShell>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Finance Admin Overview</h1>
            <p className="text-sm text-stone-500 mt-1">Review claims, inspect receipts, and manage upload windows.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleExportCsv} disabled={!pagination.total} className="min-h-[40px]">
              <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Export CSV
            </Button>
            {activeWindow ? (
              <Button
                variant="outline"
                className="border-red-300 text-red-700 hover:bg-red-50 min-h-[40px]"
                onClick={() => closeWindow(activeWindow.id)}
              >
                <Lock className="w-4 h-4 mr-1.5" aria-hidden="true" />
                Close Window
              </Button>
            ) : (
              <Link href="/admin/windows">
                <Button className="gradient-brand text-white min-h-[40px]">
                  <Radio className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Open Window
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Claims" value={overview?.totalClaims || 0} icon={FileText} isLoading={overviewLoading} />
          <StatCard label="Pending Review" value={overview?.pendingClaims || 0} icon={Clock} isLoading={overviewLoading} />
          <StatCard label="Approved" value={overview?.approvedClaims || 0} icon={CheckCircle2} isLoading={overviewLoading} />
          <StatCard label="Total Paid Out" value={formatCurrency(overview?.totalPayout || 0)} icon={TrendingUp} isLoading={overviewLoading} />
        </div>

        {/* Claims Table */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="p-5 border-b border-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-stone-900 tabular-nums">All Claims ({pagination.total})</h2>
              {selectedIds.length > 0 && (
                <Button
                  size="sm"
                  className="bg-emerald-600 text-white hover:bg-emerald-700 min-h-[38px]"
                  onClick={() => bulkApprove(selectedIds)}
                >
                  <CheckCircle2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Approve Selected ({selectedIds.length})
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2">
              <select
                id="filter-status"
                name="status"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => updateFilter(setStatusFilter)(e.target.value)}
                className="w-full sm:w-auto min-h-[42px] text-sm border border-border rounded-lg px-3 py-2 bg-white"
              >
                <option value="">All Status</option>
                {Object.entries(STATUS_CONFIG).map(([v, c]) => (
                  <option key={v} value={v}>{c.label}</option>
                ))}
              </select>

              <select
                id="filter-category"
                name="category"
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => updateFilter(setCategoryFilter)(e.target.value)}
                className="w-full sm:w-auto min-h-[42px] text-sm border border-border rounded-lg px-3 py-2 bg-white"
              >
                <option value="">All Categories</option>
                {Object.entries(CATEGORY_CONFIG).map(([v, c]) => (
                  <option key={v} value={v}>{c.label}</option>
                ))}
              </select>

              <select
                id="filter-department"
                name="department"
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => updateFilter(setDeptFilter)(e.target.value)}
                className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] text-sm border border-border rounded-lg px-3 py-2 bg-white"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>

              <div className="flex flex-col gap-1">
                <label htmlFor="filter-from-date" className="text-[11px] font-medium text-stone-500 sm:sr-only">From</label>
                <input
                  id="filter-from-date"
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => updateFilter(setFromDate)(e.target.value)}
                  className="w-full sm:w-auto min-h-[42px] text-sm border border-border rounded-lg px-3 py-2 bg-white tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-to-date" className="text-[11px] font-medium text-stone-500 sm:sr-only">To</label>
                <input
                  id="filter-to-date"
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => updateFilter(setToDate)(e.target.value)}
                  className="w-full sm:w-auto min-h-[42px] text-sm border border-border rounded-lg px-3 py-2 bg-white tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Mobile & Tablet Approval Cards */}
          <div className="lg:hidden divide-y divide-border">
            {isLoading ? (
              <div className="divide-y divide-border" aria-label="Loading claims">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="p-4 space-y-2.5">
                    <div className="flex justify-between gap-3">
                      <div className="skeleton h-4 w-32" />
                      <div className="skeleton h-4 w-16" />
                    </div>
                    <div className="skeleton h-3.5 w-48 max-w-full" />
                    <div className="flex gap-2">
                      <div className="skeleton h-6 w-20 rounded-md" />
                      <div className="skeleton h-6 w-20 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : claims.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <FileText className="w-9 h-9 text-stone-300 mx-auto mb-2.5" aria-hidden="true" />
                <p className="text-sm font-medium text-stone-700">No claims match your filters</p>
                {hasActiveFilters && (
                  <Button type="button" variant="outline" size="sm" onClick={clearFilters} className="mt-3 min-h-[38px]">
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              claims.map((claim) => (
                <div key={claim.id} className={`p-4 space-y-3 ${claim.isFlagged ? 'bg-amber-50/50' : ''}`}>
                  <div className="flex items-start gap-3">
                    {claim.status === 'SUBMITTED' && !claim.isFlagged && (
                      <input
                        type="checkbox"
                        aria-label={`Select claim ${claim.description}`}
                        checked={selectedIds.includes(claim.id)}
                        onChange={() => toggleSelect(claim.id)}
                        className="mt-1 h-4 w-4 rounded"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-stone-900 truncate">{claim.employee?.name}</p>
                        <p className="text-sm font-bold text-stone-900 tabular-nums whitespace-nowrap">{formatCurrency(claim.amount)}</p>
                      </div>
                      <p className="text-sm text-stone-700 mt-0.5 flex items-center gap-1.5">
                        {claim.isFlagged && <Flag className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" aria-label="Over spending limit" />}
                        <span className="truncate">{claim.description}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <CategoryBadge category={claim.category} />
                        <StatusBadge status={claim.status} />
                        <span className="text-xs text-stone-500 tabular-nums ml-auto">{formatDate(claim.expenseDate)}</span>
                      </div>
                    </div>
                  </div>

                  {(claim.receiptUrl || claim.status === 'SUBMITTED') && (
                    <div className="flex items-center gap-2 pt-1">
                      {claim.receiptUrl && (
                        <Button type="button" size="sm" variant="outline" className="min-h-[40px]" onClick={() => setViewingClaim(claim)}>
                          <Eye className="w-4 h-4 mr-1.5" /> Receipt
                        </Button>
                      )}
                      {claim.status === 'SUBMITTED' && (
                        <>
                          <Button type="button" size="sm" variant="outline" className="min-h-[40px] text-emerald-700 border-emerald-200 hover:bg-emerald-50 flex-1" onClick={() => handleApproveClick(claim)}>
                            <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                          </Button>
                          <Button type="button" size="sm" variant="outline" className="min-h-[40px] text-rose-700 border-rose-200 hover:bg-rose-50 flex-1" onClick={() => handleRejectClick(claim)}>
                            <XCircle className="w-4 h-4 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="px-4 py-3 text-left">
                    <input
                      type="checkbox"
                      aria-label="Select all submitted unflagged claims"
                      checked={(() => {
                        const selectable = claims.filter((c) => c.status === 'SUBMITTED' && !c.isFlagged);
                        return selectable.length > 0 && selectable.every((c) => selectedIds.includes(c.id));
                      })()}
                      onChange={(e) =>
                        setSelectedIds(
                          e.target.checked
                            ? claims.filter((c) => c.status === 'SUBMITTED' && !c.isFlagged).map((c) => c.id)
                            : []
                        )
                      }
                    />
                  </th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Employee</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Category</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Description</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase px-4 py-3">Amount</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Date</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Status</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  [0, 1, 2, 3, 4].map((i) => (
                    <tr key={i}>
                      <td className="px-4 py-4"><div className="skeleton h-4 w-4" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-4 w-28" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-6 w-20 rounded-md" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-4 w-40" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-4 w-16 ml-auto" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-4 w-20" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-6 w-20 rounded-full" /></td>
                      <td className="px-4 py-4"><div className="skeleton h-6 w-14" /></td>
                    </tr>
                  ))
                ) : claims.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-12">
                      <FileText className="w-9 h-9 text-stone-300 mx-auto mb-2.5" aria-hidden="true" />
                      <p className="text-sm font-medium text-stone-700">No claims match your filters</p>
                      {hasActiveFilters && (
                        <Button type="button" variant="outline" size="sm" onClick={clearFilters} className="mt-3 min-h-[36px]">
                          Clear filters
                        </Button>
                      )}
                    </td>
                  </tr>
                ) : (
                  claims.map((claim) => (
                    <tr key={claim.id} className={`hover:bg-slate-50/60 transition-colors ${claim.isFlagged ? 'bg-amber-50/40' : ''}`}>
                      <td className="px-4 py-4">
                        {claim.status === 'SUBMITTED' && !claim.isFlagged && (
                          <input
                            type="checkbox"
                            aria-label={`Select claim ${claim.description}`}
                            checked={selectedIds.includes(claim.id)}
                            onChange={() => toggleSelect(claim.id)}
                          />
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-sm font-medium text-slate-900">{claim.employee?.name}</p>
                        <p className="text-xs text-slate-500">{claim.employee?.department || 'No dept'}</p>
                      </td>
                      <td className="px-4 py-4"><CategoryBadge category={claim.category} /></td>
                      <td className="px-4 py-4 text-sm text-slate-700 max-w-[200px]">
                        <div className="flex items-center gap-1.5">
                          {claim.isFlagged && (
                            <span title="Over category spending limit — Admin note required to approve" className="text-amber-600 flex-shrink-0">
                              <Flag className="w-3.5 h-3.5" aria-label="Over spending limit" />
                            </span>
                          )}
                          <span className="truncate">{claim.description}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-slate-900 text-right tabular-nums">
                        {formatCurrency(claim.amount)}
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-500 tabular-nums">{formatDate(claim.expenseDate)}</td>
                      <td className="px-4 py-4"><StatusBadge status={claim.status} /></td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-1">
                          {claim.receiptUrl && (
                            <button
                              type="button"
                              title="Inspect receipt"
                              aria-label="Inspect receipt"
                              onClick={() => setViewingClaim(claim)}
                              className="p-2 rounded-lg text-[#14213d] hover:bg-stone-100 min-w-[36px] min-h-[36px] flex items-center justify-center"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {claim.status === 'SUBMITTED' && (
                            <>
                              <button
                                type="button"
                                title="Approve claim"
                                aria-label="Approve claim"
                                onClick={() => handleApproveClick(claim)}
                                className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 min-w-[36px] min-h-[36px] flex items-center justify-center"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Reject claim"
                                aria-label="Reject claim"
                                onClick={() => handleRejectClick(claim)}
                                className="p-2 rounded-lg text-red-600 hover:bg-red-50 min-w-[36px] min-h-[36px] flex items-center justify-center"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.total > 0 && (
            <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
              <p className="tabular-nums">
                Showing {(pagination.page - 1) * pagination.limit + 1}–
                {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || isLoading}
                  onClick={() => goToPage(pagination.page - 1)}
                  className="min-h-[36px]"
                >
                  <ChevronLeft className="w-4 h-4 mr-1" aria-hidden="true" />
                  Previous
                </Button>
                <span className="px-2 text-xs font-medium text-slate-700 tabular-nums">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || isLoading}
                  onClick={() => goToPage(pagination.page + 1)}
                  className="min-h-[36px]"
                >
                  Next
                  <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* In-App Receipt Viewer Modal */}
        {viewingClaim && viewingClaim.receiptUrl && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setViewingClaim(null)}>
            <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{viewingClaim.description}</h3>
                  <p className="text-xs text-slate-500">
                    {viewingClaim.employee?.name} · {formatCurrency(viewingClaim.amount)} · {formatDate(viewingClaim.expenseDate)}
                  </p>
                </div>
                <button
                  type="button"
                  title="Close receipt viewer"
                  aria-label="Close receipt viewer"
                  onClick={() => setViewingClaim(null)}
                  className="p-2 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ReceiptPreview url={viewingClaim.receiptUrl} className="h-[60vh]" />
            </div>
          </div>
        )}

        {/* Flagged-Approval / Rejection Note Modal */}
        {noteModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setNoteModal(null)}>
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="font-semibold text-slate-900">
                {noteModal.action === 'APPROVED' ? 'Admin Note Required (Over-Limit Claim)' : 'Reject Claim'}
              </h3>
              <p className="text-sm text-slate-600">
                {noteModal.claim.employee?.name} — {noteModal.claim.description} ({formatCurrency(noteModal.claim.amount)})
              </p>
              <textarea
                rows={3}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={noteModal.action === 'APPROVED' ? 'Explain why this over-limit claim is approved...' : 'Reason for rejection (optional)...'}
                className="w-full border border-input rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setNoteModal(null)}>Cancel</Button>
                <Button
                  disabled={isUpdating || (noteModal.action === 'APPROVED' && !adminNote.trim())}
                  className={noteModal.action === 'APPROVED' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'}
                  onClick={() => updateStatus({ id: noteModal.claim.id, status: noteModal.action, notes: adminNote.trim() || undefined })}
                >
                  {noteModal.action === 'APPROVED' ? 'Approve with Note' : 'Confirm Reject'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

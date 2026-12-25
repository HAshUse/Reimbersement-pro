'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Banknote, CheckCircle2, FileText, FolderOpen, Printer, Users, X } from 'lucide-react';

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [paymentRef, setPaymentRef] = useState('');
  const [processedResult, setProcessedResult] = useState<{ processed: number } | null>(null);
  const [voucherItem, setVoucherItem] = useState<{
    employeeName: string;
    employeeEmail: string;
    windowLabel: string;
    totalAmount: number;
    breakdown: Record<string, number>;
    paymentRef: string;
  } | null>(null);

  const { data: summary, isLoading } = useQuery({
    queryKey: ['payment-summary'],
    queryFn: () => api.getPaymentSummary(),
  });

  const { mutate: processPayments, isPending } = useMutation({
    mutationFn: () =>
      api.processPayments({
        employeeIds: selectedEmployees,
        windowId: summary?.window?.id || '',
        paymentRef,
      }),
    onSuccess: (data) => {
      setProcessedResult(data as { processed: number });
      setSelectedEmployees([]);
      queryClient.invalidateQueries({ queryKey: ['payment-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-claims'] });
    },
    onError: (err) => {
      toast({ title: 'Payment failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const toggleEmployee = (id: string) => {
    setSelectedEmployees((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAll = () => {
    if (summary?.summary) {
      setSelectedEmployees(summary.summary.map((s) => s.employee.id));
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Payment Processing</h1>
          <p className="text-sm text-stone-500 mt-1">Review approved employee totals, generate vouchers, and mark payouts as paid.</p>
        </div>

        {processedResult && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-emerald-900">Payments Processed</p>
              <p className="text-emerald-800 text-sm mt-0.5">
                {processedResult.processed} employee(s) marked as Paid and notified.
              </p>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="bg-white rounded-xl border border-border p-5 space-y-4" aria-label="Loading payment summary">
            <div className="flex justify-between gap-4">
              <div className="space-y-2">
                <div className="skeleton h-5 w-48" />
                <div className="skeleton h-3.5 w-36" />
              </div>
              <div className="skeleton h-8 w-24" />
            </div>
            <div className="skeleton h-16 w-full rounded-xl" />
            <div className="skeleton h-16 w-full rounded-xl" />
          </div>
        )}

        {summary?.window && (
          <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-slate-900">{summary.window.label}</h2>
                <p className="text-sm text-slate-500 tabular-nums">
                  {formatDate(summary.window.startDate)} — {formatDate(summary.window.endDate)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase tracking-wider text-slate-500">Grand Total</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">{formatCurrency(summary.grandTotal)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Users className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>{summary.summary.length} employee(s) ready for payout</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={selectAll}>Select All</Button>
                <input
                  type="text"
                  placeholder="Bank / NEFT reference"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 w-48"
                />
                <Button
                  className="gradient-brand text-white"
                  disabled={selectedEmployees.length === 0 || isPending}
                  onClick={() => processPayments()}
                >
                  <Banknote className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isPending ? 'Processing...' : `Mark ${selectedEmployees.length} Paid`}
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {summary.summary.map(({ employee, totalAmount, breakdown, claimCount }) => (
                <div
                  key={employee.id}
                  className={`border rounded-xl p-4 transition-colors cursor-pointer ${
                    selectedEmployees.includes(employee.id)
                      ? 'border-[#14213d] bg-stone-50'
                      : 'border-border hover:border-stone-300'
                  }`}
                  onClick={() => toggleEmployee(employee.id)}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="checkbox"
                      readOnly
                      aria-label={`Select ${employee.name}`}
                      checked={selectedEmployees.includes(employee.id)}
                      className="rounded"
                    />
                    <div className="flex-1 min-w-[180px]">
                      <p className="font-medium text-slate-900">{employee.name}</p>
                      <p className="text-xs text-slate-500">{employee.email} · {claimCount} claim(s)</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-slate-900 tabular-nums">{formatCurrency(totalAmount)}</p>
                      <div className="flex gap-1.5 justify-end flex-wrap mt-1">
                        {Object.entries(breakdown).map(([cat, amt]) => (
                          <span key={cat} className="text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded tabular-nums">
                            {cat}: {formatCurrency(amt)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVoucherItem({
                          employeeName: employee.name,
                          employeeEmail: employee.email,
                          windowLabel: summary.window!.label,
                          totalAmount,
                          breakdown,
                          paymentRef: paymentRef || 'PENDING-REF',
                        });
                      }}
                    >
                      <FileText className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      Voucher
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isLoading && !summary?.window && (
          <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-12 text-center">
            <FolderOpen className="w-10 h-10 text-stone-300 mx-auto mb-3" aria-hidden="true" />
            <p className="font-medium text-stone-700">No active upload window</p>
            <p className="text-sm text-stone-500 mt-1">Open an upload window and approve claims first.</p>
          </div>
        )}

        {/* Printable Payment Voucher Modal */}
        {voucherItem && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setVoucherItem(null)}>
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-bold text-lg text-slate-900">ReimbursePro Payment Voucher</h3>
                  <p className="text-xs text-slate-500">{voucherItem.windowLabel}</p>
                </div>
                <button type="button" title="Close voucher" aria-label="Close voucher" onClick={() => setVoucherItem(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Employee</span><span className="font-medium">{voucherItem.employeeName}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Email</span><span>{voucherItem.employeeEmail}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Reference</span><span className="font-mono text-xs">{voucherItem.paymentRef}</span></div>
              </div>
              <div className="border-t border-b border-slate-200 py-3 space-y-1.5 text-sm">
                {Object.entries(voucherItem.breakdown).map(([cat, amt]) => (
                  <div key={cat} className="flex justify-between tabular-nums">
                    <span className="text-slate-600">{cat}</span>
                    <span className="font-medium">{formatCurrency(amt)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 tabular-nums">
                <span>Total Payout</span>
                <span>{formatCurrency(voucherItem.totalAmount)}</span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setVoucherItem(null)}>Close</Button>
                <Button className="gradient-brand text-white" onClick={() => window.print()}>
                  <Printer className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Print / Save PDF
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

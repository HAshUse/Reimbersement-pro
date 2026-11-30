'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DollarSign, Users, ChevronDown, ChevronUp } from 'lucide-react';

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [paymentRef, setPaymentRef] = useState('');
  const [processedResult, setProcessedResult] = useState<any>(null);

  const { data: summary, isLoading } = useQuery({
    queryKey: ['payment-summary'],
    queryFn: () => api.getPaymentSummary(),
  });

  const { mutate: processPayments, isPending } = useMutation({
    mutationFn: () => api.processPayments({
      employeeIds: selectedEmployees,
      windowId: summary?.window?.id || '',
      paymentRef,
    }),
    onSuccess: (data) => {
      setProcessedResult(data);
      queryClient.invalidateQueries({ queryKey: ['payment-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-claims'] });
    },
  });

  const toggleEmployee = (id: string) => {
    setSelectedEmployees(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const selectAll = () => {
    if (summary?.summary) {
      setSelectedEmployees(summary.summary.map(s => s.employee.id));
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payment Processing</h1>
          <p className="text-gray-500 mt-1">Review approved claims and process employee payments.</p>
        </div>

        {processedResult && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-5">
            <p className="font-semibold text-green-800 text-lg">🎉 Payments Processed!</p>
            <p className="text-green-700 text-sm mt-1">
              {processedResult.processed} employee(s) paid. Email notifications sent.
            </p>
          </div>
        )}

        {/* Summary Card */}
        {summary?.window && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-semibold text-gray-900">{summary.window.label}</h2>
                <p className="text-sm text-gray-500">
                  {formatDate(summary.window.startDate)} → {formatDate(summary.window.endDate)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm text-gray-500">Grand Total</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(summary.grandTotal)}</p>
              </div>
            </div>

            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-gray-500" />
                <span className="text-sm text-gray-600">{summary.summary.length} employees with approved claims</span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={selectAll}>Select All</Button>
                <input
                  type="text"
                  placeholder="Payment reference (optional)"
                  value={paymentRef}
                  onChange={e => setPaymentRef(e.target.value)}
                  className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 w-48"
                />
                <Button
                  className="gradient-brand text-white"
                  disabled={selectedEmployees.length === 0 || isPending}
                  onClick={() => processPayments()}
                >
                  <DollarSign className="w-4 h-4 mr-1" />
                  {isPending ? 'Processing...' : `Pay ${selectedEmployees.length} Selected`}
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {summary.summary.map(({ employee, totalAmount, breakdown, claimCount }) => (
                <div key={employee.id}
                  className={`border rounded-xl p-4 transition-colors cursor-pointer ${
                    selectedEmployees.includes(employee.id)
                      ? 'border-brand-400 bg-brand-50/50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => toggleEmployee(employee.id)}
                >
                  <div className="flex items-center gap-3">
                    <input type="checkbox" readOnly checked={selectedEmployees.includes(employee.id)}
                      className="rounded" />
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">{employee.name}</p>
                      <p className="text-xs text-gray-500">{employee.email} · {claimCount} claim(s)</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-gray-900">{formatCurrency(totalAmount)}</p>
                      <div className="flex gap-1 justify-end flex-wrap mt-1">
                        {Object.entries(breakdown).map(([cat, amt]) => (
                          <span key={cat} className="text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            {cat}: {formatCurrency(amt)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isLoading && !summary?.window && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
            <p className="text-4xl mb-3">📂</p>
            <p className="font-medium text-gray-500">No active window</p>
            <p className="text-sm text-gray-400 mt-1">Open an upload window and approve claims first.</p>
          </div>
        )}
      </div>
    </AppShell>
  );
}

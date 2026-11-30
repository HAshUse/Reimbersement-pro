'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatCurrency, formatDate, CATEGORY_CONFIG } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Archive, Zap } from 'lucide-react';
import { useState } from 'react';

export default function VaultPage() {
  const queryClient = useQueryClient();
  const [transferred, setTransferred] = useState(false);

  const { data: drafts, isLoading } = useQuery({
    queryKey: ['vault-drafts'],
    queryFn: () => api.getClaims({ isDraft: 'true' }),
  });

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { mutate: transfer, isPending } = useMutation({
    mutationFn: () => api.transferDrafts(),
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['vault-drafts'] });
      queryClient.invalidateQueries({ queryKey: ['my-claims'] });
      setTransferred(true);
    },
  });

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Archive className="w-6 h-6 text-brand-600" />
              Draft Vault
            </h1>
            <p className="text-gray-500 mt-1">Save receipts anytime — they'll auto-transfer when the upload window opens.</p>
          </div>
          {activeWindow && drafts && drafts.length > 0 && !transferred && (
            <Button
              onClick={() => transfer()}
              className="gradient-brand text-white"
              disabled={isPending}
            >
              <Zap className="w-4 h-4 mr-2" />
              {isPending ? 'Transferring...' : `Transfer All (${drafts.length})`}
            </Button>
          )}
        </div>

        {transferred && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-green-700 text-sm font-medium">
            ✅ Drafts transferred to active submission! Go to your dashboard to review and confirm.
          </div>
        )}

        {activeWindow && (
          <div className="window-open rounded-xl p-4 text-sm">
            🟢 Upload window is <strong>open</strong> until {formatDate(activeWindow.endDate)} —
            you can transfer your drafts to the active submission now.
          </div>
        )}

        {isLoading ? (
          <div className="text-center py-16 text-gray-400">Loading vault...</div>
        ) : !drafts || drafts.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
            <p className="text-5xl mb-3">📦</p>
            <p className="font-medium text-gray-500">Your vault is empty</p>
            <p className="text-sm text-gray-400 mt-1">Save receipts here anytime — the upload window doesn't need to be open.</p>
            <Button className="mt-4 gradient-brand text-white" onClick={() => window.location.href='/claims/new'}>
              Add First Receipt
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {drafts.map((claim) => {
              const cat = CATEGORY_CONFIG[claim.category];
              return (
                <div key={claim.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${cat?.color}`}>
                    <span className="text-lg">{cat?.icon}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">{claim.description}</p>
                    <p className="text-sm text-gray-500">{cat?.label} · {formatDate(claim.expenseDate)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-gray-900">{formatCurrency(claim.amount)}</p>
                    <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">Draft</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

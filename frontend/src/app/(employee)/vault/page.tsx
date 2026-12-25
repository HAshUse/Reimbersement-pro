'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Archive, Check, Pencil, Plus, Trash2, X, Zap } from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { CategoryBadge } from '@/components/shared/Badges';
import { api, type Claim } from '@/lib/api';
import { CATEGORY_CONFIG, formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';

export default function VaultPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [transferred, setTransferred] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ description: '', amount: '', category: '' });

  const { data: drafts, isLoading } = useQuery({
    queryKey: ['vault-drafts'],
    queryFn: () => api.getClaims({ isDraft: 'true' }),
  });

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { mutate: transfer, isPending: isTransferring } = useMutation({
    mutationFn: () => api.transferDrafts(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vault-drafts'] });
      queryClient.invalidateQueries({ queryKey: ['my-claims'] });
      setTransferred(true);
      toast({ title: 'Drafts transferred', description: 'Your drafts have been submitted to the active window.' });
    },
    onError: (err) => {
      toast({ title: 'Transfer failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const { mutate: saveEdit, isPending: isSavingEdit } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { description: string; amount: number; category: string } }) =>
      api.updateDraft(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vault-drafts'] });
      setEditingId(null);
      toast({ title: 'Draft updated' });
    },
    onError: (err) => {
      toast({ title: 'Update failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const { mutate: removeDraft } = useMutation({
    mutationFn: (id: string) => api.deleteDraft(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vault-drafts'] });
      toast({ title: 'Draft removed' });
    },
    onError: (err) => {
      toast({ title: 'Delete failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const startEdit = (claim: Claim) => {
    setEditingId(claim.id);
    setEditForm({
      description: claim.description,
      amount: String(claim.amount),
      category: claim.category,
    });
  };

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Draft Vault</h1>
            <p className="text-sm text-stone-500 mt-1">
              Save receipts anytime — review, edit, or confirm when an upload window opens.
            </p>
          </div>
          {activeWindow && drafts && drafts.length > 0 && !transferred && (
            <Button
              onClick={() => transfer()}
              className="gradient-brand text-white min-h-[44px]"
              disabled={isTransferring}
            >
              <Zap className="w-4 h-4 mr-2" aria-hidden="true" />
              {isTransferring ? 'Submitting...' : `Confirm & Submit All (${drafts.length})`}
            </Button>
          )}
        </div>

        {transferred && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-emerald-800 text-sm font-medium">
            Drafts submitted to the active window. View their status on your Dashboard.
          </div>
        )}

        {activeWindow && drafts && drafts.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
            <span className="font-semibold">Review before submitting:</span> Upload window{' '}
            <strong>{activeWindow.label}</strong> is open until {formatDate(activeWindow.endDate)}. Edit or delete any draft below before confirming.
          </div>
        )}

        {isLoading ? (
          <div className="space-y-3" aria-label="Loading drafts">
            {[0, 1, 2].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-border p-4 flex items-center gap-4">
                <div className="skeleton h-6 w-20 rounded-md" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-48 max-w-full" />
                  <div className="skeleton h-3 w-24" />
                </div>
                <div className="skeleton h-5 w-16" />
              </div>
            ))}
          </div>
        ) : !drafts || drafts.length === 0 ? (
          <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-12 text-center">
            <Archive className="w-10 h-10 text-stone-300 mx-auto mb-3" aria-hidden="true" />
            <p className="font-medium text-stone-700">Your Draft Vault is empty</p>
            <p className="text-sm text-stone-500 mt-1">Save receipts here anytime — even when the upload window is closed.</p>
            <Link href="/claims/new" className="inline-block mt-4">
              <Button className="gradient-brand text-white min-h-[44px]">
                <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                Add First Receipt
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {drafts.map((claim) => {
              const isEditing = editingId === claim.id;
              return (
                <div key={claim.id} className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4">
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          aria-label="Draft category"
                          value={editForm.category}
                          onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}
                          className="border border-input rounded-lg px-2.5 py-2 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {Object.entries(CATEGORY_CONFIG).map(([v, c]) => (
                            <option key={v} value={v}>{c.label}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          aria-label="Draft amount"
                          value={editForm.amount}
                          onChange={(e) => setEditForm((f) => ({ ...f, amount: e.target.value }))}
                          className="border border-input rounded-lg px-2.5 py-2 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                        <input
                          type="text"
                          aria-label="Draft description"
                          value={editForm.description}
                          onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                          className="border border-input rounded-lg px-2.5 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                          <X className="w-4 h-4 mr-1" aria-hidden="true" /> Cancel
                        </Button>
                        <Button
                          size="sm"
                          className="gradient-brand text-white"
                          disabled={isSavingEdit || !(Number(editForm.amount) > 0) || !editForm.description.trim()}
                          onClick={() =>
                            saveEdit({
                              id: claim.id,
                              data: {
                                category: editForm.category,
                                amount: Number(editForm.amount),
                                description: editForm.description.trim(),
                              },
                            })
                          }
                        >
                          <Check className="w-4 h-4 mr-1" aria-hidden="true" /> Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-4">
                      <CategoryBadge category={claim.category} />
                      <div className="flex-1 min-w-[180px]">
                        <p className="font-medium text-stone-900 truncate">{claim.description}</p>
                        <p className="text-xs text-stone-500 tabular-nums">{formatDate(claim.expenseDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-stone-900 tabular-nums">{formatCurrency(claim.amount)}</p>
                        <span className="text-[11px] text-stone-600 bg-stone-100 px-2 py-0.5 rounded-full">Draft</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Edit draft"
                          aria-label="Edit draft"
                          onClick={() => startEdit(claim)}
                          className="p-2 rounded-lg text-stone-600 hover:bg-stone-100 min-w-[40px] min-h-[40px] flex items-center justify-center"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Delete draft"
                          aria-label="Delete draft"
                          onClick={() => removeDraft(claim.id)}
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 min-w-[40px] min-h-[40px] flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

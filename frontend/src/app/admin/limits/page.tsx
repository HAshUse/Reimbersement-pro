'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { AppShell } from '@/components/shared/AppShell';
import { CategoryBadge } from '@/components/shared/Badges';
import { api } from '@/lib/api';
import { CATEGORY_CONFIG, formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';

const ALL_CATEGORIES = Object.keys(CATEGORY_CONFIG);

export default function SpendingLimitsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [caps, setCaps] = useState<Record<string, string>>({});

  const { data: limits, isLoading } = useQuery({
    queryKey: ['spending-limits'],
    queryFn: () => api.getSpendingLimits(),
  });

  useEffect(() => {
    if (!limits) return;
    const next: Record<string, string> = {};
    for (const item of limits) {
      next[item.category] = String(item.monthlyLimit);
    }
    setCaps(next);
  }, [limits]);

  const { mutate: saveCap, isPending } = useMutation({
    mutationFn: ({ category, monthlyLimit }: { category: string; monthlyLimit: number }) =>
      api.updateSpendingLimit(category, monthlyLimit),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['spending-limits'] });
      toast({
        title: 'Spending limit updated',
        description: `${res.category} monthly cap set to ${formatCurrency(res.monthlyLimit)}.`,
      });
    },
    onError: (err) => {
      toast({ title: 'Failed to save limit', description: (err as Error).message, variant: 'destructive' });
    },
  });

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Spending Limits</h1>
          <p className="text-sm text-stone-500 mt-1">
            Set monthly per-employee caps per category. Claims exceeding the cap are automatically flagged for an Admin note.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-border">
          {isLoading ? (
            [0, 1, 2, 3].map((i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-4">
                <div className="skeleton h-6 w-24 rounded-md" />
                <div className="skeleton h-9 w-40 rounded-lg" />
              </div>
            ))
          ) : (
            ALL_CATEGORIES.map((category) => {
              const val = caps[category] ?? '';
              const num = Number(val);
              return (
                <div key={category} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <CategoryBadge category={category} />
                  <div className="flex items-center gap-2 ml-auto">
                    <label htmlFor={`cap-${category}`} className="text-xs text-slate-500">
                      Monthly cap (₹)
                    </label>
                    <input
                      id={`cap-${category}`}
                      type="number"
                      min="1"
                      step="100"
                      placeholder="No cap"
                      value={val}
                      onChange={(e) => setCaps((prev) => ({ ...prev, [category]: e.target.value }))}
                      className="w-32 border border-input rounded-lg px-3 py-1.5 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isPending || !Number.isFinite(num) || num <= 0}
                      onClick={() => saveCap({ category, monthlyLimit: num })}
                      className="min-h-[36px]"
                    >
                      <Save className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      Save
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </AppShell>
  );
}

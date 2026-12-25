'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Calendar, Clock, XCircle } from 'lucide-react';

interface WindowForm {
  label: string;
  startDate: string;
  endDate: string;
  recurrenceType: string;
}

export default function WindowsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<WindowForm>();

  const { data: windows, isLoading } = useQuery({
    queryKey: ['windows'],
    queryFn: () => api.getWindows(),
  });

  const { data: activeWindow, isLoading: windowLoading } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { mutate: createWindow, isPending } = useMutation({
    mutationFn: (data: WindowForm) => api.createWindow(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['windows'] });
      queryClient.invalidateQueries({ queryKey: ['active-window'] });
      reset();
      toast({ title: 'Upload window opened' });
    },
    onError: (err) => {
      toast({ title: 'Could not open window', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const { mutate: closeWindow } = useMutation({
    mutationFn: (id: string) => api.closeWindow(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['windows'] });
      queryClient.invalidateQueries({ queryKey: ['active-window'] });
      toast({ title: 'Upload window closed' });
    },
    onError: (err) => {
      toast({ title: 'Could not close window', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const today = new Date().toISOString().split('T')[0];
  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Upload Windows</h1>
          <p className="text-sm text-stone-500 mt-1">Control when employees can submit expense claims.</p>
        </div>

        {/* Current Status */}
        {windowLoading ? (
          <div className="rounded-xl border border-border bg-white p-5 flex items-center gap-4">
            <div className="skeleton w-6 h-6 rounded-full flex-shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="skeleton h-4 w-48 max-w-full" />
              <div className="skeleton h-3 w-36 max-w-full" />
            </div>
          </div>
        ) : activeWindow ? (
          <div className="window-open rounded-xl p-5 flex flex-wrap items-center gap-4">
            <Clock className="w-6 h-6 text-emerald-700 flex-shrink-0" aria-hidden="true" />
            <div className="flex-1 min-w-[200px]">
              <p className="font-semibold text-emerald-900 text-sm">Window Open — {activeWindow.label}</p>
              <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                {formatDate(activeWindow.startDate)} – {formatDate(activeWindow.endDate)}
              </p>
            </div>
            <Button
              variant="outline"
              className="border-rose-300 text-rose-700 hover:bg-rose-50 min-h-[40px]"
              onClick={() => closeWindow(activeWindow.id)}
            >
              <XCircle className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Close Window
            </Button>
          </div>
        ) : (
          <div className="window-closed rounded-xl p-5 flex items-center gap-4">
            <Clock className="w-6 h-6 text-rose-700 flex-shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-rose-900 text-sm">No Active Upload Window</p>
              <p className="text-xs text-rose-800 mt-0.5">Employees cannot submit claims until you open a window below.</p>
            </div>
          </div>
        )}

        {/* Create New Window */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
          <h2 className="text-base font-semibold text-stone-900 mb-4 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-stone-500" aria-hidden="true" />
            Create New Upload Window
          </h2>
          <form onSubmit={handleSubmit((d) => createWindow(d))} className="space-y-4">
            <div>
              <label htmlFor="window-label" className="block text-sm font-medium text-stone-700 mb-1">Window Label *</label>
              <input
                id="window-label"
                {...register('label', { required: 'Label required' })}
                placeholder="e.g. December Week 4 (Dec 24–31)"
                className="w-full h-11 border border-input rounded-lg px-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {errors.label && <p className="text-rose-700 text-xs mt-1">{errors.label.message}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="window-start" className="block text-sm font-medium text-stone-700 mb-1">Start Date *</label>
                <input
                  id="window-start"
                  type="date"
                  defaultValue={today}
                  {...register('startDate', { required: 'Start date required' })}
                  className="w-full h-11 border border-input rounded-lg px-3 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div>
                <label htmlFor="window-end" className="block text-sm font-medium text-stone-700 mb-1">End Date *</label>
                <input
                  id="window-end"
                  type="date"
                  defaultValue={nextWeek}
                  {...register('endDate', { required: 'End date required' })}
                  className="w-full h-11 border border-input rounded-lg px-3 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>
            <div>
              <label htmlFor="window-recurrence" className="block text-sm font-medium text-stone-700 mb-1">Recurrence</label>
              <select
                id="window-recurrence"
                {...register('recurrenceType')}
                className="w-full h-11 border border-input rounded-lg px-3 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="MANUAL">Manual (one-time)</option>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Bi-weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </div>
            <Button type="submit" className="w-full h-11 gradient-brand text-white" disabled={isPending}>
              {isPending ? 'Opening...' : 'Open Upload Window'}
            </Button>
          </form>
        </div>

        {/* History */}
        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-base font-semibold text-stone-900">Window History</h2>
          </div>
          <div className="divide-y divide-border">
            {isLoading ? (
              [0, 1].map((i) => (
                <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="skeleton h-4 w-44" />
                    <div className="skeleton h-3 w-36" />
                  </div>
                  <div className="skeleton h-6 w-16 rounded-full" />
                </div>
              ))
            ) : !windows || windows.length === 0 ? (
              <p className="text-center text-sm text-stone-500 py-8">No windows created yet. Use the form above to open your first one.</p>
            ) : (
              windows.map((w) => (
                <div key={w.id} className="px-5 py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 text-sm truncate">{w.label}</p>
                    <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                      {formatDate(w.startDate)} – {formatDate(w.endDate)} · {w.recurrenceType}
                    </p>
                  </div>
                  <span className={`status-pill ${w.isActive ? 'status-approved' : 'status-draft'}`}>
                    {w.isActive ? 'Active' : 'Closed'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

'use client';

import { useState } from 'react';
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

  const { data: windows } = useQuery({
    queryKey: ['windows'],
    queryFn: () => api.getWindows(),
  });

  const { data: activeWindow } = useQuery({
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
          <h1 className="text-2xl font-bold text-gray-900">Upload Windows</h1>
          <p className="text-gray-500 mt-1">Control when employees can submit expense claims.</p>
        </div>

        {/* Current Status */}
        {activeWindow ? (
          <div className="window-open rounded-xl p-5 flex items-center gap-4">
            <Clock className="w-8 h-8 text-green-600" />
            <div className="flex-1">
              <p className="font-semibold text-green-800">Window is Open — {activeWindow.label}</p>
              <p className="text-sm text-green-700 mt-1">
                {formatDate(activeWindow.startDate)} → {formatDate(activeWindow.endDate)}
              </p>
            </div>
            <Button variant="outline" className="border-red-300 text-red-600 hover:bg-red-50"
              onClick={() => closeWindow(activeWindow.id)}>
              <XCircle className="w-4 h-4 mr-2" />Close Window
            </Button>
          </div>
        ) : (
          <div className="window-closed rounded-xl p-5 flex items-center gap-4">
            <Clock className="w-8 h-8 text-red-500" />
            <div>
              <p className="font-semibold text-red-800">No Active Upload Window</p>
              <p className="text-sm text-red-700 mt-1">Employees cannot submit claims until you open a window.</p>
            </div>
          </div>
        )}

        {/* Create New Window */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-brand-600" />
            Create New Upload Window
          </h2>
          <form onSubmit={handleSubmit((d) => createWindow(d))} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Window Label *</label>
              <input
                {...register('label', { required: 'Label required' })}
                placeholder="e.g. November Week 2 (Nov 11–15)"
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              {errors.label && <p className="text-red-500 text-xs mt-1">{errors.label.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Start Date *</label>
                <input
                  type="date"
                  defaultValue={today}
                  {...register('startDate', { required: 'Start date required' })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">End Date *</label>
                <input
                  type="date"
                  defaultValue={nextWeek}
                  {...register('endDate', { required: 'End date required' })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Recurrence</label>
              <select
                {...register('recurrenceType')}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="MANUAL">Manual (one-time)</option>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Bi-weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </div>
            <Button type="submit" className="w-full gradient-brand text-white" disabled={isPending}>
              {isPending ? 'Opening...' : 'Open Upload Window'}
            </Button>
          </form>
        </div>

        {/* History */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <h2 className="font-semibold text-slate-900">Window History</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {!windows || windows.length === 0 ? (
              <p className="text-center text-slate-400 py-8">No windows created yet</p>
            ) : (
              windows.map((w) => (
                <div key={w.id} className="px-5 py-4 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-900 text-sm">{w.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {formatDate(w.startDate)} — {formatDate(w.endDate)} · {w.recurrenceType}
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

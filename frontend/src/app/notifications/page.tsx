'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { AppShell } from '@/components/shared/AppShell';
import { api, type Notification } from '@/lib/api';
import { formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Bell, CheckCheck } from 'lucide-react';

type NotificationsCache = { notifications: Notification[]; unreadCount: number };

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
  });

  // Optimistic UI: clear unread state immediately, roll back if the request fails
  const { mutate: markAllRead, isPending } = useMutation({
    mutationFn: () => api.markNotificationsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previous = queryClient.getQueryData<NotificationsCache>(['notifications']);
      if (previous) {
        queryClient.setQueryData<NotificationsCache>(['notifications'], {
          notifications: previous.notifications.map((n) => ({ ...n, isRead: true })),
          unreadCount: 0,
        });
      }
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(['notifications'], ctx.previous);
      }
      toast({ title: 'Could not update notifications', description: (err as Error).message, variant: 'destructive' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <AppShell unreadCount={data?.unreadCount}>
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Notifications</h1>
            <p className="text-sm text-stone-500 mt-1">Updates on your claims, upload windows, and payments.</p>
          </div>
          {data && data.unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={() => markAllRead()} disabled={isPending} className="min-h-[40px]">
              <CheckCheck className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Mark all read
            </Button>
          )}
        </div>

        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-border">
          {isLoading ? (
            <div aria-label="Loading notifications">
              {[0, 1, 2].map((i) => (
                <div key={i} className="p-4 flex items-start gap-3">
                  <div className="skeleton w-2 h-2 rounded-full mt-2 flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-44 max-w-full" />
                    <div className="skeleton h-3 w-72 max-w-full" />
                    <div className="skeleton h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          ) : !data?.notifications.length ? (
            <div className="p-12 text-center">
              <Bell className="w-10 h-10 text-stone-300 mx-auto mb-3" aria-hidden="true" />
              <p className="text-stone-700 font-medium">No notifications yet</p>
              <p className="text-sm text-stone-500 mt-1">You&apos;ll see updates here when claims are reviewed or paid.</p>
              <Link href="/dashboard" className="inline-block mt-4">
                <Button variant="outline" size="sm" className="min-h-[40px]">Back to Dashboard</Button>
              </Link>
            </div>
          ) : (
            data.notifications.map((n) => (
              <div key={n.id} className={`p-4 flex items-start gap-3 transition-colors ${!n.isRead ? 'bg-stone-50' : ''}`}>
                <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${!n.isRead ? 'bg-[#14213d]' : 'bg-transparent'}`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-stone-900 text-sm">{n.title}</p>
                  <p className="text-sm text-stone-600 mt-0.5">{n.message}</p>
                  <p className="text-xs text-stone-500 mt-1 tabular-nums">{formatRelative(n.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}

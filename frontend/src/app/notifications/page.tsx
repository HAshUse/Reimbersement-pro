'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Bell, CheckCheck } from 'lucide-react';

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.getNotifications(),
  });

  const { mutate: markAllRead, isPending } = useMutation({
    mutationFn: () => api.markNotificationsRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (err) => {
      toast({ title: 'Could not update notifications', description: (err as Error).message, variant: 'destructive' });
    },
  });

  return (
    <AppShell unreadCount={data?.unreadCount}>
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Bell className="w-6 h-6 text-brand-600" />
              Notifications
            </h1>
            <p className="text-gray-500 mt-1">Updates on your claims, upload windows, and payments.</p>
          </div>
          {data && data.unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={() => markAllRead()} disabled={isPending}>
              <CheckCheck className="w-4 h-4 mr-1.5" />
              Mark all read
            </Button>
          )}
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
          {isLoading ? (
            <p className="p-8 text-center text-gray-400">Loading notifications...</p>
          ) : !data?.notifications.length ? (
            <div className="p-12 text-center">
              <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" aria-hidden="true" />
              <p className="text-slate-600 font-medium">No notifications yet</p>
            </div>
          ) : (
            data.notifications.map((n) => (
              <div key={n.id} className={`p-4 flex items-start gap-3 ${!n.isRead ? 'bg-brand-50/40' : ''}`}>
                <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${!n.isRead ? 'bg-brand-600' : 'bg-transparent'}`} />
                <div className="flex-1">
                  <p className="font-medium text-gray-900 text-sm">{n.title}</p>
                  <p className="text-sm text-gray-600 mt-0.5">{n.message}</p>
                  <p className="text-xs text-gray-400 mt-1">{formatRelative(n.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}

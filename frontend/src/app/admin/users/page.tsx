'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Shield, ShieldCheck, User as UserIcon, UserCheck, UserX } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function UsersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: users, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.getUsers(),
  });

  const { mutate: updateUser } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { role?: 'EMPLOYEE' | 'ADMIN'; isActive?: boolean } }) =>
      api.updateUser(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast({ title: 'User updated' });
    },
    onError: (err) => {
      toast({ title: 'Update blocked', description: (err as Error).message, variant: 'destructive' });
    },
  });

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">User Management</h1>
          <p className="text-sm text-stone-500 mt-1">Manage employee roles and account access.</p>
        </div>

        <div className="bg-white rounded-xl border border-border shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">All Users</h2>
            <span className="text-sm text-stone-500 tabular-nums">{users?.length || 0} users</span>
          </div>
          {/* Mobile card list */}
          <div className="md:hidden divide-y divide-border">
            {isLoading ? (
              [0, 1, 2].map((i) => (
                <div key={i} className="p-4 flex items-center gap-3">
                  <div className="skeleton w-9 h-9 rounded-full flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-32" />
                    <div className="skeleton h-3 w-44" />
                  </div>
                </div>
              ))
            ) : users?.map((user) => (
              <div key={user.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  {user.image && <img src={user.image} alt="" className="w-9 h-9 rounded-full border border-border" />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-stone-900 truncate">{user.name}</p>
                    <p className="text-xs text-stone-500 truncate">{user.email}</p>
                  </div>
                  <span className={`status-pill ${user.role === 'ADMIN' ? 'bg-stone-900 text-white' : 'status-submitted'}`}>
                    {user.role === 'ADMIN' ? 'Admin' : 'Employee'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span className="tabular-nums">{(user as { _count?: { claims?: number } })._count?.claims || 0} claims · {user.department || 'No dept'}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={user.role === 'EMPLOYEE' ? `Promote ${user.name} to Admin` : `Demote ${user.name} to Employee`}
                      onClick={() => updateUser({ id: user.id, data: { role: user.role === 'EMPLOYEE' ? 'ADMIN' : 'EMPLOYEE' } })}
                      className="p-2.5 rounded-lg text-stone-700 hover:bg-stone-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
                    >
                      <Shield className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={user.isActive ? `Deactivate ${user.name}` : `Activate ${user.name}`}
                      onClick={() => updateUser({ id: user.id, data: { isActive: !user.isActive } })}
                      className={`p-2.5 rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center ${user.isActive ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                    >
                      {user.isActive ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">User</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">Department</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">Role</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">Claims</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">Joined</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  [0, 1, 2].map((i) => (
                    <tr key={i}>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-44" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-20 rounded-full" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-8" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-14" /></td>
                    </tr>
                  ))
                ) : users?.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        {user.image && <img src={user.image} alt="" className="w-8 h-8 rounded-full border border-slate-200" />}
                        <div>
                          <p className="text-sm font-medium text-slate-900">{user.name}</p>
                          <p className="text-xs text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">{user.department || '—'}</td>
                    <td className="px-5 py-4">
                      <span className={`status-pill ${user.role === 'ADMIN' ? 'bg-[#14213d] text-white' : 'status-submitted'}`}>
                        {user.role === 'ADMIN' ? (
                          <><ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" /> Admin</>
                        ) : (
                          <><UserIcon className="w-3.5 h-3.5" aria-hidden="true" /> Employee</>
                        )}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600 tabular-nums">{(user as { _count?: { claims?: number } })._count?.claims || 0}</td>
                    <td className="px-5 py-4 text-sm text-slate-500 tabular-nums">
                      {user.createdAt ? formatDate(user.createdAt) : '—'}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1">
                        {user.role === 'EMPLOYEE' ? (
                          <button
                            type="button"
                            title="Promote to Admin"
                            aria-label={`Promote ${user.name} to Admin`}
                            onClick={() => updateUser({ id: user.id, data: { role: 'ADMIN' } })}
                            className="p-2 rounded-lg text-[#14213d] hover:bg-stone-100 transition-colors"
                          >
                            <Shield className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Demote to Employee"
                            aria-label={`Demote ${user.name} to Employee`}
                            onClick={() => updateUser({ id: user.id, data: { role: 'EMPLOYEE' } })}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
                          >
                            <Shield className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={user.isActive ? 'Deactivate user' : 'Activate user'}
                          aria-label={user.isActive ? `Deactivate ${user.name}` : `Activate ${user.name}`}
                          onClick={() => updateUser({ id: user.id, data: { isActive: !user.isActive } })}
                          className={`p-2 rounded-lg transition-colors ${user.isActive ? 'text-red-600 hover:bg-red-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                        >
                          {user.isActive ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

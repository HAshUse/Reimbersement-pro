'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Shield, UserX } from 'lucide-react';

export default function UsersPage() {
  const queryClient = useQueryClient();

  const { data: users, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.getUsers(),
  });

  const { mutate: updateUser } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => api.updateUser(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
          <p className="text-gray-500 mt-1">Manage employee roles and access.</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">All Users</h2>
            <span className="text-sm text-gray-500">{users?.length || 0} users</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">User</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Department</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Role</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Claims</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Joined</th>
                  <th className="text-left text-xs font-medium text-gray-500 uppercase px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr><td colSpan={6} className="text-center py-12 text-gray-400">Loading...</td></tr>
                ) : users?.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        {user.image && <img src={user.image} alt="" className="w-8 h-8 rounded-full" />}
                        <div>
                          <p className="text-sm font-medium text-gray-900">{user.name}</p>
                          <p className="text-xs text-gray-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600">{user.department || '—'}</td>
                    <td className="px-5 py-4">
                      <span className={`status-pill ${user.role === 'ADMIN' ? 'bg-purple-100 text-purple-700' : 'status-submitted'}`}>
                        {user.role === 'ADMIN' ? '🛡️ Admin' : '👤 Employee'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600">{(user as any)._count?.claims || 0}</td>
                    <td className="px-5 py-4 text-sm text-gray-500">{formatDate(user.isActive ? new Date().toISOString() : new Date().toISOString())}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1">
                        {user.role === 'EMPLOYEE' ? (
                          <button
                            title="Promote to Admin"
                            onClick={() => updateUser({ id: user.id, data: { role: 'ADMIN' } })}
                            className="p-1.5 rounded-lg text-purple-600 hover:bg-purple-50 transition-colors"
                          >
                            <Shield className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            title="Demote to Employee"
                            onClick={() => updateUser({ id: user.id, data: { role: 'EMPLOYEE' } })}
                            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
                          >
                            <Shield className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          title={user.isActive ? 'Deactivate' : 'Activate'}
                          onClick={() => updateUser({ id: user.id, data: { isActive: !user.isActive } })}
                          className={`p-1.5 rounded-lg transition-colors ${user.isActive ? 'text-red-500 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'}`}
                        >
                          <UserX className="w-4 h-4" />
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

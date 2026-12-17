'use client';

import { signIn, useSession } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Bell, CheckCircle2, FileUp, Lock, ShieldCheck, User, Wallet } from 'lucide-react';

export default function LoginPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loadingRole, setLoadingRole] = useState<'EMPLOYEE' | 'ADMIN' | null>(null);
  const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

  useEffect(() => {
    if (status === 'authenticated') {
      const role = (session?.user as { role?: string } | undefined)?.role;
      router.push(role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
    }
  }, [status, session, router]);

  const handleDemoLogin = async (role: 'EMPLOYEE' | 'ADMIN') => {
    setLoadingRole(role);
    const res = await signIn('demo', { role, redirect: false });
    if (res?.ok) {
      router.push(role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
    } else {
      setLoadingRole(null);
    }
  };

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-8 w-full max-w-md animate-fade-in">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl gradient-brand mb-4 shadow-sm">
            <Wallet className="w-7 h-7 text-white" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">ReimbursePro</h1>
          <p className="text-sm text-slate-500 mt-1">Employee Expense Reimbursement Portal</p>
        </div>

        <div className="space-y-3 mb-8">
          {[
            { icon: FileUp, text: 'Upload receipts and auto-fill claim details' },
            { icon: CheckCircle2, text: 'Track approvals and payout status in real time' },
            { icon: Bell, text: 'Receive instant notifications when paid' },
            { icon: Lock, text: 'Google Workspace sign-in with role-based access' },
          ].map((f, i) => {
            const Icon = f.icon;
            return (
              <div key={i} className="flex items-center gap-3 text-sm text-slate-600">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <span>{f.text}</span>
              </div>
            );
          })}
        </div>

        <Button
          onClick={() => signIn('google', { callbackUrl: '/login' })}
          className="w-full h-12 text-sm font-semibold gradient-brand text-white hover:opacity-95 transition-opacity"
        >
          <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="white" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="white" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="white" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="white" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Sign in with Google
        </Button>

        {isDemo && (
          <div className="mt-6 pt-6 border-t border-slate-100">
            <p className="text-xs font-medium text-center text-slate-500 uppercase tracking-wider mb-3">
              Instant Demo Access
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={loadingRole !== null}
                onClick={() => handleDemoLogin('EMPLOYEE')}
                className="h-11 text-sm"
              >
                <User className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {loadingRole === 'EMPLOYEE' ? 'Signing in...' : 'Demo Employee'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={loadingRole !== null}
                onClick={() => handleDemoLogin('ADMIN')}
                className="h-11 text-sm border-blue-200 text-blue-700 hover:bg-blue-50"
              >
                <ShieldCheck className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {loadingRole === 'ADMIN' ? 'Signing in...' : 'Demo Admin'}
              </Button>
            </div>
          </div>
        )}

        <p className="text-xs text-center text-slate-400 mt-6">
          Access is restricted to authorized company accounts.
        </p>
      </div>
    </div>
  );
}

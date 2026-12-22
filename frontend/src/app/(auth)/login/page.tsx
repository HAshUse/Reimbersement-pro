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
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-7 w-7 border-2 border-stone-300 border-t-[#14213d]" />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4 sm:p-6 safe-pb">
      <div className="bg-white rounded-2xl border border-border shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-6 sm:p-9 w-full max-w-[420px] animate-fade-in">
        <div className="flex items-center gap-3 mb-7">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#14213d]">
            <Wallet className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-stone-900 tracking-tight leading-none">ReimbursePro</h1>
            <p className="text-xs text-stone-500 mt-1">Company Expense Desk</p>
          </div>
        </div>

        <h2 className="text-2xl font-semibold text-stone-900 tracking-tight leading-snug">
          Expenses, without the spreadsheet chase.
        </h2>
        <p className="text-sm text-stone-600 mt-2 mb-7 leading-relaxed">
          Snap a receipt, check the numbers, and get paid back in one place.
        </p>

        <div className="space-y-2.5 mb-7 pb-7 border-b border-border/80">
          {[
            { icon: FileUp, text: 'Upload receipts from phone or Google Drive' },
            { icon: CheckCircle2, text: 'Track reviews and payout status in real time' },
            { icon: Bell, text: 'Get notified the moment money is sent' },
            { icon: Lock, text: 'Protected by your company Google account' },
          ].map((f, i) => {
            const Icon = f.icon;
            return (
              <div key={i} className="flex items-center gap-3 text-sm text-stone-700">
                <Icon className="w-4 h-4 text-stone-500 flex-shrink-0" aria-hidden="true" />
                <span>{f.text}</span>
              </div>
            );
          })}
        </div>

        <Button
          onClick={() => signIn('google', { callbackUrl: '/login' })}
          className="w-full h-12 text-sm font-semibold gradient-brand text-white"
        >
          <svg className="w-4 h-4 mr-2.5" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="white" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="white" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="white" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="white" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continue with Google
        </Button>

        {isDemo && (
          <div className="mt-5 pt-5 border-t border-border/80">
            <p className="text-[11px] font-medium text-center text-stone-500 uppercase tracking-wider mb-3">
              Try Demo
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={loadingRole !== null}
                onClick={() => handleDemoLogin('EMPLOYEE')}
                className="h-11 text-sm"
              >
                <User className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {loadingRole === 'EMPLOYEE' ? 'Signing in...' : 'Employee'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={loadingRole !== null}
                onClick={() => handleDemoLogin('ADMIN')}
                className="h-11 text-sm"
              >
                <ShieldCheck className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {loadingRole === 'ADMIN' ? 'Signing in...' : 'Admin'}
              </Button>
            </div>
          </div>
        )}

        <p className="text-xs text-stone-400 mt-6">
          Restricted to authorized company Google accounts.
        </p>
      </div>
    </div>
  );
}

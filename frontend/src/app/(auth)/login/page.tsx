'use client';

import { signIn, useSession } from 'next-auth/react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { AlertCircle, Eye, EyeOff, Loader2, Wallet } from 'lucide-react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [wakingUp, setWakingUp] = useState(false);
  const [pendingAction, setPendingAction] = useState<'credentials' | 'google' | null>(null);

  const isBusy = pendingAction !== null;

  useEffect(() => {
    if (status === 'authenticated') {
      const role = (session?.user as { role?: string } | undefined)?.role;
      router.push(role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
    }
  }, [status, session, router]);

  useEffect(() => {
    const err = new URLSearchParams(window.location.search).get('error');
    if (err === 'AccessDenied') {
      setFormError('Access denied. Contact your administrator if you need access.');
    } else if (err === 'OAuthSignin' || err === 'OAuthCallback' || err === 'Configuration') {
      setFormError('Google sign-in could not be completed. Try email and password, or try again.');
    }
  }, []);

  useEffect(() => {
    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
    fetch(`${apiUrl}/health`, { method: 'GET' }).catch(() => {});
  }, []);

  const handleCredentialsSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    const nextErrors: { email?: string; password?: string } = {};
    if (!trimmedEmail) {
      nextErrors.email = 'Enter your work email.';
    } else if (!EMAIL_RE.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    }

    if (nextErrors.email || nextErrors.password) {
      setFieldErrors(nextErrors);
      (nextErrors.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setFieldErrors({});
    setWakingUp(false);
    setPendingAction('credentials');
    const wakeTimer = setTimeout(() => setWakingUp(true), 3000);
    try {
      const res = await signIn('credentials', {
        email: trimmedEmail,
        password,
        redirect: false,
      });

      if (!res || res.error) {
        const errorCode = (res as { code?: string } | undefined)?.code;
        const attemptsMatch = errorCode?.match(/^invalid_credentials_(\d+)$/);
        const attemptsLeft = attemptsMatch ? Number(attemptsMatch[1]) : null;
        setFormError(
          errorCode === 'rate_limited'
            ? 'Too many failed attempts. Please wait 15 minutes before trying again.'
            : errorCode === 'server_waking'
              ? 'The server is still waking up. Please wait a few seconds and try again.'
              : errorCode === 'server_error'
                ? 'Server error while signing in. Please check the backend logs.'
                : attemptsLeft === 0
                  ? 'Invalid email or password. No attempts left — please wait 15 minutes before trying again.'
                  : attemptsLeft !== null
                    ? `Invalid email or password. ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left before temporary lockout.`
                    : 'Invalid email or password, or your account is deactivated.'
        );
        setWakingUp(false);
        setPendingAction(null);
        return;
      }

      // Reload through /login so middleware redirects to the role's dashboard with a fresh session cookie
      window.location.assign('/login');
    } finally {
      clearTimeout(wakeTimer);
    }
  };

  const handleGoogleLogin = () => {
    setFormError(null);
    setPendingAction('google');
    signIn('google', { callbackUrl: '/login' });
  };

  if (status === 'loading') {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-7 w-7 border-2 border-stone-300 border-t-[#14213d]" aria-label="Loading" />
      </div>
    );
  }

  return (
    <main className="min-h-[100dvh] bg-background flex items-center justify-center p-4 sm:p-6 safe-pb">
      <div className="bg-white rounded-2xl border border-border shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-6 sm:p-8 w-full max-w-[420px] animate-fade-in">
        <div className="flex items-center gap-3 mb-6">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#14213d] flex-shrink-0">
            <Wallet className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-bold text-stone-900 tracking-tight leading-none">ReimbursePro</p>
            <p className="text-xs text-stone-500 mt-1">Company Expense Desk</p>
          </div>
        </div>

        <h1 className="text-2xl font-semibold text-stone-900 tracking-tight leading-snug">
          Sign in to your account
        </h1>
        <p className="text-sm text-stone-600 mt-1.5 mb-6 leading-relaxed">
          Use your work email and password, or continue with Google.
        </p>

        {wakingUp && pendingAction === 'credentials' && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900"
          >
            <Loader2 className="w-4 h-4 text-amber-700 animate-spin flex-shrink-0" aria-hidden="true" />
            <span>Please wait, the server is waking up...</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 mt-0.5 flex-shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleCredentialsSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-stone-800 mb-1.5">
              Work email
            </label>
            <input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                if (formError) setFormError(null);
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              placeholder="name@company.com"
              className={`w-full h-11 rounded-lg border bg-white px-3.5 text-base sm:text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                fieldErrors.email ? 'border-rose-400' : 'border-input hover:border-stone-400'
              }`}
            />
            {fieldErrors.email && (
              <p id="email-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-stone-800 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                ref={passwordRef}
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  if (formError) setFormError(null);
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                placeholder="Enter your password"
                className={`w-full h-11 rounded-lg border bg-white pl-3.5 pr-11 text-base sm:text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                  fieldErrors.password ? 'border-rose-400' : 'border-input hover:border-stone-400'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-0 top-0 h-11 w-11 inline-flex items-center justify-center rounded-r-lg text-stone-500 hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="password-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button
            type="submit"
            disabled={isBusy}
            className="w-full h-11 text-sm font-semibold gradient-brand text-white cursor-pointer"
          >
            {pendingAction === 'credentials' ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                {wakingUp ? 'Servers are waking up...' : 'Signing in...'}
              </>
            ) : (
              'Sign in'
            )}
          </Button>
        </form>

        <div className="relative my-5" role="separator">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-xs text-stone-500">or</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={isBusy}
          onClick={handleGoogleLogin}
          className="w-full h-11 text-sm font-medium text-stone-800 bg-white border-input hover:bg-stone-50 cursor-pointer"
        >
          {pendingAction === 'google' ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
              Redirecting...
            </>
          ) : (
            <>
              <svg className="w-4 h-4 mr-2.5 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </>
          )}
        </Button>

        <p className="text-xs text-stone-500 text-center mt-6">
          Accounts and roles are managed by your administrator.
        </p>
      </div>
    </main>
  );
}

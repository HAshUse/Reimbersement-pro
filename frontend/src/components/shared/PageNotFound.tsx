import Link from 'next/link';
import { ArrowLeft, FileQuestion, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function PageNotFound() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 w-full max-w-md text-center animate-fade-in">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-stone-100 text-[#14213d] mb-5">
          <FileQuestion className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Error 404</p>
        <h1 className="text-2xl font-bold text-slate-900 mt-1 tracking-tight">Page not found</h1>
        <p className="text-sm text-slate-500 mt-2">
          The page you are looking for does not exist or may have been moved.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 mt-6">
          <Link href="/dashboard" className="flex-1">
            <Button className="w-full gradient-brand text-white min-h-[44px]">
              <Home className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Dashboard
            </Button>
          </Link>
          <Link href="/login" className="flex-1">
            <Button variant="outline" className="w-full min-h-[44px]">
              <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Sign In
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from 'next-auth';
import { SessionProvider, useSession } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { Toaster } from '@/components/ui/toaster';
import { api } from '@/lib/api';

function SessionTokenSync({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();

  // Synchronously set token during render if available so initial queries have it
  const token = (session?.user as any)?.accessToken as string | undefined;
  if (token) {
    api.setToken(token);
  }

  useEffect(() => {
    if (status === 'unauthenticated') {
      api.setToken(null);
    } else if (token) {
      api.setToken(token);
    }
  }, [status, token]);

  return <>{children}</>;
}

export function Providers({ children, session }: { children: React.ReactNode; session?: Session | null }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: { staleTime: 1000 * 60, retry: 1 },
    },
  }));

  return (
    <SessionProvider session={session}>
      <SessionTokenSync>
        <QueryClientProvider client={queryClient}>
          {children}
          <Toaster />
        </QueryClientProvider>
      </SessionTokenSync>
    </SessionProvider>
  );
}

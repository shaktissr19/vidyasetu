'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import useAuthStore from '@/store/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import PwaRuntime from './PwaRuntime';
import SessionGuard from './SessionGuard';

interface ProvidersProps {
  children: ReactNode;
}

export default function Providers({ children }: ProvidersProps) {
  const identity = useAuthStore(state => state.user?.id || null);
  const queryClient = useMemo(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  }), [identity]);

  return (
    <QueryClientProvider key={identity || 'anonymous'} client={queryClient}>
      <SessionGuard />
      <PwaRuntime />
      {children}
      <Toaster
        position="bottom-center"
        toastOptions={{
          className: 'toast-success',
          duration: 3000,
          style: {
            fontFamily: "'Noto Sans', sans-serif",
            fontSize: '0.875rem',
            fontWeight: 600,
          },
        }}
      />
    </QueryClientProvider>
  );
}

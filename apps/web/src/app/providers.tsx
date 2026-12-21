import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { createQueryClient } from './query-client';
import { ThemeProvider } from './theme';

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster
          position="top-center"
          richColors
          closeButton
          // Below the phone's status bar (the installed app draws under it).
          mobileOffset={{ top: 'calc(var(--qg-safe-top) + 1rem)' }}
        />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

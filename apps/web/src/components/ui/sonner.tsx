'use client';

import { useTheme } from '@/app/theme-context';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { QGAnimatedMark, QGError, QGSuccess } from '@/components/qg-motion';

const Toaster = ({ ...props }: ToasterProps) => {
  // Our own theme context (shadcn's template assumes next-themes).
  const { resolved } = useTheme();

  return (
    <Sonner
      theme={resolved === 'dark' ? 'dark' : 'light'}
      className="toaster group"
      icons={{
        success: <QGSuccess />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <QGError />,
        loading: <QGAnimatedMark variant="loader" size={16} />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

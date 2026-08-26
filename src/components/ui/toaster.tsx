'use client';

import type * as React from 'react';
import { useTheme } from 'next-themes';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useIsMobile } from '@/hooks/use-media-query';

/**
 * Transient notifications.
 *
 * Bottom-right on desktop, top-centre on phones. The phone case is not a
 * preference: a bottom-anchored toast lands on top of the technician's navigation
 * bar and covers the control they were reaching for. Anchoring cannot be expressed
 * in CSS here because sonner takes it as a prop, which is the one thing
 * `useIsMobile` is used for in this app.
 *
 * Styling is driven by the app's own tokens so toasts do not look imported from
 * another product.
 */
export function Toaster(props: ToasterProps): React.JSX.Element {
  const { resolvedTheme } = useTheme();
  const isMobile = useIsMobile();

  return (
    <Sonner
      theme={(resolvedTheme as ToasterProps['theme']) ?? 'system'}
      className="toaster group"
      position={isMobile ? 'top-center' : 'bottom-right'}
      offset={16}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:rounded-md group-[.toaster]:border-border group-[.toaster]:bg-popover group-[.toaster]:text-popover-foreground group-[.toaster]:shadow-md',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton: 'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton: 'group-[.toast]:bg-secondary group-[.toast]:text-secondary-foreground',
          error: 'group-[.toaster]:border-destructive/30',
          success: 'group-[.toaster]:border-success/30',
          warning: 'group-[.toaster]:border-warning/30',
        },
      }}
      {...props}
    />
  );
}

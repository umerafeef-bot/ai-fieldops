import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Inter_Tight } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toaster';
import '@/styles/globals.css';

/**
 * Root layout.
 *
 * Fonts are downloaded at build time and served from this origin. That is a
 * requirement rather than an optimisation: a technician on a basement job with no
 * signal must not be waiting on fonts.googleapis.com, and a third-party font request
 * would also be the one thing in the app that phones home.
 *
 * Inter Tight for the interface — a little narrower than Inter, which buys a column
 * of table width back at no cost to legibility. IBM Plex Mono for identifiers,
 * timestamps and figures, because job numbers get read aloud over the phone and a
 * font that distinguishes 0 from O and 1 from l prevents a wasted visit.
 */
const sans = Inter_Tight({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: {
    default: 'AI FieldOps',
    template: '%s · AI FieldOps',
  },
  description:
    'Field service operations: intake, triage, a deterministic dispatch queue, and offline-capable work for technicians.',
  applicationName: 'AI FieldOps',
  robots: { index: false, follow: false },
  formatDetection: { telephone: false },
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Zoom is left enabled. Locking it is a common "app-like" habit and it makes the
  // interface unusable for anyone who needs to magnify a serial number.
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfcfd' },
    { media: '(prefers-color-scheme: dark)', color: '#111722' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    // suppressHydrationWarning is required and narrow: next-themes sets the theme
    // class on <html> before React hydrates, which is deliberately a mismatch.
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <body className="font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <ThemeProvider>
          <TooltipProvider delayDuration={300}>
            <SyncProvider>{children}</SyncProvider>
          </TooltipProvider>
          <Toaster />
        </ThemeProvider>
        {/* Register service worker for PWA offline support. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js').catch(() => {});
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
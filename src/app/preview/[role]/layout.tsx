import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { AppShell } from '@/components/layout/app-shell';
import { PreviewBanner } from '@/components/preview/preview-banner';
import { serverEnv } from '@/lib/env/server';
import { PREVIEW_VIEWERS, isPreviewRole } from '@/lib/preview/fixtures';
import { SIDEBAR_COOKIE, parseSidebarCookie } from '@/lib/ui/sidebar-state';

/**
 * The development-only shell for reviewing the interface.
 *
 * The production guard is the first thing in the render, not a config flag and not a
 * middleware rule that a later refactor could quietly drop: if this build is
 * production, the route does not exist. Placeholder screens that survive into a real
 * deployment are precisely what the specification forbids, and the cheapest way to
 * guarantee they cannot is to make the guard part of the component that renders them.
 *
 * `notFound()` rather than a redirect or a 403, matching how the rest of the app
 * answers for things the caller is not entitled to see.
 */
export const metadata: Metadata = {
  title: 'Interface preview',
};

/**
 * Rendered on demand. The layout reads a cookie, so there is nothing to prerender —
 * saying so explicitly is clearer than letting the cookie read imply it.
 */
export const dynamic = 'force-dynamic';

export default function PreviewLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { role: string };
}): React.JSX.Element {
  if (serverEnv.isProduction) notFound();
  if (!isPreviewRole(params.role)) notFound();

  const viewer = PREVIEW_VIEWERS[params.role];
  // Read on the server so the rail is already the right width on the first paint.
  const collapsed = parseSidebarCookie(cookies().get(SIDEBAR_COOKIE)?.value);

  return (
    <AppShell viewer={viewer} defaultCollapsed={collapsed}>
      <PreviewBanner active={params.role} />
      {children}
    </AppShell>
  );
}

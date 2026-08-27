import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { getViewer } from '@/lib/auth/context';
import { SIDEBAR_COOKIE, parseSidebarCookie } from '@/lib/ui/sidebar-state';

export default async function AppLayout({ children }: { children: React.ReactNode }): Promise<React.JSX.Element> {
  const viewer = await getViewer();
  if (!viewer) redirect('/sign-in');

  const collapsed = parseSidebarCookie(cookies().get(SIDEBAR_COOKIE)?.value);

  return <AppShell viewer={viewer} defaultCollapsed={collapsed}>{children}</AppShell>;
}

import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Notifications' };

export default async function NotificationsPage(): Promise<React.JSX.Element> {
  await requireViewerCan('notification:read');
  return <PlaceholderPage title="Notifications" description="Everything addressed to you." />;
}

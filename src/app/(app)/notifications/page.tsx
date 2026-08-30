import { requireViewerCan } from '@/lib/auth/context';
import { NotificationListClient } from './notification-list-client';

export const metadata = { title: 'Notifications' };

export default async function NotificationsPage(): Promise<React.JSX.Element> {
  await requireViewerCan('notification:read');
  return <NotificationListClient />;
}

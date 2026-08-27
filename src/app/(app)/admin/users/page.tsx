import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'People' };

export default async function AdminUsersPage(): Promise<React.JSX.Element> {
  await requireViewerCan('user:read');
  return <PlaceholderPage title="People" description="Accounts, roles and access." />;
}

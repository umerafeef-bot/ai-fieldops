import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Customers' };

export default async function CustomersPage(): Promise<React.JSX.Element> {
  await requireViewerCan('customer:read');
  return <PlaceholderPage title="Customers" description="Sites, contacts and history." />;
}

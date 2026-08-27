import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Requests' };

export default async function RequestsPage(): Promise<React.JSX.Element> {
  await requireViewerCan('request:read');
  return <PlaceholderPage title="Requests" description="All service requests raised by customers." />;
}

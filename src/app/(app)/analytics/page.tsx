import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Analytics' };

export default async function AnalyticsPage(): Promise<React.JSX.Element> {
  await requireViewerCan('analytics:read');
  return <PlaceholderPage title="Analytics" description="Volumes, SLA performance and utilisation." />;
}

import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Jobs' };

export default async function JobsPage(): Promise<React.JSX.Element> {
  await requireViewerCan('job:read');
  return <PlaceholderPage title="Jobs" description="Dispatched field work." />;
}

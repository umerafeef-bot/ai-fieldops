import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Audit log' };

export default async function AdminAuditPage(): Promise<React.JSX.Element> {
  await requireViewerCan('audit:read');
  return <PlaceholderPage title="Audit log" description="Who changed what, and when." />;
}

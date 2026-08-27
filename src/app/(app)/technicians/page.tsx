import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Technicians' };

export default async function TechniciansPage(): Promise<React.JSX.Element> {
  await requireViewerCan('technician:read');
  return <PlaceholderPage title="Technicians" description="Skills, availability and workload." />;
}

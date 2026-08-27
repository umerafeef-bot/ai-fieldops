import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'AI settings' };

export default async function AdminAiPage(): Promise<React.JSX.Element> {
  await requireViewerCan('ai:configure');
  return <PlaceholderPage title="AI settings" description="Analysis workflows and confidence thresholds." />;
}

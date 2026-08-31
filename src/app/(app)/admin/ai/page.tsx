import { PageHeader } from '@/components/layout/page-header';
import { requireViewerCan } from '@/lib/auth/context';
import { BusinessAnalystChat } from './business-analyst-chat';

export default async function AdminAiPage(): Promise<React.JSX.Element> {
  await requireViewerCan('analytics:read');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="AI Workflows"
        description="Configure and test your AI analysis workflows."
      />
      <BusinessAnalystChat />
    </div>
  );
}

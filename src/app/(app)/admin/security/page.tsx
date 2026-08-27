import PlaceholderPage from '@/components/layout/placeholder-page';
import { requireViewerCan } from '@/lib/auth/context';

export const metadata = { title: 'Security' };

export default async function AdminSecurityPage(): Promise<React.JSX.Element> {
  await requireViewerCan('security:manage');
  return <PlaceholderPage title="Security" description="Sessions, two-factor policy and sign-in rules." />;
}

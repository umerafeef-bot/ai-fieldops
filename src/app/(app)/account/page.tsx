import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getViewer } from '@/lib/auth/context';

export default async function AccountPage(): Promise<React.JSX.Element> {
  const viewer = await getViewer();
  if (!viewer) throw new Error('Unauthenticated');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Your account" description="Profile and preferences." />
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>{viewer.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{viewer.name} · {viewer.organizationName}</p>
        </CardContent>
      </Card>
    </div>
  );
}

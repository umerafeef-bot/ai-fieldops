import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata = {
  title: 'Coming soon',
};

export default function PlaceholderPage({ title, description }: { title: string; description: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} />
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">This screen will be available on a later day.</p>
        </CardContent>
      </Card>
    </div>
  );
}

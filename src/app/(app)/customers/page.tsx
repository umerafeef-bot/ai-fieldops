import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';

export default async function CustomersPage(): Promise<React.JSX.Element> {
  const viewer = await requireViewerCan('customer:read');
  const customers = await prisma.customer.findMany({
    where: { organizationId: viewer.organizationId, archivedAt: null },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      companyName: true,
      city: true,
      region: true,
      createdAt: true,
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Customers" description="Sites, contacts and history." />
      <Card>
        <CardHeader>
          <CardTitle>Customers</CardTitle>
        </CardHeader>
        <CardContent>
          {customers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No customers yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {customers.map((customer) => (
                <div key={customer.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-medium">{customer.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {customer.companyName} · {customer.email} · {customer.phone}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {customer.city}, {customer.region}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

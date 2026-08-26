'use client';

import * as React from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { SyncStatusIndicator } from '@/components/domain/sync-status';
import { isActivePath, navGroupsFor } from '@/lib/nav';
import { ROLE_META } from '@/lib/rbac';
import type { Viewer } from '@/lib/auth/viewer';
import { cn } from '@/lib/utils';

/**
 * Full navigation on a phone.
 *
 * The bottom bar holds four destinations; this holds everything, with the one-line
 * description of each so a role that rarely visits a section does not have to guess
 * what is behind the label. Closes on navigation — leaving the panel open over the
 * page the user just asked for is a common and irritating bug.
 */
export function MobileMenu({ viewer, pathname }: { viewer: Viewer; pathname: string }): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const groups = React.useMemo(() => navGroupsFor(viewer.role), [viewer.role]);

  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="tablet:hidden">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="p-0">
        <SheetHeader>
          <SheetTitle>AI FieldOps</SheetTitle>
          <SheetDescription>
            {viewer.organizationName} · {ROLE_META[viewer.role].label}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <nav aria-label="All sections" className="flex flex-col gap-5 p-4">
            {groups.map((group) => (
              <div key={group.id} className="flex flex-col gap-1">
                {group.label === null ? null : (
                  <p className="pb-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label}
                  </p>
                )}
                {group.items.map((item) => {
                  const active = isActivePath(item.href, pathname);
                  const { icon: Icon, label, href, description } = item;

                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex min-h-11 items-start gap-3 rounded-md px-2 py-2 transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'bg-accent' : 'hover:bg-accent/60',
                      )}
                    >
                      <Icon className={cn('mt-0.5 size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium leading-tight">{label}</span>
                        {description ? (
                          <span className="text-xs leading-snug text-muted-foreground">{description}</span>
                        ) : null}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </ScrollArea>

        <div className="border-t border-border p-4">
          <SyncStatusIndicator />
        </div>
      </SheetContent>
    </Sheet>
  );
}

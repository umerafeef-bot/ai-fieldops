'use client';

import * as React from 'react';
import Link from 'next/link';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { SyncStatusIndicator } from '@/components/domain/sync-status';
import { QueueMark } from '@/components/brand/mark';
import { isActivePath, navGroupsFor, type NavItem } from '@/lib/nav';
import { homeFor } from '@/lib/rbac';
import type { Viewer } from '@/lib/auth/viewer';
import { sidebarCookieValue } from '@/lib/ui/sidebar-state';
import { cn } from '@/lib/utils';

/**
 * Desktop sidebar.
 *
 * Collapses to a 56px icon rail rather than disappearing, because a dispatcher
 * moving between the queue and a job detail needs one-click navigation more than
 * they need the extra 200px — but on a 1366px laptop with a wide table open, they
 * need the 200px too. The rail is the compromise, and the choice is remembered.
 *
 * The collapsed state arrives from a cookie read on the server, so the first paint
 * is already correct. Reading it from localStorage in an effect would show the wrong
 * width for a frame on every navigation.
 */

function persistCollapsed(collapsed: boolean): void {
  document.cookie = sidebarCookieValue(collapsed);
}

export type SidebarProps = {
  viewer: Viewer;
  pathname: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
};

export function Sidebar({ viewer, pathname, collapsed, onCollapsedChange }: SidebarProps): React.JSX.Element {
  const groups = React.useMemo(() => navGroupsFor(viewer.role), [viewer.role]);

  function toggle(): void {
    const next = !collapsed;
    onCollapsedChange(next);
    persistCollapsed(next);
  }

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar tablet:flex',
        collapsed ? 'w-sidebar-rail' : 'w-sidebar',
        'transition-[width] duration-200 motion-reduce:transition-none',
      )}
    >
      <div className={cn('flex h-topbar shrink-0 items-center border-b border-sidebar-border', collapsed ? 'justify-center px-2' : 'px-3')}>
        <Link
          href={homeFor(viewer.role)}
          className="flex min-w-0 items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Wordmark collapsed={collapsed} />
        </Link>
      </div>

      <ScrollArea className="flex-1">
        <nav aria-label="Main" className={cn('flex flex-col gap-4 py-3', collapsed ? 'px-2' : 'px-3')}>
          {groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-1">
              {group.label !== null && !collapsed ? (
                <p className="px-2 pb-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.label}
                </p>
              ) : null}
              {group.label !== null && collapsed ? (
                <div className="mx-2 mb-1 h-px bg-sidebar-border" role="presentation" />
              ) : null}
              {group.items.map((item) => (
                <SidebarLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  active={isActivePath(item.href, pathname)}
                />
              ))}
            </div>
          ))}
        </nav>
      </ScrollArea>

      <div className={cn('shrink-0 border-t border-sidebar-border py-2', collapsed ? 'px-2' : 'px-3')}>
        <div className={cn('flex items-center', collapsed ? 'flex-col gap-2' : 'justify-between gap-2')}>
          <SyncStatusIndicator compact={collapsed} className={collapsed ? undefined : 'min-w-0 flex-1'} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggle}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!collapsed}
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </aside>
  );
}

function SidebarLink({
  item,
  collapsed,
  active,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
}): React.JSX.Element {
  const { icon: Icon, label, href } = item;

  const link = (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-8 items-center gap-2.5 rounded-md text-sm font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        collapsed ? 'justify-center px-0' : 'px-2',
        active
          ? 'bg-sidebar-accent text-foreground'
          : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
      )}
    >
      <Icon className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
      <span className={cn('truncate', collapsed && 'sr-only')}>{label}</span>
    </Link>
  );

  // The tooltip is the only way to read a label in the rail, so it is only attached
  // when the label is actually hidden.
  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Wordmark.
 *
 * The mark plus the name, with the name hidden when the rail is collapsed. The mark
 * itself lives in `@/components/brand/mark` because the entry page draws it too.
 */
function Wordmark({ collapsed }: { collapsed: boolean }): React.JSX.Element {
  return (
    <>
      <QueueMark />
      <span className={cn('flex min-w-0 flex-col leading-none', collapsed && 'sr-only')}>
        <span className="truncate text-sm font-semibold tracking-tight">AI FieldOps</span>
        <span className="truncate text-2xs text-muted-foreground">Field service operations</span>
      </span>
    </>
  );
}

export { Wordmark };

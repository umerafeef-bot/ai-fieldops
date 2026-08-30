'use client';

import * as React from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NotificationList } from './notification-list';
import { useNotifications } from '@/hooks/use-notifications';
import { cn } from '@/lib/utils';

/**
 * Notification bell with unread badge and dropdown.
 *
 * Placed in the topbar. Shows an unread count badge and opens a dropdown
 * listing recent notifications. Clicking a notification marks it as read.
 */
export type NotificationBellProps = {
  className?: string;
};

export function NotificationBell({ className }: NotificationBellProps): React.JSX.Element {
  const { unreadCount, notifications, loading, markRead, markAllRead, loadMore, hasMore } =
    useNotifications();
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn('relative h-9 w-9', className)}
          aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground"
              aria-hidden="true"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-0 max-h-[70vh] overflow-hidden flex flex-col"
      >
        <NotificationList
          notifications={notifications}
          loading={loading}
          hasMore={hasMore}
          unreadCount={unreadCount}
          onMarkRead={markRead}
          onMarkAllRead={markAllRead}
          onLoadMore={loadMore}
          onNotificationClick={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

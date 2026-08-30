'use client';

import * as React from 'react';
import { CheckCheck, Bell, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type { Notification } from '@/hooks/use-notifications';
import { formatDistanceToNow } from 'date-fns';

/**
 * Notification list for the dropdown and the full notifications page.
 *
 * Shows notifications in reverse-chronological order with unread indicators.
 * Clicking a notification marks it as read and optionally navigates.
 */
export type NotificationListProps = {
  readonly notifications: Notification[];
  readonly loading: boolean;
  readonly hasMore: boolean;
  readonly unreadCount: number;
  readonly onMarkRead: (id: string) => void;
  readonly onMarkAllRead: () => void;
  readonly onLoadMore: () => void;
  /** Called when a notification is clicked (e.g. to close the popover). */
  readonly onNotificationClick?: () => void;
  /** Whether this is the full page view (adds navigation on click). */
  readonly fullPage?: boolean;
};

export function NotificationList({
  notifications,
  loading,
  hasMore,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onLoadMore,
  onNotificationClick,
  fullPage = false,
}: NotificationListProps): React.JSX.Element {
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">Notifications</h3>
          {unreadCount > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {unreadCount} new
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onMarkAllRead()}
          >
            <CheckCheck className="mr-1 size-3" />
            Mark all read
          </Button>
        )}
      </div>

      <Separator />

      {/* Notification list */}
      <ScrollArea className={fullPage ? 'h-auto' : 'max-h-[50vh]'}>
        {notifications.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <Bell className="mb-2 size-8 opacity-40" />
            <p className="text-sm">No notifications yet</p>
          </div>
        ) : (
          <div className="divide-y">
            {notifications.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onMarkRead={onMarkRead}
                onClick={onNotificationClick}
                fullPage={fullPage}
              />
            ))}
          </div>
        )}

        {/* Load more */}
        {hasMore && (
          <div className="flex justify-center py-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => onLoadMore()}
              disabled={loading}
            >
              {loading ? <Loader2 className="mr-1 size-3 animate-spin" /> : null}
              Load more
            </Button>
          </div>
        )}

        {/* Loading indicator */}
        {loading && notifications.length === 0 && (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

// ============================ individual item ================================

function NotificationItem({
  notification,
  onMarkRead,
  onClick,
  fullPage: _fullPage,
}: {
  notification: Notification;
  onMarkRead: (id: string) => void;
  onClick?: () => void;
  fullPage: boolean;
}): React.JSX.Element {
  const isUnread = !notification.readAt;

  const handleClick = () => {
    if (isUnread) {
      onMarkRead(notification.id);
    }
    onClick?.();
  };

  const relativeTime = formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true });

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50',
        isUnread && 'bg-primary/5',
      )}
    >
      {/* Unread indicator */}
      <div className="flex-shrink-0 pt-1.5">
        <span
          className={cn(
            'block size-2 rounded-full',
            isUnread ? 'bg-primary' : 'bg-transparent',
          )}
          aria-label={isUnread ? 'Unread' : 'Read'}
        />
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm', isUnread ? 'font-medium' : 'text-muted-foreground')}>
          {notification.title}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{notification.body}</p>
        <p className="mt-1 text-xs text-muted-foreground/70">{relativeTime}</p>
      </div>
    </button>
  );
}

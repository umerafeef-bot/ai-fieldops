'use client';

import { NotificationList } from '@/components/domain/notification-list';
import { useNotifications } from '@/hooks/use-notifications';

/**
 * Full-page notification list.
 *
 * Uses the same NotificationList component as the dropdown, but in full-page
 * mode with more space.
 */
export function NotificationListClient(): React.JSX.Element {
  const {
    notifications,
    loading,
    hasMore,
    unreadCount,
    markRead,
    markAllRead,
    loadMore,
  } = useNotifications();

  return (
    <div className="mx-auto max-w-2xl">
      <NotificationList
        notifications={notifications}
        loading={loading}
        hasMore={hasMore}
        unreadCount={unreadCount}
        onMarkRead={markRead}
        onMarkAllRead={markAllRead}
        onLoadMore={loadMore}
        fullPage
      />
    </div>
  );
}

'use client';

import * as React from 'react';
// ============================ types =========================================

export type Notification = {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly data: Record<string, unknown> | null;
  readonly channel: string;
  readonly readAt: string | null;
  readonly createdAt: string;
};

export type UseNotificationsResult = {
  readonly notifications: Notification[];
  readonly unreadCount: number;
  readonly loading: boolean;
  readonly error: string | null;
  readonly hasMore: boolean;
  /** Fetch the next page of notifications. */
  readonly loadMore: () => Promise<void>;
  /** Mark a notification as read. */
  readonly markRead: (id: string) => Promise<void>;
  /** Mark all notifications as read. */
  readonly markAllRead: () => Promise<void>;
  /** Refresh the list. */
  readonly refresh: () => Promise<void>;
};

// ============================ hook ==========================================

const POLL_INTERVAL_MS = 30_000; // 30 seconds

export function useNotifications(): UseNotificationsResult {
  const [notifications, setNotifications] = React.useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const cursorRef = React.useRef<string | null>(null);

  const fetchNotifications = React.useCallback(async (reset = false) => {
    try {
      setLoading(true);
      setError(null);

      const cursor = reset ? undefined : cursorRef.current ?? undefined;
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);

      const response = await fetch(`/api/notifications?${params.toString()}`);

      if (!response.ok) {
        throw new Error('Failed to fetch notifications');
      }

      const data = await response.json() as {
        ok: boolean;
        data: {
          notifications: Notification[];
          unreadCount: number;
          hasMore: boolean;
        };
      };

      if (!data.ok) throw new Error('Failed to fetch notifications');

      if (reset) {
        setNotifications(data.data.notifications);
      } else {
        setNotifications((prev) => [...prev, ...data.data.notifications]);
      }

      setUnreadCount(data.data.unreadCount);
      setHasMore(data.data.hasMore);

      if (data.data.notifications.length > 0) {
        cursorRef.current = data.data.notifications[data.data.notifications.length - 1]!.createdAt;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = React.useCallback(async () => {
    if (!hasMore || loading) return;
    await fetchNotifications(false);
  }, [hasMore, loading, fetchNotifications]);

  const markRead = React.useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/notifications/${id}/read`, {
        method: 'PATCH',
      });

      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      // Silently fail — the notification is still there for retry.
    }
  }, []);

  const markAllRead = React.useCallback(async () => {
    // Mark all unread notifications as read.
    const unread = notifications.filter((n) => !n.readAt);
    await Promise.all(unread.map((n) => markRead(n.id)));
  }, [notifications, markRead]);

  const refresh = React.useCallback(async () => {
    cursorRef.current = null;
    await fetchNotifications(true);
  }, [fetchNotifications]);

  // Initial fetch.
  React.useEffect(() => {
    void fetchNotifications(true);
  }, [fetchNotifications]);

  // Poll for new notifications.
  React.useEffect(() => {
    const interval = setInterval(() => {
      void fetchNotifications(true);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [fetchNotifications]);

  return {
    notifications,
    unreadCount,
    loading,
    error,
    hasMore,
    loadMore,
    markRead,
    markAllRead,
    refresh,
  };
}

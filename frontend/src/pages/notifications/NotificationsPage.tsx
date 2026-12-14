import { useMemo, useState } from 'react';
import { Bell, CheckCheck, Search, Trash2 } from 'lucide-react';
import { useNotificationCenter, type NotificationVariant } from '@/context/NotificationCenterContext';
import { formatDateTime } from '@/utils/formatters';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui';

type FilterMode = 'all' | 'unread' | NotificationVariant;

export function NotificationsPage() {
  const { history, unreadCount, markRead, markAllRead, clearHistory } = useNotificationCenter();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === 'unread' && item.read) return false;
      if (filter !== 'all' && filter !== 'unread' && item.variant !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (item.module ?? '').toLowerCase().includes(q)
      );
    });
  }, [history, filter, search]);

  const variantBadge = (variant: NotificationVariant) => {
    switch (variant) {
      case 'success':
        return <Badge variant="success">Success</Badge>;
      case 'warning':
        return <Badge variant="warning">Warning</Badge>;
      case 'error':
        return <Badge variant="danger">Error</Badge>;
      default:
        return <Badge variant="info">Info</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Activity History"
        description="Complete history of portal notifications (popup banners automatically clear after 3 seconds while remaining logged here)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <Button size="sm" variant="outline" onClick={markAllRead}>
                <CheckCheck className="h-4 w-4" /> Mark All Read ({unreadCount})
              </Button>
            )}
            {history.length > 0 && (
              <Button size="sm" variant="ghost" onClick={clearHistory}>
                <Trash2 className="h-4 w-4" /> Clear History
              </Button>
            )}
          </div>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All (${history.length})`],
                ['unread', `Unread (${unreadCount})`],
                ['success', 'Success'],
                ['info', 'Info'],
                ['warning', 'Warnings'],
                ['error', 'Errors'],
              ] as Array<[FilterMode, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition ${
                  filter === key
                    ? 'border-uai-navy bg-uai-navy text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notifications..."
              className="rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs focus:border-uai-royal focus:outline-none"
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Notification History"
          subtitle="Click any notification entry to mark it as read"
          action={<Badge variant="neutral">{filtered.length} entries</Badge>}
        />
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="No notifications in history"
              description="System alerts, schedule updates, drive dispatches, and workflow confirmations will be archived here."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => markRead(item.id)}
                className={`flex w-full items-start justify-between gap-4 px-5 py-3.5 text-left transition hover:bg-slate-50 cursor-pointer ${
                  !item.read ? 'bg-uai-royal-tint/25' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      !item.read ? 'bg-uai-royal' : 'bg-slate-300'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-uai-navy">{item.title}</span>
                      {variantBadge(item.variant)}
                      {item.module && <Badge variant="neutral">{item.module}</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-slate-700">{item.message}</p>
                  </div>
                </div>
                <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-400">
                  {formatDateTime(item.createdAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export type NotificationVariant = 'success' | 'info' | 'warning' | 'error';

export interface PortalNotificationItem {
  id: string;
  title: string;
  message: string;
  module?: string;
  variant: NotificationVariant;
  createdAt: string;
  read: boolean;
}

interface ActiveToast extends PortalNotificationItem {}

interface NotifyInput {
  title?: string;
  message: string;
  module?: string;
  variant?: NotificationVariant;
}

interface NotificationCenterValue {
  history: PortalNotificationItem[];
  unreadCount: number;
  notify: (input: NotifyInput | string) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clearHistory: () => void;
}

const STORAGE_KEY_PREFIX = 'connectx_notification_history_v1_';
const AUTO_DISMISS_MS = 3000;
const MAX_HISTORY_ITEMS = 150;

const NotificationCenterContext = createContext<NotificationCenterValue | null>(null);

function loadStoredHistory(userId?: string): PortalNotificationItem[] {
  if (!userId) return [];
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function NotificationCenterProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const [history, setHistory] = useState<PortalNotificationItem[]>(() => loadStoredHistory(userId));
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    setToasts([]);
    setHistory(loadStoredHistory(userId));
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    try {
      window.sessionStorage.setItem(
        `${STORAGE_KEY_PREFIX}${userId}`,
        JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS))
      );
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [history, userId]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (input: NotifyInput | string) => {
      const normalized: NotifyInput =
        typeof input === 'string'
          ? { title: 'Notification', message: input, variant: 'info' }
          : input;
      const variant: NotificationVariant = normalized.variant ?? 'success';
      const item: PortalNotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title:
          normalized.title ||
          (variant === 'error'
            ? 'Action Failed'
            : variant === 'warning'
              ? 'Notice'
              : 'Notification'),
        message: normalized.message,
        module: normalized.module,
        variant,
        createdAt: new Date().toISOString(),
        read: false,
      };

      setHistory((prev) => [item, ...prev].slice(0, MAX_HISTORY_ITEMS));
      setToasts((prev) => [item, ...prev].slice(0, 4));

      const timer = window.setTimeout(() => {
        timersRef.current.delete(item.id);
        setToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, AUTO_DISMISS_MS);
      timersRef.current.set(item.id, timer);
    },
    []
  );

  const markRead = useCallback((id: string) => {
    setHistory((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
  }, []);

  const markAllRead = useCallback(() => {
    setHistory((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const unreadCount = useMemo(() => history.filter((h) => !h.read).length, [history]);

  const value = useMemo<NotificationCenterValue>(
    () => ({ history, unreadCount, notify, markRead, markAllRead, clearHistory }),
    [history, unreadCount, notify, markRead, markAllRead, clearHistory]
  );

  return (
    <NotificationCenterContext.Provider value={value}>
      {children}

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed top-16 right-4 z-[80] flex w-full max-w-sm flex-col gap-2"
        >
          {toasts.map((toast) => {
            const palette =
              toast.variant === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : toast.variant === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : toast.variant === 'info'
                    ? 'border-blue-200 bg-blue-50 text-slate-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-950';

            const Icon =
              toast.variant === 'error' || toast.variant === 'warning'
                ? AlertCircle
                : toast.variant === 'info'
                  ? Info
                  : CheckCircle2;

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs shadow-lg transition-all ${palette}`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  {toast.title && <p className="font-bold">{toast.title}</p>}
                  <p className="mt-0.5 leading-snug">{toast.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="rounded p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </NotificationCenterContext.Provider>
  );
}

export function useNotificationCenter(): NotificationCenterValue {
  const ctx = useContext(NotificationCenterContext);
  if (!ctx) {
    throw new Error('useNotificationCenter must be used inside NotificationCenterProvider');
  }
  return ctx;
}

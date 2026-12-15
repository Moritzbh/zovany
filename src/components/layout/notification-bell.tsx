"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  TrendingUp,
  TrendingDown,
  Brain,
  Palette,
  FileText,
  AlertTriangle,
  Clock,
  Activity,
  KeyRound,
  BellOff,
  BellRing,
  Trash2,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ALTE_OBERFLAECHE } from "@/config/features";
import { modernisiereLink } from "@/lib/brand-link";

interface Notification {
  id: string;
  type: string;
  category: string;
  title: string;
  message: string;
  metadata: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

// Type-based colors
const typeColors: Record<string, string> = {
  PERFORMANCE_ALERT_success: "text-emerald-500 bg-emerald-50",
  PERFORMANCE_ALERT_warning: "text-red-500 bg-red-50",
  BRAIN_ACTION: "text-indigo-500 bg-indigo-50",
  CREATIVE_UPDATE: "text-violet-500 bg-violet-50",
  WEEKLY_REPORT: "text-blue-500 bg-blue-50",
  FATIGUE_ALERT: "text-amber-500 bg-amber-50",
  APPROVAL_NEEDED: "text-orange-500 bg-orange-50",
  TOKEN_HEALTH: "text-rose-500 bg-rose-50",
  DEPLOYMENT_COMPLETE: "text-emerald-500 bg-emerald-50",
  CREATIVE_DATE_CHANGED: "text-sky-500 bg-sky-50",
  CAMPAIGN_UPDATE: "text-slate-500 bg-slate-50",
  SYSTEM: "text-slate-500 bg-slate-100",
};

function getTypeColor(type: string, category: string): string {
  // For performance alerts, color depends on category
  if (type === "PERFORMANCE_ALERT") {
    return typeColors[`PERFORMANCE_ALERT_${category}`] || typeColors.SYSTEM;
  }
  return typeColors[type] || typeColors.SYSTEM;
}

function getTypeIcon(type: string, category: string) {
  switch (type) {
    case "PERFORMANCE_ALERT":
      return category === "success" ? TrendingUp : TrendingDown;
    case "BRAIN_ACTION":
      return Brain;
    case "CREATIVE_UPDATE":
      return Palette;
    case "WEEKLY_REPORT":
      return FileText;
    case "FATIGUE_ALERT":
      return AlertTriangle;
    case "APPROVAL_NEEDED":
      return Clock;
    case "TOKEN_HEALTH":
      return KeyRound;
    case "DEPLOYMENT_COMPLETE":
      return Activity;
    case "CREATIVE_DATE_CHANGED":
      return Clock;
    case "CAMPAIGN_UPDATE":
      return Activity;
    default:
      return Info;
  }
}

function parseClientName(metadata: string | null): string | null {
  if (!metadata) return null;
  try {
    const m = JSON.parse(metadata) as { clientName?: unknown };
    return typeof m.clientName === "string" && m.clientName.length > 0 ? m.clientName : null;
  } catch {
    return null;
  }
}

function stripClientPrefix(message: string, clientName: string | null): string {
  if (!clientName) return message;
  // Patterns used by notification-service: "${clientName}: ..." or "${clientName} — ...: ..."
  const prefixes = [
    `${clientName}: `,
    `${clientName} — `,
  ];
  for (const p of prefixes) {
    if (message.startsWith(p)) return message.slice(p.length);
  }
  return message;
}

function relativeTime(dateStr: string): string {
  const now = Date.now();
  const date = new Date(dateStr).getTime();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMin < 1) return "Gerade eben";
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  if (diffHours < 24) return `vor ${diffHours} Std.`;
  if (diffDays === 1) return "Gestern";
  if (diffDays < 7) return `vor ${diffDays} Tagen`;
  return new Date(dateStr).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
  });
}

const LAST_SEEN_KEY = "zovany-notifications-last-seen";
const PUSH_ENABLED_KEY = "zovany-notifications-push-enabled";

const FILTER_TYPES: Record<"all" | "brain" | "creatives" | "system", string[] | null> = {
  all: null,
  brain: ["BRAIN_ACTION", "APPROVAL_NEEDED", "PERFORMANCE_ALERT", "FATIGUE_ALERT"],
  creatives: ["CREATIVE_UPDATE", "CREATIVE_DATE_CHANGED", "WEEKLY_REPORT"],
  system: ["TOKEN_HEALTH", "CAMPAIGN_UPDATE", "DEPLOYMENT_COMPLETE", "SYSTEM"],
};

function getLastSeen(): number {
  if (typeof window === "undefined") return Date.now();
  const v = window.localStorage.getItem(LAST_SEEN_KEY);
  return v ? parseInt(v, 10) : Date.now();
}

function setLastSeen(ts: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LAST_SEEN_KEY, String(ts));
}

/**
 * Öffnet den Link einer Benachrichtigung. Alte Kunden-Links werden auf die Brand-Oberfläche
 * übersetzt; Links über /api/aktive-brand brauchen eine echte Navigation, damit das Cookie greift.
 */
function oeffneLink(link: string, push: (href: string) => void) {
  const ziel = ALTE_OBERFLAECHE ? link : modernisiereLink(link);
  if (ziel.startsWith("/api/")) window.location.assign(ziel);
  else push(ziel);
}

export function NotificationBell() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [filter, setFilter] = useState<"all" | "brain" | "creatives" | "system">("all");
  const [mounted, setMounted] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Mark client-mounted to avoid SSR/client hydration mismatches
  // for state that depends on browser APIs (localStorage, Notification) or time.
  useEffect(() => {
    setMounted(true);
  }, []);

  // Fire a native browser notification for critical unseen items
  const maybeFireBrowserPush = useCallback((items: Notification[]) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (window.localStorage.getItem(PUSH_ENABLED_KEY) !== "1") return;

    const lastSeen = getLastSeen();
    const critical = items.filter(
      (n) =>
        !n.isRead &&
        (n.category === "error" || n.category === "warning") &&
        new Date(n.createdAt).getTime() > lastSeen
    );

    // Only fire the newest one to avoid spam
    const latest = critical[0];
    if (!latest) return;

    try {
      const notif = new Notification(latest.title, {
        body: latest.message,
        icon: "/zovany.png",
        tag: latest.id, // dedupe by id
        silent: false,
      });
      notif.onclick = () => {
        window.focus();
        if (latest.link) oeffneLink(latest.link, router.push);
        notif.close();
      };
      setLastSeen(new Date(latest.createdAt).getTime());
    } catch {
      // Ignore push failures
    }
  }, [router]);

  const fetchNotifications = useCallback(async (activeFilter: "all" | "brain" | "creatives" | "system" = "all") => {
    try {
      const types = FILTER_TYPES[activeFilter];
      const url = types
        ? `/api/notifications?limit=20&types=${encodeURIComponent(types.join(","))}`
        : "/api/notifications?limit=20";
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      const items: Notification[] = data.notifications || [];
      setNotifications(items);
      setUnreadCount(data.unreadCount || 0);
      maybeFireBrowserPush(items);
    } catch {
      // Silently fail
    }
  }, [maybeFireBrowserPush]);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=5&unreadOnly=true");
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(data.unreadCount || 0);
      // Also try browser push for critical items
      if (data.notifications) {
        maybeFireBrowserPush(data.notifications);
      }
    } catch {
      // Silently fail
    }
  }, [maybeFireBrowserPush]);

  // Load push preference on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const enabled = window.localStorage.getItem(PUSH_ENABLED_KEY) === "1" && Notification.permission === "granted";
    setPushEnabled(enabled);
  }, []);

  const togglePush = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (pushEnabled) {
      window.localStorage.setItem(PUSH_ENABLED_KEY, "0");
      setPushEnabled(false);
      return;
    }
    const perm = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (perm === "granted") {
      window.localStorage.setItem(PUSH_ENABLED_KEY, "1");
      setLastSeen(Date.now());
      setPushEnabled(true);
    }
  }, [pushEnabled]);

  // Filter notifications by tab
  const filteredNotifications = notifications.filter((n) => {
    if (filter === "all") return true;
    if (filter === "brain") return n.type === "BRAIN_ACTION" || n.type === "APPROVAL_NEEDED" || n.type === "PERFORMANCE_ALERT" || n.type === "FATIGUE_ALERT";
    if (filter === "creatives") return n.type === "CREATIVE_UPDATE" || n.type === "CREATIVE_DATE_CHANGED" || n.type === "WEEKLY_REPORT";
    if (filter === "system") return n.type === "TOKEN_HEALTH" || n.type === "CAMPAIGN_UPDATE" || n.type === "DEPLOYMENT_COMPLETE" || n.type === "SYSTEM";
    return true;
  });

  // Initial fetch
  useEffect(() => {
    fetchUnreadCount();
  }, [fetchUnreadCount]);

  // Poll every 30 seconds for unread count, but only when dropdown is closed
  // (when open, fetchNotifications already updates unreadCount)
  useEffect(() => {
    if (isOpen) return;
    const interval = setInterval(fetchUnreadCount, 30000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount, isOpen]);

  // Fetch full list when dropdown opens OR when filter changes while open
  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      fetchNotifications(filter).finally(() => setLoading(false));
    }
  }, [isOpen, filter, fetchNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleDeleteRead = async () => {
    try {
      await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleteRead: true }),
      });
      setNotifications((prev) => prev.filter((n) => !n.isRead));
    } catch {
      // Silently fail
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Silently fail
    }
  };

  const handleNotificationClick = async (notification: Notification) => {
    // Mark as read
    if (!notification.isRead) {
      try {
        await fetch("/api/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notificationId: notification.id }),
        });
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notification.id ? { ...n, isRead: true } : n
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // Continue with navigation
      }
    }

    // Navigate if link exists
    if (notification.link) {
      setIsOpen(false);
      oeffneLink(notification.link, router.push);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-600 hover:bg-slate-50 cursor-pointer"
        title="Benachrichtigungen"
      >
        <Bell className="h-[18px] w-[18px]" />
        {mounted && unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className={cn(
            "absolute right-0 top-full mt-2 w-96 rounded-xl border border-slate-100 bg-white shadow-2xl z-50",
            "animate-in fade-in slide-in-from-top-2 duration-200"
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Benachrichtigungen
            </h3>
            <div className="flex items-center gap-3">
              <button
                onClick={togglePush}
                className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                title={pushEnabled ? "Browser-Push deaktivieren" : "Browser-Push aktivieren"}
              >
                {pushEnabled ? (
                  <BellRing className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <BellOff className="h-3.5 w-3.5" />
                )}
              </button>
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors cursor-pointer"
                >
                  Alle als gelesen
                </button>
              )}
              {notifications.some((n) => n.isRead) && (
                <button
                  onClick={handleDeleteRead}
                  className="flex items-center text-xs text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  title="Gelesene löschen"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filter tabs */}
          <div className="flex items-center gap-1 px-2 py-2 border-b border-slate-100">
            {([
              { key: "all", label: "Alle" },
              { key: "brain", label: "Brain" },
              { key: "creatives", label: "Creatives" },
              { key: "system", label: "System" },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                  filter === tab.key
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Notification list */}
          <div className="max-h-[420px] overflow-y-auto">
            {loading && notifications.length === 0 && (
              <div className="flex items-center justify-center py-8">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
              </div>
            )}

            {!loading && filteredNotifications.length === 0 && (
              <div className="flex flex-col items-center justify-center py-10 px-4">
                <Bell className="h-8 w-8 text-slate-200 mb-2" />
                <p className="text-sm text-slate-400">
                  Keine Benachrichtigungen in dieser Kategorie
                </p>
              </div>
            )}

            {filteredNotifications.map((notification) => {
              const Icon = getTypeIcon(notification.type, notification.category);
              const colorClass = getTypeColor(
                notification.type,
                notification.category
              );

              return (
                <button
                  key={notification.id}
                  onClick={() => handleNotificationClick(notification)}
                  className={cn(
                    "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer",
                    "hover:bg-slate-50",
                    !notification.isRead && "bg-slate-50"
                  )}
                >
                  {/* Icon */}
                  <div
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg mt-0.5",
                      colorClass
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className={cn(
                          "text-[13px] truncate",
                          !notification.isRead
                            ? "font-semibold text-slate-900"
                            : "font-medium text-slate-700"
                        )}
                      >
                        {notification.title}
                      </p>
                      {!notification.isRead && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                      )}
                    </div>
                    {(() => {
                      const clientName = parseClientName(notification.metadata);
                      const cleanMessage = stripClientPrefix(notification.message, clientName);
                      return (
                        <>
                          {clientName && (
                            <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 mt-1">
                              {clientName}
                            </span>
                          )}
                          <p className="text-[12px] text-slate-500 line-clamp-2 mt-0.5">
                            {cleanMessage}
                          </p>
                        </>
                      );
                    })()}
                    <p className="text-[11px] text-slate-400 mt-1">
                      {relativeTime(notification.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

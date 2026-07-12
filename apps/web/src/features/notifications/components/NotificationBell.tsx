import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bell, CheckCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { notificationsApi } from "@/lib/api/notifications.api";
import { notificationKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
};

export function NotificationBell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken } = useAuthStore();
  const [isOpen, setIsOpen] = useState(false);

  // Queries
  const { data: unreadData } = useQuery({
    queryKey: notificationKeys.count(),
    queryFn: () => notificationsApi.unreadCount(),
  });
  const unreadCount = unreadData?.data?.data?.count ?? 0;

  const { data: listData } = useQuery({
    queryKey: notificationKeys.list(),
    queryFn: () => notificationsApi.list({ limit: "10" }),
    enabled: isOpen,
  });
  const notifications: NotificationItem[] = listData?.data?.data?.items ?? [];

  // Mutations
  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.count() });
      queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
    },
  });

  const markAllRead = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.count() });
      queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
    },
  });

  // SSE Stream
  useEffect(() => {
    if (!accessToken) return;

    let eventSource: EventSource | null = null;
    let isMounted = true;

    notificationsApi
      .getStreamUrl()
      .then((streamUrl) => {
        if (!isMounted) return;
        eventSource = new EventSource(streamUrl);

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === "NEW_NOTIFICATION" || data.type === "CONNECTED") {
              queryClient.invalidateQueries({
                queryKey: notificationKeys.count(),
              });
              queryClient.invalidateQueries({
                queryKey: notificationKeys.list(),
              });
            }
          } catch {
            // Ignore parse errors
          }
        };
      })
      .catch(console.error);

    return () => {
      isMounted = false;
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [accessToken, queryClient]);

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isRead) {
      markRead.mutate(item.id);
    }
    setIsOpen(false);
    if (item.link) {
      navigate(item.link);
    } else {
      navigate("/notifications");
    }
  };

  return (
    <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          className={`relative p-2 transition-colors rounded-md ${
            isOpen
              ? "bg-[#A68B5B]/10 text-white"
              : "text-[#4A5568] hover:text-white"
          }`}
        >
          <Bell className="h-5 w-5" strokeWidth={1.5} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#A68B5B] text-[10px] text-[#0A0A0A] flex items-center justify-center font-bold">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="w-[380px] bg-[#111111] border border-[#2A2A2A] rounded-md shadow-2xl overflow-hidden z-50 animate-in fade-in-80 slide-in-from-top-2"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#2A2A2A] bg-[#0A0A0A]">
            <span className="font-medium text-white tracking-wide">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllRead.mutate()}
                className="text-xs text-[#A68B5B] hover:text-[#CBB588] transition-colors flex items-center gap-1"
                disabled={markAllRead.isPending}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            )}
          </div>

          {/* List */}
          <div className="max-h-[400px] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-[#4A5568] flex flex-col items-center">
                <Bell className="h-8 w-8 mb-3 opacity-50" strokeWidth={1} />
                <p className="text-sm">You have no notifications</p>
              </div>
            ) : (
              <div className="flex flex-col">
                {notifications.map((item) => (
                  <DropdownMenu.Item
                    key={item.id}
                    onSelect={(e) => {
                      e.preventDefault();
                      handleNotificationClick(item);
                    }}
                    className={`flex flex-col p-4 border-b border-[#2A2A2A]/50 last:border-0 cursor-pointer transition-colors outline-none ${
                      item.isRead
                        ? "hover:bg-[#1A1A1A]"
                        : "bg-[#A68B5B]/5 hover:bg-[#A68B5B]/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-1">
                      <span
                        className={`text-sm font-medium leading-tight ${
                          item.isRead ? "text-white" : "text-[#CBB588]"
                        }`}
                      >
                        {item.title}
                      </span>
                      {!item.isRead && (
                        <span className="h-2 w-2 rounded-full bg-[#A68B5B] flex-shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-xs text-[#718096] line-clamp-2 leading-relaxed mb-2">
                      {item.message}
                    </p>
                    <span className="text-[10px] text-[#4A5568] uppercase tracking-wider font-medium">
                      {formatDistanceToNow(new Date(item.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                  </DropdownMenu.Item>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-2 border-t border-[#2A2A2A] bg-[#0A0A0A]">
            <button
              onClick={() => {
                setIsOpen(false);
                navigate("/notifications");
              }}
              className="w-full text-center py-2 text-xs text-[#718096] hover:text-white transition-colors tracking-wide uppercase"
            >
              View All Notifications
            </button>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

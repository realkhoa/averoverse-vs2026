import { Bell, X, AtSign, MessageSquare, Trash2 } from 'lucide-react';
import { useStealthFormatter } from '../utils/stealthText';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/NotificationCenter.tsx
 * @brief Visual Studio 2026 bottom-right toast stack and Notification Drawer.
 */

export interface IdeNotification {
  /** Unique notification ID. */
  id: string;
  /** Notification category. */
  kind: 'message' | 'mention';
  /** Room or source label (e.g. '#general'). */
  source: string;
  /** Sender display name. */
  sender: string;
  /** Short notification body text. */
  message: string;
  /** ISO-8601 timestamp. */
  timestamp: string;
  /** Whether the user has viewed this notification. */
  read: boolean;
}

export interface NotificationCenterProps {
  /** Active ephemeral toasts displayed above the status bar. */
  toasts: IdeNotification[];
  /** Full notification history for the drawer. */
  history: IdeNotification[];
  /** Whether the Notification Drawer is currently open. */
  drawerOpen: boolean;
  /** Callback to dismiss a single toast. */
  onDismissToast: (id: string) => void;
  /** Callback to close the Notification Drawer. */
  onCloseDrawer: () => void;
  /** Callback to clear all notification history. */
  onClearAll: () => void;
  /** Callback when user clicks a notification to jump to Chat. */
  onOpenChat: () => void;
}

/**
 * @brief Renders Visual Studio 2026 bottom-right notification toasts and the Notifications Drawer.
 * @param props Component properties.
 * @return Notification overlay JSX element.
 */
export function NotificationCenter({
  toasts,
  history,
  drawerOpen,
  onDismissToast,
  onCloseDrawer,
  onClearAll,
  onOpenChat,
}: NotificationCenterProps) {
  const fmtUi = useStealthFormatter();
  return (
    <>
      {/* Bottom-Right Ephemeral Toasts */}
      {toasts.length > 0 && !drawerOpen && (
        <div className="fixed bottom-8 right-3 z-40 flex w-80 flex-col gap-2">
          {toasts.map((item) => (
            <div
              key={item.id}
              onClick={() => {
                onOpenChat();
                onDismissToast(item.id);
              }}
              className={`vs-animate-slide-up cursor-pointer rounded-sm border bg-base-200 p-2.5 text-xs shadow-xl transition-colors hover:bg-base-300/70 ${
                item.kind === 'mention' ? 'border-warning/70 border-l-2 border-l-warning' : 'border-base-300 border-l-2 border-l-primary'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                  {item.kind === 'mention' ? (
                    <UiIcon icon={AtSign} ascii="[@]" className="h-3.5 w-3.5 text-warning" />
                  ) : (
                    <UiIcon icon={MessageSquare} ascii="[MSG]" className="h-3.5 w-3.5 text-primary" />
                  )}
                  <span>{item.sender}</span>
                  <span className="font-normal opacity-60">in {item.source}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismissToast(item.id);
                  }}
                  className="btn btn-ghost btn-xs h-4 w-4 p-0"
                  aria-label="Dismiss notification"
                >
                  <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
                </button>
              </div>
              <p className="line-clamp-2 text-[11px] text-base-content/85">{fmtUi(item.message)}</p>
            </div>
          ))}
        </div>
      )}

      {/* Visual Studio Notifications Drawer */}
      {drawerOpen && (
        <div className="vs-animate-slide-up fixed bottom-7 right-2 z-50 flex max-h-96 w-80 flex-col rounded-sm border border-base-300 bg-base-200 shadow-2xl text-xs">
          <div className="flex h-7 items-center justify-between border-b border-base-300 bg-base-300/40 px-2.5">
            <span className="flex items-center gap-1.5 font-semibold text-[11px]">
              <UiIcon icon={Bell} ascii="[NTF]" className="h-3.5 w-3.5 text-primary" />
              <span>Notifications ({history.length})</span>
            </span>
            <div className="flex items-center gap-1">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="btn btn-ghost btn-xs h-5 px-1.5 text-[10px] gap-1"
                  title="Clear All"
                >
                  <UiIcon icon={Trash2} className="h-3 w-3" decorative />
                  <span>Clear</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCloseDrawer}
                className="btn btn-ghost btn-xs h-5 w-5 p-0"
                aria-label="Close notifications"
              >
                <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-base-300/60 bg-base-100">
            {history.length === 0 ? (
              <div className="p-4 text-center text-[11px] opacity-60">
                No notifications yet.
              </div>
            ) : (
              history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onOpenChat();
                    onCloseDrawer();
                  }}
                  className="flex w-full flex-col gap-0.5 p-2.5 text-left hover:bg-base-200/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold flex items-center gap-1">
                      {item.kind === 'mention' && <UiIcon icon={AtSign} ascii="[@]" className="h-3 w-3 text-warning" />}
                      {item.sender}
                      <span className="font-normal opacity-60">{item.source}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-50">
                      {new Date(item.timestamp).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </span>
                  </div>
                  <div className="line-clamp-2 text-[11px] opacity-85">{fmtUi(item.message)}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}

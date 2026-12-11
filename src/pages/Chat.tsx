import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Hash,
  ImagePlus,
  Loader2,
  Plus,
  Send,
  Users,
  Radio,
  ShieldCheck,
  User,
  AlertCircle,
  ArrowDown,
  Reply,
  X,
  AtSign,
  Volume2,
  VolumeX,
  BellRing,
  Lock,
  Unlock,
  KeyRound,
} from 'lucide-react';
import type {
  AuthUser,
  ChatMessageItem,
  ChatOnlineUser,
  ChatReplyRef,
  ChatRoom,
  ChatSocketEvent,
} from '../../shared/types';
import {
  createChatRoom,
  fetchChatRooms,
  fetchChatUsers,
  unlockChatRoom,
  uploadDropboxFile,
} from '../services/workerApi';
import { StealthMediaGate, UiDivider, UiIcon, UiStatusDot } from '../components/StealthPrimitives';
import { playNotificationSound } from '../utils/sound';
import type { IdeNotification } from '../components/NotificationCenter';
import { StealthText } from '../utils/stealthText';
import { getQueryParam, setQueryParams } from '../utils/urlState';

/**
 * @file src/pages/Chat.tsx
 * @brief Visual Studio 2026-native real-time WebSocket chat with @mentions, replies, reactions, and notifications.
 */

export interface ChatProps {
  /** Currently signed-in user, or null if chatting as a guest. */
  currentUser?: AuthUser | null;
  /** Whether notification sound chimes are enabled. */
  soundEnabled?: boolean;
  /** Callback to toggle notification sound chimes. */
  onToggleSound?: () => void;
  /** Callback invoked when a new incoming message should trigger an IDE notification. */
  onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '🚀', '👀', '😂'];
const ROOM_TOKENS_STORAGE_KEY = 'averoverse_chat_room_tokens';

/**
 * @brief Reads previously unlocked chat room access tokens from browser sessionStorage.
 * @return Map of room ID to signed access token.
 */
function loadStoredRoomTokens(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(ROOM_TOKENS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * @brief Persists unlocked chat room access tokens to browser sessionStorage.
 * @param tokens Map of room ID to signed access token.
 */
function saveStoredRoomTokens(tokens: Record<string, string>): void {
  try {
    sessionStorage.setItem(ROOM_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

/**
 * @brief Formats an ISO timestamp into HH:MM for Visual Studio message timestamps.
 * @param iso ISO-8601 timestamp string.
 * @return Formatted time string.
 */
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * @brief Validates an image share URL inside `[img]...[/img]` tags so only safe `/api/dropbox/download/...` or HTTPS URLs render.
 * @param rawUrl Candidate URL extracted from a chat message tag.
 * @return Sanitized URL string, or null when unsafe.
 */
function sanitizeChatImageUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/api/dropbox/download/')) return trimmed;
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  return null;
}

/**
 * @brief Renders message text with highlighted `@mention` tags and safe inline `[img]...[/img]` previews.
 * @param text Raw message text.
 * @param myUsername Current user's handle for self-mention emphasis.
 * @param taggableUsernames Registered accounts eligible for highlighted mentions.
 * @return Array of text, clickable image thumbnails, and styled mention spans.
 */
function renderMessageText(
  text: string,
  myUsername: string,
  taggableUsernames: Set<string>,
): ReactNode[] {
  const blocks = text.split(/(\[img\][^\]]+\[\/img\])/g);
  return blocks.map((block, blockIdx) => {
    const imgMatch = /^\[img\](.+)\[\/img\]$/.exec(block);
    if (imgMatch) {
      const safeSrc = sanitizeChatImageUrl(imgMatch[1]);
      if (safeSrc) {
        return (
          <a
            key={`img-${blockIdx}`}
            href={safeSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="my-1 block max-w-xs overflow-hidden rounded-sm border border-base-300 bg-base-200 hover:border-primary"
            title="Open full image (1h R2 link)"
          >
            <StealthMediaGate label="Chat attachment preview" compact>
              <img
                src={safeSrc}
                alt="Pasted chat attachment"
                loading="lazy"
                className="max-h-56 w-auto object-contain"
              />
            </StealthMediaGate>
          </a>
        );
      }
    }

    const parts = block.split(/(@[a-zA-Z0-9_-]+)/g);
    return (
      <span key={`txt-${blockIdx}`}>
        {parts.map((part, idx) => {
          if (/^@[a-zA-Z0-9_-]+$/.test(part)) {
            const target = part.slice(1).toLowerCase();
            if (target !== 'everyone' && !taggableUsernames.has(target)) {
              return <span key={idx}>{part}</span>;
            }
            const isMe = target === myUsername.toLowerCase() || target === 'everyone';
            return (
              <span
                key={idx}
                className={`inline-block rounded-sm px-1 font-mono text-[11px] font-medium transition-colors ${
                  isMe
                    ? 'bg-warning/25 text-warning ring-1 ring-warning/40'
                    : 'bg-primary/20 text-primary'
                }`}
              >
                {part}
              </span>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </span>
    );
  });
}

/**
 * @brief Renders the Visual Studio 2026-native WebSocket Chat workspace.
 * @param props Component properties.
 * @return Chat workspace JSX element.
 */
export function Chat({ currentUser, soundEnabled = true, onToggleSound, onNotify }: ChatProps) {
  const [rooms, setRooms] = useState<ChatRoom[]>([
    { id: 'general', name: 'general', createdBy: 'system', createdAt: '', hasPassword: true },
  ]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);
  const [roomTokens, setRoomTokens] = useState<Record<string, string>>(loadStoredRoomTokens);
  const [activeRoomId, setActiveRoomId] = useState<string>(() => getQueryParam('room') || 'general');

  /**
   * @brief Syncs active chat room ID to URL query parameter `?room=`.
   */
  useEffect(() => {
    setQueryParams({ room: activeRoomId });
  }, [activeRoomId]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<ChatOnlineUser[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<
    Array<{ username: string; displayName: string; isAuthenticated: boolean }>
  >([]);
  const [draft, setDraft] = useState('');
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected' | 'locked'>(
    'connecting',
  );
  const [desktopPerm, setDesktopPerm] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  );
  const [permBannerDismissed, setPermBannerDismissed] = useState(false);

  const [replyingTo, setReplyingTo] = useState<ChatReplyRef | null>(null);
  const [flashedMsgId, setFlashedMsgId] = useState<string | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);

  const [showNewRoom, setShowNewRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomPassword, setNewRoomPassword] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockingRoom, setUnlockingRoom] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  /** Whether the "new messages" jump pill is visible (reader scrolled up while messages arrived). */
  const [showJump, setShowJump] = useState(false);

  /**
   * @brief Updates or clears a cached room access token in both React state and sessionStorage.
   * @param roomId Target room identifier.
   * @param token Signed access token, or null to revoke cached access.
   */
  const updateRoomToken = (roomId: string, token: string | null) => {
    setRoomTokens((prev) => {
      const next = { ...prev };
      if (token) next[roomId] = token;
      else delete next[roomId];
      saveStoredRoomTokens(next);
      return next;
    });
  };

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const guestHandleRef = useRef<string>(`Guest-${Math.floor(1000 + Math.random() * 9000)}`);
  /** Tracks whether the reader is pinned to the newest message (Messenger-style auto-scroll). */
  const stickToBottomRef = useRef(true);
  /** Previous message count, used to distinguish history backfill from a single live message. */
  const prevMsgCountRef = useRef(0);

  const myUsername = currentUser?.username ?? guestHandleRef.current;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activeRoomToken = roomTokens[activeRoomId] ?? '';
  const needsPassword = Boolean(activeRoom?.hasPassword) && !activeRoomToken;

  /**
   * @brief Loads persistent chat rooms and registered users from Cloudflare D1 on mount.
   */
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchChatRooms(), fetchChatUsers()])
      .then(([list, users]) => {
        if (!cancelled) {
          if (list.length > 0) setRooms(list);
          setDirectoryUsers(users);
        }
      })
      .catch(() => {
        // Keep default fallback room if offline
      })
      .finally(() => {
        if (!cancelled) setRoomsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  /**
   * @brief Resets transient unlock input state when switching channels.
   */
  useEffect(() => {
    setUnlockPassword('');
    setUnlockError(null);
  }, [activeRoomId]);

  /**
   * @brief Establishes and manages the WebSocket connection for the active room and identity.
   */
  useEffect(() => {
    if (!roomsLoaded) {
      setConnState('connecting');
      return;
    }
    if (needsPassword) {
      setMessages([]);
      setOnlineUsers([]);
      setReplyingTo(null);
      setConnState('locked');
      return;
    }

    setConnState('connecting');
    setMessages([]);
    setOnlineUsers([]);
    setReplyingTo(null);

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const guestParam = currentUser ? '' : `&guest=${encodeURIComponent(guestHandleRef.current)}`;
    const accessParam = activeRoomToken ? `&access=${encodeURIComponent(activeRoomToken)}` : '';
    const wsUrl = `${proto}//${window.location.host}/api/chat/ws?room=${encodeURIComponent(activeRoomId)}${guestParam}${accessParam}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    let opened = false;

    ws.onopen = () => {
      opened = true;
      setConnState('connected');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as ChatSocketEvent;
        if (data.type === 'history') {
          setMessages(data.messages);
        } else if (data.type === 'presence') {
          setOnlineUsers(data.users);
        } else if (data.type === 'message') {
          setMessages((prev) => [...prev, data.message]);
          const incoming = data.message;
          if (incoming.username !== myUsername) {
            const isMention =
              incoming.text.toLowerCase().includes(`@${myUsername.toLowerCase()}`) ||
              incoming.text.toLowerCase().includes('@everyone') ||
              incoming.replyTo?.username === myUsername;

            if (soundEnabledRef.current) {
              playNotificationSound(isMention ? 'mention' : 'message');
            }

            onNotifyRef.current?.({
              kind: isMention ? 'mention' : 'message',
              source: `#${incoming.roomId}`,
              sender: incoming.sender,
              message: incoming.text,
              timestamp: incoming.timestamp,
            });

            if (
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted' &&
              document.hidden
            ) {
              new Notification(`${incoming.sender} in #${incoming.roomId}`, {
                body: incoming.text,
                tag: `averoverse-${incoming.roomId}`,
              });
            }
          }
        } else if (data.type === 'reaction') {
          setMessages((prev) =>
            prev.map((m) => (m.id === data.messageId ? { ...m, reactions: data.reactions } : m)),
          );
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (!opened && activeRoom?.hasPassword && activeRoomToken) {
        updateRoomToken(activeRoomId, null);
        setUnlockError('Room session expired or invalid password. Please unlock again.');
        setConnState('locked');
        return;
      }
      setConnState('disconnected');
    };

    ws.onerror = () => {
      setConnState('disconnected');
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeRoomId, activeRoomToken, activeRoom?.hasPassword, needsPassword, roomsLoaded, currentUser?.id]);

  /**
   * @brief Scrolls the message stream to the newest entry (Messenger-style conversation pinned to the bottom).
   * @param behavior Scroll behavior passed to `scrollTo`.
   */
  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    stickToBottomRef.current = true;
    setShowJump(false);
  };

  /**
   * @brief Keeps the auto-scroll pin in sync with the reader's scroll position.
   */
  const handleStreamScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom < 96;
    stickToBottomRef.current = pinned;
    if (pinned) setShowJump(false);
  };

  /**
   * @brief Anchors new messages to the bottom only while the reader is pinned there; otherwise offers a jump pill.
   */
  useEffect(() => {
    const delta = messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;
    if (stickToBottomRef.current || delta > 1) {
      const behavior: ScrollBehavior = delta === 1 ? 'smooth' : 'auto';
      requestAnimationFrame(() => scrollToBottom(behavior));
    } else if (delta === 1) {
      setShowJump(true);
    }
  }, [messages.length]);

  /**
   * @brief Re-pins the stream to the bottom whenever the active room changes.
   */
  useEffect(() => {
    stickToBottomRef.current = true;
    prevMsgCountRef.current = 0;
    setShowJump(false);
  }, [activeRoomId]);

  /**
   * @brief Detects an active `@query` token at the end of the draft for IntelliSense @mention completion.
   */
  const mentionMatch = useMemo(() => {
    const match = /(?:^|\s)@([a-zA-Z0-9_-]*)$/.exec(draft);
    return match ? match[1].toLowerCase() : null;
  }, [draft]);

  const taggableUsernames = useMemo(() => {
    const set = new Set<string>();
    for (const u of directoryUsers) {
      set.add(u.username.toLowerCase());
    }
    for (const u of onlineUsers) {
      if (u.isAuthenticated) {
        set.add(u.username.toLowerCase());
      }
    }
    return set;
  }, [directoryUsers, onlineUsers]);

  const mentionCandidates = useMemo(() => {
    if (mentionMatch === null) return [];
    const onlineAuthSet = new Set(
      onlineUsers.filter((u) => u.isAuthenticated).map((u) => u.username.toLowerCase()),
    );
    const base = [
      { username: 'everyone', displayName: 'Everyone in room', isOnline: true },
      ...onlineUsers
        .filter((u) => u.isAuthenticated)
        .map((u) => ({
          username: u.username,
          displayName: u.displayName,
          isOnline: true,
        })),
      ...directoryUsers.map((u) => ({
        username: u.username,
        displayName: u.displayName,
        isOnline: onlineAuthSet.has(u.username.toLowerCase()),
      })),
    ];
    const unique = base.filter(
      (item, idx, arr) =>
        arr.findIndex((x) => x.username.toLowerCase() === item.username.toLowerCase()) === idx,
    );
    return unique
      .filter(
        (u) =>
          u.username.toLowerCase().includes(mentionMatch) ||
          u.displayName.toLowerCase().includes(mentionMatch),
      )
      .slice(0, 8);
  }, [mentionMatch, onlineUsers, directoryUsers]);

  useEffect(() => {
    setMentionIdx(0);
  }, [mentionMatch]);

  /**
   * @brief Inserts a chosen @mention username into the draft input.
   * @param username Target handle to insert.
   */
  const insertMention = (username: string) => {
    setDraft((prev) => prev.replace(/@([a-zA-Z0-9_-]*)$/, `@${username} `));
    inputRef.current?.focus();
  };

  /**
   * @brief Sends a chat message (with optional replyTo) over the active WebSocket.
   * @param e Form submit event.
   */
  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    wsRef.current.send(
      JSON.stringify({
        type: 'send',
        text,
        ...(replyingTo ? { replyTo: replyingTo } : {}),
      }),
    );
    setDraft('');
    setReplyingTo(null);
    scrollToBottom('smooth');
  };

  /**
   * @brief Toggles an emoji reaction on a message via WebSocket.
   * @param messageId Target message ID.
   * @param emoji Emoji character to toggle.
   */
  const handleToggleReaction = (messageId: string, emoji: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'react', messageId, emoji }));
  };

  /**
   * @brief Smoothly scrolls to a referenced message and flashes its border.
   * @param targetId Target message ID.
   */
  const jumpToMessage = (targetId: string) => {
    const el = messageRefs.current[targetId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashedMsgId(targetId);
    window.setTimeout(() => {
      setFlashedMsgId((curr) => (curr === targetId ? null : curr));
    }, 950);
  };

  /**
   * @brief Requests browser Notification permission via user gesture and confirms with a chime.
   */
  const requestDesktopPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setDesktopPerm(perm);
      if (perm === 'granted') {
        if (soundEnabledRef.current) {
          playNotificationSound('mention');
        }
        new Notification('AveroVerse Notifications Enabled', {
          body: 'You will receive alerts for new messages and @mentions.',
          tag: 'averoverse-perm-ok',
        });
      }
    } catch {
      // Ignore permission request errors
    }
  };

  /**
   * @brief Creates a new room via POST /api/chat/rooms (optionally password-protected) and switches to it.
   * @param e Form submit event.
   */
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRoomName.trim();
    if (!trimmed || creatingRoom) return;
    setRoomError(null);
    setCreatingRoom(true);
    try {
      const { room: created, accessToken } = await createChatRoom(trimmed, newRoomPassword);
      setRooms((prev) => (prev.some((r) => r.id === created.id) ? prev : [...prev, created]));
      if (accessToken) {
        updateRoomToken(created.id, accessToken);
      }
      setActiveRoomId(created.id);
      setNewRoomName('');
      setNewRoomPassword('');
      setShowNewRoom(false);
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setCreatingRoom(false);
    }
  };

  /**
   * @brief Unlocks the active password-protected chat room via POST /api/chat/rooms/unlock.
   * @param e Form submit event.
   */
  const handleUnlockRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPass = unlockPassword.trim();
    if (!cleanPass || unlockingRoom) return;
    setUnlockError(null);
    setUnlockingRoom(true);
    try {
      const res = await unlockChatRoom(activeRoomId, cleanPass);
      if (res.accessToken) {
        updateRoomToken(activeRoomId, res.accessToken);
      } else {
        setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, hasPassword: false } : r)));
      }
      setUnlockPassword('');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Incorrect room password.');
    } finally {
      setUnlockingRoom(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 bg-base-100 text-xs">
      {/* Left Pane: Channels / Rooms (VS Tool Window Style) */}
      <aside className="flex w-48 shrink-0 flex-col border-r border-base-300 bg-base-200">
        <div className="flex h-6 items-center justify-between border-b border-base-300 bg-base-300/40 px-2 text-[10px] font-semibold uppercase tracking-wider text-base-content/80">
          <span>Rooms</span>
          <button
            type="button"
            onClick={() => {
              setShowNewRoom((v) => !v);
              setRoomError(null);
            }}
            className="btn btn-ghost btn-xs h-4 w-4 p-0 rounded-sm"
            title="Create New Room"
          >
            <UiIcon icon={Plus} ascii="[+]" className="h-3 w-3" />
          </button>
        </div>

        {showNewRoom && (
          <form onSubmit={handleCreateRoom} className="vs-animate-slide-up border-b border-base-300 bg-base-100 p-1.5 space-y-1">
            <input
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="room-name"
              className="input input-xs h-6 w-full rounded-sm border-base-300 bg-base-200 text-[11px]"
              autoFocus
            />
            <input
              type="password"
              value={newRoomPassword}
              onChange={(e) => setNewRoomPassword(e.target.value)}
              placeholder="password (optional)"
              maxLength={64}
              className="input input-xs h-6 w-full rounded-sm border-base-300 bg-base-200 text-[11px]"
            />
            {roomError && (
              <div className="flex items-center gap-1 text-[10px] text-error">
                <UiIcon icon={AlertCircle} ascii="[!]" className="h-3 w-3 shrink-0" />
                <span className="truncate">{roomError}</span>
              </div>
            )}
            <div className="flex justify-end gap-1">
              <button
                type="button"
                className="btn btn-ghost btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm"
                onClick={() => {
                  setShowNewRoom(false);
                  setNewRoomPassword('');
                  setRoomError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingRoom}
                className="btn btn-primary btn-xs h-5 min-h-0 px-2 text-[10px] rounded-sm"
              >
                Create
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
          {rooms.map((room) => {
            const isActive = room.id === activeRoomId;
            const isUnlocked = Boolean(roomTokens[room.id]);
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setActiveRoomId(room.id)}
                className={`flex w-full items-center gap-1.5 rounded-sm px-2 py-1 text-left text-[11px] transition-all duration-150 ${
                  isActive
                    ? 'bg-primary/20 text-base-content font-semibold border-l-2 border-primary'
                    : 'text-base-content/80 hover:bg-base-300/60'
                }`}
              >
                <UiIcon icon={Hash} ascii="#" className="h-3 w-3 shrink-0 opacity-70" />
                <span className="truncate flex-1">{room.name}</span>
                {room.hasPassword && (
                  <UiIcon
                    icon={isUnlocked ? Unlock : Lock}
                    ascii={isUnlocked ? '[OK]' : '[LK]'}
                    className={`h-3 w-3 shrink-0 ${isUnlocked ? 'text-success/80' : 'text-warning/80'}`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Identity Footer */}
        <div className="border-t border-base-300 bg-base-300/30 px-2 py-1.5 text-[10px] text-base-content/75">
          <div className="truncate font-medium">
            {currentUser ? currentUser.displayName : guestHandleRef.current}
          </div>
          <div className="truncate opacity-70">
            {currentUser ? `@${currentUser.username} (D1 Auth)` : 'Guest session'}
          </div>
        </div>
      </aside>

      {/* Center Pane: Message Stream + Reply/Mention + Input */}
      <div className="relative flex flex-1 flex-col min-w-0 min-h-0 bg-base-100">
        {/* Channel Header */}
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-base-300 bg-base-200/50 px-3">
          <div className="flex items-center gap-1.5 font-semibold text-xs">
            <UiIcon icon={Hash} ascii="#" className="h-3.5 w-3.5 text-primary" />
            <span>{activeRoom?.name ?? activeRoomId}</span>
            {activeRoom?.hasPassword && (
              <UiIcon
                icon={needsPassword ? Lock : Unlock}
                ascii={needsPassword ? '[LOCKED]' : '[OPEN]'}
                className={`h-3 w-3 ${needsPassword ? 'text-warning' : 'text-success/80'}`}
              />
            )}
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            {typeof Notification !== 'undefined' && desktopPerm !== 'granted' && (
              <button
                type="button"
                onClick={() => void requestDesktopPermission()}
                className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] text-primary rounded-sm"
                title={
                  desktopPerm === 'denied'
                    ? 'Notifications are blocked in your browser settings'
                    : 'Enable browser desktop notifications'
                }
              >
                <UiIcon icon={BellRing} ascii="[ALR]" className="h-3 w-3" />
                <span className="hidden md:inline">
                  {desktopPerm === 'denied' ? 'Alerts Blocked' : 'Enable Alerts'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSound}
              className="btn btn-ghost btn-xs h-5 min-h-0 w-5 p-0 rounded-sm"
              title={soundEnabled ? 'Sound On' : 'Sound Muted'}
            >
              {soundEnabled ? (
                <UiIcon icon={Volume2} ascii="[SND]" className="h-3 w-3 text-primary" />
              ) : (
                <UiIcon icon={VolumeX} ascii="[MUT]" className="h-3 w-3 opacity-60" />
              )}
            </button>
            <span
              className={`flex items-center gap-1 transition-colors ${
                connState === 'connected'
                  ? 'text-success'
                  : connState === 'connecting' || connState === 'locked'
                    ? 'text-warning'
                    : 'text-error'
              }`}
            >
              <UiIcon
                icon={connState === 'locked' ? Lock : Radio}
                ascii={connState === 'locked' ? '[LK]' : '[WS]'}
                className={`h-3 w-3 ${connState === 'connected' ? 'animate-pulse' : ''}`}
              />
              <span>
                {connState === 'connected'
                  ? 'WebSocket Connected'
                  : connState === 'locked'
                    ? 'Locked (Password Required)'
                    : connState === 'connecting'
                      ? 'Connecting...'
                      : 'Disconnected'}
              </span>
            </span>
          </div>
        </div>

        {/* Visual Studio InfoBar: Request Desktop Notification Permission */}
        {typeof Notification !== 'undefined' && desktopPerm === 'default' && !permBannerDismissed && (
          <div className="vs-animate-slide-up flex items-center justify-between gap-2 border-b border-primary/30 bg-primary/10 px-3 py-1.5 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <UiIcon icon={BellRing} ascii="[!]" className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate">
                Allow desktop notifications so you don&apos;t miss new messages or <strong>@mentions</strong>.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void requestDesktopPermission()}
                className="btn btn-primary btn-xs h-5 min-h-0 px-2 text-[10px] rounded-sm"
              >
                Allow Notifications
              </button>
              <button
                type="button"
                onClick={() => setPermBannerDismissed(true)}
                className="btn btn-ghost btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm"
              >
                Not now
              </button>
            </div>
          </div>
        )}

        {/* Messages or Password Gate */}
        <div
          ref={streamRef}
          onScroll={handleStreamScroll}
          className="relative flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain p-3 select-text"
        >
          {roomsLoaded && needsPassword ? (
            <div className="mx-auto mt-10 max-w-sm rounded-sm border border-base-300 bg-base-200/70 p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 border-b border-base-300 pb-2">
                <UiIcon icon={KeyRound} ascii="[KEY]" className="h-4 w-4 text-warning shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    #{activeRoom?.name ?? activeRoomId} is password-protected
                  </div>
                  <div className="text-[10px] text-base-content/65">
                    Enter room password to connect and read messages.
                  </div>
                </div>
              </div>
              <form onSubmit={handleUnlockRoom} className="space-y-2">
                <input
                  type="password"
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="Enter room password..."
                  maxLength={64}
                  autoFocus
                  className="input input-xs h-7 w-full rounded-sm border-base-300 bg-base-100 text-xs focus:border-primary"
                />
                {unlockError && (
                  <div className="flex items-center gap-1 text-[11px] text-error">
                    <UiIcon icon={AlertCircle} ascii="[!]" className="h-3.5 w-3.5 shrink-0" />
                    <span>{unlockError}</span>
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={unlockingRoom || !unlockPassword.trim()}
                    className="btn btn-primary btn-xs h-7 gap-1 rounded-sm px-3 text-[11px]"
                  >
                    <UiIcon icon={Unlock} ascii="[OPEN]" className="h-3 w-3" />
                    <span>{unlockingRoom ? 'Unlocking...' : 'Unlock Room'}</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="mt-auto flex w-full shrink-0 flex-col space-y-2">
              {messages.length === 0 ? (
                <div className="vs-animate-msg rounded-sm border border-base-300 bg-base-200/40 p-3 text-[11px] text-base-content/70">
                  Connected to <strong>#{activeRoom?.name ?? activeRoomId}</strong>. Type <code>@</code> to tag someone, hover a message to reply or react.
                </div>
              ) : (
                messages.map((msg) => {
              const isSelf = msg.username === myUsername;
              const mentionsMe =
                msg.text.toLowerCase().includes(`@${myUsername.toLowerCase()}`) ||
                msg.text.toLowerCase().includes('@everyone');
              const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                ([, users]) => users.length > 0,
              );

              return (
                <div
                  key={msg.id}
                  ref={(el) => {
                    messageRefs.current[msg.id] = el;
                  }}
                  className={`vs-animate-msg group relative flex flex-col bg-transparent px-2.5 py-1 text-xs transition-colors duration-150 max-w-[82%] ${
                    isSelf ? 'ml-auto items-end text-right' : 'mr-auto items-start text-left'
                  } ${
                    flashedMsgId === msg.id ? 'vs-animate-flash' : ''
                  } ${
                    mentionsMe
                      ? isSelf
                        ? 'border-r-2 border-r-warning'
                        : 'border-l-2 border-l-warning'
                      : ''
                  }`}
                >
                  {/* Hover Action Bar: Quick Reactions + Reply */}
                  <div
                    className={`pointer-events-none absolute -top-3 z-10 flex items-center gap-0.5 rounded-sm border border-base-300 bg-base-200 px-1 py-0.5 opacity-0 shadow-md transition-all duration-150 group-hover:pointer-events-auto group-hover:opacity-100 ${
                      isSelf ? 'right-2' : 'left-2'
                    }`}
                  >
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleToggleReaction(msg.id, emoji)}
                        className="rounded-sm px-1 text-[11px] transition-transform duration-100 hover:scale-125 hover:bg-base-300"
                        title={`React with ${emoji}`}
                      >
                        <StealthText text={emoji} />
                      </button>
                    ))}
                    <UiDivider orientation="vertical" className="mx-0.5 h-3 w-px bg-base-300" />
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo({
                          id: msg.id,
                          sender: msg.sender,
                          username: msg.username,
                          text: msg.text.slice(0, 120),
                        });
                        inputRef.current?.focus();
                      }}
                      className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] hover:bg-base-300"
                      title="Reply to this message"
                    >
                      <UiIcon icon={Reply} ascii="[RPL]" className="h-3 w-3 text-primary" />
                      <span>Reply</span>
                    </button>
                  </div>

                  {/* Quoted Reply Block */}
                  {msg.replyTo && (
                    <button
                      type="button"
                      onClick={() => jumpToMessage(msg.replyTo!.id)}
                      className="mb-1 flex w-full items-center gap-1.5 rounded-sm border-l-2 border-primary/70 bg-base-300/40 px-2 py-0.5 text-left text-[11px] transition-colors hover:bg-base-300/70"
                    >
                      <UiIcon icon={Reply} ascii=">" className="h-3 w-3 shrink-0 text-primary" />
                      <span className="font-semibold text-primary shrink-0">@{msg.replyTo.username}</span>
                      <span className="truncate opacity-75">{msg.replyTo.text}</span>
                    </button>
                  )}

                  {/* Message Header */}
                  <div className={`flex items-center gap-2 mb-0.5 ${isSelf ? 'flex-row-reverse' : ''}`}>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-semibold text-[11px] ${isSelf ? 'text-primary' : 'text-accent'}`}>
                        {msg.sender}
                      </span>
                      {taggableUsernames.has(msg.username.toLowerCase()) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${msg.username} `);
                            inputRef.current?.focus();
                          }}
                          className="font-mono text-[10px] opacity-55 hover:text-primary hover:opacity-100 transition-colors"
                          title={`Tag @${msg.username}`}
                        >
                          @{msg.username}
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] opacity-45" title="Guest (no account)">
                          @{msg.username}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] opacity-50">{formatTime(msg.timestamp)}</span>
                  </div>

                  {/* Message Body with @mention tags */}
                  <div className="text-[12px] leading-relaxed text-base-content/95 break-words">
                    {renderMessageText(msg.text, myUsername, taggableUsernames)}
                  </div>

                  {/* Fixed-height Reaction Row (prevents message size from changing) */}
                  <div className={`mt-1 flex h-5 items-center gap-1 overflow-hidden ${isSelf ? 'justify-end' : 'justify-start'}`}>
                    {reactionEntries.map(([emoji, users]) => {
                      const iReacted = users.includes(myUsername);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleToggleReaction(msg.id, emoji)}
                          title={users.map((u) => `@${u}`).join(', ')}
                          className={`vs-animate-pop inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[11px] leading-none transition-colors duration-150 active:scale-95 ${
                            iReacted
                              ? 'border-primary/60 bg-primary/20 text-primary font-medium'
                              : 'border-base-300 bg-transparent text-base-content/80 hover:border-base-content/30'
                          }`}
                        >
                          <span><StealthText text={emoji} /></span>
                          <span className="font-mono text-[10px]">{users.length}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
                })
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Jump-to-latest pill: the stream is bottom-anchored, so only appears when the reader scrolled up */}
        {showJump && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="vs-animate-slide-up absolute bottom-14 left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1 rounded-full border border-primary/40 bg-base-200/95 px-2.5 py-1 text-[10px] font-medium text-primary shadow-lg backdrop-blur transition-colors hover:bg-base-300"
            title="Jump to the newest messages"
          >
            <UiIcon icon={ArrowDown} ascii="v" className="h-3 w-3" />
            <span>New messages</span>
          </button>
        )}

        {/* IntelliSense-style @mention Autocomplete Popup */}
        {mentionCandidates.length > 0 && (
          <div className="vs-animate-pop absolute bottom-12 left-2 z-20 w-64 rounded-sm border border-base-300 bg-base-200 shadow-xl">
            <div className="flex items-center gap-1 border-b border-base-300 bg-base-300/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider opacity-75">
              <UiIcon icon={AtSign} ascii="@" className="h-3 w-3 text-primary" />
              <span>Mention</span>
            </div>
            <div className="p-1 space-y-0.5">
              {mentionCandidates.map((cand, idx) => (
                <button
                  key={cand.username}
                  type="button"
                  onClick={() => insertMention(cand.username)}
                  className={`flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1 text-left text-[11px] transition-colors ${
                    idx === mentionIdx ? 'bg-primary/25 text-base-content font-medium' : 'hover:bg-base-300/60'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <UiStatusDot
                      active={cand.isOnline}
                      tone="success"
                      title={cand.isOnline ? 'Online' : 'Offline'}
                    />
                    <span className="truncate">{cand.displayName}</span>
                  </span>
                  <span className="font-mono text-[10px] text-primary shrink-0">@{cand.username}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Reply Banner */}
        {replyingTo && (
          <div className="vs-animate-slide-up flex items-center justify-between gap-2 border-t border-base-300 bg-base-200/90 px-3 py-1 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <UiIcon icon={Reply} ascii=">" className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="font-semibold text-primary shrink-0">Replying to @{replyingTo.username}:</span>
              <span className="truncate opacity-75">{replyingTo.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="btn btn-ghost btn-xs h-4 w-4 p-0"
              title="Cancel Reply"
            >
              <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Image paste status notice */}
        {pasteNotice && (
          <div className="flex items-center justify-between border-t border-warning/40 bg-warning/10 px-2.5 py-1 text-[11px] text-warning">
            <span>{pasteNotice}</span>
            <button
              type="button"
              onClick={() => setPasteNotice(null)}
              className="btn btn-ghost btn-xs h-4 w-4 p-0"
            >
              <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Input Box */}
        <form
          onSubmit={handleSend}
          className="flex items-center gap-1.5 border-t border-base-300 bg-base-200/60 p-2"
        >
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[10px] opacity-60 px-1"
            title="Ctrl+V ảnh chụp màn hình để upload R2 1h"
          >
            {uploadingImage ? (
              <UiIcon icon={Loader2} ascii="[...]" className="h-3 w-3 animate-spin text-primary" />
            ) : (
              <UiIcon icon={ImagePlus} ascii="[IMG]" className="h-3 w-3" />
            )}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={async (e) => {
              const items = Array.from(e.clipboardData?.items ?? []);
              const imgItem = items.find((it) => it.type.startsWith('image/'));
              if (!imgItem) return;
              e.preventDefault();
              const rawBlob = imgItem.getAsFile();
              if (!rawBlob) return;
              if (!currentUser) {
                setPasteNotice('Vui lòng đăng nhập để dán & upload ảnh (Ctrl+V) lên R2 Chat.');
                return;
              }
              if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

              setUploadingImage(true);
              setPasteNotice(null);
              try {
                const ext = imgItem.type.includes('png') ? 'png' : 'webp';
                const file = new File([rawBlob], `chat-${Date.now()}.${ext}`, { type: imgItem.type });
                const uploaded = await uploadDropboxFile(file);
                const sep = uploaded.downloadUrl.includes('?') ? '&' : '?';
                const inlineUrl = `${uploaded.downloadUrl}${sep}inline=1`;
                const caption = draft.trim();
                const payloadText = caption ? `[img]${inlineUrl}[/img] ${caption}` : `[img]${inlineUrl}[/img]`;
                wsRef.current.send(
                  JSON.stringify({
                    type: 'send',
                    text: payloadText,
                    ...(replyingTo ? { replyTo: replyingTo } : {}),
                  }),
                );
                setDraft('');
                setReplyingTo(null);
                scrollToBottom('smooth');
              } catch (err) {
                setPasteNotice(err instanceof Error ? err.message : 'Upload ảnh thất bại.');
              } finally {
                setUploadingImage(false);
              }
            }}
            onKeyDown={(e) => {
              if (mentionCandidates.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setMentionIdx((i) => (i + 1) % mentionCandidates.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
              } else if (e.key === 'Tab' || e.key === 'Enter') {
                e.preventDefault();
                insertMention(mentionCandidates[mentionIdx].username);
              }
            }}
            placeholder={
              uploadingImage
                ? 'Đang upload ảnh lên Cloudflare R2...'
                : `Message #${activeRoom?.name ?? activeRoomId} (type @ to tag, Ctrl+V image)...`
            }
            disabled={connState !== 'connected'}
            className="input input-xs h-7 flex-1 rounded-sm border-base-300 bg-base-100 text-xs focus:border-primary"
          />
          <button
            type="submit"
            disabled={connState !== 'connected' || uploadingImage || !draft.trim()}
            className="btn btn-primary btn-xs h-7 gap-1 rounded-sm px-2.5 transition-transform active:scale-95"
          >
            <UiIcon icon={Send} ascii="[>]" className="h-3 w-3" />
            <span>Send</span>
          </button>
        </form>
      </div>

      {/* Right Pane: Online Users Presence (Click to @tag) */}
      <aside className="hidden sm:flex w-44 shrink-0 flex-col border-l border-base-300 bg-base-200">
        <div className="flex h-6 items-center justify-between border-b border-base-300 bg-base-300/40 px-2 text-[10px] font-semibold uppercase tracking-wider text-base-content/80">
          <span className="flex items-center gap-1">
            <UiIcon icon={Users} ascii="[USR]" className="h-3 w-3" />
            Online ({onlineUsers.length})
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {onlineUsers.length === 0 ? (
            <div className="px-1.5 py-2 text-[10px] opacity-60">Waiting for presence...</div>
          ) : (
            onlineUsers.map((u) => (
              <button
                key={u.clientId}
                type="button"
                disabled={!u.isAuthenticated}
                onClick={() => {
                  if (!u.isAuthenticated) return;
                  setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${u.username} `);
                  inputRef.current?.focus();
                }}
                title={u.isAuthenticated ? `Click to tag @${u.username}` : 'Guest (sign in to enable @tag)'}
                className={`flex w-full items-center gap-1.5 rounded-sm px-1.5 py-1 text-left text-[11px] transition-colors ${
                  u.isAuthenticated ? 'hover:bg-base-300/60 cursor-pointer' : 'opacity-75 cursor-default'
                }`}
              >
                <UiStatusDot tone="success" sizeClassName="h-2 w-2" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 truncate font-medium">
                    <span className="truncate">{u.displayName}</span>
                    {u.isAuthenticated ? (
                      <span title="Verified D1 Account" className="inline-flex shrink-0">
                        <UiIcon icon={ShieldCheck} ascii="[OK]" className="h-3 w-3 text-primary" />
                      </span>
                    ) : (
                      <span title="Guest" className="inline-flex shrink-0">
                        <UiIcon icon={User} ascii="[G]" className="h-3 w-3 opacity-50" />
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[9px] opacity-60">@{u.username}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

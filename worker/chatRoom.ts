import type { ChatMessageItem, ChatOnlineUser, ChatReplyRef, ChatSocketEvent } from '../shared/types';

/**
 * @file worker/chatRoom.ts
 * @brief Cloudflare Durable Object managing WebSocket connections, online presence, and message history per chat room.
 */

const MAX_HISTORY_MESSAGES = 50;

/**
 * @brief Durable Object hub for a single real-time chat room.
 */
export class ChatRoomDO {
  private readonly state: DurableObjectState;
  private messages: ChatMessageItem[] = [];
  private historyLoaded = false;

  /**
   * @brief Constructs a ChatRoomDO instance bound to Durable Object state.
   * @param state DurableObjectState provided by the Workers runtime.
   */
  constructor(state: DurableObjectState) {
    this.state = state;
  }

  /**
   * @brief Loads persisted recent message history from Durable Object storage once per activation.
   */
  private async ensureHistoryLoaded(): Promise<void> {
    if (this.historyLoaded) return;
    const stored = await this.state.storage.get<ChatMessageItem[]>('messages');
    this.messages = Array.isArray(stored) ? stored : [];
    this.historyLoaded = true;
  }

  /**
   * @brief Collects all currently connected WebSocket clients and their attached user metadata.
   * @return Array of ChatOnlineUser objects.
   */
  private getOnlineUsers(): ChatOnlineUser[] {
    const sockets = this.state.getWebSockets();
    const users: ChatOnlineUser[] = [];
    for (const ws of sockets) {
      const meta = ws.deserializeAttachment() as ChatOnlineUser | null;
      if (meta) {
        users.push(meta);
      }
    }
    return users;
  }

  /**
   * @brief Broadcasts a ChatSocketEvent JSON payload to all active WebSocket connections in the room.
   * @param event Event payload to serialize and send.
   */
  private broadcast(event: ChatSocketEvent): void {
    const payload = JSON.stringify(event);
    for (const ws of this.state.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore sockets that are already closing
      }
    }
  }

  /**
   * @brief Handles incoming WebSocket upgrade requests for a room.
   * @param request Incoming HTTP Upgrade request with user metadata headers.
   * @return HTTP 101 Switching Protocols response with client WebSocket.
   */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    await this.ensureHistoryLoaded();

    const url = new URL(request.url);
    const roomId = url.searchParams.get('room') ?? 'general';
    const clientId = crypto.randomUUID();
    const username = request.headers.get('X-Chat-Username') || `guest_${clientId.slice(0, 4)}`;
    const displayName = request.headers.get('X-Chat-DisplayName') || username;
    const isAuthenticated = request.headers.get('X-Chat-Auth') === '1';

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const userMeta: ChatOnlineUser = {
      clientId,
      username,
      displayName,
      isAuthenticated,
    };

    this.state.acceptWebSocket(server, [roomId]);
    server.serializeAttachment(userMeta);

    // Send recent history to the newly connected client
    server.send(JSON.stringify({ type: 'history', messages: this.messages } satisfies ChatSocketEvent));

    // Broadcast updated online presence to everyone in the room
    this.broadcast({ type: 'presence', users: this.getOnlineUsers() });

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Handles incoming WebSocket frames from connected clients (send message or toggle reaction).
   * @param ws Source WebSocket connection.
   * @param raw Raw text or binary message payload.
   */
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    await this.ensureHistoryLoaded();

    let parsed: { type?: string; text?: string; replyTo?: ChatReplyRef; messageId?: string; emoji?: string };
    try {
      parsed = JSON.parse(raw) as {
        type?: string;
        text?: string;
        replyTo?: ChatReplyRef;
        messageId?: string;
        emoji?: string;
      };
    } catch {
      return;
    }

    const meta = (ws.deserializeAttachment() as ChatOnlineUser | null) ?? {
      clientId: 'unknown',
      username: 'guest',
      displayName: 'Guest',
      isAuthenticated: false,
    };

    if (parsed.type === 'react') {
      const messageId = (parsed.messageId ?? '').trim();
      const emoji = (parsed.emoji ?? '').trim().slice(0, 8);
      if (!messageId || !emoji) return;

      const target = this.messages.find((m) => m.id === messageId);
      if (!target) return;

      const reactions: Record<string, string[]> = { ...(target.reactions ?? {}) };
      const existingUsers = new Set(reactions[emoji] ?? []);
      if (existingUsers.has(meta.username)) {
        existingUsers.delete(meta.username);
      } else {
        existingUsers.add(meta.username);
      }

      if (existingUsers.size === 0) {
        delete reactions[emoji];
      } else {
        reactions[emoji] = Array.from(existingUsers);
      }

      target.reactions = reactions;
      await this.state.storage.put('messages', this.messages);
      this.broadcast({ type: 'reaction', messageId, reactions });
      return;
    }

    if (parsed.type !== 'send') return;
    const text = (parsed.text ?? '').trim().slice(0, 1000);
    if (!text) return;

    const tags = this.state.getTags(ws);
    const roomId = tags[0] ?? 'general';

    const replyTo: ChatReplyRef | undefined =
      parsed.replyTo && parsed.replyTo.id
        ? {
            id: String(parsed.replyTo.id).slice(0, 64),
            sender: String(parsed.replyTo.sender ?? '').slice(0, 64),
            username: String(parsed.replyTo.username ?? '').slice(0, 32),
            text: String(parsed.replyTo.text ?? '').slice(0, 140),
          }
        : undefined;

    const msg: ChatMessageItem = {
      id: crypto.randomUUID(),
      roomId,
      sender: meta.displayName,
      username: meta.username,
      text,
      timestamp: new Date().toISOString(),
      ...(replyTo ? { replyTo } : {}),
      reactions: {},
    };

    this.messages = [...this.messages, msg].slice(-MAX_HISTORY_MESSAGES);
    await this.state.storage.put('messages', this.messages);

    this.broadcast({ type: 'message', message: msg });
  }

  /**
   * @brief Broadcasts updated online presence when a client disconnects.
   * @param ws Closing WebSocket connection.
   */
  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // Already closed
    }
    this.broadcast({ type: 'presence', users: this.getOnlineUsers() });
  }

  /**
   * @brief Broadcasts updated online presence when a client socket errors.
   */
  async webSocketError(): Promise<void> {
    this.broadcast({ type: 'presence', users: this.getOnlineUsers() });
  }
}

import { env } from 'cloudflare:test';
import { PROTOCOL_VERSION, saveEnvelopeSchema } from '@averoverse/protocol';
import { describe, expect, it } from 'vitest';

/**
 * Durable Object tests.
 *
 * These exercise the real thing: a 101 upgrade, the hibernation API, the
 * SQLite-backed save and the protocol codec on the way in and out.
 */
function openFarm(playerId: string, handle = 'Khoa') {
  const stub = env.PLAYER_FARM.get(env.PLAYER_FARM.idFromName(playerId));
  return stub.fetch('https://farm/ws', {
    headers: {
      Upgrade: 'websocket',
      'x-av-player-id': playerId,
      'x-av-handle': handle,
    },
  });
}

function nextFrame(ws: WebSocket, predicate: (frame: Record<string, unknown>) => boolean) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for a frame')), 3000);
    const listener = (event: MessageEvent) => {
      const raw = typeof event.data === 'string' ? event.data : '';
      const frame = JSON.parse(raw) as Record<string, unknown>;
      if (!predicate(frame)) return;
      clearTimeout(timer);
      ws.removeEventListener('message', listener);
      resolve(frame);
    };
    ws.addEventListener('message', listener);
  });
}

describe('PlayerFarm Durable Object', () => {
  it('accepts a websocket upgrade and sends a welcome frame', async () => {
    const playerId = crypto.randomUUID();
    const response = await openFarm(playerId);
    expect(response.status).toBe(101);

    const ws = response.webSocket;
    expect(ws).not.toBeNull();
    if (!ws) return;

    ws.accept();
    const welcome = await nextFrame(ws, (frame) => frame.t === 'welcome');

    expect(welcome.playerId).toBe(playerId);
    expect(welcome.handle).toBe('Khoa');
    expect(welcome.v).toBe(PROTOCOL_VERSION);
    expect(saveEnvelopeSchema.safeParse(welcome.save).success).toBe(true);

    ws.close();
  });

  it('answers ping with pong, echoing the sequence', async () => {
    const response = await openFarm(crypto.randomUUID());
    const ws = response.webSocket;
    if (!ws) throw new Error('no websocket');
    ws.accept();

    await nextFrame(ws, (frame) => frame.t === 'welcome');
    ws.send(JSON.stringify({ t: 'ping', v: PROTOCOL_VERSION, seq: 7, clientTime: Date.now() }));

    const pong = await nextFrame(ws, (frame) => frame.t === 'pong');
    expect(pong.seq).toBe(7);
    ws.close();
  });

  it('rejects gameplay actions while no rules are registered', async () => {
    const response = await openFarm(crypto.randomUUID());
    const ws = response.webSocket;
    if (!ws) throw new Error('no websocket');
    ws.accept();

    await nextFrame(ws, (frame) => frame.t === 'welcome');
    ws.send(
      JSON.stringify({
        t: 'action',
        v: PROTOCOL_VERSION,
        seq: 1,
        action: 'garden.harvest',
        payload: {},
        nonce: 'n-1',
      }),
    );

    const reject = await nextFrame(ws, (frame) => frame.t === 'reject');
    expect(reject.code).toBe('unknown_action');
    expect(reject.nonce).toBe('n-1');
    ws.close();
  });

  it('rejects a frame that speaks another protocol version', async () => {
    const response = await openFarm(crypto.randomUUID());
    const ws = response.webSocket;
    if (!ws) throw new Error('no websocket');
    ws.accept();

    await nextFrame(ws, (frame) => frame.t === 'welcome');
    ws.send(JSON.stringify({ t: 'ping', v: 999, seq: 1, clientTime: 0 }));

    const notice = await nextFrame(ws, (frame) => frame.t === 'notice');
    expect(notice.level).toBe('error');
    ws.close();
  });

  it('refuses an upgrade without identity headers', async () => {
    const stub = env.PLAYER_FARM.get(env.PLAYER_FARM.idFromName('anonymous'));
    const response = await stub.fetch('https://farm/ws', {
      headers: { Upgrade: 'websocket' },
    });
    expect(response.status).toBe(401);
  });

  it('returns the persisted save over http', async () => {
    const playerId = crypto.randomUUID();
    const stub = env.PLAYER_FARM.get(env.PLAYER_FARM.idFromName(playerId));

    const first = await stub.fetch('https://farm/snapshot', {
      headers: { 'x-av-player-id': playerId, 'x-av-handle': 'Khoa' },
    });
    expect(first.status).toBe(200);
    const save = (await first.json()) as Record<string, unknown>;
    expect(saveEnvelopeSchema.safeParse(save).success).toBe(true);
    expect(save.playerId).toBe(playerId);

    const second = await stub.fetch('https://farm/snapshot', { headers: {} });
    const again = (await second.json()) as Record<string, unknown>;
    expect(again.playerId).toBe(playerId);
  });
});

describe('Lobby Durable Object', () => {
  it('reports presence and broadcasts a notice', async () => {
    const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
    const presence = await stub.fetch('https://lobby/presence');
    expect(presence.status).toBe(200);

    const broadcast = await stub.fetch('https://lobby/broadcast', {
      method: 'POST',
      body: JSON.stringify({ level: 'info', message: 'season starts soon' }),
    });
    expect(broadcast.status).toBe(200);
    const body = (await broadcast.json()) as { delivered: number };
    expect(body.delivered).toBe(0);
  });

  it('rejects an invalid broadcast body', async () => {
    const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
    const response = await stub.fetch('https://lobby/broadcast', {
      method: 'POST',
      body: JSON.stringify({ level: 'info' }),
    });
    expect(response.status).toBe(400);
  });
});

import { describe, expect, it } from 'vitest';
import {
  decodeClientMessage,
  encodeServerMessage,
  handleSchema,
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
} from '../src/index';

describe('decodeClientMessage', () => {
  it('accepts a well formed hello frame', () => {
    const frame = JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, seq: 0, clientTime: 1000 });
    const result = decodeClientMessage(frame);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.t).toBe('hello');
  });

  it('rejects invalid JSON without throwing', () => {
    const result = decodeClientMessage('{not json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('bad_message');
  });

  it('rejects a frame that speaks another protocol version', () => {
    const frame = JSON.stringify({ t: 'hello', v: 999, seq: 0, clientTime: 1 });
    const result = decodeClientMessage(frame);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('bad_message');
  });

  it('rejects fields that are not in the schema', () => {
    const frame = JSON.stringify({
      t: 'ping',
      v: PROTOCOL_VERSION,
      seq: 1,
      clientTime: 1,
      injected: true,
    });
    expect(decodeClientMessage(frame).ok).toBe(false);
  });

  it('rejects oversized frames before parsing', () => {
    const frame = `{"t":"ping","v":1,"seq":0,"clientTime":1,"pad":"${'x'.repeat(MAX_FRAME_BYTES)}"}`;
    const result = decodeClientMessage(frame);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('frame_too_large');
  });

  it('round-trips a server frame through JSON', () => {
    const encoded = encodeServerMessage({ t: 'notice', message: 'hello' });
    expect(JSON.parse(encoded)).toEqual({ t: 'notice', message: 'hello' });
  });
});

describe('handleSchema', () => {
  it('accepts unicode handles', () => {
    expect(handleSchema.safeParse('Vườn Nhà Khoa').success).toBe(true);
  });

  it('rejects handles starting with punctuation', () => {
    expect(handleSchema.safeParse('-bad').success).toBe(false);
  });

  it('rejects handles shorter than two characters', () => {
    expect(handleSchema.safeParse('a').success).toBe(false);
  });
});

import { silentLogger } from '@averoverse/observability';
import { describe, expect, it, vi } from 'vitest';
import { type EconomyConsumerDeps, handleEconomyMessage } from '../src/consumers/economy';
import { handleTelemetryMessage } from '../src/consumers/telemetry';

const validEconomyJob = {
  kind: 'match.settled' as const,
  playerId: '00000000-0000-4000-8000-000000000001',
  receiptId: 'receipt-1',
  payload: { score: 12 },
};

function economyDeps(overrides: Partial<EconomyConsumerDeps> = {}): EconomyConsumerDeps {
  return {
    claimReceipt: vi.fn(async () => true),
    writeEvent: vi.fn(),
    log: silentLogger,
    ...overrides,
  };
}

describe('economy consumer', () => {
  it('claims the receipt, writes telemetry and acks', async () => {
    const deps = economyDeps();
    const outcome = await handleEconomyMessage(
      { id: 'msg-1', body: validEconomyJob, attempts: 1 },
      deps,
    );

    expect(outcome).toBe('ack');
    expect(deps.claimReceipt).toHaveBeenCalledWith('receipt-1', 'match.settled');
    expect(deps.writeEvent).toHaveBeenCalledOnce();
  });

  it('acks a duplicate instead of applying the effect twice', async () => {
    const writeEvent = vi.fn();
    const deps = economyDeps({ claimReceipt: vi.fn(async () => false), writeEvent });

    const outcome = await handleEconomyMessage(
      { id: 'msg-1', body: validEconomyJob, attempts: 1 },
      deps,
    );

    expect(outcome).toBe('ack');
    expect(writeEvent).not.toHaveBeenCalled();
  });

  it('skips a poison message instead of retrying it forever', async () => {
    const deps = economyDeps();
    const outcome = await handleEconomyMessage(
      { id: 'msg-2', body: { kind: 'match.settled' }, attempts: 5 },
      deps,
    );

    expect(outcome).toBe('skip');
    expect(deps.claimReceipt).not.toHaveBeenCalled();
  });

  it('asks for a retry when the receipt store is unreachable', async () => {
    const deps = economyDeps({
      claimReceipt: vi.fn(async () => {
        throw new Error('D1 unavailable');
      }),
    });

    const outcome = await handleEconomyMessage(
      { id: 'msg-3', body: validEconomyJob, attempts: 1 },
      deps,
    );

    expect(outcome).toBe('retry');
  });
});

describe('telemetry consumer', () => {
  it('forwards a valid event with its sampling dimension', async () => {
    const writeEvent = vi.fn(() => true);
    const outcome = await handleTelemetryMessage(
      {
        id: 'msg-4',
        body: {
          kind: 'gameplay.event',
          name: 'garden.harvest',
          playerId: '00000000-0000-4000-8000-000000000001',
          value: 3,
          receivedAt: 1_700_000_000_000,
        },
        attempts: 1,
      },
      { writeEvent, log: silentLogger },
    );

    expect(outcome).toBe('ack');
    expect(writeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'garden.harvest', dimension: 'garden.harvest' }),
    );
  });

  it('acks even when Analytics Engine is unavailable', async () => {
    const outcome = await handleTelemetryMessage(
      {
        id: 'msg-5',
        body: {
          kind: 'gameplay.event',
          name: 'garden.harvest',
          playerId: null,
          value: 1,
          receivedAt: 1,
        },
        attempts: 1,
      },
      { writeEvent: vi.fn(() => false), log: silentLogger },
    );

    expect(outcome).toBe('ack');
  });

  it('skips malformed telemetry', async () => {
    const outcome = await handleTelemetryMessage(
      { id: 'msg-6', body: { kind: 'gameplay.event' }, attempts: 1 },
      { writeEvent: vi.fn(() => true), log: silentLogger },
    );

    expect(outcome).toBe('skip');
  });
});

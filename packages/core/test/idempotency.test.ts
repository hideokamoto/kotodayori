import { describe, expect, it, vi } from 'vitest';
import {
  IdempotencyInProgressError,
  WebhookRouter,
  createInMemoryIdempotencyStore,
  handleWebhook,
  idempotency,
  type IdempotencyOptions,
  type IdempotencyStore,
  type Logger,
  type WebhookEvent,
} from '../src/index.js';

const TTL_MS = 10_000;
const IN_PROGRESS_TTL_MS = 1_000;

function makeEvent(id = 'evt_1'): WebhookEvent {
  return { id, type: 'test.event', data: { object: {} } };
}

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (error: Error) => void } {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // A store with real I/O may start the handler after the gate rejects.
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function makeLogger() {
  return { warn: vi.fn<Logger['warn']>(), error: vi.fn<Logger['error']>() };
}

function setup(store: IdempotencyStore, overrides: Partial<IdempotencyOptions<WebhookEvent>> = {}) {
  const clock = { now: 0 };
  const logger = makeLogger();
  const router = new WebhookRouter({ logger: makeLogger() });
  router.use(
    idempotency({
      store,
      ttlMs: TTL_MS,
      inProgressTtlMs: IN_PROGRESS_TTL_MS,
      logger,
      now: () => clock.now,
      ...overrides,
    })
  );
  return { router, clock, logger };
}

/**
 * The contract every IdempotencyStore must satisfy, checked through the middleware.
 * Run it against any store implementation.
 */
function describeIdempotencyStoreContract(name: string, createStore: () => IdempotencyStore): void {
  describe(`IdempotencyStore contract: ${name}`, () => {
    it('runs the handler once and skips a completed duplicate', async () => {
      const { router } = setup(createStore());
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      await router.dispatch(makeEvent());
      await router.dispatch(makeEvent());

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('keeps different keys independent', async () => {
      const { router } = setup(createStore());
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      await router.dispatch(makeEvent('evt_1'));
      await router.dispatch(makeEvent('evt_2'));

      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('rethrows the handler error and lets a retry run the handler again', async () => {
      const { router } = setup(createStore());
      const failure = new Error('boom');
      const handler = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
      router.on('test.event', handler);

      await expect(router.dispatch(makeEvent())).rejects.toBe(failure);
      await router.dispatch(makeEvent());
      await router.dispatch(makeEvent());

      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('rejects a concurrent duplicate with IdempotencyInProgressError', async () => {
      const { router } = setup(createStore());
      const gate = deferred();
      const handler = vi.fn(() => gate.promise);
      router.on('test.event', handler);

      const first = router.dispatch(makeEvent());
      const second = router.dispatch(makeEvent());

      await expect(second).rejects.toBeInstanceOf(IdempotencyInProgressError);
      await expect(second).rejects.toMatchObject({ key: 'evt_1' });
      gate.resolve();
      await first;
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('takes over an in-progress record once inProgressTtlMs has passed', async () => {
      const { router, clock } = setup(createStore());
      const gate = deferred();
      const handler = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue(undefined);
      router.on('test.event', handler);

      const first = router.dispatch(makeEvent());
      clock.now = IN_PROGRESS_TTL_MS - 1;
      await expect(router.dispatch(makeEvent())).rejects.toBeInstanceOf(IdempotencyInProgressError);
      clock.now = IN_PROGRESS_TTL_MS;
      await router.dispatch(makeEvent());

      expect(handler).toHaveBeenCalledTimes(2);
      gate.resolve();
      await first;
    });

    it('runs the handler again once ttlMs has passed after completion', async () => {
      const { router, clock } = setup(createStore());
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      await router.dispatch(makeEvent());
      clock.now = TTL_MS - 1;
      await router.dispatch(makeEvent());
      expect(handler).toHaveBeenCalledTimes(1);

      clock.now = TTL_MS;
      await router.dispatch(makeEvent());
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('does not let a late failure of an expired attempt release the newer attempt', async () => {
      const { router, clock } = setup(createStore());
      const firstGate = deferred();
      const secondGate = deferred();
      const handler = vi
        .fn()
        .mockReturnValueOnce(firstGate.promise)
        .mockReturnValueOnce(secondGate.promise)
        .mockResolvedValue(undefined);
      router.on('test.event', handler);

      const first = router.dispatch(makeEvent());
      clock.now = IN_PROGRESS_TTL_MS;
      const second = router.dispatch(makeEvent());

      const failure = new Error('late failure');
      firstGate.reject(failure);
      await expect(first).rejects.toBe(failure);

      await expect(router.dispatch(makeEvent())).rejects.toBeInstanceOf(IdempotencyInProgressError);

      secondGate.resolve();
      await second;
      await router.dispatch(makeEvent());
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('does not let a late success of an expired attempt complete the newer attempt', async () => {
      const { router, clock } = setup(createStore());
      const firstGate = deferred();
      const secondGate = deferred();
      const handler = vi
        .fn()
        .mockReturnValueOnce(firstGate.promise)
        .mockReturnValueOnce(secondGate.promise)
        .mockResolvedValue(undefined);
      router.on('test.event', handler);

      const first = router.dispatch(makeEvent());
      clock.now = IN_PROGRESS_TTL_MS;
      const second = router.dispatch(makeEvent());

      firstGate.resolve();
      await first;

      await expect(router.dispatch(makeEvent())).rejects.toBeInstanceOf(IdempotencyInProgressError);

      const failure = new Error('second attempt failed');
      secondGate.reject(failure);
      await expect(second).rejects.toBe(failure);
      await router.dispatch(makeEvent());
      expect(handler).toHaveBeenCalledTimes(3);
    });
  });
}

describeIdempotencyStoreContract('createInMemoryIdempotencyStore', createInMemoryIdempotencyStore);

describe('idempotency() store failures', () => {
  function failing(method: keyof IdempotencyStore, error: Error): IdempotencyStore {
    const store = createInMemoryIdempotencyStore();
    return {
      acquire: (...args) => store.acquire(...args),
      complete: (...args) => store.complete(...args),
      release: (...args) => store.release(...args),
      [method]: async () => {
        throw error;
      },
    };
  }

  it('fails the dispatch without running the handler when acquire fails', async () => {
    const storeError = new Error('acquire down');
    const { router } = setup(failing('acquire', storeError));
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    await expect(router.dispatch(makeEvent())).rejects.toBe(storeError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('succeeds and logs an error when complete fails', async () => {
    const storeError = new Error('complete down');
    const { router, logger } = setup(failing('complete', storeError));
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    await expect(router.dispatch(makeEvent())).resolves.toBeUndefined();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(expect.any(String), storeError);
  });

  it('throws the handler error and logs the release failure when release fails', async () => {
    const storeError = new Error('release down');
    const handlerError = new Error('handler failed');
    const { router, logger } = setup(failing('release', storeError));
    router.on('test.event', async () => {
      throw handlerError;
    });

    await expect(router.dispatch(makeEvent())).rejects.toBe(handlerError);
    expect(logger.error).toHaveBeenCalledWith(expect.any(String), storeError);
  });
});

describe('idempotency() without a key', () => {
  it.each([
    ['undefined', () => undefined],
    ['an empty string', () => ''],
  ])('runs the handler every time and warns when the key is %s', async (_label, key) => {
    const { router, logger } = setup(createInMemoryIdempotencyStore(), { key });
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    await router.dispatch(makeEvent());
    await router.dispatch(makeEvent());

    expect(handler).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('uses the key function, which receives the event and the context', async () => {
    const store = createInMemoryIdempotencyStore();
    const router = new WebhookRouter<Record<string, WebhookEvent>, { source: string }>();
    router.use(
      idempotency<WebhookEvent, { source: string }>({
        store,
        ttlMs: TTL_MS,
        inProgressTtlMs: IN_PROGRESS_TTL_MS,
        key: (event, context) => `${context.source}:${event.id}`,
      })
    );
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    await router.dispatch(makeEvent(), { source: 'a' });
    await router.dispatch(makeEvent(), { source: 'b' });
    await router.dispatch(makeEvent(), { source: 'a' });

    expect(handler).toHaveBeenCalledTimes(2);
  });
});

describe('idempotency() through handleWebhook', () => {
  const verifier = () => ({ event: makeEvent() });

  it('returns 200 for a completed duplicate without running the handler again', async () => {
    const { router } = setup(createInMemoryIdempotencyStore());
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    const first = await handleWebhook(router, { verifier }, '{}', {});
    const second = await handleWebhook(router, { verifier }, '{}', {});

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('returns 500 for a duplicate that is still in progress', async () => {
    const { router } = setup(createInMemoryIdempotencyStore());
    const gate = deferred();
    router.on('test.event', () => gate.promise);
    const onError = vi.fn();

    const first = handleWebhook(router, { verifier, onError }, '{}', {});
    const second = await handleWebhook(router, { verifier, onError }, '{}', {});

    expect(second.status).toBe(500);
    expect(onError).toHaveBeenCalledWith(expect.any(IdempotencyInProgressError), makeEvent());
    gate.resolve();
    expect((await first).status).toBe(200);
  });
});

describe('idempotency() with fanout', () => {
  it('completes the key under best-effort even when one handler fails', async () => {
    const { router } = setup(createInMemoryIdempotencyStore());
    const failingHandler = vi.fn(async () => {
      throw new Error('one handler failed');
    });
    const okHandler = vi.fn(async () => {});
    router.fanout('test.event', [failingHandler, okHandler], { strategy: 'best-effort', onError: () => {} });

    await router.dispatch(makeEvent());
    await router.dispatch(makeEvent());

    expect(failingHandler).toHaveBeenCalledTimes(1);
    expect(okHandler).toHaveBeenCalledTimes(1);
  });
});

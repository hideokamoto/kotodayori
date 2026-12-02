import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebhookRouter, handleWebhook, type Verifier, type WebhookEvent } from '../src/index.js';

const testEvent: WebhookEvent = {
  id: 'evt_123',
  type: 'test.event',
  data: { object: { id: 'obj_123' } },
};

const okVerifier: Verifier = () => ({ event: testEvent });

describe('handleWebhook', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('dispatches the verified event and returns 200 { received: true }', async () => {
    const router = new WebhookRouter();
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);

    const result = await handleWebhook(router, { verifier: okVerifier }, '{"id":"evt_123"}', {});

    expect(result).toEqual({ status: 200, body: { received: true } });
    expect(handler).toHaveBeenCalledWith(testEvent);
  });

  it('passes the raw body to the verifier untouched (string)', async () => {
    const verifier = vi.fn(okVerifier);
    const rawBody = '{"id":"evt_123",  "type":"test.event"}';

    await handleWebhook(new WebhookRouter(), { verifier }, rawBody, {});

    expect(verifier).toHaveBeenCalledWith(rawBody, expect.any(Object));
  });

  it('passes the raw body to the verifier untouched (Buffer)', async () => {
    const verifier = vi.fn(okVerifier);
    const rawBody = Buffer.from('{"id":"evt_123"}', 'utf8');

    await handleWebhook(new WebhookRouter(), { verifier }, rawBody, {});

    expect(verifier.mock.calls[0]?.[0]).toBe(rawBody);
  });

  it('passes a plain Uint8Array to the verifier untouched and lets it decode with TextDecoder', async () => {
    const rawBody = new TextEncoder().encode('{"id":"evt_こんにちは"}');
    let decoded = '';
    const verifier: Verifier = (payload) => {
      decoded = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
      return { event: testEvent };
    };

    const result = await handleWebhook(new WebhookRouter(), { verifier }, rawBody, {});

    expect(result.status).toBe(200);
    expect(decoded).toBe('{"id":"evt_こんにちは"}');
  });

  it('lowercases header keys before passing them to the verifier', async () => {
    const verifier = vi.fn(okVerifier);

    await handleWebhook(new WebhookRouter(), { verifier }, '{}', {
      'Stripe-Signature': 'sig',
      'X-Custom': undefined,
    });

    expect(verifier).toHaveBeenCalledWith('{}', {
      'stripe-signature': 'sig',
      'x-custom': undefined,
    });
  });

  it.each([
    ['empty string', ''],
    ['whitespace-only string', '  \n\t '],
    ['empty Buffer', Buffer.alloc(0)],
    ['whitespace-only Buffer', Buffer.from('   ', 'utf8')],
  ])('returns 400 without calling the verifier for an %s body', async (_label, rawBody) => {
    const verifier = vi.fn(okVerifier);

    const result = await handleWebhook(new WebhookRouter(), { verifier }, rawBody, {});

    expect(result).toEqual({ status: 400, body: { error: 'Request body cannot be empty' } });
    expect(verifier).not.toHaveBeenCalled();
  });

  it('returns 400 and does not dispatch when the verifier throws', async () => {
    const router = new WebhookRouter();
    const handler = vi.fn(async () => {});
    router.on('test.event', handler);
    const verifier: Verifier = () => {
      throw new Error('Invalid signature');
    };

    const result = await handleWebhook(router, { verifier }, '{}', {});

    expect(result).toEqual({ status: 400, body: { error: 'Verification failed' } });
    expect(handler).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('returns 400 when an async verifier rejects', async () => {
    const verifier: Verifier = async () => {
      throw new Error('Invalid signature');
    };

    const result = await handleWebhook(new WebhookRouter(), { verifier }, '{}', {});

    expect(result).toEqual({ status: 400, body: { error: 'Verification failed' } });
  });

  it('does not call onError when verification fails', async () => {
    const onError = vi.fn();
    const verifier: Verifier = () => {
      throw new Error('Invalid signature');
    };

    await handleWebhook(new WebhookRouter(), { verifier, onError }, '{}', {});

    expect(onError).not.toHaveBeenCalled();
  });

  it('returns 500 and calls onError with the error and event when a handler throws', async () => {
    const router = new WebhookRouter();
    router.on('test.event', async () => {
      throw new Error('Handler failed');
    });
    const onError = vi.fn();

    const result = await handleWebhook(router, { verifier: okVerifier, onError }, '{}', {});

    expect(result).toEqual({ status: 500, body: { error: 'Internal server error' } });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Handler failed' }), testEvent);
  });

  it('wraps non-Error throws into an Error before calling onError', async () => {
    const router = new WebhookRouter();
    router.on('test.event', async () => {
      throw 'string error';
    });
    const onError = vi.fn();

    await handleWebhook(router, { verifier: okVerifier, onError }, '{}', {});

    const [error] = onError.mock.calls[0] ?? [];
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('string error');
  });

  it('still returns 500 when onError itself throws or rejects', async () => {
    const router = new WebhookRouter();
    router.on('test.event', async () => {
      throw new Error('Handler failed');
    });

    const syncThrow = await handleWebhook(
      router,
      {
        verifier: okVerifier,
        onError: () => {
          throw new Error('onError failed');
        },
      },
      '{}',
      {}
    );
    const asyncReject = await handleWebhook(
      router,
      {
        verifier: okVerifier,
        onError: async () => {
          throw new Error('onError failed');
        },
      },
      '{}',
      {}
    );

    expect(syncThrow).toEqual({ status: 500, body: { error: 'Internal server error' } });
    expect(asyncReject).toEqual({ status: 500, body: { error: 'Internal server error' } });
  });

  it('still returns 500 when logging onError failures throws', async () => {
    const router = new WebhookRouter();
    router.on('test.event', async () => {
      throw new Error('Handler failed');
    });
    const logger = {
      warn: vi.fn(),
      error: vi.fn(() => {
        throw new Error('logger failed');
      }),
    };

    const result = await handleWebhook(
      router,
      {
        verifier: okVerifier,
        onError: () => {
          throw new Error('onError failed');
        },
        logger,
      },
      '{}',
      {}
    );

    expect(result).toEqual({ status: 500, body: { error: 'Internal server error' } });
    expect(logger.error).toHaveBeenCalledWith('onError handler failed:', expect.any(Error));
  });

  it('accepts any structural dispatcher, not only WebhookRouter', async () => {
    const dispatch = vi.fn(async () => {});

    const result = await handleWebhook({ dispatch }, { verifier: okVerifier }, '{}', {});

    expect(result.status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith(testEvent);
  });

  describe('logger', () => {
    it('logs verification failures to the injected logger instead of console', async () => {
      const logger = { warn: vi.fn(), error: vi.fn() };
      const verificationError = new Error('Invalid signature');
      const verifier: Verifier = () => {
        throw verificationError;
      };

      await handleWebhook(new WebhookRouter(), { verifier, logger }, '{}', {});

      expect(logger.error).toHaveBeenCalledWith('Webhook verification failed:', verificationError);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('defaults to console.error when no logger is given', async () => {
      const verifier: Verifier = () => {
        throw new Error('Invalid signature');
      };

      await handleWebhook(new WebhookRouter(), { verifier }, '{}', {});

      expect(consoleErrorSpy).toHaveBeenCalledWith('Webhook verification failed:', expect.any(Error));
    });
  });

  describe('context', () => {
    const typedRouter = () => new WebhookRouter<Record<string, WebhookEvent>, { tenant: string }>();

    it('passes the value built by getContext to handlers', async () => {
      const router = typedRouter();
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      const result = await handleWebhook(router, { verifier: okVerifier }, '{"id":"evt_123"}', {}, () => ({
        tenant: 'acme',
      }));

      expect(result).toEqual({ status: 200, body: { received: true } });
      expect(handler).toHaveBeenCalledWith(testEvent, { tenant: 'acme' });
    });

    it('awaits an async getContext', async () => {
      const router = typedRouter();
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      await handleWebhook(router, { verifier: okVerifier }, '{"id":"evt_123"}', {}, async () => ({
        tenant: 'async',
      }));

      expect(handler).toHaveBeenCalledWith(testEvent, { tenant: 'async' });
    });

    it('returns 500 and calls onError when getContext throws, without dispatching', async () => {
      const router = typedRouter();
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);
      const onError = vi.fn();
      const error = new Error('no tenant');

      const result = await handleWebhook(router, { verifier: okVerifier, onError }, '{"id":"evt_123"}', {}, () => {
        throw error;
      });

      expect(result).toEqual({ status: 500, body: { error: 'Internal server error' } });
      expect(handler).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(error, testEvent);
    });

    it('does not call getContext when verification fails', async () => {
      const getContext = vi.fn(() => ({ tenant: 'acme' }));
      const verifier: Verifier = () => {
        throw new Error('bad signature');
      };

      const result = await handleWebhook(typedRouter(), { verifier }, '{"id":"evt_123"}', {}, getContext);

      expect(result.status).toBe(400);
      expect(getContext).not.toHaveBeenCalled();
    });

    it('does not call getContext for an empty body', async () => {
      const getContext = vi.fn(() => ({ tenant: 'acme' }));

      const result = await handleWebhook(typedRouter(), { verifier: okVerifier }, '   ', {}, getContext);

      expect(result.status).toBe(400);
      expect(getContext).not.toHaveBeenCalled();
    });

    it('calls handlers with the event alone when no getContext is given', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);

      await handleWebhook(router, { verifier: okVerifier }, '{"id":"evt_123"}', {});

      expect(handler.mock.calls[0]).toEqual([testEvent]);
    });
  });

  describe('contract', () => {
    it('returns 400 and does not call the verifier when header casings disagree', async () => {
      const verifier = vi.fn(okVerifier);

      const result = await handleWebhook(new WebhookRouter(), { verifier }, '{}', {
        'Stripe-Signature': 'a',
        'stripe-signature': 'b',
      });

      expect(result).toEqual({ status: 400, body: { error: 'Conflicting header values' } });
      expect(verifier).not.toHaveBeenCalled();
    });

    it('calls the verifier when duplicate header casings have the same value', async () => {
      const verifier = vi.fn(okVerifier);

      const result = await handleWebhook(new WebhookRouter(), { verifier }, '{}', {
        'Stripe-Signature': 'a',
        'stripe-signature': 'a',
      });

      expect(result.status).toBe(200);
      expect(verifier).toHaveBeenCalledWith('{}', { 'stripe-signature': 'a' });
    });

    it('returns 400 and does not call the verifier for a plain object body', async () => {
      const verifier = vi.fn(okVerifier);

      const result = await handleWebhook(
        new WebhookRouter(),
        { verifier },
        { hello: 1 } as unknown as string,
        {}
      );

      expect(result).toEqual({
        status: 400,
        body: { error: 'Request body must be a string or Uint8Array' },
      });
      expect(verifier).not.toHaveBeenCalled();
    });

    it('returns 400 when the verified event has no string type', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn(async () => {});
      router.on('test.event', handler);
      const logger = { warn: vi.fn(), error: vi.fn() };

      const missing = await handleWebhook(
        router,
        { verifier: () => ({ event: undefined as unknown as WebhookEvent }), logger },
        '{}',
        {}
      );
      const untyped = await handleWebhook(
        router,
        {
          verifier: () => ({
            event: { id: 'evt', type: 1 as unknown as string, data: { object: {} } },
          }),
          logger,
        },
        '{}',
        {}
      );

      expect(missing).toEqual({ status: 400, body: { error: 'Verification failed' } });
      expect(untyped).toEqual({ status: 400, body: { error: 'Verification failed' } });
      expect(logger.error).toHaveBeenCalledTimes(2);
      expect(handler).not.toHaveBeenCalled();
    });

    it('returns 400 when the logger throws during a verification failure', async () => {
      const logger = {
        warn: vi.fn(),
        error: () => {
          throw new Error('logger down');
        },
      };
      const verifier: Verifier = () => {
        throw new Error('bad signature');
      };

      const result = await handleWebhook(new WebhookRouter(), { verifier, logger }, '{}', {});

      expect(result).toEqual({ status: 400, body: { error: 'Verification failed' } });
    });

    it('passes a thrown non-Error object to onError as the Error cause', async () => {
      const router = new WebhookRouter();
      const thrown = { code: 'NOPE' };
      router.on('test.event', async () => {
        throw thrown;
      });
      const onError = vi.fn();

      const result = await handleWebhook(router, { verifier: okVerifier, onError }, '{}', {});

      expect(result.status).toBe(500);
      const [error] = onError.mock.calls[0] ?? [];
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).cause).toBe(thrown);
    });

    it('returns 200 without an unhandled log when middleware skips next', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger, onUnhandled });
      router.use(async () => {});

      const result = await handleWebhook(router, { verifier: okVerifier, logger }, '{}', {});

      expect(result).toEqual({ status: 200, body: { received: true } });
      expect(onUnhandled).not.toHaveBeenCalled();
      expect(logger.debug).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('returns 200 when best-effort onError handles a handler error', async () => {
      const router = new WebhookRouter();
      router.fanout(
        'test.event',
        [
          async () => {
            throw new Error('nope');
          },
        ],
        {
          strategy: 'best-effort',
          onError: () => {},
        }
      );

      const result = await handleWebhook(router, { verifier: okVerifier }, '{}', {});

      expect(result).toEqual({ status: 200, body: { received: true } });
    });
  });
});

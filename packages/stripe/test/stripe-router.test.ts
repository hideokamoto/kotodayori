import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import StripeSDK from 'stripe';
import {
  StripeWebhookRouter,
  StripeEventMap,
  StripeVerifierRuntimeError,
  createStripeVerifier,
  isStripeSignatureVerificationError,
} from '../src/index.js';
import type Stripe from 'stripe';

/** Mimics Stripe's StripeSignatureVerificationError, which createStripeVerifier rethrows unchanged */
function signatureVerificationError(message: string): Error {
  return Object.assign(new Error(message), { type: 'StripeSignatureVerificationError' });
}

describe('StripeWebhookRouter', () => {
  it('should create an instance with Stripe type safety', () => {
    const router = new StripeWebhookRouter();
    expect(router).toBeInstanceOf(StripeWebhookRouter);
  });

  it('should allow registering handlers for Stripe events', () => {
    const router = new StripeWebhookRouter();

    // This tests type safety - if the event name is invalid, it would be a compile error
    router.on('payment_intent.succeeded', async (event) => {
      // Type inference should work here
      expect(event.type).toBe('payment_intent.succeeded');
    });
  });

  it('should export StripeEventMap type', () => {
    // This is a type-level test - verifying the type is exported
    type TestEventType = StripeEventMap['payment_intent.succeeded'];
    // The type should exist if this compiles
    expect(true).toBe(true);
  });

  it('should accept an injected logger', () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const router = new StripeWebhookRouter({ logger });

    router.on([], vi.fn());

    expect(logger.warn).toHaveBeenCalledWith(
      'WebhookRouter.on(): Empty event array passed. No handlers registered.'
    );
  });

  describe('dispatch()', () => {
    it('should dispatch events to registered handlers', async () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123', amount: 1000 } },
      } as unknown as Stripe.PaymentIntentSucceededEvent;

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should not call handlers for non-matching Stripe events', async () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_456',
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_456' } },
      } as unknown as Stripe.PaymentIntentCanceledEvent;

      await router.dispatch(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should call multiple handlers for the same event type in order', async () => {
      const router = new StripeWebhookRouter();
      const order: number[] = [];

      const handler1 = vi.fn(async () => { order.push(1); });
      const handler2 = vi.fn(async () => { order.push(2); });

      router.on('customer.created', handler1);
      router.on('customer.created', handler2);

      const event = {
        id: 'evt_789',
        type: 'customer.created',
        data: { object: { id: 'cus_123' } },
      } as unknown as Stripe.CustomerCreatedEvent;

      await router.dispatch(event);

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(order).toEqual([1, 2]);
    });
  });

  describe('on() with array syntax', () => {
    it('should register handler for multiple Stripe event types', async () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on(['invoice.paid', 'invoice.payment_failed'], handler);

      const paidEvent = {
        id: 'evt_1',
        type: 'invoice.paid',
        data: { object: { id: 'inv_1' } },
      } as unknown as Stripe.InvoicePaidEvent;

      const failedEvent = {
        id: 'evt_2',
        type: 'invoice.payment_failed',
        data: { object: { id: 'inv_2' } },
      } as unknown as Stripe.InvoicePaymentFailedEvent;

      await router.dispatch(paidEvent);
      expect(handler).toHaveBeenCalledTimes(1);

      await router.dispatch(failedEvent);
      expect(handler).toHaveBeenCalledTimes(2);
    });
  });

  describe('chaining', () => {
    it('should support method chaining with on()', () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn();

      const result = router
        .on('payment_intent.succeeded', handler)
        .on('payment_intent.canceled', handler)
        .on('customer.created', handler);

      expect(result).toBe(router);
    });

    it('should support method chaining with use()', () => {
      const router = new StripeWebhookRouter();
      const middleware = vi.fn(async (_event, next) => { await next(); });
      const handler = vi.fn();

      const result = router
        .use(middleware)
        .on('payment_intent.succeeded', handler);

      expect(result).toBe(router);
    });
  });

  describe('group()', () => {
    it('should register handlers with prefixed Stripe event types', async () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.group('customer.subscription', (group) => {
        group.on('created', handler);
      });

      const event = {
        id: 'evt_sub_1',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_123' } },
      } as unknown as Stripe.CustomerSubscriptionCreatedEvent;

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should handle multiple events in a group', async () => {
      const router = new StripeWebhookRouter();
      const createdHandler = vi.fn().mockResolvedValue(undefined);
      const deletedHandler = vi.fn().mockResolvedValue(undefined);

      router.group('customer.subscription', (group) => {
        group.on('created', createdHandler);
        group.on('deleted', deletedHandler);
      });

      await router.dispatch({
        id: 'evt_1',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_1' } },
      } as unknown as Stripe.CustomerSubscriptionCreatedEvent);

      await router.dispatch({
        id: 'evt_2',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_2' } },
      } as unknown as Stripe.CustomerSubscriptionDeletedEvent);

      expect(createdHandler).toHaveBeenCalledOnce();
      expect(deletedHandler).toHaveBeenCalledOnce();
    });
  });

  describe('middleware', () => {
    it('should execute middleware before Stripe event handlers', async () => {
      const router = new StripeWebhookRouter();
      const order: string[] = [];

      const middleware = vi.fn(async (_event, next) => {
        order.push('middleware-before');
        await next();
        order.push('middleware-after');
      });

      const handler = vi.fn(async () => {
        order.push('handler');
      });

      router.use(middleware);
      router.on('charge.succeeded', handler);

      const event = {
        id: 'evt_charge',
        type: 'charge.succeeded',
        data: { object: { id: 'ch_123', amount: 5000 } },
      } as unknown as Stripe.ChargeSucceededEvent;

      await router.dispatch(event);

      expect(order).toEqual(['middleware-before', 'handler', 'middleware-after']);
    });

    it('should allow middleware to short-circuit dispatch', async () => {
      const router = new StripeWebhookRouter();
      const handler = vi.fn();

      router.use(async (_event, _next) => {
        // Intentionally not calling next() - short-circuit
      });
      router.on('charge.succeeded', handler);

      const event = {
        id: 'evt_charge',
        type: 'charge.succeeded',
        data: { object: { id: 'ch_123' } },
      } as unknown as Stripe.ChargeSucceededEvent;

      await router.dispatch(event);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('fanout()', () => {
    it('should execute multiple handlers in parallel for Stripe events', async () => {
      const router = new StripeWebhookRouter();
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockResolvedValue(undefined);
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('checkout.session.completed', [handler1, handler2, handler3]);

      const event = {
        id: 'evt_cs',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_123' } },
      } as unknown as Stripe.CheckoutSessionCompletedEvent;

      await router.dispatch(event);

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(handler3).toHaveBeenCalledOnce();
    });

    it('should handle errors with best-effort strategy', async () => {
      const router = new StripeWebhookRouter();
      const errors: Error[] = [];

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Handler 2 failed'));
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('refund.created', [handler1, handler2, handler3], {
        strategy: 'best-effort',
        onError: (error) => errors.push(error),
      });

      const event = {
        id: 'evt_refund',
        type: 'refund.created',
        data: { object: { id: 're_123' } },
      } as unknown as Stripe.RefundCreatedEvent;

      await router.dispatch(event);

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(handler3).toHaveBeenCalledOnce();
      expect(errors).toHaveLength(1);
      expect(errors[0]?.message).toBe('Handler 2 failed');
    });
  });

  describe('error handling', () => {
    it('should propagate handler errors', async () => {
      const router = new StripeWebhookRouter();
      const errorMessage = 'Handler processing failed';

      router.on('payment_intent.succeeded', async () => {
        throw new Error(errorMessage);
      });

      const event = {
        id: 'evt_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_err' } },
      } as unknown as Stripe.PaymentIntentSucceededEvent;

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });

    it('should propagate middleware errors', async () => {
      const router = new StripeWebhookRouter();
      const errorMessage = 'Middleware failed';

      router.use(async () => {
        throw new Error(errorMessage);
      });
      router.on('payment_intent.succeeded', vi.fn());

      const event = {
        id: 'evt_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_err' } },
      } as unknown as Stripe.PaymentIntentSucceededEvent;

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });
  });
});

describe('createStripeVerifier', () => {
  const testEvent = {
    id: 'evt_123',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_123' } },
  };

  it('should create a verifier function', () => {
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockResolvedValue(testEvent),
      },
    } as unknown as Stripe;

    const verifier = createStripeVerifier(mockStripe, 'whsec_test');
    expect(typeof verifier).toBe('function');
  });

  it('should call stripe.webhooks.constructEventAsync with correct params', async () => {
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockResolvedValue(testEvent),
      },
    } as unknown as Stripe;

    const verifier = createStripeVerifier(mockStripe, 'whsec_test');
    const payload = JSON.stringify(testEvent);
    const headers = { 'stripe-signature': 'test_sig' };

    const result = await verifier(payload, headers);

    expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
      payload,
      'test_sig',
      'whsec_test'
    );
    expect(result.event).toBe(testEvent);
  });

  it('should work with Buffer payload', async () => {
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockResolvedValue(testEvent),
      },
    } as unknown as Stripe;

    const verifier = createStripeVerifier(mockStripe, 'whsec_test');
    const payload = Buffer.from(JSON.stringify(testEvent));
    const headers = { 'stripe-signature': 'test_sig' };

    const result = await verifier(payload, headers);

    expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
      payload,
      'test_sig',
      'whsec_test'
    );
    expect(result.event).toBe(testEvent);
  });

  it('forwards a missing stripe-signature header to the Stripe SDK', async () => {
    const error = signatureVerificationError('No stripe-signature header value was provided.');
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockRejectedValue(error),
      },
    } as unknown as Stripe;

    const verifier = createStripeVerifier(mockStripe, 'whsec_test');

    await expect(verifier('{}', {})).rejects.toBe(error);
    await expect(verifier('{}', { 'stripe-signature': undefined })).rejects.toBe(error);
    expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith('{}', '', 'whsec_test');
  });

  it('recognizes Stripe signature errors by their type field', () => {
    expect(isStripeSignatureVerificationError(signatureVerificationError('x'))).toBe(true);
    expect(isStripeSignatureVerificationError(new Error('x'))).toBe(false);
  });

  it('should rethrow signature verification errors from constructEventAsync unchanged', async () => {
    const error = signatureVerificationError('Invalid signature');
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockRejectedValue(error),
      },
    } as unknown as Stripe;

    const verifier = createStripeVerifier(mockStripe, 'whsec_test');
    const headers = { 'stripe-signature': 'invalid_sig' };

    await expect(verifier('{}', headers)).rejects.toBe(error);
  });

  describe('edge cases', () => {
    it('should handle empty string payload', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': 'test_sig' };

      const result = await verifier('', headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        '',
        'test_sig',
        'whsec_test'
      );
      expect(result.event).toBe(testEvent);
    });

    it('forwards an empty stripe-signature header to the Stripe SDK', async () => {
      const error = signatureVerificationError('No stripe-signature header value was provided.');
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockRejectedValue(error),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': '' };

      await expect(verifier('{}', headers)).rejects.toBe(error);
      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith('{}', '', 'whsec_test');
    });

    it('should handle signature with whitespace', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': '  t=123,v1=abc  ' };

      await verifier('{}', headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        '{}',
        '  t=123,v1=abc  ',
        'whsec_test'
      );
    });

    it('should return VerifyResult with correct event type', async () => {
      const typedEvent: Stripe.PaymentIntentSucceededEvent = {
        id: 'evt_typed',
        type: 'payment_intent.succeeded',
        object: 'event',
        api_version: '2023-10-16',
        created: 1234567890,
        livemode: false,
        pending_webhooks: 0,
        request: { id: null, idempotency_key: null },
        data: { object: { id: 'pi_typed' } as unknown as Stripe.PaymentIntent },
      };

      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(typedEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': 'test_sig' };

      const result = await verifier('{}', headers);

      expect(result.event).toBe(typedEvent);
      expect(result.event.type).toBe('payment_intent.succeeded');
    });

    it('should handle Stripe webhook secret with special characters', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const specialSecret = 'whsec_test+special/chars=123';
      const verifier = createStripeVerifier(mockStripe, specialSecret);
      const headers = { 'stripe-signature': 'test_sig' };

      await verifier('{}', headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        '{}',
        'test_sig',
        specialSecret
      );
    });

    it('should handle large payload', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const largePayload = JSON.stringify({ data: 'x'.repeat(10000) });
      const headers = { 'stripe-signature': 'test_sig' };

      const result = await verifier(largePayload, headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        largePayload,
        'test_sig',
        'whsec_test'
      );
      expect(result.event).toBe(testEvent);
    });

    it('should handle JSON payload with unicode characters', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const unicodePayload = JSON.stringify({ name: '日本語テスト 🎉' });
      const headers = { 'stripe-signature': 'test_sig' };

      const result = await verifier(unicodePayload, headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        unicodePayload,
        'test_sig',
        'whsec_test'
      );
      expect(result.event).toBe(testEvent);
    });

    it('should handle additional headers without affecting verification', async () => {
      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockResolvedValue(testEvent),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = {
        'stripe-signature': 'test_sig',
        'content-type': 'application/json',
        'x-custom-header': 'custom-value',
      };

      const result = await verifier('{}', headers);

      expect(mockStripe.webhooks.constructEventAsync).toHaveBeenCalledWith(
        '{}',
        'test_sig',
        'whsec_test'
      );
      expect(result.event).toBe(testEvent);
    });

    it('should distinguish timestamp tolerance errors from signature errors', async () => {
      const timestampError = signatureVerificationError(
        'Webhook Error: Timestamp outside the tolerance zone'
      );
      const signatureError = signatureVerificationError(
        'Webhook Error: No signatures found matching the expected signature for payload'
      );

      const mockStripeTimestamp = {
        webhooks: {
          constructEventAsync: vi.fn().mockRejectedValue(timestampError),
        },
      } as unknown as Stripe;

      const mockStripeSignature = {
        webhooks: {
          constructEventAsync: vi.fn().mockRejectedValue(signatureError),
        },
      } as unknown as Stripe;

      const verifierTimestamp = createStripeVerifier(mockStripeTimestamp, 'whsec_test');
      const verifierSignature = createStripeVerifier(mockStripeSignature, 'whsec_test');

      const headers = { 'stripe-signature': 't=0,v1=abc123' };

      // Timestamp error: expired webhook replay
      await expect(verifierTimestamp('{}', headers)).rejects.toBe(timestampError);
      // Signature error: tampered payload or wrong secret
      await expect(verifierSignature('{}', headers)).rejects.toBe(signatureError);
    });

    it('should propagate timestamp-expired errors from Stripe SDK', async () => {
      const expiredError = signatureVerificationError(
        'Webhook Error: Timestamp outside the tolerance zone'
      );

      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockRejectedValue(expiredError),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': 't=0,v1=abc123' };

      // Should propagate the original error from Stripe
      await expect(verifier('{}', headers)).rejects.toBe(expiredError);
    });

    it('should propagate invalid-format signature errors from Stripe SDK', async () => {
      const formatError = signatureVerificationError(
        'Webhook Error: No v1 signature found in the `Stripe-Signature` header'
      );

      const mockStripe = {
        webhooks: {
          constructEventAsync: vi.fn().mockRejectedValue(formatError),
        },
      } as unknown as Stripe;

      const verifier = createStripeVerifier(mockStripe, 'whsec_test');
      const headers = { 'stripe-signature': 'malformed-header' };

      await expect(verifier('{}', headers)).rejects.toBe(formatError);
    });
  });
});

describe('createStripeVerifier: errors other than signature verification', () => {
  const headers = { 'stripe-signature': 't=0,v1=abc123' };

  it('should wrap them in StripeVerifierRuntimeError and keep the original as cause', async () => {
    const original = new TypeError(
      'The "buf1" argument must be an instance of ArrayBuffer, Buffer, TypedArray, or DataView.'
    );
    const mockStripe = {
      webhooks: { constructEventAsync: vi.fn().mockRejectedValue(original) },
    } as unknown as Stripe;

    const error = await createStripeVerifier(mockStripe, 'whsec_test')('{}', headers).catch(
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
    expect(error).toMatchObject({ name: 'StripeVerifierRuntimeError', cause: original });
    expect((error as Error).message).toContain(original.message);
    expect((error as Error).message).toContain('--conditions=worker');
  });

  it('should wrap non-Error rejections', async () => {
    const mockStripe = {
      webhooks: { constructEventAsync: vi.fn().mockRejectedValue('boom') },
    } as unknown as Stripe;

    const error = await createStripeVerifier(mockStripe, 'whsec_test')('{}', headers).catch(
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
    expect(error).toMatchObject({ cause: 'boom' });
    expect((error as Error).message).toContain('boom');
    expect((error as Error).message).toContain(
      'The signature itself was not judged invalid'
    );
    expect((error as Error).message).toContain('--conditions=worker');
    expect((error as Error).message).toContain(
      "the runtime may be incompatible with the Stripe SDK's Node.js build"
    );
  });

  it('should wrap null rejections from the Stripe SDK', async () => {
    const mockStripe = {
      webhooks: { constructEventAsync: vi.fn().mockRejectedValue(null) },
    } as unknown as Stripe;

    const error = await createStripeVerifier(mockStripe, 'whsec_test')('{}', headers).catch(
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
    expect((error as Error).name).toBe('StripeVerifierRuntimeError');
  });

  it('should wrap plain-object rejections that are not Stripe signature errors', async () => {
    const mockStripe = {
      webhooks: {
        constructEventAsync: vi.fn().mockRejectedValue({ type: 'SomeOtherStripeError' }),
      },
    } as unknown as Stripe;

    const error = await createStripeVerifier(mockStripe, 'whsec_test')('{}', headers).catch(
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
  });

  it('should not treat a string rejection as a signature verification error', async () => {
    const mockStripe = {
      webhooks: { constructEventAsync: vi.fn().mockRejectedValue('not-an-object') },
    } as unknown as Stripe;

    const error = await createStripeVerifier(mockStripe, 'whsec_test')('{}', headers).catch(
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
    expect(error).not.toMatchObject({ type: 'StripeSignatureVerificationError' });
  });

  it('should rethrow Stripe signature verification errors unchanged', async () => {
    const signatureError = signatureVerificationError('bad signature');
    const mockStripe = {
      webhooks: { constructEventAsync: vi.fn().mockRejectedValue(signatureError) },
    } as unknown as Stripe;

    await expect(createStripeVerifier(mockStripe, 'whsec_test')('{}', headers)).rejects.toBe(
      signatureError
    );
  });
});

// Uses the real Stripe SDK, so that a change in how it reports errors is caught here
describe('createStripeVerifier with the real Stripe SDK', () => {
  const secret = 'whsec_kotodayori_test';
  const stripe = new StripeSDK('sk_test_kotodayori_not_a_real_key');
  const payload = JSON.stringify({
    id: 'evt_test',
    object: 'event',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_test', object: 'payment_intent' } },
  });

  it('should return the event for a valid signature', async () => {
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });

    const result = await createStripeVerifier(stripe, secret)(payload, {
      'stripe-signature': signature,
    });

    expect(result.event.id).toBe('evt_test');
  });

  it('should rethrow a signature mismatch as StripeSignatureVerificationError', async () => {
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });

    const error = await createStripeVerifier(stripe, secret)(payload.replace('pi_test', 'pi_evil'), {
      'stripe-signature': signature,
    }).catch((err: unknown) => err);

    expect(error).not.toBeInstanceOf(StripeVerifierRuntimeError);
    expect(error).toMatchObject({ type: 'StripeSignatureVerificationError' });
  });

  it('should wrap a crypto failure (as on StackBlitz WebContainers) in StripeVerifierRuntimeError', async () => {
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    const original = crypto.timingSafeEqual;
    const failure = new TypeError(
      'The "buf1" argument must be an instance of ArrayBuffer, Buffer, TypedArray, or DataView.'
    );
    crypto.timingSafeEqual = () => {
      throw failure;
    };
    syncBuiltinESMExports();

    try {
      const error = await createStripeVerifier(stripe, secret)(payload, {
        'stripe-signature': signature,
      }).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(StripeVerifierRuntimeError);
      expect(error).toMatchObject({ cause: failure });
    } finally {
      crypto.timingSafeEqual = original;
      syncBuiltinESMExports();
    }
  });
});

describe('createStripeVerifier Stripe SDK version warning', () => {
  async function loadFreshModule() {
    vi.resetModules();
    return import('../src/index.js');
  }

  function stripeWithVersion(version: unknown): Stripe {
    return {
      VERSION: version,
      webhooks: { constructEventAsync: vi.fn() },
    } as unknown as Stripe;
  }

  it('warns once per process for an unsupported Stripe SDK (older than v23)', async () => {
    const { createStripeVerifier: create } = await loadFreshModule();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      create(stripeWithVersion('22.2.0'), 'whsec_test');
      create(stripeWithVersion('17.0.0'), 'whsec_test');

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('Stripe SDK v22.2.0');
      expect(warn.mock.calls[0][0]).toContain('requires stripe >= 23.0.0');
      // This is the major release that raised the minimum, so it is no longer a forward-looking notice
      expect(warn.mock.calls[0][0]).not.toContain('next major');
      expect(warn.mock.calls[0][0]).not.toContain('deprecated');
    } finally {
      warn.mockRestore();
    }
  });

  it('declares a stripe peer dependency whose floor matches the runtime minimum', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      peerDependencies: Record<string, string>;
    };
    expect(pkg.peerDependencies['stripe']).toBe('>=23.0.0');
  });

  it.each([['23.0.0'], ['24.1.0'], [undefined], ['not-a-version']])(
    'does not warn for VERSION %s',
    async (version) => {
      const { createStripeVerifier: create } = await loadFreshModule();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        create(stripeWithVersion(version), 'whsec_test');
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    }
  );

  it('does not warn for a real Stripe SDK v23 instance', async () => {
    const { createStripeVerifier: create } = await loadFreshModule();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      create(new StripeSDK('sk_test_dummy'), 'whsec_test');
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

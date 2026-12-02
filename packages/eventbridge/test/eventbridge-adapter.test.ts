import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { EventBridgeEvent, Context } from 'aws-lambda';
import { eventBridgeAdapter } from '../src/index.js';
import { WebhookRouter, type WebhookEvent } from '@kotodayori/core';

describe('eventBridgeAdapter', () => {
  let mockContext: Context;
  let router: WebhookRouter;

  beforeEach(() => {
    mockContext = {
      callbackWaitsForEmptyEventLoop: false,
      functionName: 'test',
      functionVersion: '1',
      invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:test',
      memoryLimitInMB: '128',
      awsRequestId: 'test-request-id',
      logGroupName: '/aws/lambda/test',
      logStreamName: '2021/01/01/[$LATEST]test',
      getRemainingTimeInMillis: () => 30000,
      done: vi.fn(),
      fail: vi.fn(),
      succeed: vi.fn(),
    };

    router = new WebhookRouter();
  });

  it('should return a Lambda handler function', () => {
    const handler = eventBridgeAdapter(router);
    expect(typeof handler).toBe('function');
  });

  it('should call handlers for matching event type', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = eventBridgeAdapter(router);

    const event: EventBridgeEvent<string, unknown> = {
      version: '0',
      id: 'evt_123',
      'detail-type': 'payment_intent.succeeded',
      source: 'stripe',
      account: '123456789012',
      time: '2021-01-01T00:00:00Z',
      region: 'us-east-1',
      resources: [],
      detail: {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      },
    };

    await lambdaHandler(event, mockContext);

    expect(handler).toHaveBeenCalledOnce();
  });

  it('should extract event from detail field', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('invoice.paid', handler);

    const lambdaHandler = eventBridgeAdapter(router);

    const stripeEvent = {
      id: 'evt_456',
      type: 'invoice.paid',
      data: { object: { id: 'inv_123', amount_paid: 1000 } },
    };

    const event: EventBridgeEvent<string, unknown> = {
      version: '0',
      id: 'test-id',
      'detail-type': 'invoice.paid',
      source: 'stripe',
      account: '123456789012',
      time: '2021-01-01T00:00:00Z',
      region: 'us-east-1',
      resources: [],
      detail: stripeEvent,
    };

    await lambdaHandler(event, mockContext);

    expect(handler).toHaveBeenCalledWith(stripeEvent, expect.objectContaining({ context: mockContext }));
  });

  it('should not call handlers for non-matching events', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = eventBridgeAdapter(router);

    const event: EventBridgeEvent<string, unknown> = {
      version: '0',
      id: 'evt_789',
      'detail-type': 'invoice.paid',
      source: 'stripe',
      account: '123456789012',
      time: '2021-01-01T00:00:00Z',
      region: 'us-east-1',
      resources: [],
      detail: {
        id: 'evt_789',
        type: 'invoice.paid',
        data: { object: { id: 'inv_789' } },
      },
    };

    await lambdaHandler(event, mockContext);

    expect(handler).not.toHaveBeenCalled();
  });

  it('should call custom onError handler when provided', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
    const onError = vi.fn();
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = eventBridgeAdapter(router, { onError });

    const event: EventBridgeEvent<string, unknown> = {
      version: '0',
      id: 'evt_123',
      'detail-type': 'payment_intent.succeeded',
      source: 'stripe',
      account: '123456789012',
      time: '2021-01-01T00:00:00Z',
      region: 'us-east-1',
      resources: [],
      detail: {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      },
    };

    await expect(lambdaHandler(event, mockContext)).rejects.toThrow('Handler error');
    expect(onError).toHaveBeenCalled();
  });

  describe('error handling', () => {
    it('should throw error without onError handler', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Handler failed'));
      router.on('payment_intent.succeeded', handler);

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_err_1',
        'detail-type': 'payment_intent.succeeded',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_err_1',
          type: 'payment_intent.succeeded',
          data: { object: { id: 'pi_err_1' } },
        },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow('Handler failed');
    });

    it('should convert non-Error thrown values to Error', async () => {
      const handler = vi.fn().mockRejectedValue('string error');
      const onError = vi.fn();
      router.on('payment_intent.succeeded', handler);

      const lambdaHandler = eventBridgeAdapter(router, { onError });

      const webhookEvent = {
        id: 'evt_str_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_str_err' } },
      };

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_str_err',
        'detail-type': 'payment_intent.succeeded',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: webhookEvent,
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow('string error');
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'string error', cause: 'string error' }),
        webhookEvent
      );
    });

    it('should pass webhook event to onError callback', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Test error'));
      const onError = vi.fn();
      router.on('invoice.paid', handler);

      const lambdaHandler = eventBridgeAdapter(router, { onError });

      const webhookEvent = {
        id: 'evt_webhook',
        type: 'invoice.paid',
        data: { object: { id: 'inv_123', amount: 5000 } },
      };

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_eb',
        'detail-type': 'invoice.paid',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: webhookEvent,
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow('Test error');
      expect(onError).toHaveBeenCalledWith(
        expect.any(Error),
        webhookEvent
      );
    });
  });

  describe('edge cases', () => {
    it('should handle events with no registered handlers gracefully', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_no_handler',
        'detail-type': 'unregistered.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_no_handler',
          type: 'unregistered.event',
          data: { object: {} },
        },
      };

      await expect(lambdaHandler(event, mockContext)).resolves.toBeUndefined();
    });

    it('should throw error when detail field is null', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_null_detail',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: null,
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: must be an object'
      );
      expect(handler).not.toHaveBeenCalled();
    });

    it('should reject a non-object detail', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event = {
        version: '0',
        id: 'evt_string_detail',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: 'not-an-object',
      } as unknown as EventBridgeEvent<string, unknown>;

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: must be an object'
      );
    });

    it('should reject detail missing a string id', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_bad_id',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { type: 'test.event', data: { object: {} } },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "id" field'
      );
    });

    it('should reject detail whose id is not a string', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_numeric_id',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 12345, type: 'test.event', data: { object: {} } },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "id" field'
      );
    });

    it('should reject detail whose id is an empty string', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_empty_id',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: '', type: 'test.event', data: { object: {} } },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "id" field'
      );
    });

    it('should reject detail missing a string type', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_bad_type',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 'evt_bad_type', data: { object: {} } },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "type" field'
      );
    });

    it('should reject detail whose type is not a string', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_non_string_type',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 'evt_non_string_type', type: 99, data: { object: {} } },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "type" field'
      );
    });

    it('should reject detail with null data', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_bad_data',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 'evt_bad_data', type: 'test.event', data: null },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "data" field'
      );
    });

    it('should reject detail whose data is not an object', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_string_data',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 'evt_string_data', type: 'test.event', data: 'not-an-object' },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "data" field'
      );
    });

    it('should reject detail with no data property', async () => {
      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_no_data',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: { id: 'evt_no_data', type: 'test.event' },
      };

      await expect(lambdaHandler(event, mockContext)).rejects.toThrow(
        'Invalid event detail: missing or invalid "data" field'
      );
    });

    it('should handle multiple handlers for the same event', async () => {
      const order: number[] = [];
      const handler1 = vi.fn(async () => { order.push(1); });
      const handler2 = vi.fn(async () => { order.push(2); });

      router.on('customer.created', handler1);
      router.on('customer.created', handler2);

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_multi',
        'detail-type': 'customer.created',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_multi',
          type: 'customer.created',
          data: { object: { id: 'cus_multi' } },
        },
      };

      await lambdaHandler(event, mockContext);

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(order).toEqual([1, 2]);
    });

    it('should handle empty resources array', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('charge.captured', handler);

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_empty_res',
        'detail-type': 'charge.captured',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_empty_res',
          type: 'charge.captured',
          data: { object: { id: 'ch_123' } },
        },
      };

      await lambdaHandler(event, mockContext);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should handle detail with nested objects', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('checkout.session.completed', handler);

      const lambdaHandler = eventBridgeAdapter(router);

      const complexDetail = {
        id: 'evt_complex',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_123',
            customer: { id: 'cus_456', email: 'test@example.com' },
            line_items: [
              { id: 'li_1', price: { unit_amount: 1000 } },
              { id: 'li_2', price: { unit_amount: 2000 } },
            ],
            metadata: { order_id: 'ord_789' },
          },
        },
      };

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_complex',
        'detail-type': 'checkout.session.completed',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: complexDetail,
      };

      await lambdaHandler(event, mockContext);

      expect(handler).toHaveBeenCalledWith(complexDetail, expect.objectContaining({ context: mockContext }));
    });
  });

  describe('middleware integration', () => {
    it('should execute middleware before handlers', async () => {
      const order: string[] = [];

      router.use(async (_event, next) => {
        order.push('middleware-before');
        await next();
        order.push('middleware-after');
      });

      router.on('subscription_schedule.created', async () => {
        order.push('handler');
      });

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_mw',
        'detail-type': 'subscription_schedule.created',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_mw',
          type: 'subscription_schedule.created',
          data: { object: { id: 'ss_123' } },
        },
      };

      await lambdaHandler(event, mockContext);

      expect(order).toEqual(['middleware-before', 'handler', 'middleware-after']);
    });

    it('should allow middleware to short-circuit', async () => {
      const handler = vi.fn();

      router.use(async (_event, _next) => {
        // Not calling next - short-circuit
      });
      router.on('payment_method.attached', handler);

      const lambdaHandler = eventBridgeAdapter(router);

      const event: EventBridgeEvent<string, unknown> = {
        version: '0',
        id: 'evt_short',
        'detail-type': 'payment_method.attached',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail: {
          id: 'evt_short',
          type: 'payment_method.attached',
          data: { object: { id: 'pm_123' } },
        },
      };

      await lambdaHandler(event, mockContext);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('per-invocation context', () => {
    const webhookEvent = {
      id: 'evt_ctx',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_ctx' } },
    };
    const eventBridgeEvent: EventBridgeEvent<string, unknown> = {
      version: '0',
      id: 'eb_ctx',
      'detail-type': 'payment_intent.succeeded',
      source: 'stripe',
      account: '123456789012',
      time: '2021-01-01T00:00:00Z',
      region: 'us-east-1',
      resources: [],
      detail: webhookEvent,
    };

    it('should pass { event, context } to handlers by default', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('payment_intent.succeeded', handler);

      await eventBridgeAdapter(router)(eventBridgeEvent, mockContext);

      expect(handler).toHaveBeenCalledWith(webhookEvent, {
        event: eventBridgeEvent,
        context: mockContext,
      });
    });

    it('should pass the value built by createContext(event, context) to handlers', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const typedRouter = new WebhookRouter<Record<string, WebhookEvent>, { requestId: string }>();
      typedRouter.on('payment_intent.succeeded', handler);
      const createContext = vi.fn(async (_event: EventBridgeEvent<string, unknown>, context: Context) => ({
        requestId: context.awsRequestId,
      }));

      await eventBridgeAdapter(typedRouter, { createContext })(eventBridgeEvent, mockContext);

      expect(createContext).toHaveBeenCalledWith(eventBridgeEvent, mockContext);
      expect(handler).toHaveBeenCalledWith(webhookEvent, { requestId: 'test-request-id' });
    });

    it('should call onError and rethrow when createContext throws', async () => {
      const contextError = new Error('boom');
      const handler = vi.fn().mockResolvedValue(undefined);
      const onError = vi.fn();
      const typedRouter = new WebhookRouter<Record<string, WebhookEvent>, { requestId: string }>();
      typedRouter.on('payment_intent.succeeded', handler);

      const run = eventBridgeAdapter(typedRouter, {
        onError,
        createContext: () => {
          throw contextError;
        },
      });

      await expect(run(eventBridgeEvent, mockContext)).rejects.toBe(contextError);
      expect(handler).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(contextError, webhookEvent);
    });
  });

  describe('detail shape and onError', () => {
    function bridgeEvent(detail: unknown): EventBridgeEvent<string, unknown> {
      return {
        version: '0',
        id: 'evt_bridge',
        'detail-type': 'test.event',
        source: 'stripe',
        account: '123456789012',
        time: '2021-01-01T00:00:00Z',
        region: 'us-east-1',
        resources: [],
        detail,
      };
    }

    const validDetail = {
      id: 'evt_ok',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_ok' } },
    };

    it('should reject structural failures without calling onError', async () => {
      const onError = vi.fn();
      const handler = vi.fn();
      router.on('test.event', handler);
      const lambdaHandler = eventBridgeAdapter(router, { onError });
      const details = [
        { type: 'test.event', data: { object: {} } },
        { id: 'evt_bad_type', data: { object: {} } },
        { id: 'evt_bad_type', type: 99, data: { object: {} } },
        { id: 'evt_null_data', type: 'test.event', data: null },
        { id: 'evt_empty_data', type: 'test.event', data: {} },
        { id: 'evt_array_data', type: 'test.event', data: [] },
      ];

      for (const detail of details) {
        await expect(lambdaHandler(bridgeEvent(detail), mockContext)).rejects.toThrow(
          'Invalid event detail:'
        );
      }
      expect(onError).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it('should dispatch when data.object is null', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);
      const detail = {
        id: 'evt_null_object',
        type: 'test.event',
        data: { object: null },
      };

      await eventBridgeAdapter(router)(bridgeEvent(detail), mockContext);

      expect(handler).toHaveBeenCalledWith(
        detail,
        expect.objectContaining({ context: mockContext })
      );
    });

    it('should await onError when a handler fails', async () => {
      const handlerError = new Error('Handler error');
      router.on('payment_intent.succeeded', async () => {
        throw handlerError;
      });
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const onError = vi.fn(() => gate);
      const pending = eventBridgeAdapter(router, { onError })(bridgeEvent(validDetail), mockContext);
      const settled = vi.fn();
      void pending.then(settled, settled);

      await vi.waitFor(() => {
        expect(onError).toHaveBeenCalledOnce();
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(settled).not.toHaveBeenCalled();

      release();
      await expect(pending).rejects.toBe(handlerError);
    });

    it('should await onError when createContext fails', async () => {
      const contextError = new Error('context failed');
      const typedRouter = new WebhookRouter<Record<string, WebhookEvent>, { requestId: string }>();
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const onError = vi.fn(() => gate);
      const pending = eventBridgeAdapter(typedRouter, {
        onError,
        createContext: () => {
          throw contextError;
        },
      })(bridgeEvent(validDetail), mockContext);
      const settled = vi.fn();
      void pending.then(settled, settled);

      await vi.waitFor(() => {
        expect(onError).toHaveBeenCalledOnce();
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(settled).not.toHaveBeenCalled();

      release();
      await expect(pending).rejects.toBe(contextError);
    });

    it('should reject with the error thrown by async onError', async () => {
      const onErrorFailure = new Error('onError failed');
      router.on('payment_intent.succeeded', async () => {
        throw new Error('Handler error');
      });
      const onError = vi.fn(async () => {
        throw onErrorFailure;
      });

      await expect(
        eventBridgeAdapter(router, { onError })(bridgeEvent(validDetail), mockContext)
      ).rejects.toBe(onErrorFailure);
      expect(onError).toHaveBeenCalledOnce();
    });
  });
});

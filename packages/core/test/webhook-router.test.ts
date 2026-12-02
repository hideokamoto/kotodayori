import { describe, it, expect, vi, afterEach } from 'vitest';
import { WebhookRouter, consoleLogger, silentLogger, dispatchWithContext, contextProvider, type DefaultEventMap, type FanoutStrategy, type Logger, type WebhookEvent } from '../src/index.js';

describe('WebhookRouter', () => {
  describe('instantiation', () => {
    it('should create a new instance', () => {
      const router = new WebhookRouter();
      expect(router).toBeInstanceOf(WebhookRouter);
    });
  });

  describe('on()', () => {
    it('should register a handler for a single event type', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      const result = router.on('payment_intent.succeeded', handler);

      // Should return this for chaining
      expect(result).toBe(router);
    });

    it('should allow chaining multiple on() calls', () => {
      const router = new WebhookRouter();
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      const result = router
        .on('payment_intent.succeeded', handler1)
        .on('payment_intent.canceled', handler2);

      expect(result).toBe(router);
    });
  });

  describe('dispatch()', () => {
    it('should call the registered handler for matching event type', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should log at debug level when no handlers are registered for the event type', async () => {
      const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger });

      await router.dispatch({
        id: 'evt_unhandled',
        type: 'payment_intent.canceled',
        data: { object: {} },
      });

      expect(logger.debug).toHaveBeenCalledWith(
        'No handlers registered for event type "payment_intent.canceled" (id: evt_unhandled)'
      );
      expect(logger.info).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('should not log when a handler is registered for the event type', async () => {
      const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger });
      router.on('payment_intent.succeeded', vi.fn());

      await router.dispatch({
        id: 'evt_handled',
        type: 'payment_intent.succeeded',
        data: { object: {} },
      });

      expect(logger.debug).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('should call onUnhandled when no handlers are registered for the event type', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const router = new WebhookRouter({ logger: silentLogger, onUnhandled });

      const event = { id: 'evt_u1', type: 'unhandled.type', data: { object: { a: 1 } } };
      await router.dispatch(event);

      expect(onUnhandled).toHaveBeenCalledOnce();
      expect(onUnhandled).toHaveBeenCalledWith(event);
    });

    it('should not call onUnhandled when a handler is registered', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const router = new WebhookRouter({ logger: silentLogger, onUnhandled });
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('payment_intent.succeeded', handler);

      await router.dispatch({ id: 'evt_u2', type: 'payment_intent.succeeded', data: { object: {} } });

      expect(handler).toHaveBeenCalledOnce();
      expect(onUnhandled).not.toHaveBeenCalled();
    });

    it('should still log when onUnhandled is provided', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const logger: Logger = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger, onUnhandled });

      await router.dispatch({ id: 'evt_u3', type: 'unhandled.type', data: { object: {} } });

      expect(logger.debug).toHaveBeenCalledWith(
        'No handlers registered for event type "unhandled.type" (id: evt_u3)'
      );
      expect(onUnhandled).toHaveBeenCalledOnce();
    });

    it('should forward the dispatch context to onUnhandled', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const router = new WebhookRouter<DefaultEventMap, { requestId: string }>({
        logger: silentLogger,
        onUnhandled,
      });

      const event = { id: 'evt_u4', type: 'unhandled.type', data: { object: {} } };
      await router.dispatch(event, { requestId: 'req_1' });

      expect(onUnhandled).toHaveBeenCalledWith(event, { requestId: 'req_1' });
    });

    it('should propagate errors thrown by onUnhandled to the dispatch caller', async () => {
      const onUnhandled = vi.fn().mockRejectedValue(new Error('unhandled sink failed'));
      const router = new WebhookRouter({ logger: silentLogger, onUnhandled });

      await expect(
        router.dispatch({ id: 'evt_u5', type: 'unhandled.type', data: { object: {} } })
      ).rejects.toThrow('unhandled sink failed');
    });

    it('should fall back to info, then warn, for loggers without debug', async () => {
      const infoOnly: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const infoRouter = new WebhookRouter({ logger: infoOnly });

      await infoRouter.dispatch({ id: 'evt_1', type: 'a.b', data: { object: {} } });

      expect(infoOnly.info).toHaveBeenCalledWith(
        'No handlers registered for event type "a.b" (id: evt_1)'
      );
      expect(infoOnly.warn).not.toHaveBeenCalled();

      const minimal: Logger = { warn: vi.fn(), error: vi.fn() };
      const minimalRouter = new WebhookRouter({ logger: minimal });

      await minimalRouter.dispatch({ id: 'evt_2', type: 'c.d', data: { object: {} } });

      expect(minimal.warn).toHaveBeenCalledWith(
        'No handlers registered for event type "c.d" (id: evt_2)'
      );
    });

    it('should not call handlers for non-matching event types', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should call multiple handlers for the same event type', async () => {
      const router = new WebhookRouter();
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockResolvedValue(undefined);

      router.on('payment_intent.succeeded', handler1);
      router.on('payment_intent.succeeded', handler2);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
    });

    it('should handle events with no registered handlers gracefully', async () => {
      const router = new WebhookRouter();

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      // Should not throw
      await expect(router.dispatch(event)).resolves.toBeUndefined();
    });
  });

  describe('on() with array of events', () => {
    it('should register a handler for multiple event types', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on(['invoice.paid', 'invoice.payment_failed'], handler);

      const paidEvent = {
        id: 'evt_123',
        type: 'invoice.paid',
        data: { object: { id: 'inv_123' } },
      };

      const failedEvent = {
        id: 'evt_456',
        type: 'invoice.payment_failed',
        data: { object: { id: 'inv_456' } },
      };

      await router.dispatch(paidEvent);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(paidEvent);

      await router.dispatch(failedEvent);
      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenLastCalledWith(failedEvent);
    });

    it('should not call handler for event types not in the array', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on(['invoice.paid', 'invoice.payment_failed'], handler);

      const otherEvent = {
        id: 'evt_789',
        type: 'invoice.created',
        data: { object: { id: 'inv_789' } },
      };

      await router.dispatch(otherEvent);
      expect(handler).not.toHaveBeenCalled();
    });

    it('should allow chaining with array syntax', () => {
      const router = new WebhookRouter();
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      const result = router
        .on(['invoice.paid', 'invoice.payment_failed'], handler1)
        .on('payment_intent.succeeded', handler2);

      expect(result).toBe(router);
    });
  });

  describe('use() middleware', () => {
    it('should execute middleware before handlers', async () => {
      const router = new WebhookRouter();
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
      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(order).toEqual(['middleware-before', 'handler', 'middleware-after']);
      expect(middleware).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledOnce();
    });

    it('should execute multiple middlewares in order', async () => {
      const router = new WebhookRouter();
      const order: string[] = [];

      router.use(async (_event, next) => {
        order.push('middleware1-before');
        await next();
        order.push('middleware1-after');
      });

      router.use(async (_event, next) => {
        order.push('middleware2-before');
        await next();
        order.push('middleware2-after');
      });

      router.on('payment_intent.succeeded', async () => {
        order.push('handler');
      });

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(order).toEqual([
        'middleware1-before',
        'middleware2-before',
        'handler',
        'middleware2-after',
        'middleware1-after',
      ]);
    });

    it('should allow middleware to short-circuit by not calling next', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      router.use(async (_event, _next) => {
        // Intentionally not calling next()
      });

      router.on('payment_intent.succeeded', handler);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should allow chaining use() calls', () => {
      const router = new WebhookRouter();
      const middleware1 = vi.fn();
      const middleware2 = vi.fn();

      const result = router
        .use(middleware1)
        .use(middleware2);

      expect(result).toBe(router);
    });
  });

  describe('route() nested router', () => {
    it('should mount a nested router with a prefix', async () => {
      const router = new WebhookRouter();
      const subscriptions = new WebhookRouter();

      const handler = vi.fn().mockResolvedValue(undefined);
      subscriptions.on('created', handler);

      router.route('customer.subscription', subscriptions);

      const event = {
        id: 'evt_123',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_123' } },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should support multiple handlers in nested router', async () => {
      const router = new WebhookRouter();
      const subscriptions = new WebhookRouter();

      const createdHandler = vi.fn().mockResolvedValue(undefined);
      const updatedHandler = vi.fn().mockResolvedValue(undefined);

      subscriptions.on('created', createdHandler);
      subscriptions.on('updated', updatedHandler);

      router.route('customer.subscription', subscriptions);

      await router.dispatch({
        id: 'evt_1',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_1' } },
      });

      await router.dispatch({
        id: 'evt_2',
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_2' } },
      });

      expect(createdHandler).toHaveBeenCalledOnce();
      expect(updatedHandler).toHaveBeenCalledOnce();
    });

    it('should allow chaining route() calls', () => {
      const router = new WebhookRouter();
      const sub1 = new WebhookRouter();
      const sub2 = new WebhookRouter();

      const result = router
        .route('customer.subscription', sub1)
        .route('invoice', sub2);

      expect(result).toBe(router);
    });
  });

  describe('group() syntax', () => {
    it('should register handlers with prefixed event types', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.group('payment_intent', (group) => {
        group.on('succeeded', handler);
      });

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should support multiple handlers in group', async () => {
      const router = new WebhookRouter();
      const succeededHandler = vi.fn().mockResolvedValue(undefined);
      const canceledHandler = vi.fn().mockResolvedValue(undefined);

      router.group('payment_intent', (group) => {
        group.on('succeeded', succeededHandler);
        group.on('canceled', canceledHandler);
      });

      await router.dispatch({
        id: 'evt_1',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_1' } },
      });

      await router.dispatch({
        id: 'evt_2',
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_2' } },
      });

      expect(succeededHandler).toHaveBeenCalledOnce();
      expect(canceledHandler).toHaveBeenCalledOnce();
    });

    it('should support array syntax in group', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.group('payment_intent', (group) => {
        group.on(['requires_action', 'requires_payment_method'], handler);
      });

      await router.dispatch({
        id: 'evt_1',
        type: 'payment_intent.requires_action',
        data: { object: { id: 'pi_1' } },
      });

      await router.dispatch({
        id: 'evt_2',
        type: 'payment_intent.requires_payment_method',
        data: { object: { id: 'pi_2' } },
      });

      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('should allow chaining group() calls', () => {
      const router = new WebhookRouter();

      const result = router
        .group('payment_intent', () => {})
        .group('invoice', () => {});

      expect(result).toBe(router);
    });
  });

  describe('fanout() parallel handlers', () => {
    it('should execute multiple handlers in parallel', async () => {
      const router = new WebhookRouter();
      const order: string[] = [];

      const handler1 = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push('handler1');
      });

      const handler2 = vi.fn(async () => {
        order.push('handler2');
      });

      const handler3 = vi.fn(async () => {
        order.push('handler3');
      });

      router.fanout('payment_intent.succeeded', [handler1, handler2, handler3]);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      // All handlers should be called
      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(handler3).toHaveBeenCalledOnce();

      // Verify parallel execution: handler2 and handler3 complete before handler1
      // because handler1 has a 10ms delay
      expect(order).toHaveLength(3);
      expect(order[2]).toBe('handler1'); // handler1 completes last due to delay
      expect(order.slice(0, 2)).toContain('handler2');
      expect(order.slice(0, 2)).toContain('handler3');
    });

    it('defaults fanout to all-or-nothing when a handler rejects', async () => {
      const router = new WebhookRouter();
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Default strategy should fail fast'));

      router.fanout('payment_intent.succeeded', [handler1, handler2]);

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await expect(router.dispatch(event)).rejects.toThrow('Default strategy should fail fast');
    });

    it('should handle errors in fanout with all-or-nothing strategy', async () => {
      const router = new WebhookRouter();

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Handler error'));
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [handler1, handler2, handler3], {
        strategy: 'all-or-nothing',
      });

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await expect(router.dispatch(event)).rejects.toThrow('Handler error');
    });

    it('should continue on errors with best-effort strategy', async () => {
      const router = new WebhookRouter();
      const errors: Error[] = [];

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Handler error'));
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [handler1, handler2, handler3], {
        strategy: 'best-effort',
        onError: (error) => errors.push(error),
      });

      const event = {
        id: 'evt_123',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_123' } },
      };

      await router.dispatch(event);

      // All handlers should be called
      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(handler3).toHaveBeenCalledOnce();

      // Error should be captured
      expect(errors).toHaveLength(1);
      expect(errors[0]?.message).toBe('Handler error');
    });

    it('should allow chaining fanout() calls', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      const result = router
        .fanout('payment_intent.succeeded', [handler])
        .fanout('payment_intent.canceled', [handler]);

      expect(result).toBe(router);
    });

    it('should handle empty handlers array', async () => {
      const router = new WebhookRouter();

      router.fanout('payment_intent.succeeded', []);

      const event = {
        id: 'evt_empty',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_empty' } },
      };

      // Should not throw with empty handlers
      await expect(router.dispatch(event)).resolves.toBeUndefined();
    });

    it('should handle fanout with all-or-nothing strategy on error', async () => {
      const router = new WebhookRouter();

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Fanout error'));

      router.fanout('payment_intent.succeeded', [handler1, handler2], {
        strategy: 'all-or-nothing',
      });

      const event = {
        id: 'evt_fanout_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_fanout_err' } },
      };

      await expect(router.dispatch(event)).rejects.toThrow('Fanout error');
    });

    it('should handle non-Error objects in fanout with best-effort strategy', async () => {
      const router = new WebhookRouter();
      const errors: Error[] = [];

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue('string error');

      router.fanout('payment_intent.succeeded', [handler1, handler2], {
        strategy: 'best-effort',
        onError: (error) => errors.push(error),
      });

      const event = {
        id: 'evt_str_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_str_err' } },
      };

      await router.dispatch(event);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.message).toBe('string error');
    });

    it('passes a thrown non-Error object to fanout onError as the Error cause', async () => {
      const router = new WebhookRouter();
      const thrown = { code: 'NOPE' };
      const errors: Error[] = [];

      router.fanout('payment_intent.succeeded', [async () => {
        throw thrown;
      }], {
        strategy: 'best-effort',
        onError: (error) => errors.push(error),
      });

      await router.dispatch({
        id: 'evt_obj_err',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_obj_err' } },
      });

      expect(errors).toHaveLength(1);
      expect(errors[0]?.cause).toBe(thrown);
    });

    it('logs a best-effort handler failure on the router logger when onError is omitted', async () => {
      const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger });
      const handler1 = vi.fn().mockRejectedValue(new Error('Handler error'));
      const handler2 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [handler1, handler2], { strategy: 'best-effort' });

      await router.dispatch({
        id: 'evt_logged',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_logged' } },
      });

      expect(handler2).toHaveBeenCalledOnce();
      expect(logger.error).toHaveBeenCalledWith('Fanout handler failed:', expect.objectContaining({ message: 'Handler error' }));
    });

    it('keeps running best-effort handlers when the router logger throws', async () => {
      const logger: Logger = {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(() => {
          throw new Error('logger down');
        }),
      };
      const router = new WebhookRouter({ logger });
      const handler2 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [vi.fn().mockRejectedValue(new Error('Handler error')), handler2], {
        strategy: 'best-effort',
      });

      await expect(router.dispatch({
        id: 'evt_logger_throws',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_logger_throws' } },
      })).resolves.toBeUndefined();
      expect(handler2).toHaveBeenCalledOnce();
    });
  });

  describe('error handling', () => {
    it('should propagate handler errors', async () => {
      const router = new WebhookRouter();
      const errorMessage = 'Handler failed unexpectedly';

      router.on('test.event', async () => {
        throw new Error(errorMessage);
      });

      const event = {
        id: 'evt_err',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });

    it('should propagate middleware errors', async () => {
      const router = new WebhookRouter();
      const errorMessage = 'Middleware failed';

      router.use(async () => {
        throw new Error(errorMessage);
      });

      router.on('test.event', vi.fn());

      const event = {
        id: 'evt_mw_err',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });

    it('should propagate errors from nested router handlers', async () => {
      const router = new WebhookRouter();
      const nested = new WebhookRouter();
      const errorMessage = 'Nested handler error';

      nested.on('created', async () => {
        throw new Error(errorMessage);
      });

      router.route('customer', nested);

      const event = {
        id: 'evt_nested_err',
        type: 'customer.created',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });

    it('should handle errors in group handlers', async () => {
      const router = new WebhookRouter();
      const errorMessage = 'Group handler error';

      router.group('invoice', (group) => {
        group.on('paid', async () => {
          throw new Error(errorMessage);
        });
      });

      const event = {
        id: 'evt_group_err',
        type: 'invoice.paid',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(errorMessage);
    });

    it('should only call handlers before error occurs', async () => {
      const router = new WebhookRouter();
      const order: number[] = [];

      router.on('test.event', async () => { order.push(1); });
      router.on('test.event', async () => { throw new Error('Second handler failed'); });
      router.on('test.event', async () => { order.push(3); });

      const event = {
        id: 'evt_partial',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow('Second handler failed');
      expect(order).toEqual([1]);
    });
  });

  describe('edge cases', () => {
    it('should handle empty event id', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('test.event', handler);

      const event = {
        id: '',
        type: 'test.event',
        data: { object: {} },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should handle event with null data object', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('test.event', handler);

      const event = {
        id: 'evt_null_data',
        type: 'test.event',
        data: { object: null },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should handle deeply nested router structure', async () => {
      const router = new WebhookRouter();
      const level1 = new WebhookRouter();
      const level2 = new WebhookRouter();

      const handler = vi.fn().mockResolvedValue(undefined);
      level2.on('event', handler);
      level1.route('level2', level2);
      router.route('level1', level1);

      const event = {
        id: 'evt_deep',
        type: 'level1.level2.event',
        data: { object: {} },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should handle on() with empty array', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      // Empty array should register nothing
      router.on([], handler);

      const event = {
        id: 'evt_empty_arr',
        type: 'any.event',
        data: { object: {} },
      };

      await router.dispatch(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle multiple middlewares with errors after first completes', async () => {
      const router = new WebhookRouter();
      const order: string[] = [];

      router.use(async (_event, next) => {
        order.push('mw1-before');
        await next();
        order.push('mw1-after');
      });

      router.use(async () => {
        order.push('mw2-before');
        throw new Error('Middleware 2 failed');
      });

      router.on('test.event', async () => {
        order.push('handler');
      });

      const event = {
        id: 'evt_mw_chain_err',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow('Middleware 2 failed');
      expect(order).toEqual(['mw1-before', 'mw2-before']);
    });

    it('should handle same handler registered for multiple events', async () => {
      const router = new WebhookRouter();
      const sharedHandler = vi.fn().mockResolvedValue(undefined);

      router.on('event.a', sharedHandler);
      router.on('event.b', sharedHandler);

      await router.dispatch({
        id: 'evt_a',
        type: 'event.a',
        data: { object: {} },
      });

      await router.dispatch({
        id: 'evt_b',
        type: 'event.b',
        data: { object: {} },
      });

      expect(sharedHandler).toHaveBeenCalledTimes(2);
    });

    it('should handle event type with special characters', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.on('event_with.special-chars_123', handler);

      const event = {
        id: 'evt_special',
        type: 'event_with.special-chars_123',
        data: { object: {} },
      };

      await router.dispatch(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should handle concurrent dispatch calls', async () => {
      const router = new WebhookRouter();
      const results: string[] = [];

      router.on('async.event', async (event) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        results.push(event.id);
      });

      const events = [
        { id: 'evt_1', type: 'async.event', data: { object: {} } },
        { id: 'evt_2', type: 'async.event', data: { object: {} } },
        { id: 'evt_3', type: 'async.event', data: { object: {} } },
      ];

      await Promise.all(events.map((e) => router.dispatch(e)));

      expect(results).toHaveLength(3);
      expect(results).toContain('evt_1');
      expect(results).toContain('evt_2');
      expect(results).toContain('evt_3');
    });
  });

  describe('PrefixedRouter via group()', () => {
    it('should support use() on prefixed router', async () => {
      const router = new WebhookRouter();
      const order: string[] = [];

      router.group('payment', (group) => {
        group.use(async (_event, next) => {
          order.push('group-middleware');
          await next();
        });
        group.on('received', async () => {
          order.push('handler');
        });
      });

      // Note: middleware from group() is added to parent router
      const event = {
        id: 'evt_prefixed_mw',
        type: 'payment.received',
        data: { object: {} },
      };

      await router.dispatch(event);

      expect(order).toContain('group-middleware');
      expect(order).toContain('handler');
    });

    it('should support array syntax in prefixed router', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.group('transfer', (group) => {
        group.on(['created', 'updated'], handler);
      });

      await router.dispatch({
        id: 'evt_1',
        type: 'transfer.created',
        data: { object: {} },
      });

      await router.dispatch({
        id: 'evt_2',
        type: 'transfer.updated',
        data: { object: {} },
      });

      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('should support chaining in prefixed router', () => {
      const router = new WebhookRouter();

      router.group('payout', (group) => {
        const result = group
          .on('created', vi.fn())
          .on('paid', vi.fn());

        expect(result).toBe(group);
      });
    });
  });

  describe('Fanout error handling refactor', () => {
    it('should separate all-or-nothing strategy clearly', async () => {
      const router = new WebhookRouter();
      const errors: unknown[] = [];

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Handler 2 failed'));
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [handler1, handler2, handler3], {
        strategy: 'all-or-nothing',
      });

      const event = {
        id: 'evt_all_or_nothing',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test' } },
      };

      try {
        await router.dispatch(event);
      } catch (error) {
        errors.push(error);
      }

      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeInstanceOf(Error);
      expect((errors[0] as Error).message).toBe('Handler 2 failed');
    });

    it('should separate best-effort strategy clearly', async () => {
      const router = new WebhookRouter();
      const capturedErrors: Error[] = [];

      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockRejectedValue(new Error('Handler 2 failed'));
      const handler3 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment_intent.succeeded', [handler1, handler2, handler3], {
        strategy: 'best-effort',
        onError: (error) => capturedErrors.push(error),
      });

      const event = {
        id: 'evt_best_effort',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test' } },
      };

      // Should not throw with best-effort strategy
      await expect(router.dispatch(event)).resolves.toBeUndefined();

      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
      expect(handler3).toHaveBeenCalledOnce();
      expect(capturedErrors).toHaveLength(1);
      expect(capturedErrors[0]?.message).toBe('Handler 2 failed');
    });
  });

  describe('Empty string validation', () => {
    it('should reject empty string event type in on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      expect(() => {
        router.on('', handler);
      }).toThrow('Event type cannot be an empty string or whitespace');
    });

    it('should reject whitespace-only event type in on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      expect(() => {
        router.on('   ', handler);
      }).toThrow('Event type cannot be an empty string or whitespace');
    });

    it('should warn on empty array in on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      router.on([], handler);

      expect(warnSpy).toHaveBeenCalledWith(
        'WebhookRouter.on(): Empty event array passed. No handlers registered.'
      );
      warnSpy.mockRestore();
    });

    it('should reject empty string prefix in route()', () => {
      const router = new WebhookRouter();
      const nested = new WebhookRouter();

      expect(() => {
        router.route('', nested);
      }).toThrow('Route prefix cannot be an empty string or whitespace');
    });

    it('should reject whitespace-only prefix in route()', () => {
      const router = new WebhookRouter();
      const nested = new WebhookRouter();

      expect(() => {
        router.route('   ', nested);
      }).toThrow('Route prefix cannot be an empty string or whitespace');
    });

    it('should reject empty string prefix in group()', () => {
      const router = new WebhookRouter();

      expect(() => {
        router.group('', () => {});
      }).toThrow('Group prefix cannot be an empty string or whitespace');
    });

    it('should reject whitespace-only prefix in group()', () => {
      const router = new WebhookRouter();

      expect(() => {
        router.group('   ', () => {});
      }).toThrow('Group prefix cannot be an empty string or whitespace');
    });

    it('should reject empty string event type in PrefixedRouter.on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      expect(() => {
        router.group('test', (group) => {
          group.on('', handler);
        });
      }).toThrow('Event type cannot be an empty string or whitespace');
    });

    it('should reject whitespace-only event type in PrefixedRouter.on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      expect(() => {
        router.group('customer', (group) => {
          group.on('   ', handler);
        });
      }).toThrow('Event type cannot be an empty string or whitespace');
    });

    it('should warn on empty array in PrefixedRouter.on()', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      router.group('test', (group) => {
        group.on([], handler);
      });

      expect(warnSpy).toHaveBeenCalledWith(
        'PrefixedRouter.on(): Empty event array passed. No handlers registered.'
      );
      warnSpy.mockRestore();
    });
  });

  describe('logger injection', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const createMockLogger = () => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }) satisfies Logger;

    it('should use the injected logger when on() receives an empty array', () => {
      const logger = createMockLogger();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const router = new WebhookRouter({ logger });

      router.on([], vi.fn());

      expect(logger.warn).toHaveBeenCalledWith(
        'WebhookRouter.on(): Empty event array passed. No handlers registered.'
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should use the injected logger in PrefixedRouter.on()', () => {
      const logger = createMockLogger();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const router = new WebhookRouter({ logger });

      router.group('test', (group) => {
        group.on([], vi.fn());
      });

      expect(logger.warn).toHaveBeenCalledWith(
        'PrefixedRouter.on(): Empty event array passed. No handlers registered.'
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should accept a logger that only implements warn and error', () => {
      const logger: Logger = { warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger });

      router.on([], vi.fn());

      expect(logger.warn).toHaveBeenCalledOnce();
    });

    it('should default to consoleLogger when constructed with empty options', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const router = new WebhookRouter({});

      router.on([], vi.fn());

      expect(warnSpy).toHaveBeenCalledOnce();
    });

    it('consoleLogger should forward each level to the matching console method', () => {
      const spies = {
        debug: vi.spyOn(console, 'debug').mockImplementation(() => {}),
        info: vi.spyOn(console, 'info').mockImplementation(() => {}),
        warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
        error: vi.spyOn(console, 'error').mockImplementation(() => {}),
      };
      const extra = new Error('boom');

      consoleLogger.debug?.('d', extra);
      consoleLogger.info?.('i', extra);
      consoleLogger.warn('w', extra);
      consoleLogger.error('e', extra);

      expect(spies.debug).toHaveBeenCalledWith('d', extra);
      expect(spies.info).toHaveBeenCalledWith('i', extra);
      expect(spies.warn).toHaveBeenCalledWith('w', extra);
      expect(spies.error).toHaveBeenCalledWith('e', extra);
    });

    it('silentLogger should not write to console', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const router = new WebhookRouter({ logger: silentLogger });

      router.on([], vi.fn());
      silentLogger.error('ignored');

      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('handler return values', () => {
    it('should ignore non-void return values from handlers', async () => {
      const router = new WebhookRouter();

      // Handler returns a value (not void) — dispatch should still succeed
      router.on('test.event', async () => {
        return 'some-return-value' as unknown as void;
      });

      const event = {
        id: 'evt_ret',
        type: 'test.event',
        data: { object: {} },
      };

      // dispatch() should resolve to undefined regardless of handler return
      const result = await router.dispatch(event);
      expect(result).toBeUndefined();
    });

    it('should resolve to undefined even when handler returns a number', async () => {
      const router = new WebhookRouter();

      router.on('test.event', async () => {
        return 42 as unknown as void;
      });

      const event = {
        id: 'evt_num_ret',
        type: 'test.event',
        data: { object: {} },
      };

      const result = await router.dispatch(event);
      expect(result).toBeUndefined();
    });

    it('should resolve to undefined when no handlers are registered', async () => {
      const router = new WebhookRouter();

      const event = {
        id: 'evt_no_handler',
        type: 'unregistered.event',
        data: { object: {} },
      };

      const result = await router.dispatch(event);
      expect(result).toBeUndefined();
    });

    it('should resolve to undefined when multiple handlers return values', async () => {
      const router = new WebhookRouter();

      router.on('test.event', async () => { return 1 as unknown as void; });
      router.on('test.event', async () => { return 'two' as unknown as void; });
      router.on('test.event', async () => { return { three: true } as unknown as void; });

      const event = {
        id: 'evt_multi_ret',
        type: 'test.event',
        data: { object: {} },
      };

      const result = await router.dispatch(event);
      expect(result).toBeUndefined();
    });
  });

  describe('Middleware next() call prevention', () => {
    it('should detect multiple next() calls and throw error', async () => {
      const router = new WebhookRouter();

      router.use(async (_event, next) => {
        await next();
        // Try to call next again - should throw
        await next();
      });

      router.on('test.event', vi.fn().mockResolvedValue(undefined));

      const event = {
        id: 'evt_multi_next',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(
        'Middleware next() function called multiple times'
      );
    });

    it('should allow single next() call in middleware', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.use(async (_event, next) => {
        await next();
      });

      router.on('test.event', handler);

      const event = {
        id: 'evt_single_next',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).resolves.toBeUndefined();
      expect(handler).toHaveBeenCalledOnce();
    });

    it('should detect multiple next() calls across multiple middlewares', async () => {
      const router = new WebhookRouter();

      router.use(async (_event, next) => {
        await next();
        await next(); // Second call should trigger error
      });

      router.use(async (_event, next) => {
        await next();
      });

      router.on('test.event', vi.fn().mockResolvedValue(undefined));

      const event = {
        id: 'evt_multi_mw',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).rejects.toThrow(
        'Middleware next() function called multiple times'
      );
    });

    it('should allow middleware to skip next() call entirely', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);

      router.use(async () => {
        // Intentionally not calling next
      });

      router.on('test.event', handler);

      const event = {
        id: 'evt_skip_next',
        type: 'test.event',
        data: { object: {} },
      };

      await expect(router.dispatch(event)).resolves.toBeUndefined();
      // Handler should not be called because next was not called
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('per-dispatch context', () => {
    const event = {
      id: 'evt_ctx',
      type: 'test.event',
      data: { object: {} },
    };

    it('should pass the context to handlers as the second argument', async () => {
      const router = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);

      const context = { db: 'd1' };
      await router.dispatch(event, context);

      expect(handler).toHaveBeenCalledWith(event, context);
    });

    it('should pass the context to middleware as the third argument', async () => {
      const router = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const middleware = vi.fn(async (_event: unknown, next: () => Promise<void>) => {
        await next();
      });
      const handler = vi.fn().mockResolvedValue(undefined);
      router.use(middleware);
      router.on('test.event', handler);

      const context = { db: 'd1' };
      await router.dispatch(event, context);

      expect(middleware).toHaveBeenCalledWith(event, expect.any(Function), context);
      expect(handler).toHaveBeenCalledWith(event, context);
    });

    it('should pass the context to every fanout handler', async () => {
      const router = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const first = vi.fn().mockResolvedValue(undefined);
      const second = vi.fn().mockResolvedValue(undefined);
      router.fanout('test.event', [first, second]);

      const context = { db: 'd1' };
      await router.dispatch(event, context);

      expect(first).toHaveBeenCalledWith(event, context);
      expect(second).toHaveBeenCalledWith(event, context);
    });

    it('should pass the context to best-effort fanout handlers', async () => {
      const router = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.fanout('test.event', [handler], { strategy: 'best-effort' });

      const context = { db: 'd1' };
      await router.dispatch(event, context);

      expect(handler).toHaveBeenCalledWith(event, context);
    });

    it('should pass the context to handlers registered via group()', async () => {
      const router = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.group('test', (g) => {
        g.on('event', handler);
      });

      const context = { db: 'd1' };
      await router.dispatch(event, context);

      expect(handler).toHaveBeenCalledWith(event, context);
    });

    it('should pass the context to handlers of a router mounted via route()', async () => {
      const parent = new WebhookRouter<Record<string, typeof event>, { db: string }>();
      const child = new WebhookRouter<Record<string, WebhookEvent>, { db: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      child.on('event', handler);
      parent.route('test', child);

      const context = { db: 'd1' };
      await parent.dispatch(event, context);

      expect(handler).toHaveBeenCalledWith(event, context);
    });

    it('should call handlers with the event alone when dispatch() is called without a context', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);
      const fanoutHandler = vi.fn().mockResolvedValue(undefined);
      const middleware = vi.fn(async (_event: unknown, next: () => Promise<void>) => {
        await next();
      });
      router.use(middleware);
      router.on('test.event', handler);
      router.fanout('test.event', [fanoutHandler]);

      await router.dispatch(event);

      expect(handler.mock.calls[0]).toEqual([event]);
      expect(fanoutHandler.mock.calls[0]).toEqual([event]);
      expect(middleware.mock.calls[0]).toEqual([event, expect.any(Function)]);
    });
  });

  describe('dispatchWithContext()', () => {
    const event = { id: 'evt_dwc', type: 'test.event', data: { object: {} } };

    it('should dispatch with the value built by getContext', async () => {
      const router = new WebhookRouter<Record<string, WebhookEvent>, { tenant: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);

      await dispatchWithContext(router, event, async () => ({ tenant: 'acme' }));

      expect(handler).toHaveBeenCalledWith(event, { tenant: 'acme' });
    });

    it('should call handlers with the event alone when getContext is omitted', async () => {
      const router = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);

      await dispatchWithContext(router, event);

      expect(handler.mock.calls[0]).toEqual([event]);
    });

    it('should propagate getContext errors without dispatching', async () => {
      const router = new WebhookRouter<Record<string, WebhookEvent>, { tenant: string }>();
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('test.event', handler);
      const error = new Error('boom');

      await expect(
        dispatchWithContext(router, event, () => {
          throw error;
        })
      ).rejects.toBe(error);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('contextProvider()', () => {
    it('should build the context from the adapter arguments when createContext is given', async () => {
      const createContext = vi.fn(async (req: { t: string }) => ({ tenant: req.t }));

      const getContext = contextProvider(createContext, [{ t: 'acme' }], 'unused-default');

      await expect(getContext()).resolves.toEqual({ tenant: 'acme' });
      expect(createContext).toHaveBeenCalledWith({ t: 'acme' });
    });

    it('should not call createContext until the provider is invoked', () => {
      const createContext = vi.fn(() => ({ tenant: 'acme' }));

      contextProvider(createContext, [], undefined);

      expect(createContext).not.toHaveBeenCalled();
    });

    it('should provide the default context when createContext is omitted', async () => {
      const native = { req: true };

      const getContext = contextProvider(undefined, [], native);

      expect(await getContext()).toBe(native);
    });
  });

  describe('contract', () => {
    const payment = {
      id: 'evt_pay',
      type: 'payment.succeeded',
      data: { object: { id: 'pi_1' } },
    };

    it('runs child middleware registered before route only for the prefixed event', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const parent = new WebhookRouter({ logger: silentLogger, onUnhandled });
      const child = new WebhookRouter();
      const seen: string[] = [];
      child.use(async (event, next) => {
        seen.push(event.type);
        await next();
      });
      const handler = vi.fn().mockResolvedValue(undefined);
      child.on('subscription.created', handler);
      parent.route('customer', child);

      const created = {
        id: 'evt_sub',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_1' } },
      };
      await parent.dispatch(created);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(created);
      expect(seen).toEqual(['customer.subscription.created']);

      const updated = {
        id: 'evt_upd',
        type: 'customer.updated',
        data: { object: {} },
      };
      await parent.dispatch(updated);
      await parent.dispatch({ id: 'evt_inv', type: 'invoice.paid', data: { object: {} } });

      expect(handler).toHaveBeenCalledOnce();
      expect(seen).toEqual(['customer.subscription.created']);
      expect(onUnhandled).toHaveBeenCalledTimes(2);
      expect(onUnhandled).toHaveBeenCalledWith(updated);
    });

    it('runs a mount and a later parent handler in registration order', async () => {
      const parent = new WebhookRouter({ logger: silentLogger });
      const child = new WebhookRouter();
      const order: string[] = [];
      child.on('created', async () => {
        order.push('child');
      });
      parent.route('customer', child);
      parent.on('customer.created', async () => {
        order.push('parent');
      });

      await parent.dispatch({ id: 'evt_c', type: 'customer.created', data: { object: {} } });

      expect(order).toEqual(['child', 'parent']);
    });

    it('keeps a parent handler registered before route ahead of handlers added on the child later', async () => {
      const parent = new WebhookRouter({ logger: silentLogger });
      const child = new WebhookRouter();
      const order: string[] = [];
      parent.on('customer.created', async () => {
        order.push('before');
      });
      parent.route('customer', child);
      child.on('created', async () => {
        order.push('child');
      });
      parent.on('customer.created', async () => {
        order.push('after');
      });

      await parent.dispatch({ id: 'evt_c', type: 'customer.created', data: { object: {} } });

      expect(order).toEqual(['before', 'child', 'after']);
    });

    it('runs handlers added on the child after route', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const parent = new WebhookRouter({ logger: silentLogger, onUnhandled });
      const child = new WebhookRouter();
      parent.route('customer', child);
      const handler = vi.fn().mockResolvedValue(undefined);
      child.on('subscription.created', handler);

      const created = {
        id: 'evt_sub',
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_1' } },
      };
      await parent.dispatch(created);

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(created);
      expect(onUnhandled).not.toHaveBeenCalled();
    });

    it('runs child middleware added after route only for that prefix', async () => {
      const parent = new WebhookRouter<DefaultEventMap, { db: string }>({ logger: silentLogger });
      const child = new WebhookRouter<DefaultEventMap, { db: string }>();
      parent.route('customer', child);

      let seenContext: { db: string } | undefined;
      const seen: string[] = [];
      child.use(async (event, next, context) => {
        seen.push(event.type);
        seenContext = context;
        await next();
      });
      const handler = vi.fn().mockResolvedValue(undefined);
      child.on('created', handler);

      const created = { id: 'evt_c', type: 'customer.created', data: { object: {} } };
      await parent.dispatch(created, { db: 'd1' });
      await parent.dispatch({ id: 'evt_i', type: 'invoice.paid', data: { object: {} } }, { db: 'd1' });

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(created, { db: 'd1' });
      expect(seen).toEqual(['customer.created']);
      expect(seenContext).toEqual({ db: 'd1' });
    });

    it('runs mounted router middleware only for the prefixed event', async () => {
      const parent = new WebhookRouter({ logger: silentLogger });
      const paymentRouter = new WebhookRouter();
      const seen: string[] = [];

      parent.use(async (event, next) => {
        seen.push(`parent:${event.type}`);
        await next();
      });
      paymentRouter.use(async (event, next) => {
        seen.push(`child:${event.type}`);
        await next();
      });
      const handler = vi.fn(async (event: WebhookEvent) => {
        seen.push(`handler:${event.type}`);
      });
      paymentRouter.on('succeeded', handler);
      parent.route('payment', paymentRouter);

      await parent.dispatch(payment);
      await parent.dispatch({ id: 'evt_user', type: 'user.created', data: { object: {} } });

      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith(payment);
      expect(seen).toEqual([
        'parent:payment.succeeded',
        'child:payment.succeeded',
        'handler:payment.succeeded',
        'parent:user.created',
      ]);
    });

    it('runs a child twice when route is called twice with that child', async () => {
      const parent = new WebhookRouter({ logger: silentLogger });
      const child = new WebhookRouter();
      const handler = vi.fn().mockResolvedValue(undefined);
      child.on('succeeded', handler);
      parent.route('payment', child);
      parent.route('payment', child);

      await parent.dispatch(payment);

      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenNthCalledWith(1, payment);
      expect(handler).toHaveBeenNthCalledWith(2, payment);
    });

    it('does not run a same-type handler registered during dispatch', async () => {
      const router = new WebhookRouter({ logger: silentLogger });
      const second = vi.fn().mockResolvedValue(undefined);
      router.on('payment.succeeded', async () => {
        router.on('payment.succeeded', second);
      });

      await router.dispatch(payment);
      expect(second).not.toHaveBeenCalled();

      await router.dispatch(payment);
      expect(second).toHaveBeenCalledOnce();
      expect(second).toHaveBeenCalledWith(payment);
    });

    it('treats an empty fanout as unhandled', async () => {
      const onUnhandled = vi.fn().mockResolvedValue(undefined);
      const logger: Logger = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const router = new WebhookRouter({ logger, onUnhandled });

      const result = router.fanout('payment.succeeded', []);

      expect(result).toBe(router);
      expect(logger.warn).toHaveBeenCalledWith(
        'WebhookRouter.fanout(): Empty handlers array passed. No handlers registered.'
      );
      await expect(router.dispatch(payment)).resolves.toBeUndefined();
      expect(onUnhandled).toHaveBeenCalledOnce();
      expect(onUnhandled).toHaveBeenCalledWith(payment);
    });

    it('rejects a blank fanout event type the way on() rejects a blank event type', () => {
      const router = new WebhookRouter();
      const handler = vi.fn();

      expect(() => router.fanout('', [handler])).toThrow(
        'Event type cannot be an empty string or whitespace'
      );
      expect(() => router.fanout('   ', [handler])).toThrow(
        'Event type cannot be an empty string or whitespace'
      );
      expect(() => router.fanout('', [])).toThrow(
        'Event type cannot be an empty string or whitespace'
      );
    });

    it('rejects an event type or prefix that differs from its trim', async () => {
      const router = new WebhookRouter({ logger: silentLogger });
      const handler = vi.fn().mockResolvedValue(undefined);

      expect(() => router.on('  payment', handler)).toThrow(
        'Event type cannot be an empty string or whitespace'
      );
      expect(() => router.group('payment ', () => {})).toThrow(
        'Group prefix cannot be an empty string or whitespace'
      );
      expect(() => router.route(' payment', new WebhookRouter())).toThrow(
        'Route prefix cannot be an empty string or whitespace'
      );
      expect(() => router.fanout(' payment ', [handler])).toThrow(
        'Event type cannot be an empty string or whitespace'
      );
      expect(() => {
        router.group('invoice', (group) => {
          group.on(' paid', handler);
        });
      }).toThrow('Event type cannot be an empty string or whitespace');

      router.on('payment', handler);
      router.group('invoice', (group) => {
        group.on('paid', handler);
      });
      const child = new WebhookRouter();
      child.on('created', handler);
      router.route('customer', child);

      await router.dispatch({ id: 'e1', type: 'payment', data: { object: {} } });
      await router.dispatch({ id: 'e2', type: 'invoice.paid', data: { object: {} } });
      await router.dispatch({ id: 'e3', type: 'customer.created', data: { object: {} } });
      expect(handler).toHaveBeenCalledTimes(3);
    });

    it('rejects a fanout strategy outside the known set', () => {
      const router = new WebhookRouter();

      expect(() =>
        router.fanout('payment.succeeded', [async () => {}], {
          strategy: 'race' as FanoutStrategy,
        })
      ).toThrow('Unknown fanout strategy: race');
    });

    it('rejects onError unless the fanout strategy is best-effort', () => {
      const router = new WebhookRouter();
      const onError = () => {};

      expect(() =>
        router.fanout('payment.succeeded', [async () => {}], {
          strategy: 'all-or-nothing',
          onError,
        })
      ).toThrow('onError is only valid with the best-effort strategy');
      expect(() =>
        router.fanout('payment.succeeded', [async () => {}], { onError })
      ).toThrow('onError is only valid with the best-effort strategy');
    });

    it('starts every all-or-nothing fanout handler when one rejects', async () => {
      const router = new WebhookRouter();
      const handler1 = vi.fn().mockRejectedValue(new Error('Handler error'));
      const handler2 = vi.fn().mockResolvedValue(undefined);

      router.fanout('payment.succeeded', [handler1, handler2], { strategy: 'all-or-nothing' });

      await expect(router.dispatch(payment)).rejects.toThrow('Handler error');
      expect(handler1).toHaveBeenCalledOnce();
      expect(handler2).toHaveBeenCalledOnce();
    });

    it('rejects when best-effort onError throws', async () => {
      const router = new WebhookRouter();
      const sibling = vi.fn().mockResolvedValue(undefined);
      router.fanout(
        'payment.succeeded',
        [
          async () => {
            throw new Error('handler failed');
          },
          sibling,
        ],
        {
          strategy: 'best-effort',
          onError: () => {
            throw new Error('sink failed');
          },
        }
      );

      await expect(router.dispatch(payment)).rejects.toThrow('sink failed');
      expect(sibling).toHaveBeenCalledOnce();
    });

    it('rejects when best-effort onError returns a rejected promise', async () => {
      const router = new WebhookRouter();
      router.fanout(
        'payment.succeeded',
        [
          async () => {
            throw new Error('handler failed');
          },
        ],
        {
          strategy: 'best-effort',
          onError: async () => {
            throw new Error('sink rejected');
          },
        }
      );

      await expect(router.dispatch(payment)).rejects.toThrow('sink rejected');
    });

    it('waits for an async best-effort onError that resolves', async () => {
      const router = new WebhookRouter();
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let entered = false;
      router.fanout(
        'payment.succeeded',
        [
          async () => {
            throw new Error('handler failed');
          },
        ],
        {
          strategy: 'best-effort',
          onError: () => {
            entered = true;
            return gate;
          },
        }
      );

      let settled = false;
      const pending = router.dispatch(payment).then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(entered).toBe(true);
      expect(settled).toBe(false);
      release();
      await pending;
      expect(settled).toBe(true);
    });

    it('keeps the fanout handler set after the caller splices the array', async () => {
      const router = new WebhookRouter();
      const first = vi.fn().mockResolvedValue(undefined);
      const second = vi.fn().mockResolvedValue(undefined);
      const handlers = [first, second];
      router.fanout('payment.succeeded', handlers);
      handlers.splice(0, handlers.length);

      await router.dispatch(payment);

      expect(first).toHaveBeenCalledOnce();
      expect(second).toHaveBeenCalledOnce();
      expect(first).toHaveBeenCalledWith(payment);
      expect(second).toHaveBeenCalledWith(payment);
    });

    it('rejects an async group callback and does not register its handlers', async () => {
      const router = new WebhookRouter({ logger: silentLogger });
      const handler = vi.fn().mockResolvedValue(undefined);

      let thrown: unknown;
      try {
        const result = router.group('payment', async (group) => {
          group.on('succeeded', handler);
        }) as unknown;
        if (result instanceof Promise) {
          await result;
        }
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(Error);
      await router.dispatch(payment);
      expect(handler).not.toHaveBeenCalled();
    });
  });
});

import { describe, it, expect, vi, afterEach } from 'vitest';
import { z } from 'zod';
import { WebhookRouter } from '@kotodayori/core';
import {
  baseEventSchema,
  createEventSchema,
  defineEvent,
  SchemaRegistry,
  withValidation,
  createZodVerifier,
  createValidatedRouter,
  WebhookValidationError,
  UnknownEventTypeError,
  type InferEventMap,
  type InferEventType,
} from '../src/index.js';

describe('createEventSchema', () => {
  it('creates a schema with literal type', () => {
    const schema = createEventSchema(
      'issue.opened',
      z.object({
        id: z.number(),
        title: z.string(),
      })
    );

    const validEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: {
        object: {
          id: 1,
          title: 'Test Issue',
        },
      },
    };

    expect(schema.parse(validEvent)).toEqual(validEvent);
  });

  it('rejects events with wrong type', () => {
    const schema = createEventSchema(
      'issue.opened',
      z.object({ id: z.number() })
    );

    const invalidEvent = {
      id: 'evt_123',
      type: 'issue.closed', // wrong type
      data: { object: { id: 1 } },
    };

    expect(() => schema.parse(invalidEvent)).toThrow();
  });

  it('rejects events with invalid data object', () => {
    const schema = createEventSchema(
      'issue.opened',
      z.object({ id: z.number() })
    );

    const invalidEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 'not-a-number' } },
    };

    expect(() => schema.parse(invalidEvent)).toThrow();
  });
});

describe('defineEvent', () => {
  it('creates an event schema definition', () => {
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({ id: z.number() })
    );

    expect(issueOpened.type).toBe('issue.opened');
    expect(issueOpened.schema).toBeDefined();
  });

  it('supports type inference', () => {
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        title: z.string(),
      })
    );

    type IssueOpenedEvent = InferEventType<typeof issueOpened>;

    // Type check - this should compile
    const event: IssueOpenedEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: {
        object: {
          id: 1,
          title: 'Test',
        },
      },
    };

    expect(event.type).toBe('issue.opened');
  });
});

describe('InferEventMap', () => {
  it('infers event map from schema definitions', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const issueClosed = defineEvent('issue.closed', z.object({ id: z.number() }));

    const schemas = { issueOpened, issueClosed };
    type GitHubEventMap = InferEventMap<typeof schemas>;

    // Type check
    const eventMap: GitHubEventMap = {
      'issue.opened': {
        id: 'evt_1',
        type: 'issue.opened',
        data: { object: { id: 1 } },
      },
      'issue.closed': {
        id: 'evt_2',
        type: 'issue.closed',
        data: { object: { id: 2 } },
      },
    };

    expect(eventMap['issue.opened'].type).toBe('issue.opened');
    expect(eventMap['issue.closed'].type).toBe('issue.closed');
  });
});

describe('SchemaRegistry', () => {
  it('registers and retrieves schemas', () => {
    const registry = new SchemaRegistry();
    const schema = createEventSchema('test.event', z.object({ id: z.number() }));

    registry.register('test.event', schema);

    expect(registry.has('test.event')).toBe(true);
    expect(registry.get('test.event')).toBe(schema);
  });

  it('warns when registering a duplicate schema', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const registry = new SchemaRegistry();
    const schema = createEventSchema('test.event', z.object({ id: z.number() }));

    registry.register('test.event', schema);
    registry.register('test.event', schema); // Register the same schema again

    expect(consoleWarn).toHaveBeenCalledWith(
      '[SchemaRegistry] Schema for event type "test.event" is already registered'
    );

    consoleWarn.mockRestore();
  });

  it('throws error when registering a duplicate schema in strict mode', () => {
    const registry = new SchemaRegistry({ strict: true });
    const schema = createEventSchema('test.event', z.object({ id: z.number() }));

    registry.register('test.event', schema);

    expect(() => {
      registry.register('test.event', schema);
    }).toThrow('Schema for event type "test.event" is already registered');
  });

  it('registers multiple definitions at once', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const issueClosed = defineEvent('issue.closed', z.object({ id: z.number() }));

    const registry = new SchemaRegistry().registerAll({ issueOpened, issueClosed });

    expect(registry.has('issue.opened')).toBe(true);
    expect(registry.has('issue.closed')).toBe(true);
  });

  it('validates events correctly', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const validEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 1 } },
    };

    expect(registry.validate(validEvent)).toEqual(validEvent);
  });

  it('throws on invalid events', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const invalidEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 'not-a-number' } },
    };

    expect(() => registry.validate(invalidEvent)).toThrow(WebhookValidationError);
  });

  it('passes through unknown events', () => {
    const registry = new SchemaRegistry();

    const unknownEvent = {
      id: 'evt_123',
      type: 'unknown.event',
      data: { object: { anything: 'goes' } },
    };

    expect(registry.validate(unknownEvent)).toEqual(unknownEvent);
  });

  it('safeParse returns success for valid events', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const validEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 1 } },
    };

    const result = registry.safeParse(validEvent);
    expect(result.success).toBe(true);
  });

  it('safeParse returns error for invalid events', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const invalidEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 'not-a-number' } },
    };

    const result = registry.safeParse(invalidEvent);
    expect(result.success).toBe(false);
  });

  it('safeParse passes through events without a registered schema', () => {
    const registry = new SchemaRegistry();
    const unknownEvent = {
      id: 'evt_123',
      type: 'unknown.event',
      data: { object: { anything: 'goes' } },
    };

    const result = registry.safeParse(unknownEvent);
    expect(result).toEqual({ success: true, data: unknownEvent });
  });
});

describe('withValidation middleware', () => {
  it('allows valid events to pass through', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 1 } },
    });

    expect(handler).toHaveBeenCalledOnce();
  });

  it('throws WebhookValidationError for invalid events', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    let caught: unknown;
    await router
      .dispatch({
        id: 'evt_123',
        type: 'issue.opened',
        data: { object: { id: 'not-a-number' } },
      })
      .catch((err: unknown) => {
        caught = err;
      });

    expect(caught).toBeInstanceOf(WebhookValidationError);
    expect((caught as WebhookValidationError).name).toBe('WebhookValidationError');
    expect((caught as WebhookValidationError).message).toContain(
      'Validation failed for event type "issue.opened":'
    );

    expect(handler).not.toHaveBeenCalled();
  });

  it('allows unknown events by default', async () => {
    const registry = new SchemaRegistry();

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('unknown.event', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'unknown.event',
      data: { object: { anything: 'goes' } },
    });

    expect(handler).toHaveBeenCalledOnce();
  });

  it('validates base structure for unknown events when allowUnknownEvents is true', async () => {
    const registry = new SchemaRegistry();

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: true }))
      .on('unknown.event', handler);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type InvalidEvent = any;

    await expect(
      router.dispatch({
        id: 'evt_123',
        type: 'unknown.event',
        // Missing 'data' field
      } as InvalidEvent)
    ).rejects.toThrow(WebhookValidationError);

    expect(handler).not.toHaveBeenCalled();
  });

  it('throws WebhookValidationError when unknown event has invalid base structure', async () => {
    const registry = new SchemaRegistry();

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: true }))
      .on('unknown.event', handler);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type InvalidEvent = any;
    const invalidEvent: InvalidEvent = {
      // Missing 'id' field
      type: 'unknown.event',
      data: { object: { anything: 'goes' } },
    };

    const result = await router.dispatch(invalidEvent).catch((e) => e);

    expect(result).toBeInstanceOf(WebhookValidationError);
    expect((result as WebhookValidationError).name).toBe('WebhookValidationError');
    expect((result as WebhookValidationError).message).toContain(
      'Unknown event type "unknown.event" failed base structure validation:'
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it('calls onError handler when validation fails', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const onError = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { onError }))
      .on('issue.opened', vi.fn());

    await expect(
      router.dispatch({
        id: 'evt_123',
        type: 'issue.opened',
        data: { object: { id: 'invalid' } },
      })
    ).rejects.toThrow();

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0][0]).toBeInstanceOf(WebhookValidationError);
  });

  describe('logger injection', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('SchemaRegistry warns about duplicates through the injected logger', () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logger = { warn: vi.fn(), error: vi.fn() };
      const registry = new SchemaRegistry({ logger });
      const schema = createEventSchema('test.event', z.object({ id: z.number() }));

      registry.register('test.event', schema);
      registry.register('test.event', schema);

      expect(logger.warn).toHaveBeenCalledWith(
        '[SchemaRegistry] Schema for event type "test.event" is already registered'
      );
      expect(consoleWarn).not.toHaveBeenCalled();
    });

    it('withValidation logs onError callback failures for schema validation errors', async () => {
      const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
      const registry = new SchemaRegistry().registerAll({ issueOpened });
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = { warn: vi.fn(), error: vi.fn() };
      const callbackError = new Error('Callback error');
      const router = new WebhookRouter()
        .use(withValidation(registry, { onError: vi.fn().mockRejectedValue(callbackError), logger }))
        .on('issue.opened', vi.fn());

      await expect(
        router.dispatch({ id: 'evt_1', type: 'issue.opened', data: { object: { id: 'invalid' } } })
      ).rejects.toThrow(WebhookValidationError);

      expect(logger.error).toHaveBeenCalledWith('[withValidation] Error in onError callback:', callbackError);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('withValidation logs onError callback failures for unknown event types', async () => {
      const registry = new SchemaRegistry();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = { warn: vi.fn(), error: vi.fn() };
      const callbackError = new Error('Callback error');
      const router = new WebhookRouter()
        .use(withValidation(registry, {
          allowUnknownEvents: false,
          onError: vi.fn().mockRejectedValue(callbackError),
          logger,
        }))
        .on('unknown.event', vi.fn());

      await expect(
        router.dispatch({ id: 'evt_1', type: 'unknown.event', data: { object: {} } })
      ).rejects.toThrow(UnknownEventTypeError);

      expect(logger.error).toHaveBeenCalledWith('[withValidation] Error in onError callback:', callbackError);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('withValidation logs onError callback failures for malformed unknown events', async () => {
      const registry = new SchemaRegistry();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = { warn: vi.fn(), error: vi.fn() };
      const callbackError = new Error('Callback error');
      const router = new WebhookRouter()
        .use(withValidation(registry, {
          onError: vi.fn().mockRejectedValue(callbackError),
          logger,
        }))
        .on('unknown.event', vi.fn());

      await expect(
        router.dispatch({ id: 'evt_1', type: 'unknown.event' } as never)
      ).rejects.toThrow(WebhookValidationError);

      expect(logger.error).toHaveBeenCalledWith('[withValidation] Error in onError callback:', callbackError);
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  it('handles errors thrown in onError callback gracefully', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn().mockRejectedValue(new Error('Callback error'));
    const router = new WebhookRouter()
      .use(withValidation(registry, { onError }))
      .on('issue.opened', vi.fn());

    // Should still throw the original validation error, not the callback error
    await expect(
      router.dispatch({
        id: 'evt_123',
        type: 'issue.opened',
        data: { object: { id: 'invalid' } },
      })
    ).rejects.toThrow(WebhookValidationError);

    expect(onError).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalled();
    expect(consoleError.mock.calls[0][0]).toBe('[withValidation] Error in onError callback:');

    consoleError.mockRestore();
  });

  it('rejects unknown events when allowUnknownEvents is explicitly false', async () => {
    const registry = new SchemaRegistry();
    const handler = vi.fn();

    const routerFalse = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: false }))
      .on('unknown.event', handler);

    await expect(
      routerFalse.dispatch({
        id: 'evt_123',
        type: 'unknown.event',
        data: { object: {} },
      })
    ).rejects.toThrow(UnknownEventTypeError);

    const routerTrue = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: true }))
      .on('unknown.event', handler);

    await routerTrue.dispatch({
      id: 'evt_456',
      type: 'unknown.event',
      data: { object: {} },
    });

    expect(handler).toHaveBeenCalledOnce();
  });

  it('throws UnknownEventTypeError when allowUnknownEvents is false', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: false }))
      .on('unknown.event', handler);

    let caught: unknown;
    await router
      .dispatch({
        id: 'evt_123',
        type: 'unknown.event',
        data: { object: {} },
      })
      .catch((err: unknown) => {
        caught = err;
      });

    expect(caught).toBeInstanceOf(UnknownEventTypeError);
    expect((caught as UnknownEventTypeError).name).toBe('UnknownEventTypeError');
    expect((caught as UnknownEventTypeError).message).toBe('Unknown event type: "unknown.event"');

    expect(handler).not.toHaveBeenCalled();
  });

  it('calls onError handler for unknown events when allowUnknownEvents is false', async () => {
    const registry = new SchemaRegistry();

    const onError = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: false, onError }))
      .on('unknown.event', vi.fn());

    await expect(
      router.dispatch({
        id: 'evt_123',
        type: 'unknown.event',
        data: { object: {} },
      })
    ).rejects.toThrow(UnknownEventTypeError);

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0][0]).toBeInstanceOf(UnknownEventTypeError);
  });

  it('propagates validated/transformed event data to handlers', async () => {
    // Schema with transformation: adds a default value
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        priority: z.number().default(5),
      })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 1 } }, // No priority provided
    });

    expect(handler).toHaveBeenCalledOnce();
    const receivedEvent = handler.mock.calls[0][0];
    expect(receivedEvent.data.object.priority).toBe(5); // Default value applied
  });

  it('removes unknown fields when schema uses strip mode', async () => {
    // Schema with strip mode: removes unknown fields silently
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        title: z.string(),
      }).strip() // This will remove any unknown fields
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'issue.opened',
      data: {
        object: {
          id: 1,
          title: 'Test Issue',
          extraField: 'should be removed', // This should be stripped
        },
      },
    });

    expect(handler).toHaveBeenCalledOnce();
    const receivedEvent = handler.mock.calls[0][0];
    expect(receivedEvent.data.object).toEqual({
      id: 1,
      title: 'Test Issue',
      // extraField should not be present
    });
    expect((receivedEvent.data.object as Record<string, unknown>).extraField).toBeUndefined();
  });

  it('keeps event fields the object schema does not describe', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });
    const handler = vi.fn();
    const router = new WebhookRouter().use(withValidation(registry)).on('issue.opened', handler);
    const event = {
      id: 'evt_123',
      type: 'issue.opened',
      created: 1710000000,
      data: { object: { id: 1 }, previous_attributes: { id: 0 } },
    };

    await router.dispatch(event);

    const received = handler.mock.calls[0][0];
    expect(received.created).toBe(1710000000);
    expect(received.data.previous_attributes).toEqual({ id: 0 });
    expect(received).toBe(event);
  });

  it('createValidatedRouter validates events from defineEvent', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number(), title: z.string() }));
    const router = createValidatedRouter({ issueOpened });
    const handler = vi.fn();
    router.on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_1',
      type: 'issue.opened',
      data: { object: { id: 2, title: 'T' } },
    });

    expect(handler.mock.calls[0][0].data.object).toEqual({ id: 2, title: 'T' });
  });

  it('applies transformations to field values', async () => {
    // Schema with transformation: transforms string to uppercase
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        title: z.string().transform((val) => val.toUpperCase()),
      })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'issue.opened',
      data: {
        object: {
          id: 1,
          title: 'lowercase title',
        },
      },
    });

    expect(handler).toHaveBeenCalledOnce();
    const receivedEvent = handler.mock.calls[0][0];
    expect(receivedEvent.data.object.title).toBe('LOWERCASE TITLE'); // Transformed to uppercase
  });

  it('mutates the original event object rather than creating a new one', async () => {
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        priority: z.number().default(5),
      })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    let eventBeforeValidation: unknown = null;
    let eventAfterValidation: unknown = null;

    // Middleware that captures the event before validation
    const captureMiddleware: (event: unknown, next: () => Promise<void>) => Promise<void> = async (event, next) => {
      eventBeforeValidation = event;
      await next();
      eventAfterValidation = event;
    };

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(captureMiddleware)
      .use(withValidation(registry))
      .on('issue.opened', handler);

    const originalEvent = {
      id: 'evt_123',
      type: 'issue.opened',
      data: { object: { id: 1 } },
    };

    await router.dispatch(originalEvent);

    // The event object identity should remain the same
    expect(eventBeforeValidation).toBe(eventAfterValidation);
    expect(eventBeforeValidation).toBe(originalEvent);

    // But the contents should have been mutated
    expect((eventAfterValidation as Record<string, { object: { priority: number } }>).data.object.priority).toBe(5);
  });

  it('handles multiple transformations in sequence', async () => {
    // Complex schema with multiple transformations
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({
        id: z.number(),
        title: z.string().transform((val) => val.trim()),
        priority: z.number().default(5),
        tags: z.array(z.string()).default([]),
      })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch({
      id: 'evt_123',
      type: 'issue.opened',
      data: {
        object: {
          id: 1,
          title: '  Padded Title  ',
          // priority and tags not provided
        },
      },
    });

    expect(handler).toHaveBeenCalledOnce();
    const receivedEvent = handler.mock.calls[0][0];
    expect(receivedEvent.data.object).toEqual({
      id: 1,
      title: 'Padded Title', // Trimmed
      priority: 5, // Default applied
      tags: [], // Default applied
    });
  });
});

describe('createZodVerifier', () => {
  it('validates events after verification', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const mockVerifier = vi.fn().mockResolvedValue({
      event: {
        id: 'evt_123',
        type: 'issue.opened',
        data: { object: { id: 1 } },
      },
    });

    const verifier = createZodVerifier({
      verifier: mockVerifier,
      registry,
    });

    const result = await verifier('payload', {});
    expect(result.event.type).toBe('issue.opened');
  });

  it('throws WebhookValidationError for invalid events', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const mockVerifier = vi.fn().mockResolvedValue({
      event: {
        id: 'evt_123',
        type: 'issue.opened',
        data: { object: { id: 'not-a-number' } },
      },
    });

    const verifier = createZodVerifier({
      verifier: mockVerifier,
      registry,
    });

    let caught: unknown;
    await verifier('payload', {}).catch((err: unknown) => {
      caught = err;
    });

    expect(caught).toBeInstanceOf(WebhookValidationError);
    expect((caught as WebhookValidationError).name).toBe('WebhookValidationError');
    expect((caught as WebhookValidationError).message).toContain(
      'Validation failed for event type "issue.opened":'
    );
  });

  it('validates base structure for unknown events from the verifier', async () => {
    const registry = new SchemaRegistry();

    const mockVerifier = vi.fn().mockResolvedValue({
      event: {
        type: 'unknown.event',
        data: { object: {} },
      },
    });

    const verifier = createZodVerifier({
      verifier: mockVerifier,
      registry,
      allowUnknownEvents: true,
    });

    let caught: unknown;
    await verifier('payload', {}).catch((err: unknown) => {
      caught = err;
    });

    expect(caught).toBeInstanceOf(WebhookValidationError);
    expect((caught as WebhookValidationError).message).toContain(
      'Unknown event type "unknown.event" failed base structure validation:'
    );
  });

  it('passes through unknown events when allowUnknownEvents is true', async () => {
    const registry = new SchemaRegistry();

    const mockVerifier = vi.fn().mockResolvedValue({
      event: {
        id: 'evt_123',
        type: 'unknown.event',
        data: { object: { anything: 'goes' } },
      },
    });

    const verifier = createZodVerifier({
      verifier: mockVerifier,
      registry,
      allowUnknownEvents: true,
    });

    const result = await verifier('payload', {});
    expect(result.event.type).toBe('unknown.event');
  });

  it('throws UnknownEventTypeError when allowUnknownEvents is false', async () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const mockVerifier = vi.fn().mockResolvedValue({
      event: {
        id: 'evt_123',
        type: 'unknown.event',
        data: { object: {} },
      },
    });

    const verifier = createZodVerifier({
      verifier: mockVerifier,
      registry,
      allowUnknownEvents: false,
    });

    let caught: unknown;
    await verifier('payload', {}).catch((err: unknown) => {
      caught = err;
    });

    expect(caught).toBeInstanceOf(UnknownEventTypeError);
    expect((caught as UnknownEventTypeError).name).toBe('UnknownEventTypeError');
    expect((caught as UnknownEventTypeError).message).toBe('Unknown event type: "unknown.event"');
  });
});

describe('baseEventSchema', () => {
  it('validates basic event structure', () => {
    const validEvent = {
      id: 'evt_123',
      type: 'some.event',
      data: { object: { key: 'value' } },
    };

    expect(baseEventSchema.parse(validEvent)).toEqual(validEvent);
  });

  it('rejects events missing required fields', () => {
    expect(() => baseEventSchema.parse({ type: 'test' })).toThrow();
    expect(() => baseEventSchema.parse({ id: '123' })).toThrow();
    expect(() => baseEventSchema.parse({ id: '123', type: 'test' })).toThrow();
  });
});

describe('withValidation - frozen objects', () => {
  it('throws TypeError when mutating a frozen event object', async () => {
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({ id: z.number() })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const frozenEvent = Object.freeze({
      id: 'evt_frozen',
      type: 'issue.opened',
      data: Object.freeze({ object: Object.freeze({ id: 1 }) }),
    });

    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', vi.fn());

    // Mutating a frozen object throws TypeError in strict mode
    await expect(
      router.dispatch(frozenEvent as unknown as Parameters<typeof router.dispatch>[0])
    ).rejects.toThrow(TypeError);
  });

  it('passes through unregistered frozen events (no mutation needed)', async () => {
    const registry = new SchemaRegistry();

    const frozenEvent = Object.freeze({
      id: 'evt_frozen_unknown',
      type: 'unknown.event',
      data: Object.freeze({ object: {} }),
    });

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry, { allowUnknownEvents: true }))
      .on('unknown.event', handler);

    // No mutation occurs for unknown events, so frozen object is fine
    await router.dispatch(frozenEvent as unknown as Parameters<typeof router.dispatch>[0]);
    expect(handler).toHaveBeenCalledOnce();
  });
});

describe('withValidation - Symbol properties', () => {
  it('does not enumerate Symbol properties during event mutation', async () => {
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({ id: z.number() })
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const sym = Symbol('private-data');
    const eventWithSymbol: Record<string | symbol, unknown> = {
      id: 'evt_sym',
      type: 'issue.opened',
      data: { object: { id: 1 } },
      [sym]: 'secret-symbol-value',
    };

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch(eventWithSymbol as unknown as Parameters<typeof router.dispatch>[0]);

    expect(handler).toHaveBeenCalledOnce();
    const received = handler.mock.calls[0][0] as typeof eventWithSymbol;
    // Core fields survive mutation
    expect(received.type).toBe('issue.opened');
    // Object.getOwnPropertyNames() does NOT include Symbol keys, so the Symbol
    // property is never deleted during the mutation step - it is preserved.
    expect(received[sym]).toBe('secret-symbol-value');
  });

  it('Zod passthrough preserves string keys but drops Symbol keys in data.object', async () => {
    const sym = Symbol('extra');
    const issueOpened = defineEvent(
      'issue.opened',
      z.object({ id: z.number() }).passthrough()
    );
    const registry = new SchemaRegistry().registerAll({ issueOpened });

    const event = {
      id: 'evt_sym2',
      type: 'issue.opened',
      data: { object: { id: 42, [sym]: 'kept?' } },
    };

    const handler = vi.fn();
    const router = new WebhookRouter()
      .use(withValidation(registry))
      .on('issue.opened', handler);

    await router.dispatch(event);

    expect(handler).toHaveBeenCalledOnce();
    const received = handler.mock.calls[0][0] as typeof event;
    // String key "id" survives Zod passthrough
    expect(received.data.object.id).toBe(42);
    // Symbol key is NOT preserved by Zod: Zod parses via Object.entries-like
    // mechanisms that only enumerate string-keyed properties
    expect((received.data.object as Record<symbol, unknown>)[sym]).toBeUndefined();
  });
});

describe('SchemaRegistry - duplicate registration edge cases', () => {
  it('register() warns only on the second registration, not the first', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const registry = new SchemaRegistry();
    const schema = createEventSchema('test.event', z.object({ id: z.number() }));

    registry.register('test.event', schema); // First: no warning
    expect(consoleWarn).not.toHaveBeenCalled();

    registry.register('test.event', schema); // Second: should warn
    expect(consoleWarn).toHaveBeenCalledOnce();

    consoleWarn.mockRestore();
  });

  it('strict mode throws on duplicate, non-strict mode warns and continues', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const schema = createEventSchema('test.event', z.object({ id: z.number() }));
    const schema2 = createEventSchema('test.event', z.object({ id: z.string() }));

    const strictRegistry = new SchemaRegistry({ strict: true });
    strictRegistry.register('test.event', schema);
    expect(() => strictRegistry.register('test.event', schema2)).toThrow(
      'Schema for event type "test.event" is already registered'
    );

    const lenientRegistry = new SchemaRegistry();
    lenientRegistry.register('test.event', schema);
    lenientRegistry.register('test.event', schema2); // Should warn, not throw
    expect(consoleWarn).toHaveBeenCalledOnce();

    consoleWarn.mockRestore();
  });

  it('registerAll warns on duplicate types by default', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));

    const registry = new SchemaRegistry();
    registry.registerAll({ issueOpened });
    registry.registerAll({ issueOpened });

    expect(consoleWarn).toHaveBeenCalledOnce();
    consoleWarn.mockRestore();
  });

  it('registerAll throws on duplicate types when strict is true', () => {
    const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));

    const registry = new SchemaRegistry({ strict: true });
    registry.registerAll({ issueOpened });

    expect(() => registry.registerAll({ issueOpened })).toThrow(
      'Schema for event type "issue.opened" is already registered'
    );
  });
});

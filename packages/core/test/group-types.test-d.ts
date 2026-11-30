import { describe, it, expectTypeOf } from 'vitest';
import { WebhookRouter, type WebhookEvent, type EventHandler, type Middleware } from '../src/index.js';

/**
 * Type-level regression tests for `group()` / `PrefixedRouter`.
 *
 * Previously `group()` always exposed handlers as `EventHandler<WebhookEvent>`
 * (i.e. `data.object: unknown`), losing the event-map type information. These
 * tests lock in that the prefix + suffix is resolved back to the concrete
 * event type from the router's event map.
 */

interface FooCreatedEvent extends WebhookEvent {
  type: 'foo.created';
  data: { object: { fooId: string } };
}

interface FooUpdatedEvent extends WebhookEvent {
  type: 'foo.updated';
  data: { object: { fooId: string }; previous: Record<string, unknown> };
}

interface BarEvent extends WebhookEvent {
  type: 'bar.happened';
  data: { object: { barId: number } };
}

type TestEventMap = {
  'foo.created': FooCreatedEvent;
  'foo.updated': FooUpdatedEvent;
  'bar.happened': BarEvent;
};

describe('group() type inference', () => {
  it('resolves a single suffix to the concrete event type', () => {
    const router = new WebhookRouter<TestEventMap>();
    router.group('foo', (g) => {
      g.on('created', async (event) => {
        expectTypeOf(event).toEqualTypeOf<FooCreatedEvent>();
        expectTypeOf(event.data.object).toEqualTypeOf<{ fooId: string }>();
      });
    });
  });

  it('resolves an array of suffixes to the union of concrete event types', () => {
    const router = new WebhookRouter<TestEventMap>();
    router.group('foo', (g) => {
      g.on(['created', 'updated'], async (event) => {
        expectTypeOf(event).toEqualTypeOf<FooCreatedEvent | FooUpdatedEvent>();
      });
    });
  });

  it('rejects suffixes that do not exist for the prefix', () => {
    const router = new WebhookRouter<TestEventMap>();
    router.group('foo', (g) => {
      // @ts-expect-error 'happened' belongs to the 'bar' prefix, not 'foo'
      g.on('happened', async () => {});
      // @ts-expect-error 'missing' is not a valid suffix at all
      g.on('missing', async () => {});
    });
  });

  it('falls back to the open string behaviour for the default event map', () => {
    const router = new WebhookRouter();
    router.group('anything', (g) => {
      g.on('whatever', async (event) => {
        expectTypeOf(event).toEqualTypeOf<WebhookEvent>();
      });
      // Arbitrary handler shapes remain assignable for the open map.
      const handler: EventHandler<WebhookEvent> = async () => {};
      g.on('also-fine', handler);
    });
  });

  it('rejects a group prefix that is not in the event map', () => {
    const router = new WebhookRouter<TestEventMap>();
    // @ts-expect-error -- 'no-such' is not a prefix of TestEventMap
    router.group('no-such', (g) => {
      // @ts-expect-error -- 'whatever' is not a suffix of 'no-such'
      g.on('whatever', async () => {});
    });
  });

  it('accepts the same middleware on group().use as on use()', () => {
    const router = new WebhookRouter<TestEventMap>();
    const middleware: Middleware<FooCreatedEvent | FooUpdatedEvent | BarEvent> = async (_event, next) => {
      await next();
    };
    router.use(middleware);
    router.group('foo', (g) => {
      g.use(middleware);
    });
  });
});

describe('route() prefix', () => {
  const child = new WebhookRouter();

  it('rejects a route prefix that is not in the event map', () => {
    const router = new WebhookRouter<TestEventMap>();
    router.route('foo', child);
    // @ts-expect-error -- 'no-such' is not a prefix of TestEventMap
    router.route('no-such', child);
  });

  it('accepts every dot-separated prefix and any prefix on an open map', () => {
    const router = new WebhookRouter<{ 'customer.subscription.created': WebhookEvent }>();
    router.route('customer', child);
    router.route('customer.subscription', child);
    // @ts-expect-error -- the full event key is not a prefix
    router.route('customer.subscription.created', child);
    // @ts-expect-error -- 'subscription' is not a prefix on its own
    router.route('subscription', child);

    const open = new WebhookRouter();
    open.route('no-such', child);
    open.route('customer.subscription', child);
  });
});

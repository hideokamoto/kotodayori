**English** | [日本語](./README.ja.md)

# @kotodayori/core

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fcore.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/core)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fcore.svg)](https://www.npmjs.com/package/@kotodayori/core)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fcore.svg)](https://www.npmjs.com/package/@kotodayori/core)

Type-safe webhook routing framework for any event source.

## Overview

`@kotodayori/core` provides the foundational routing logic for building type-safe webhook handlers. It offers a flexible, framework-agnostic API for routing webhook events with full TypeScript support, middleware capabilities, and flexible routing patterns.

## Installation

```bash
npm install @kotodayori/core
# or
pnpm add @kotodayori/core
# or
yarn add @kotodayori/core
```

## Features

- **Type-Safe Event Routing**: Generic event type definitions for full IDE autocomplete
- **Middleware Support**: Add logging, error handling, and other cross-cutting concerns
- **Flexible Routing**: Group handlers, mount nested routers, and fanout patterns
- **Pluggable Verification**: Bring your own verifier for any webhook provider
- **Framework Agnostic**: Works with any HTTP framework via adapters

## Quick Start

### Basic Usage

```typescript
import { WebhookRouter, type WebhookEvent, type Verifier } from '@kotodayori/core';

// Define your event types
interface MyEvent extends WebhookEvent {
  type: 'my.event';
  data: { object: { id: string; name: string } };
}

type MyEventMap = {
  'my.event': MyEvent;
};

// Create a router
const router = new WebhookRouter<MyEventMap>();

// Register event handlers
router.on('my.event', async (event) => {
  console.log('Event received:', event.data.object);
});

// Dispatch events
await router.dispatch({
  id: '123',
  type: 'my.event',
  data: { object: { id: '1', name: 'Test' } },
});
```

### With a Custom Verifier

```typescript
import type { Verifier } from '@kotodayori/core';

// Verifier for CircleCI outbound webhooks: `circleci-signature: v1=<hex HMAC-SHA256 of the raw body>`
function createCircleCIVerifier(secret: string): Verifier {
  return async (payload, headers) => {
    const v1 = headers['circleci-signature']
      ?.split(',')
      .map((part) => part.trim())
      .find((part) => part.startsWith('v1='))
      ?.slice('v1='.length);
    if (!v1 || !/^(?:[0-9a-f]{2})+$/i.test(v1)) {
      throw new Error('Missing or malformed circleci-signature header');
    }

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const signature = new Uint8Array(v1.match(/../g)!.map((pair) => parseInt(pair, 16)));
    const data = typeof payload === 'string' ? encoder.encode(payload) : new Uint8Array(payload);
    // crypto.subtle.verify compares in constant time
    if (!(await crypto.subtle.verify('HMAC', key, signature, data))) {
      throw new Error('Invalid signature');
    }

    const type = headers['circleci-event-type'];
    if (!type) {
      throw new Error('Missing circleci-event-type header');
    }

    const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    const body = JSON.parse(text);
    return { event: { id: body.id, type, data: { object: body } } };
  };
}
```

For typed CircleCI events and for providers that send several events per request (such as LINE), see the [Custom Webhooks guide](../../docs/src/content/docs/guides/custom-webhooks.md) and the runnable [`examples/custom-webhooks-demo`](../../examples/custom-webhooks-demo).


## API Reference

### WebhookRouter

The main router class for handling webhook events.

#### `on(event, handler)`

Register a handler for a specific event type.

```typescript
router.on('payment.succeeded', async (event) => {
  // Handle payment success
});

// Multiple events with the same handler
router.on(['order.created', 'order.updated'], async (event) => {
  // Handle order events
});
```

#### `use(middleware)`

Register middleware that runs before event handlers.

```typescript
router.use(async (event, next) => {
  console.log(`Processing ${event.type}`);
  await next();
});
```

#### `group(prefix, callback)`

Group related event handlers with a common prefix.

```typescript
router.group('payment', (r) => {
  r.on('succeeded', async (event) => {
    // Handles 'payment.succeeded'
  });

  r.on('failed', async (event) => {
    // Handles 'payment.failed'
  });
});
```

#### `route(prefix, router)`

Mount a nested router under a prefix.

```typescript
const paymentRouter = new WebhookRouter();
paymentRouter.on('succeeded', async (event) => { /* ... */ });
paymentRouter.on('failed', async (event) => { /* ... */ });

const mainRouter = new WebhookRouter();
mainRouter.route('payment', paymentRouter);
// paymentRouter handlers are now available as 'payment.succeeded', 'payment.failed'
```

A mount stays attached to the child router. Handlers and middleware added on the child after `route()` still run, and only for event types that child owns. Direct handlers and mounts run in the order they were registered.

#### `fanout(event, handlers, options)`

Execute multiple handlers in parallel for the same event.

```typescript
router.fanout('user.created', [
  async (event) => await sendWelcomeEmail(event),
  async (event) => await createAnalyticsProfile(event),
  async (event) => await notifySlack(event),
], {
  strategy: 'best-effort', // Continue even if some handlers fail
  onError: (error) => console.error('Handler failed:', error),
});
```

**Strategies:**
- `all-or-nothing` (default): All handlers must succeed or the entire operation fails
- `best-effort`: Continue executing handlers even if some fail

`all-or-nothing` does not cancel handlers that have already started.

#### `dispatch(event)`

Dispatch an event to registered handlers.

```typescript
await router.dispatch({
  id: '123',
  type: 'payment.succeeded',
  data: { object: { amount: 1000 } },
});
```

### Types

#### WebhookEvent

Base interface for all webhook events.

```typescript
interface WebhookEvent {
  id: string;
  type: string;
  data: { object: unknown };
}
```

#### EventHandler<T>

Handler function type for processing events.

```typescript
type EventHandler<T extends WebhookEvent, TContext = unknown> = (
  event: T,
  ...context: ContextArgs<TContext> // optional unless TContext excludes undefined
) => Promise<void>;
```

#### Middleware<T>

Middleware function type for cross-cutting concerns.

```typescript
type Middleware<T extends WebhookEvent, TContext = unknown> = (
  event: T,
  next: () => Promise<void>,
  ...context: ContextArgs<TContext>
) => Promise<void>;
```

#### Verifier<T>

Function type for verifying webhook signatures and parsing payloads.

```typescript
type Verifier<T extends WebhookEvent> = (
  payload: string | Uint8Array,
  headers: Record<string, string | undefined>
) => VerifyResult<T> | Promise<VerifyResult<T>>;
```

### Migrating custom verifiers to `Uint8Array` (breaking in the next major release)

`Verifier` now takes `payload: string | Uint8Array` instead of `string | Buffer`, so the published types no longer need `@types/node` (Cloudflare Workers, Deno). Node.js `Buffer` is a `Uint8Array` subclass, so Express and Lambda behave the same at runtime. Two things in your own verifiers may need changes:

1. **Type annotations.** `(payload: string | Buffer, headers) => ...` is no longer assignable to `Verifier`, because function parameters are contravariant. Drop the annotation and let `Verifier` infer it, or write `string | Uint8Array`.
2. **`payload.toString()` / `payload.toString('utf8')`.** On a plain `Uint8Array`, `toString()` returns comma-separated numbers such as `"123,34,105,100"`, not the text, and `toString('utf8')` does not compile. Decode explicitly instead:

```typescript
// Before
const body = JSON.parse(payload.toString());

// After: works for string, Uint8Array and Buffer, on every runtime
const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
const body = JSON.parse(text);
```

Verify the signature over the raw `payload` (Web Crypto and `node:crypto` HMAC both accept `Uint8Array`), not over the decoded and re-serialized text. `createStripeVerifier` needs no change.

### Logger

Diagnostics emitted by Kotodayori (for example, the warning for `on([])` or adapter verification failures) go through a `Logger`. By default they are written to `console` via `consoleLogger`. Pass your own logger to route them elsewhere.

```typescript
import { WebhookRouter, silentLogger, type Logger } from '@kotodayori/core';
import { Logger as PowertoolsLogger } from '@aws-lambda-powertools/logger';

// Any object with `warn` and `error` methods can be injected
const logger: Logger = new PowertoolsLogger({ serviceName: 'webhook' });

const router = new WebhookRouter({ logger });

// Adapters and @kotodayori/zod accept the same option
// lambdaAdapter(router, { verifier, logger });

// Disable diagnostics entirely
const quietRouter = new WebhookRouter({ logger: silentLogger });
```

```typescript
interface Logger {
  debug?(message: string, ...args: unknown[]): void;
  info?(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}
```

### Unhandled events

When an event type has no registered handlers, `dispatch()` runs the middleware
chain, logs a `No handlers registered` line, and resolves with no value.
`handleWebhook()` returns 200. Pass `onUnhandled` to run your own logic for those
events, such as metrics, dead-letter queues, or targeted alerts, inside the same
middleware and error path as regular handlers.

A middleware that returns without calling `next()` acknowledges the delivery.
`handleWebhook()` returns 200. A filter that should be retried must throw.

```typescript
const router = new WebhookRouter<MyEventMap>({
  onUnhandled: async (event, context) => {
    metrics.increment('webhook.unhandled', { type: event.type });
  },
});
```

### Per-dispatch context

`dispatch(event, context)` takes an optional second argument that is forwarded to every
handler (second argument), `fanout()` handler and middleware (third argument). Use it for
values that only exist per request, such as Cloudflare Workers bindings, while the router
stays at module scope. Declare its type as the router's second type parameter:

```typescript
interface AppContext {
  db: D1Database;
}

const router = new WebhookRouter<MyEventMap, AppContext>();

router.on('order.paid', async (event, { db }) => {
  await db.prepare('INSERT INTO orders (id) VALUES (?)').bind(event.data.object.id).run();
});

await router.dispatch(event, { db: env.DB }); // the context is required when declared
```

Without a declared context type (the default `unknown`), `dispatch(event)` keeps working
and handlers are called with the event alone. The framework adapters pass their request
object by default (Hono `c`, Express `req`, Lambda/EventBridge `{ event, context }`) and
accept a `createContext` option to build your own context instead.

## Advanced Usage

### Multiple Handlers per Event

Register multiple handlers for the same event type:

```typescript
router.on('user.created', async (event) => {
  await sendWelcomeEmail(event);
});

router.on('user.created', async (event) => {
  await createUserProfile(event);
});

router.on('user.created', async (event) => {
  await trackSignup(event);
});
// All three handlers will execute sequentially
```

### Middleware Examples

#### Logging Middleware

```typescript
router.use(async (event, next) => {
  const start = Date.now();
  console.log(`[${event.type}] Processing event ${event.id}`);

  await next();

  const duration = Date.now() - start;
  console.log(`[${event.type}] Completed in ${duration}ms`);
});
```

#### Error Handling Middleware

```typescript
router.use(async (event, next) => {
  try {
    await next();
  } catch (error) {
    console.error(`Error processing ${event.type}:`, error);
    // Send to error tracking service
    await Sentry.captureException(error, {
      tags: { eventType: event.type, eventId: event.id },
    });
    throw error;
  }
});
```

## Known Limitations

### Group Middleware Scope

There is a known limitation with the `group().use()` method that differs from expected behavior:

**Current Behavior**: Middleware registered within a `group()` using `.use()` applies to the **entire router**, not just handlers within that group.

```typescript
const router = new WebhookRouter();

router.use(async (event, next) => {
  console.log('Router-level middleware');
  await next();
});

router.group('payment', (group) => {
  // ⚠️ This middleware runs for ALL events, not just 'payment.*'
  group.use(async (event, next) => {
    console.log('Group middleware - runs for ALL events');
    await next();
  });

  group.on('succeeded', async (event) => {
    console.log('Handler executed');
  });
});

// Both middlewares run for 'payment.succeeded' AND 'user.created'
await router.dispatch({ type: 'payment.succeeded', ... });
await router.dispatch({ type: 'user.created', ... });
```

**Workaround**: To apply middleware only to specific events within a group, use one of these alternatives:

1. **Event-level filtering in router middleware**:
```typescript
router.use(async (event, next) => {
  if (event.type.startsWith('payment.')) {
    console.log('Only for payment events');
  }
  await next();
});
```

2. **Handler-level error handling**:
```typescript
router.group('payment', (group) => {
  group.on('succeeded', async (event) => {
    try {
      // Your handler logic
    } catch (error) {
      console.error('Error in payment handler:', error);
      throw error;
    }
  });
});
```

3. **Separate routers for different concerns**:
```typescript
const paymentRouter = new WebhookRouter();
paymentRouter.use(async (event, next) => {
  console.log('Only for payment events');
  await next();
});

paymentRouter.on('succeeded', async (event) => {
  // Handle payment success
});

const mainRouter = new WebhookRouter();
mainRouter.route('payment', paymentRouter);
```

## Using with Framework Adapters

`@kotodayori/core` is framework-agnostic. Use it with framework-specific adapters:

- [`@kotodayori/hono`](../hono) - Hono framework
- [`@kotodayori/express`](../express) - Express framework
- [`@kotodayori/lambda`](../lambda) - AWS Lambda
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge

Example with Hono:

```typescript
import { Hono } from 'hono';
import { WebhookRouter } from '@kotodayori/core';
import { honoAdapter } from '@kotodayori/hono';

const router = new WebhookRouter();
router.on('workflow-completed', async (event) => {
  console.log('Workflow completed', event.id);
});

const app = new Hono();
app.post('/webhook', honoAdapter(router, {
  verifier: createCircleCIVerifier(process.env.CIRCLECI_WEBHOOK_SECRET!),
}));
```

## TypeScript Tips

### Strict Event Typing

```typescript
import type { WebhookEvent } from '@kotodayori/core';

// Define your events
interface PaymentSucceededEvent extends WebhookEvent {
  type: 'payment.succeeded';
  data: {
    object: {
      id: string;
      amount: number;
      currency: string;
    };
  };
}

interface PaymentFailedEvent extends WebhookEvent {
  type: 'payment.failed';
  data: {
    object: {
      id: string;
      errorMessage: string;
    };
  };
}

// Create event map
type EventMap = {
  'payment.succeeded': PaymentSucceededEvent;
  'payment.failed': PaymentFailedEvent;
};

// Router has full type safety
const router = new WebhookRouter<EventMap>();

router.on('payment.succeeded', async (event) => {
  // TypeScript knows event.data.object has amount, currency, etc.
  const amount = event.data.object.amount;
});
```

## Related Packages

- [`@kotodayori/stripe`](../stripe) - Stripe-specific type definitions and verifier
- [`@kotodayori/hono`](../hono) - Hono framework adapter
- [`@kotodayori/express`](../express) - Express framework adapter
- [`@kotodayori/lambda`](../lambda) - AWS Lambda adapter
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge adapter
- [`@kotodayori/zod`](../zod) - Zod schema validation helpers

## Documentation

For more examples and guides, see the [main documentation](../../README.md).

## License

MIT

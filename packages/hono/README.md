# @kotodayori/hono

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fhono.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/hono)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fhono.svg)](https://www.npmjs.com/package/@kotodayori/hono)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fhono.svg)](https://www.npmjs.com/package/@kotodayori/hono)

Hono framework adapter for Kotodayori webhook router.

## Overview

`@kotodayori/hono` provides a seamless integration between Kotodayori's type-safe webhook routing and the [Hono](https://hono.dev/) web framework. Perfect for edge computing platforms like Cloudflare Workers, Deno, and Bun.

## Installation

```bash
npm install @kotodayori/hono @kotodayori/core hono
# or
pnpm add @kotodayori/hono @kotodayori/core hono
# or
yarn add @kotodayori/hono @kotodayori/core hono
```

**Note**: Both `@kotodayori/core` and `hono` are peer dependencies and must be installed separately.

## Features

- **Edge-Ready**: Works on Cloudflare Workers, Deno Deploy, Bun, and Node.js
- **Type-Safe**: Full TypeScript support with Hono's context types
- **Minimal Overhead**: Lightweight adapter with no performance penalty
- **Error Handling**: Built-in error handling with customizable error responses
- **Flexible Configuration**: Customize success responses and error handling

## Quick Start

### With Stripe Webhooks

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment succeeded:', event.data.object.id);
});

router.on('customer.subscription.created', async (event) => {
  console.log('New subscription:', event.data.object.id);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

On Cloudflare Workers, Bun, and Deno the `export default app` module *is* the server entry point. On Node.js nothing listens until you hand `app.fetch` to [`@hono/node-server`](https://github.com/honojs/node-server):

```typescript
// src/server.ts — run with `tsx src/server.ts` or `node dist/server.js`
import { serve } from '@hono/node-server';
import app from './index.js';

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3000) });
```

### With Custom Webhooks

```typescript
import { Hono } from 'hono';
import { WebhookRouter, type Verifier } from '@kotodayori/core';
import { honoAdapter } from '@kotodayori/hono';

// Define your event types
interface MyEvent extends WebhookEvent {
  type: 'my.event';
  data: { object: { id: string; message: string } };
}

type MyEventMap = {
  'my.event': MyEvent;
};

// Create a custom verifier
const myVerifier: Verifier = (payload, headers) => {
  // Verify signature and parse payload
  const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
  const body = JSON.parse(text);
  return {
    event: {
      id: body.id,
      type: body.type,
      data: { object: body.data },
    },
  };
};

const router = new WebhookRouter<MyEventMap>();

router.on('my.event', async (event) => {
  console.log('Custom event:', event.data.object.message);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: myVerifier,
}));

export default app;
```

## API Reference

### honoAdapter

Creates a Hono handler from a Kotodayori webhook router.

```typescript
function honoAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: HonoAdapterOptions
): Handler
```

**Parameters:**

- `router` - A `WebhookRouter` instance from `@kotodayori/core`
- `options` - Configuration options

**Returns:** A Hono `Handler` function

### HonoAdapterOptions

```typescript
interface HonoAdapterOptions {
  /**
   * Verifier function for webhook signature validation
   * @required
   */
  verifier: Verifier;

  /**
   * Custom error handler
   * @optional
   */
  onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;

  /**
   * Logger for adapter diagnostics such as verification failures
   * @optional
   * @default consoleLogger
   */
  logger?: Logger;

  /**
   * Builds the per-request context passed to handlers as their second argument.
   * Required when the router's context type is not satisfied by Hono's `Context`.
   * Annotate `c` with your app's `Context<AppEnv>` to read bindings: an unannotated
   * `c` exposes no bindings (TypeScript cannot infer the app's env here), and the
   * annotation is checked against the app at `app.post(...)`.
   * @optional
   * @default (c) => c
   */
  createContext?: (c: THonoContext) => TContext | Promise<TContext>;
}
```

### Per-request context (`c`) in handlers

Handlers receive Hono's `c` as their second argument (middleware receive it as the third).
Declare it on the router to get typed bindings:

```typescript
import type { Context } from 'hono';

type AppEnv = { Bindings: { DB: D1Database } };
const router = new StripeWebhookRouter<Context<AppEnv>>();

router.on('checkout.session.completed', async (event, c) => {
  await c.env.DB.prepare('INSERT INTO orders (id) VALUES (?)').bind(event.data.object.id).run();
});
```

To pass something other than `c`, give the router your own context type and build it with
`createContext`. The types then require `createContext`. Annotate its `c` with your app's
`Context<AppEnv>`: TypeScript cannot infer the app's env there, so an unannotated `c`
exposes no bindings and `c.env.DB` is a compile error rather than an untyped `any`.

```typescript
const router = new StripeWebhookRouter<{ db: D1Database }>();
app.post('/webhook', honoAdapter(router, {
  verifier,
  createContext: (c: Context<AppEnv>) => ({ db: c.env.DB }),
}));
```

The bindings are checked against the app at `app.post(...)` (or wherever you call the
returned handler with `c`): a router whose handlers read `c.env.DB`, or a `createContext`
annotated with `Context<AppEnv>`, is rejected on an app whose `Bindings` lack `DB`. A router
typed with a path or validated input (e.g. `Context<AppEnv, '/w/:id'>`) is likewise rejected
on a route that lacks the `:id` param or that validator.

## Advanced Usage

### Custom Error Handling

```typescript
app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, secret),
  onError: async (error, event) => {
    // Log to monitoring service
    console.error(`Webhook error for ${event?.type}:`, error);

    // Send to error tracking
    await Sentry.captureException(error, {
      tags: {
        eventType: event?.type,
        eventId: event?.id,
      },
    });
  },
}));
```

### Multiple Webhook Endpoints

```typescript
const app = new Hono();

// Stripe webhooks
const stripeRouter = new StripeWebhookRouter();
stripeRouter.on('payment_intent.succeeded', async (event) => {
  // Handle payment
});

app.post('/webhooks/stripe', honoAdapter(stripeRouter, {
  verifier: createStripeVerifier(stripe, stripeSecret),
}));

// GitHub webhooks
const githubRouter = new WebhookRouter<GitHubEventMap>();
githubRouter.on('push', async (event) => {
  // Handle push
});

app.post('/webhooks/github', honoAdapter(githubRouter, {
  verifier: createGitHubVerifier(githubSecret),
}));
```

## Platform-Specific Examples

### Cloudflare Workers

On Workers, configure Stripe with `Stripe.createFetchHttpClient()` and read
secrets from the `env` bindings (there is no `process.env`). `createStripeVerifier`
uses Stripe's `constructEventAsync()` internally, so signature verification works
on the Workers runtime — which requires async Web Crypto — out of the box.

```typescript
import { Hono, type Context } from 'hono';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';
import Stripe from 'stripe';

type Bindings = {
  STRIPE_API_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  ENVIRONMENT: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Define the router and register handlers once, at module scope.
// Handlers receive `c` as their second argument, so `c.env` bindings are reachable.
const router = new StripeWebhookRouter<Context<{ Bindings: Bindings }>>();
router.on('payment_intent.succeeded', async (event, c) => {
  console.log('Payment:', event.data.object.id, 'in', c.env.ENVIRONMENT);
});

app.post('/webhook', (c) => {
  // Secrets come from the `env` bindings, so build the Stripe client per request
  const stripe = new Stripe(c.env.STRIPE_API_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  return honoAdapter(router, {
    verifier: createStripeVerifier(stripe, c.env.STRIPE_WEBHOOK_SECRET),
  })(c);
});

export default app;
```

See the [Cloudflare Workers guide](https://github.com/hideokamoto/kotodayori/blob/main/docs/src/content/docs/guides/cloudflare-workers.md) for writing to D1 and other bindings from handlers.

### Deno Deploy

```typescript
import { Hono } from 'https://deno.land/x/hono/mod.ts';
import Stripe from 'npm:stripe';
import { StripeWebhookRouter, createStripeVerifier } from 'npm:@kotodayori/stripe';
import { honoAdapter } from 'npm:@kotodayori/hono';

const app = new Hono();
const router = new StripeWebhookRouter();

router.on('charge.succeeded', async (event) => {
  console.log('Charge:', event.data.object.id);
});

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(
    new Stripe(Deno.env.get('STRIPE_API_KEY')!),
    Deno.env.get('STRIPE_WEBHOOK_SECRET')!
  ),
}));

Deno.serve(app.fetch);
```

### Bun

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const app = new Hono();
const router = new StripeWebhookRouter();

router.on('invoice.paid', async (event) => {
  console.log('Invoice:', event.data.object.id);
});

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(
    new Stripe(process.env.STRIPE_API_KEY!),
    process.env.STRIPE_WEBHOOK_SECRET!
  ),
}));

export default {
  port: 3000,
  fetch: app.fetch,
};
```

## Error Responses

The adapter automatically returns appropriate HTTP responses:

### Success (200 OK)

```json
{
  "received": true
}
```

### Verification failed (400 Bad Request)

```json
{
  "error": "Verification failed"
}
```

### Handler error (500 Internal Server Error)

```json
{
  "error": "Internal server error"
}
```

## Testing

### Unit Testing with Hono

```typescript
import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { StripeWebhookRouter } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

describe('Webhook handler', () => {
  it('processes payment_intent.succeeded events', async () => {
    const router = new StripeWebhookRouter();
    let processed = false;

    router.on('payment_intent.succeeded', async () => {
      processed = true;
    });

    const app = new Hono();
    app.post('/webhook', honoAdapter(router, {
      verifier: mockVerifier,
    }));

    const res = await app.request('/webhook', {
      method: 'POST',
      body: mockPayload,
    });

    expect(res.status).toBe(200);
    expect(processed).toBe(true);
  });
});
```

## Requirements

- Node.js 22.x, 24.x, or 26.x and later (or Deno, Bun, Cloudflare Workers runtime)
- TypeScript >= 5.3
- Hono >= 4.0.0

## Related Packages

- [`@kotodayori/core`](../core) - Core webhook routing logic
- [`@kotodayori/stripe`](../stripe) - Stripe-specific type definitions and verifier
- [`@kotodayori/express`](../express) - Express framework adapter
- [`@kotodayori/lambda`](../lambda) - AWS Lambda adapter
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge adapter
- [`@kotodayori/zod`](../zod) - Zod schema validation helpers

## Documentation

For more examples and guides, see the [main documentation](../../README.md).

## License

MIT

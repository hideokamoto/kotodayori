**English** | [日本語](./README.ja.md)

# @kotodayori/stripe

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fstripe.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/stripe)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fstripe.svg)](https://www.npmjs.com/package/@kotodayori/stripe)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fstripe.svg)](https://www.npmjs.com/package/@kotodayori/stripe)

Stripe-specific type definitions, router, and webhook verifier for Kotodayori.

## Overview

`@kotodayori/stripe` provides first-class support for Stripe webhooks with complete type definitions for all Stripe event types from the installed `stripe` package, a specialized router with type-safe event handling, and a signature verification utility.

## Installation

```bash
npm install @kotodayori/stripe stripe
# or
pnpm add @kotodayori/stripe stripe
# or
yarn add @kotodayori/stripe stripe
```

**Note**: `stripe` is a peer dependency and must be installed separately.

**Stripe SDK version**: `@kotodayori/stripe` requires `stripe` v23 or later (peer dependency `>=23.0.0`). Older SDKs are not supported: `createStripeVerifier()` logs a one-time warning, and projects that type-check libraries (`skipLibCheck: false`) get type errors for event types added in Stripe SDK v23.

## Features

- **Complete Type Coverage**: All Stripe event types from the installed `stripe` package with full TypeScript support
- **Type-Safe Router**: `StripeWebhookRouter` with autocomplete for all Stripe events
- **Signature Verification**: Built-in `createStripeVerifier()` for webhook security
- **Event Grouping**: Organize handlers by event prefix (e.g., `payment_intent`, `customer`)
- **Zero Configuration**: Works out of the box with the Stripe SDK

## Quick Start

### Basic Example

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';
import { Hono } from 'hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

// Register event handlers with full type safety
router.on('payment_intent.succeeded', async (event) => {
  // event.data.object is typed as Stripe.PaymentIntent
  console.log('Payment succeeded:', event.data.object.id);
  console.log('Amount:', event.data.object.amount);
});

router.on('customer.subscription.created', async (event) => {
  // event.data.object is typed as Stripe.Subscription
  console.log('New subscription:', event.data.object.id);
  console.log('Customer:', event.data.object.customer);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

## API Reference

### StripeWebhookRouter

A specialized router for Stripe webhook events with full type safety.

```typescript
import { StripeWebhookRouter } from '@kotodayori/stripe';

const router = new StripeWebhookRouter();
```

All methods from [`WebhookRouter`](../core#webhookrouter) are available with Stripe-specific types.

#### Event Handlers

```typescript
// Single event
router.on('charge.succeeded', async (event) => {
  // event is typed as Stripe.ChargeSucceededEvent
  const charge = event.data.object; // Stripe.Charge
});

// Multiple events
router.on(['invoice.paid', 'invoice.payment_failed'], async (event) => {
  // event is typed as Stripe.InvoicePaidEvent | Stripe.InvoicePaymentFailedEvent
});
```

#### Event Grouping

Group related events by prefix:

```typescript
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    // Handles 'payment_intent.succeeded'
  });

  r.on('payment_failed', async (event) => {
    // Handles 'payment_intent.payment_failed'
  });

  r.on('canceled', async (event) => {
    // Handles 'payment_intent.canceled'
  });
});

router.group('customer.subscription', (r) => {
  r.on('created', async (event) => {
    // Handles 'customer.subscription.created'
  });

  r.on('updated', async (event) => {
    // Handles 'customer.subscription.updated'
  });

  r.on('deleted', async (event) => {
    // Handles 'customer.subscription.deleted'
  });
});
```

### createStripeVerifier

Create a verifier function for Stripe webhook signature validation.

```typescript
import Stripe from 'stripe';
import { createStripeVerifier } from '@kotodayori/stripe';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);

const verifier = createStripeVerifier(
  stripe,
  process.env.STRIPE_WEBHOOK_SECRET!
);
```

**Parameters:**
- `stripe` - Stripe SDK instance
- `secret` - Webhook signing secret from Stripe Dashboard

The verifier will:
1. Validate the webhook signature using `stripe.webhooks.constructEventAsync()`
2. Parse the event payload
3. Return the typed Stripe event (as a `Promise<VerifyResult<Stripe.Event>>`)

**Errors:**
- Signature mismatches, expired timestamps and malformed `Stripe-Signature` headers are rethrown unchanged as Stripe's `StripeSignatureVerificationError`.
- Any other error from the Stripe SDK is wrapped in `StripeVerifierRuntimeError`, with the original error as `cause`. This usually points to the runtime rather than the request. For example, on StackBlitz WebContainers the Stripe SDK's Node.js build throws from `crypto.timingSafeEqual`; running Node.js with `--conditions=worker` makes the SDK load its web-standard build instead.

> **Note:** The verifier is asynchronous and uses Stripe's `constructEventAsync()`.
> This works on Node.js **and** Edge runtimes such as Cloudflare Workers and Deno
> Deploy, where Stripe relies on the Web Crypto `SubtleCryptoProvider` (which only
> supports async signature verification). All Kotodayori adapters already `await`
> the verifier, so no extra wiring is needed. See
> [Cloudflare Workers / Edge runtimes](#with-cloudflare-workers--edge-runtimes).

## Usage with Framework Adapters

### With Hono

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment:', event.data.object.id);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

### With Express

```typescript
import express from 'express';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { expressAdapter } from '@kotodayori/express';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('charge.succeeded', async (event) => {
  console.log('Charge:', event.data.object.id);
});

const app = express();

app.post('/webhook',
  express.raw({ type: 'application/json' }),
  expressAdapter(router, {
    verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
  })
);

app.listen(3000);
```

### With AWS Lambda

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { lambdaAdapter } from '@kotodayori/lambda';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('invoice.paid', async (event) => {
  console.log('Invoice paid:', event.data.object.id);
});

export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
});
```

### With Cloudflare Workers / Edge runtimes

On Cloudflare Workers (and other Edge runtimes like Deno Deploy), configure the
Stripe SDK with `Stripe.createFetchHttpClient()`. In this mode the SDK uses the
Web Crypto `SubtleCryptoProvider`, which only supports **asynchronous** signature
verification. `createStripeVerifier` already uses `constructEventAsync()`
internally, so it works without any extra configuration.

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

type Bindings = {
  STRIPE_API_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Define the router and register handlers once, at module scope
const router = new StripeWebhookRouter();
router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment:', event.data.object.id);
});

app.post('/webhook', (c) => {
  // On Workers, secrets come from the `env` bindings, not process.env
  const stripe = new Stripe(c.env.STRIPE_API_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  return honoAdapter(router, {
    verifier: createStripeVerifier(stripe, c.env.STRIPE_WEBHOOK_SECRET),
  })(c);
});

export default app;
```

> **Why this matters:** With the synchronous `constructEvent()`, Edge runtimes
> throw `SubtleCryptoProvider cannot be used in a synchronous context`. Because
> `createStripeVerifier` is async and the adapters `await` it, the same code runs
> on Node.js and Edge without changes.

## Common Use Cases

### Payment Processing

```typescript
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    const payment = event.data.object;
    await fulfillOrder(payment.id, payment.amount);
  });

  r.on('payment_failed', async (event) => {
    const payment = event.data.object;
    await notifyPaymentFailure(payment.customer, payment.last_payment_error);
  });
});
```

### Subscription Management

```typescript
router.group('customer.subscription', (r) => {
  r.on('created', async (event) => {
    const subscription = event.data.object;
    await sendWelcomeEmail(subscription.customer);
    await provisionAccess(subscription.customer, subscription.items);
  });

  r.on('updated', async (event) => {
    const subscription = event.data.object;
    await updateAccess(subscription.customer, subscription.items);
  });

  r.on('deleted', async (event) => {
    const subscription = event.data.object;
    await revokeAccess(subscription.customer);
  });
});
```

### Multiple Handlers with Fanout

```typescript
router.fanout('checkout.session.completed', [
  async (event) => {
    await fulfillOrder(event.data.object);
  },
  async (event) => {
    await sendReceipt(event.data.object.customer_email);
  },
  async (event) => {
    await trackConversion(event.data.object);
  },
], {
  strategy: 'best-effort',
  onError: (error) => console.error('Handler failed:', error),
});
```

## Supported Event Types

This package includes type definitions for all Stripe webhook events from the installed `stripe` package, including:

### Payments
- `payment_intent.*` (succeeded, payment_failed, canceled, etc.)
- `charge.*` (succeeded, failed, refunded, etc.)
- `payment_method.*` (attached, detached, updated, etc.)

### Subscriptions
- `customer.subscription.*` (created, updated, deleted, etc.)
- `invoice.*` (created, paid, payment_failed, etc.)
- `subscription_schedule.*`

### Customers
- `customer.*` (created, updated, deleted, etc.)
- `customer.source.*`
- `customer.tax_id.*`

### Checkout
- `checkout.session.*` (completed, async_payment_succeeded, etc.)

### And many more...

For a complete list, see the [Stripe API documentation](https://stripe.com/docs/api/events/types).

## Security

### Webhook Signature Verification

All webhook events must be verified using the signature provided by Stripe to ensure authenticity and prevent tampering. This package includes built-in signature verification using HMAC-SHA256:

```typescript
import Stripe from 'stripe';
import { createStripeVerifier } from '@kotodayori/stripe';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);

const verifier = createStripeVerifier(
  stripe,
  process.env.STRIPE_WEBHOOK_SECRET!
);
```

**How it works:**
1. Stripe signs each webhook using your webhook endpoint's signing secret
2. The signature is included in the `stripe-signature` header
3. The verifier validates the signature using HMAC-SHA256
4. The timestamp in the signature is verified to be within an acceptable tolerance (default: 5 minutes)

**Timestamp Tolerance:**
The default timestamp tolerance is 300 seconds (5 minutes). This prevents replay attacks where old webhooks might be replayed. The Stripe SDK validates that the timestamp in the signature header is within this window.

### Replay Attack Prevention

The signature check above rejects a signed request whose timestamp is older than the tolerance (300 seconds by default; pass `{ tolerance }` as the third argument of `createStripeVerifier` to change it). This stops someone from replaying an old captured request. It does not stop the same event from being delivered twice: Stripe retries failed deliveries and may deliver an event more than once. Handle that with the idempotency middleware below.

### Duplicate Deliveries (Idempotency)

Register `idempotency()` from `@kotodayori/core` on the outermost router. It runs the handlers at most once per `event.id`:

```typescript
import Stripe from 'stripe';
import { idempotency } from '@kotodayori/core';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';
import { Hono } from 'hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.use(
  idempotency({
    store: sqlStore, // an IdempotencyStore you provide (see below)
    ttlMs: 3 * 24 * 60 * 60 * 1000, // keep completed keys while Stripe may still retry
    inProgressTtlMs: 60 * 1000, // longer than your slowest handler
  })
);

router.on('payment_intent.succeeded', async (event) => {
  // Runs once per event.id
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

What the middleware does:

| Situation | Result |
| --- | --- |
| First delivery succeeds | The key is marked completed. 200 |
| A handler throws | The key is released and the error is rethrown. 500, so Stripe retries and the event runs again |
| Duplicate of a completed event | Handlers are skipped. 200 |
| Duplicate while the first is still running | `IdempotencyInProgressError`. 500, so Stripe retries later |
| The store fails in `acquire` | The error is thrown. 500 |
| The store fails in `complete` or `release` | Logged. The response follows the handler result |

`ttlMs` and `inProgressTtlMs` are required because the right values depend on how long the sender retries. Stripe retries automatically for up to three days in live mode.

**Writing a store:** `acquire` must check and write in one atomic operation. A "find, then create" pair lets two concurrent deliveries both run. `complete` and `release` must only touch the record whose `token` matches, so a slow first attempt cannot delete the record of a newer one. Expiry is decided by comparing the stored time with `now`. A PostgreSQL store (pseudocode with a node-postgres style `db.query`):

```typescript
import type { IdempotencyStore } from '@kotodayori/core';

// CREATE TABLE webhook_idempotency (
//   idempotency_key TEXT PRIMARY KEY,
//   status TEXT NOT NULL,       -- 'in_progress' | 'completed'
//   token TEXT,
//   expires_at BIGINT NOT NULL  -- epoch milliseconds
// );
const sqlStore: IdempotencyStore = {
  async acquire(key, { inProgressTtlMs, now }) {
    const token = crypto.randomUUID();
    // Inserts a new key or takes over an expired record. A live record is left alone (rowCount is 0).
    const written = await db.query(
      `INSERT INTO webhook_idempotency (idempotency_key, status, token, expires_at)
       VALUES ($1, 'in_progress', $2, $3)
       ON CONFLICT (idempotency_key) DO UPDATE
         SET status = EXCLUDED.status, token = EXCLUDED.token, expires_at = EXCLUDED.expires_at
         WHERE webhook_idempotency.expires_at <= $4`,
      [key, token, now + inProgressTtlMs, now]
    );
    if (written.rowCount === 1) {
      return { status: 'acquired', token };
    }
    const { rows } = await db.query(
      'SELECT status FROM webhook_idempotency WHERE idempotency_key = $1',
      [key]
    );
    return { status: rows[0]?.status === 'completed' ? 'completed' : 'in_progress' };
  },
  async complete(key, token, { ttlMs, now }) {
    await db.query(
      `UPDATE webhook_idempotency SET status = 'completed', expires_at = $3
       WHERE idempotency_key = $1 AND token = $2 AND status = 'in_progress'`,
      [key, token, now + ttlMs]
    );
  },
  async release(key, token) {
    await db.query(
      `DELETE FROM webhook_idempotency
       WHERE idempotency_key = $1 AND token = $2 AND status = 'in_progress'`,
      [key, token]
    );
  },
};
```

Whether Cloudflare D1 accepts the same `ON CONFLICT` syntax has not been verified. Do not use Cloudflare KV: it is eventually consistent and cannot provide the atomic check-and-write. `createInMemoryIdempotencyStore()` from `@kotodayori/core` is for tests only, because records do not leave the process.

**Choosing the key:** the default key is `event.id`. If one store serves several webhook sources, add a prefix so IDs from different senders cannot collide: ``key: (event) => `stripe:${event.id}` ``. Stripe's documentation also notes that, rarely, separate Event objects are created for the same occurrence, and suggests using the `data.object` ID together with `event.type` for that case. That key also drops legitimate repeats such as several `customer.updated` events for one customer, so it is not the default. Pass it yourself only if it fits your handlers: ``key: (event) => `${event.type}:${(event.data.object as { id: string }).id}` ``.

**Event ID Format:**
Stripe event IDs use the "evt_" prefix followed by an alphanumeric string containing mixed upper and lowercase letters and digits (e.g., `evt_1NG8Du2eZvKYlo2CUI79vXWy`). Test-mode event IDs may appear with the "evt_test_" prefix. These IDs are guaranteed to be unique across all your Stripe events.

### Error Handling and Information Disclosure

Error messages from webhook verification should never expose internal details to the client. This package sanitizes all verification error responses:

```typescript
// Instead of exposing error details like:
// { error: "Unable to verify signature: invalid timestamp" }

// The adapter responds with:
// { error: "Verification failed" }

// Actual error details are logged server-side:
// console.error('Webhook verification failed:', err)
```

Configure your logging to capture these details for debugging while keeping client responses safe:

```typescript
// Your application logging (in production, use a proper logging service)
router.on('payment_intent.succeeded', async (event) => {
  try {
    // Process payment
  } catch (error) {
    console.error('Payment processing failed for event:', event.id, error);
    throw error; // This error will be handled by onError handler
  }
});
```

## Type Safety Examples

The router provides full IntelliSense and type checking:

```typescript
// TypeScript knows the exact type
router.on('payment_intent.succeeded', async (event) => {
  const amount = event.data.object.amount; // number
  const currency = event.data.object.currency; // string
  const status = event.data.object.status; // "succeeded"
});

// Invalid event names are caught at compile time
router.on('invalid.event.name', async (event) => {
  // ❌ TypeScript error: "invalid.event.name" is not a valid Stripe event type
});
```

## Maintaining Event Types

`StripeEventMap` is derived from `Stripe.Event`. Installing a newer `stripe` package updates the map at compile time. Run `pnpm typecheck` in this package after a bump.

## Requirements

- Node.js 22.x, 24.x, or 26.x and later
- TypeScript >= 5.3
- Stripe SDK >= 23.0.0

## Related Packages

- [`@kotodayori/core`](../core) - Core webhook routing logic
- [`@kotodayori/hono`](../hono) - Hono framework adapter
- [`@kotodayori/express`](../express) - Express framework adapter
- [`@kotodayori/lambda`](../lambda) - AWS Lambda adapter
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge adapter
- [`@kotodayori/zod`](../zod) - Zod schema validation helpers

## Documentation

For more examples and guides, see the [main documentation](../../README.md).

## License

MIT

# Kotodayori

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fcore.svg?logo=npm&label=core)](https://www.npmjs.com/package/@kotodayori/core)
[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fstripe.svg?logo=npm&label=stripe)](https://www.npmjs.com/package/@kotodayori/stripe)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fcore.svg)](https://www.npmjs.com/package/@kotodayori/core)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fcore.svg)](./LICENSE)

A Hono-inspired, type-safe webhook routing library for TypeScript.

![`npx create-kotodayori` scaffolding a project and a signed webhook reaching its handler with HTTP 200](assets/demo-scaffold.gif)

## Overview

Kotodayori provides a clean, type-safe API for handling webhooks from any event source. It features a modular architecture with adapters for popular frameworks and platforms, and a pluggable verifier system for signature validation.

> **Languages / 日本語**: Japanese package READMEs are available for [`@kotodayori/core`](./packages/core/README.ja.md) and [`@kotodayori/stripe`](./packages/stripe/README.ja.md).

## Try it in your browser

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/hideokamoto/kotodayori/tree/main/examples/stackblitz-demo?file=src/router.ts)

The [StackBlitz demo](./examples/stackblitz-demo) signs fake Stripe events and sends them to a Kotodayori webhook endpoint, so you can watch routing and signature verification without a Stripe account. Edit `src/router.ts` to try your own handlers.

Not using Stripe? The [custom webhooks demo](./examples/custom-webhooks-demo) uses the generic `WebhookRouter` with hand-written verifiers for CircleCI and LINE, including a LINE request that carries several events ([open in StackBlitz](https://stackblitz.com/github/hideokamoto/kotodayori/tree/main/examples/custom-webhooks-demo?file=src/routers.ts)).

## Features

- **Type-Safe**: Full TypeScript support with generic event type definitions
- **Framework Adapters**: Built-in support for Hono, Express, AWS Lambda, EventBridge, and any Web-standard `Request`/`Response` runtime (Cloudflare Workers, Bun, Deno, Next.js App Router, React Router)
- **Pluggable Verification**: Bring your own verifier for any webhook provider
- **Middleware Support**: Add cross-cutting concerns with middleware
- **Flexible Routing**: Group handlers, mount nested routers, and fanout patterns
- **Stripe Support**: First-class support for all Stripe event types from the installed `stripe` package

![`router.on('...')` event name autocomplete and a typo caught as a compile error](assets/demo-typesafety.gif)

## Packages

| Package | npm | Description |
|---------|-----|-------------|
| [`@kotodayori/core`](./packages/core) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Fcore.svg)](https://www.npmjs.com/package/@kotodayori/core) | Core webhook routing logic and Verifier type |
| [`@kotodayori/stripe`](./packages/stripe) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Fstripe.svg)](https://www.npmjs.com/package/@kotodayori/stripe) | Stripe-specific type definitions, router, and verifier |
| [`@kotodayori/zod`](./packages/zod) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Fzod.svg)](https://www.npmjs.com/package/@kotodayori/zod) | Zod schema validation helpers |
| [`@kotodayori/hono`](./packages/hono) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Fhono.svg)](https://www.npmjs.com/package/@kotodayori/hono) | Hono framework adapter |
| [`@kotodayori/fetch`](./packages/fetch) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Ffetch.svg)](https://www.npmjs.com/package/@kotodayori/fetch) | Web-standard `Request`/`Response` adapter (Workers, Bun, Deno, Next.js, React Router) |
| [`@kotodayori/express`](./packages/express) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Fexpress.svg)](https://www.npmjs.com/package/@kotodayori/express) | Express framework adapter |
| [`@kotodayori/lambda`](./packages/lambda) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Flambda.svg)](https://www.npmjs.com/package/@kotodayori/lambda) | AWS Lambda adapter |
| [`@kotodayori/eventbridge`](./packages/eventbridge) | [![npm](https://img.shields.io/npm/v/%40kotodayori%2Feventbridge.svg)](https://www.npmjs.com/package/@kotodayori/eventbridge) | AWS EventBridge adapter |
| [`create-kotodayori`](./packages/create-kotodayori) | [![npm](https://img.shields.io/npm/v/create-kotodayori.svg)](https://www.npmjs.com/package/create-kotodayori) | Scaffolding tool for creating new projects |

## Examples (monorepo)

Runnable sample apps live under [`examples/`](./examples/README.md): `sample-hono-stripe` and `sample-express-stripe`. They use `workspace:*` to depend on local `@kotodayori/*` packages. After `pnpm install` and `pnpm build` from the repo root, run `pnpm dev` inside an example directory.

## AI agents (Cursor / Claude Code)

- Root [`AGENTS.md`](./AGENTS.md) — short always-on context when working in this repository.
- **Distributable skill `kotodayori-webhooks`**: lives under [`skills/kotodayori-webhooks/SKILL.md`](./skills/kotodayori-webhooks/SKILL.md) in the [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) layout so you can install it with the official CLI or `gh` — see [`skills/README.md`](./skills/README.md).

- **Distributable skill `create-kotodayori`**: [`skills/create-kotodayori/SKILL.md`](./skills/create-kotodayori/SKILL.md) teaches an agent to run the scaffolding CLI safely (preview first, ask before installing or calling the Stripe CLI). The docs site also serves it at `/skill.md` and `/.well-known/agent-skills/index.json`.

```bash
npx skills add hideokamoto/kotodayori --skill kotodayori-webhooks -y
npx skills add hideokamoto/kotodayori --skill create-kotodayori -y
```

- **Claude Code plugin `kotodayori`**: this repository is also a Claude Code marketplace, and the same two skills ship as one plugin (`.claude-plugin/`). They then run as `/kotodayori:kotodayori-webhooks` and `/kotodayori:create-kotodayori`.

```bash
claude plugin marketplace add hideokamoto/kotodayori
claude plugin install kotodayori@kotodayori
```

When you change the `create-kotodayori` CLI (flags, accepted values, `engines.node`), update `skills/create-kotodayori/SKILL.md` in the same pull request. `packages/create-kotodayori/src/skill.test.ts` fails when they drift apart.

## Getting Started

The fastest way to get started is using the scaffolding tool:

```bash
npx create-kotodayori
```

This will interactively guide you through creating a new Kotodayori project with your preferred framework and package manager.

You can also specify options directly:

```bash
# Create a new Hono-based webhook handler
npx create-kotodayori my-webhook-handler --fw=hono

# With custom package manager
npx create-kotodayori my-webhook-handler --fw=hono --pm=pnpm
```

## Installation

```bash
# For Stripe with Hono
pnpm add @kotodayori/stripe @kotodayori/hono stripe

# For Stripe with Express
pnpm add @kotodayori/stripe @kotodayori/express stripe

# For Stripe with AWS Lambda
pnpm add @kotodayori/stripe @kotodayori/lambda stripe

# For custom webhooks (without Stripe)
pnpm add @kotodayori/core @kotodayori/hono  # or @kotodayori/fetch, @kotodayori/express, @kotodayori/lambda
```

## Quick Start (Stripe)

### With Hono

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

// Register event handlers with full type safety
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

### With Express

```typescript
import express from 'express';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { expressAdapter } from '@kotodayori/express';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('charge.succeeded', async (event) => {
  console.log('Charge succeeded:', event.data.object.id);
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

## Custom Webhooks (Non-Stripe)

Kotodayori can be used with any webhook provider by implementing a custom verifier.

### Define Your Event Types

```typescript
import { WebhookRouter, type WebhookEvent, type Verifier } from '@kotodayori/core';

// Define your event types
interface GitHubPushEvent extends WebhookEvent {
  type: 'push';
  data: { object: { ref: string; commits: Array<{ message: string }> } };
}

interface GitHubPullRequestEvent extends WebhookEvent {
  type: 'pull_request.opened' | 'pull_request.closed';
  data: { object: { number: number; title: string } };
}

type GitHubEventMap = {
  'push': GitHubPushEvent;
  'pull_request.opened': GitHubPullRequestEvent;
  'pull_request.closed': GitHubPullRequestEvent;
};
```

### Create a Custom Verifier

```typescript
import crypto from 'crypto';

function createGitHubVerifier(secret: string): Verifier {
  return (payload, headers) => {
    const signature = headers['x-hub-signature-256'];
    if (!signature) {
      throw new Error('Missing x-hub-signature-256 header');
    }

    const hmac = crypto.createHmac('sha256', secret);
    const digest = 'sha256=' + hmac.update(payload).digest('hex');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(digest))) {
      throw new Error('Invalid signature');
    }

    const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    const body = JSON.parse(text);
    return {
      event: {
        id: headers['x-github-delivery'] ?? crypto.randomUUID(),
        type: headers['x-github-event'] ?? 'unknown',
        data: { object: body },
      },
    };
  };
}
```

### Use with an Adapter

```typescript
import { Hono } from 'hono';
import { WebhookRouter } from '@kotodayori/core';
import { honoAdapter } from '@kotodayori/hono';

const router = new WebhookRouter<GitHubEventMap>();

router.on('push', async (event) => {
  console.log('Push to:', event.data.object.ref);
});

router.on('pull_request.opened', async (event) => {
  console.log('PR opened:', event.data.object.title);
});

const app = new Hono();

app.post('/github-webhook', honoAdapter(router, {
  verifier: createGitHubVerifier(process.env.GITHUB_WEBHOOK_SECRET!),
}));
```

## Advanced Usage

### Grouping Handlers

```typescript
const router = new StripeWebhookRouter();

// Group related event handlers
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    // Handle payment_intent.succeeded
  });

  r.on('payment_failed', async (event) => {
    // Handle payment_intent.payment_failed
  });

  r.on('canceled', async (event) => {
    // Handle payment_intent.canceled
  });
});
```

### Multiple Handlers for Same Event

```typescript
// Register multiple handlers for the same event
router.on('customer.subscription.created', async (event) => {
  await sendWelcomeEmail(event.data.object.customer);
});

router.on('customer.subscription.created', async (event) => {
  await trackAnalytics(event);
});

router.on('customer.subscription.created', async (event) => {
  await notifySlack(event);
});
```

### Fanout Pattern

```typescript
// Execute handlers in parallel with error handling
router.fanout('payment_intent.succeeded', [
  async (event) => await updateDatabase(event),
  async (event) => await sendReceipt(event),
  async (event) => await trackRevenue(event),
], {
  strategy: 'best-effort', // Continue even if some handlers fail
  onError: (error) => console.error('Handler failed:', error),
});
```

### Middleware

```typescript
// Add logging middleware
router.use(async (event, next) => {
  console.log(`[${event.type}] Processing event ${event.id}`);
  const start = Date.now();

  await next();

  const duration = Date.now() - start;
  console.log(`[${event.type}] Completed in ${duration}ms`);
});

// Add error handling middleware
router.use(async (event, next) => {
  try {
    await next();
  } catch (error) {
    console.error(`Error processing ${event.type}:`, error);
    // Send to error tracking service
    throw error;
  }
});
```

### Nested Routers

```typescript
// Create a subscription router
const subscriptionRouter = new StripeWebhookRouter();
subscriptionRouter.on('created', async (event) => { /* ... */ });
subscriptionRouter.on('updated', async (event) => { /* ... */ });
subscriptionRouter.on('deleted', async (event) => { /* ... */ });

// Mount it under the customer.subscription prefix
const mainRouter = new StripeWebhookRouter();
mainRouter.route('customer.subscription', subscriptionRouter);
```

## Error Handling

### Custom Error Handler

```typescript
app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
  onError: async (error, event) => {
    // Log to monitoring service
    console.error(`Failed to process ${event?.type}:`, error);

    // Send to error tracking
    await Sentry.captureException(error, {
      tags: { eventType: event?.type, eventId: event?.id },
    });
  },
}));
```

## Type Safety

Kotodayori provides full type inference for all Stripe events:

```typescript
router.on('payment_intent.succeeded', async (event) => {
  // event is typed as Stripe.PaymentIntentSucceededEvent
  const amount = event.data.object.amount; // TypeScript knows this exists
  const currency = event.data.object.currency; // Fully typed
});

// TypeScript will error on invalid event names
router.on('invalid.event.name', async (event) => {
  // ❌ Compile error: invalid event name
});
```

## Development

### Setup

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Type check
pnpm typecheck

# Lint
pnpm lint
```

### Project Structure

```
kotodayori/
├── packages/
│   ├── core/          # Core routing logic and Verifier type
│   ├── stripe/        # Stripe type definitions and verifier
│   ├── hono/          # Hono adapter
│   ├── fetch/         # Web-standard fetch adapter
│   ├── express/       # Express adapter
│   ├── lambda/        # AWS Lambda adapter
│   └── eventbridge/   # AWS EventBridge adapter
├── package.json
└── pnpm-workspace.yaml
```

### Maintaining Stripe Events

`StripeEventMap` is `{ [E in Stripe.Event as E['type']]: E }`. It follows the `stripe` package this repo installs. `pnpm typecheck` fails if that union no longer has a literal `type` on each member.

## Requirements

- Node.js 22.x, 24.x, or 26.x and later
- TypeScript >= 5.3
- Stripe SDK >= 23.0.0 (for `@kotodayori/stripe`)

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Credits

Inspired by [Hono](https://hono.dev/)'s elegant API design.

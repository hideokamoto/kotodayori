---
title: "@kotodayori/express"
description: Express framework adapter for Kotodayori
---

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fexpress.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/express)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fexpress.svg)](https://www.npmjs.com/package/@kotodayori/express)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fexpress.svg)](https://www.npmjs.com/package/@kotodayori/express)

The Express adapter connects a Kotodayori router to an Express app. You must provide the raw request body for signature verification.

## Installation

```bash
pnpm add @kotodayori/express express
```

**Peer dependency**: `express` >= 4.17.0

## Usage

You **must** use `express.raw({ type: 'application/json' })` so the route receives the raw body. Do not use `express.json()` for the webhook route. `expressWebhook(router, options)` returns that `express.raw` middleware and `expressAdapter` as a pair. The templates and the Express sample keep the two calls explicit.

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

app.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  expressAdapter(router, {
    verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
    onError: async (error, event) => console.error(error, event.type),
  })
);

app.listen(3000);
```

## API

```typescript
function expressAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: {
    verifier: Verifier;
    onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;
    logger?: Logger;
    createContext?: (req: Request, res: Response) => TContext | Promise<TContext>;
  }
): express.RequestHandler
```

`expressWebhook` returns `express.raw({ type: 'application/json' })` and `expressAdapter`.

```typescript
app.post('/webhook', ...expressWebhook(router, { verifier }));
```

- **verifier**. Required.
- **onError**. Optional. Called with the error and the verified event when a handler throws.
- **logger**. Optional. Receives adapter diagnostics such as verification failures. Defaults to `consoleLogger`.
- **createContext**. Optional. Builds the context passed to handlers. Required when the router's context type is not satisfied by the Express `Request`. Defaults to `(req) => req`.

`expressWebhook` requires Express 4.17.0 or later, the release that added `express.raw`.

If the body is already parsed (for example by `express.json()`), the adapter responds with **400 Bad Request** and does not call the verifier.

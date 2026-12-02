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

**Peer dependency**: `express` >= 4.0.0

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
    onError: async (error) => console.error(error),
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
    onError?: (error: Error, event?: WebhookEvent) => Promise<void>;
  }
): express.RequestHandler
```

If the body is already parsed (e.g. by `express.json()`), the adapter responds with **400 Bad Request** and does not call the verifier. Always put `express.raw({ type: 'application/json' })` before the adapter on the webhook route.

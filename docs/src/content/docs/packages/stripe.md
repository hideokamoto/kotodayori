---
title: "@kotodayori/stripe"
description: Stripe-specific types, router, and verifier
---

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fstripe.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/stripe)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fstripe.svg)](https://www.npmjs.com/package/@kotodayori/stripe)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fstripe.svg)](https://www.npmjs.com/package/@kotodayori/stripe)

The Stripe package extends the core router with Stripe-specific types and provides a signature verifier for Stripe webhooks.

## Installation

```bash
pnpm add @kotodayori/stripe stripe
```

## Main exports

| Export | Description |
|--------|-------------|
| `StripeWebhookRouter` | Router with full Stripe event type inference |
| `StripeEventMap` | Manually maintained map of Stripe webhook event names to types |
| `createStripeVerifier(stripe, secret)` | Factory for Stripe signature verification |
| `StripeVerifierRuntimeError` | Thrown by the verifier when the Stripe SDK fails for a reason other than signature verification |
| Re-exports from `@kotodayori/core` | `WebhookRouter`, `WebhookEvent`, `Verifier`, etc. |

## Type-safe event handlers

Event names are autocompleted and validated; the handler receives the correct Stripe event type:

```typescript
import { StripeWebhookRouter } from '@kotodayori/stripe';

const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  // event is Stripe.PaymentIntentSucceededEvent
  const amount = event.data.object.amount;
  const currency = event.data.object.currency;
});

router.on('customer.subscription.created', async (event) => {
  // event is Stripe.CustomerSubscriptionCreatedEvent
  const customerId = event.data.object.customer;
});
```

## Signature verification

Use `createStripeVerifier` with your Stripe instance and webhook signing secret:

```typescript
import Stripe from 'stripe';
import { createStripeVerifier } from '@kotodayori/stripe';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const verifier = createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!);

// Pass verifier to your adapter (e.g. honoAdapter(router, { verifier }))
```

The verifier validates the `Stripe-Signature` header and returns the parsed event. Never parse the webhook body before verification.

A missing or empty `stripe-signature` header throws a plain `Error` (`Missing stripe-signature header`) before the Stripe SDK runs. It is not a `StripeSignatureVerificationError`.

Signature mismatches, expired timestamps and malformed headers are rethrown as Stripe's `StripeSignatureVerificationError`. Any other error from the Stripe SDK is wrapped in `StripeVerifierRuntimeError` with the original error as `cause`, because it usually means the runtime, not the request, is the problem. For example, on StackBlitz WebContainers the Stripe SDK's Node.js build throws from `crypto.timingSafeEqual`; run Node.js with `--conditions=worker` there so the SDK loads its web-standard build.

## Stripe event coverage

`StripeEventMap` is manually maintained. It tracks Stripe webhook event names across categories such as:

- `account.*`, `charge.*`, `checkout.session.*`, `customer.*`
- `invoice.*`, `payment_intent.*`, `subscription.*`, and more

See the [Stripe Events API](https://stripe.com/docs/api/events/types) for the full list. When the Stripe SDK is updated, run `pnpm run check-events` in the stripe package to detect missing or obsolete events.

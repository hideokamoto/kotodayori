---
"@kotodayori/core": patch
"@kotodayori/hono": patch
"@kotodayori/express": patch
"@kotodayori/lambda": patch
"@kotodayori/eventbridge": patch
"@kotodayori/stripe": minor
"@kotodayori/zod": minor
"create-kotodayori": patch
---

Derive `StripeEventMap` from `Stripe.Event`, pass a missing Stripe signature through to the SDK, and keep Zod sibling fields on the event. HTTP adapters share `WebhookHandlerOptions`. Hono and Express scaffolds load `.env`.

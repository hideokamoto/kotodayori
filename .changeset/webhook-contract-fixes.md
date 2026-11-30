---
"@kotodayori/core": minor
"@kotodayori/express": minor
"@kotodayori/hono": patch
"@kotodayori/lambda": minor
"@kotodayori/eventbridge": patch
"@kotodayori/stripe": minor
"@kotodayori/zod": patch
"create-kotodayori": patch
---

Resolve mounted routers when an event is dispatched, and align webhook adapters with the core HTTP contract.

`route()` keeps the child router and looks it up at dispatch, so handlers and middleware registered on the child afterward still run, and only for event types that child owns. Direct handlers and mounts run in registration order. `fanout()` copies its list, rejects blank types and unknown strategies, and awaits `onError`. `handleWebhook` returns 400 for a non-raw body, conflicting header values, or a missing `event.type`, and turns a thrown non-Error into an `Error` whose `cause` is the original value. A context provider is required in the type when the router context cannot be `undefined`. `@kotodayori/core` also exports Web Crypto HMAC helpers.

`expressWebhook` registers `express.raw` with the adapter. The Express peer dependency is `>=4.17.0`, the release that added `express.raw`. The Lambda adapter accepts API Gateway payload format 2.0. The EventBridge adapter requires `detail.data.object` and awaits `onError`. Stripe verification accepts an optional timestamp tolerance. Zod `registerAll` goes through the same registration guard as `register`.

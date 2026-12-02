# @kotodayori/zod

## 2.1.0

### Minor Changes

- 647f79f: Derive `StripeEventMap` from `Stripe.Event`, pass a missing Stripe signature through to the SDK, and keep Zod sibling fields on the event. HTTP adapters share `WebhookHandlerOptions`. Hono and Express scaffolds load `.env`.

### Patch Changes

- Updated dependencies [647f79f]
  - @kotodayori/core@2.1.1

## 2.0.1

### Patch Changes

- 2b4a4d1: Resolve mounted routers when an event is dispatched, and align webhook adapters with the core HTTP contract.

  `route()` keeps the child router and looks it up at dispatch, so handlers and middleware registered on the child afterward still run, and only for event types that child owns. Direct handlers and mounts run in registration order. `fanout()` copies its list, rejects blank types and unknown strategies, and awaits `onError`. `handleWebhook` returns 400 for a non-raw body, conflicting header values, or a missing `event.type`, and turns a thrown non-Error into an `Error` whose `cause` is the original value. A context provider is required in the type when the router context cannot be `undefined`. `@kotodayori/core` also exports Web Crypto HMAC helpers.

  `expressWebhook` registers `express.raw` with the adapter. The Express peer dependency is `>=4.17.0`, the release that added `express.raw`. The Lambda adapter accepts API Gateway payload format 2.0. The EventBridge adapter requires `detail.data.object` and awaits `onError`. Stripe verification accepts an optional timestamp tolerance. Zod `registerAll` goes through the same registration guard as `register`.

- Updated dependencies [2b4a4d1]
  - @kotodayori/core@2.1.0

## 2.0.0

### Major Changes

- a4cec80: **BREAKING (types):** these packages accept or return a `Verifier`, and the `Verifier` type they re-export now follows `@kotodayori/core` 2.0.0: `payload` is `string | Uint8Array` instead of `string | Buffer`. A custom verifier annotated as `(payload: string | Buffer, headers) => ...` no longer type-checks when passed as the `verifier` option (hono, express, lambda, fetch) or to `createZodVerifier` (zod). Runtime behavior is unchanged: the Express and Lambda adapters still pass a `Buffer` or a string.

  See the migration guide in the `@kotodayori/core` 2.0.0 release notes: remove the `Buffer` annotation or write `string | Uint8Array`, and replace `payload.toString()` with `new TextDecoder().decode(payload)` for non-string payloads.

  `@kotodayori/fetch` is below 1.0.0, so this breaking change ships as a minor release (0.2.0).

### Patch Changes

- Updated dependencies [0c95925]
  - @kotodayori/core@2.0.0

## 1.1.0

### Minor Changes

- a478b52: Add an injectable `Logger` interface. `WebhookRouter`, `StripeWebhookRouter`, the Hono/Express/Lambda adapters, `SchemaRegistry`, and `withValidation` accept a `logger` option (defaults to `consoleLogger`). `consoleLogger` and `silentLogger` are exported from `@kotodayori/core`.

### Patch Changes

- Updated dependencies [a478b52]
  - @kotodayori/core@1.3.0

## 1.0.3

### Patch Changes

- 23dbfa0: Update dev dependencies for TypeScript 6 compatibility

  Bumped `typescript` to v6, `@types/node` to v25, `vitest` to v4.1, and other
  dev tooling to their latest versions. No changes to public API or runtime
  behaviour.

- Updated dependencies [23dbfa0]
  - @kotodayori/core@1.2.1

## 1.0.2

### Patch Changes

- cec7631: Add `WebhookDispatcher` structural interface; adapters no longer require `as unknown as WebhookRouter` casts.

  The root cause of consumers needing `honoAdapter(router as unknown as WebhookRouter, ...)` was that
  `WebhookRouter` is a **nominal** type (its `private handlers` and `private middlewares` fields make
  TypeScript treat two instances of the class from different installed copies of `@kotodayori/core` as
  incompatible). When a consumer's project ends up with duplicate installs — e.g. `@kotodayori/hono`
  and `@kotodayori/stripe` resolving to different `@kotodayori/core` versions — the `StripeWebhookRouter`
  the user holds is not assignable to the `WebhookRouter` the adapter expects.

  **Changes:**

  - `@kotodayori/core` exports a new `WebhookDispatcher<TEvent>` interface with a single method:
    `dispatch(event: TEvent): Promise<void>`. Interfaces are matched **structurally**, so a router from
    any copy of core satisfies it. `WebhookRouter` now declares `implements WebhookDispatcher`.

  - All adapters (`honoAdapter`, `expressAdapter`, `lambdaAdapter`, `eventBridgeAdapter`) now accept
    `WebhookDispatcher` for their `router` parameter instead of the concrete `WebhookRouter` class.
    Verifier-event type inference (`TEvent`) is preserved independently of the router parameter.

  - All adapter packages re-export `WebhookDispatcher` from their public surface alongside the existing
    core re-exports. `@kotodayori/stripe` also re-exports it for convenience.

  - Internal `workspace:*` dependency ranges on `@kotodayori/core` are changed to `workspace:^` so that
    published packages use a caret range (e.g. `^1.1.0`), allowing package managers to deduplicate to a
    single copy and preventing the duplicate-install scenario in the first place.

- Updated dependencies [cec7631]
  - @kotodayori/core@1.2.0

## 1.0.1

### Patch Changes

- Updated dependencies [486a755]
  - @kotodayori/core@1.1.0

## 1.0.0

### Major Changes

- e8e57b4: Rename npm scope from `@tayori/*` to `@kotodayori/*` and CLI from `create-tayori` to `create-kotodayori` to avoid trademark conflict with tayori.com (PR TIMES customer support SaaS).

  Migration: replace `@tayori/<pkg>` with `@kotodayori/<pkg>` in your imports and `package.json` dependencies, and use `npx create-kotodayori` instead of `npx create-tayori`. The public API is unchanged.

### Patch Changes

- Updated dependencies [e8e57b4]
  - @kotodayori/core@1.0.0

## 0.0.1

### Minor Changes

- Initial release of `@kotodayori/zod`: Zod validation helpers for Kotodayori.

# @kotodayori/core

## 2.2.0

### Minor Changes

- 760b1eb: Add the `idempotency()` middleware. It acquires a key before the handlers run, completes it on success, and releases it when a handler throws, so the sender's retry runs the event again. A duplicate that is still in progress throws `IdempotencyInProgressError`, which HTTP adapters answer with 500. The store is passed in through the `IdempotencyStore` interface (`acquire`, `complete`, `release`). `createInMemoryIdempotencyStore()` is for tests only.

## 2.1.1

### Patch Changes

- 647f79f: Derive `StripeEventMap` from `Stripe.Event`, pass a missing Stripe signature through to the SDK, and keep Zod sibling fields on the event. HTTP adapters share `WebhookHandlerOptions`. Hono and Express scaffolds load `.env`.

## 2.1.0

### Minor Changes

- 2b4a4d1: Resolve mounted routers when an event is dispatched, and align webhook adapters with the core HTTP contract.

  `route()` keeps the child router and looks it up at dispatch, so handlers and middleware registered on the child afterward still run, and only for event types that child owns. Direct handlers and mounts run in registration order. `fanout()` copies its list, rejects blank types and unknown strategies, and awaits `onError`. `handleWebhook` returns 400 for a non-raw body, conflicting header values, or a missing `event.type`, and turns a thrown non-Error into an `Error` whose `cause` is the original value. A context provider is required in the type when the router context cannot be `undefined`. `@kotodayori/core` also exports Web Crypto HMAC helpers.

  `expressWebhook` registers `express.raw` with the adapter. The Express peer dependency is `>=4.17.0`, the release that added `express.raw`. The Lambda adapter accepts API Gateway payload format 2.0. The EventBridge adapter requires `detail.data.object` and awaits `onError`. Stripe verification accepts an optional timestamp tolerance. Zod `registerAll` goes through the same registration guard as `register`.

## 2.0.2

### Patch Changes

- e9bd3ab: feat(core): add `onUnhandled` callback for events with no registered handlers

  `WebhookRouterOptions` accepts `onUnhandled?: EventHandler<WebhookEvent, TContext>`, invoked inside the middleware chain when a dispatched event type matches no handler — a hook for metrics, dead-letter queues, or alerts beyond the built-in log line (which still fires). `StripeWebhookRouter` inherits it via `WebhookRouter`'s constructor.

## 2.0.1

### Patch Changes

- a90e6aa: feat(core): log a one-line notice when an event type has no registered handlers

  `WebhookRouter.dispatch()` now logs `No handlers registered for event type "<type>" (id: <id>)` through the router's logger when an event matches no handler. It prefers `logger.debug`, falls back to `logger.info`, then `logger.warn`, so minimal loggers still see it while full loggers keep it out of warn-level noise (providers like Stripe deliver every subscribed event type, so unhandled types are routine). The response and middleware contract are unchanged.

## 2.0.0

### Major Changes

- 0c95925: **BREAKING:** `Verifier` now takes `payload: string | Uint8Array` instead of `string | Buffer`, and `handleWebhook` takes `rawBody: string | Uint8Array`. The published type declarations no longer reference the Node-only `Buffer`, so they type-check in environments without `@types/node` (Cloudflare Workers types, Deno). Node.js `Buffer` is a `Uint8Array` subclass, so the Express and Lambda adapters behave exactly the same at runtime.

  Migrating custom verifiers:

  - A verifier annotated as `(payload: string | Buffer, headers) => ...` is no longer assignable to `Verifier` (function parameters are contravariant). Remove the annotation so `Verifier` infers it, or write `string | Uint8Array`.
  - `payload.toString()` and `payload.toString('utf8')` must be replaced. On a plain `Uint8Array`, `toString()` returns comma-separated numbers (for example `"123,34,105,100"`), not the text, and `toString('utf8')` does not compile. Decode explicitly:

    ```ts
    // Before
    const body = JSON.parse(payload.toString());

    // After
    const text =
      typeof payload === "string" ? payload : new TextDecoder().decode(payload);
    const body = JSON.parse(text);
    ```

  - Keep verifying the signature over the raw `payload`, never over parsed or re-serialized JSON. `node:crypto` HMAC and Web Crypto both accept `Uint8Array`.

## 1.5.0

### Minor Changes

- ababf60: Pass a per-request context to handlers. `WebhookRouter` (and `StripeWebhookRouter`) take a `TContext` type parameter; `dispatch(event, context)` forwards it to handlers (second argument), `fanout()` handlers and middleware (third argument). The context argument of `dispatch()`, `EventHandler` and `Middleware` is optional when `TContext` admits `undefined` (including the default `unknown`), so existing `dispatch(event)`, `handler(event)` and `middleware(event, next)` calls still compile, and a `dispatch(event)` without a context still calls handlers with the event alone.

  **Behaviour change:** when mounted through an adapter, handlers now always receive a second argument (and middleware a third). Handlers that ignore it are unaffected; a function registered as a handler that already used an optional second parameter for something else will now receive the adapter's request object there.

  Adapters now pass their request object by default — Hono `c` (so handlers can reach `c.env` bindings on Cloudflare Workers), the fetch adapter's `Request`, Express `req`, and `{ event, context }` for Lambda (`LambdaInvocation`) and EventBridge (`EventBridgeInvocation`) — and accept a `createContext` option to build a custom context. `createContext` is required by the types when the router's context is not satisfied by the default, and errors thrown from it are handled like handler errors. On Hono, the context a router needs (bindings, path params, validated input) is checked against the app at `app.post(...)`. The Express adapter no longer sends its own 200/500 response when user code (`createContext`, or a handler via `req.res`) has already responded.

  `@kotodayori/core` also exports `ContextFactory`, `ContextFactoryOption`, `contextProvider` and `dispatchWithContext` for adapter authors, and `handleWebhook` takes an optional `getContext` argument (built with `contextProvider`) that is called only after verification succeeds.

## 1.4.0

### Minor Changes

- b7ae349: Add `@kotodayori/fetch`, a Web-standard `(request: Request) => Promise<Response>` adapter for Cloudflare Workers, Bun, Deno, Next.js App Router, React Router and other runtimes that pass a standard `Request`. Non-POST requests get `405` with `Allow: POST`.

  Add `handleWebhook()` to `@kotodayori/core`: the shared verify → dispatch → respond flow (empty body → 400, verification failure → 400, handler error → `onError` then 500, success → 200). The Hono, Express and Lambda adapters now delegate to it; their responses are unchanged.

## 1.3.0

### Minor Changes

- a478b52: Add an injectable `Logger` interface. `WebhookRouter`, `StripeWebhookRouter`, the Hono/Express/Lambda adapters, `SchemaRegistry`, and `withValidation` accept a `logger` option (defaults to `consoleLogger`). `consoleLogger` and `silentLogger` are exported from `@kotodayori/core`.

## 1.2.1

### Patch Changes

- 23dbfa0: Update dev dependencies for TypeScript 6 compatibility

  Bumped `typescript` to v6, `@types/node` to v25, `vitest` to v4.1, and other
  dev tooling to their latest versions. No changes to public API or runtime
  behaviour.

## 1.2.0

### Minor Changes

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

## 1.1.0

### Minor Changes

- 486a755: Improve type inference and type safety across the router and adapters.

  - `WebhookRouter.group()` now preserves the parent router's event-map types.
    Handlers registered via `group(prefix, ...).on(suffix, handler)` receive the
    concrete event type for `prefix.suffix` (e.g. `Stripe.Subscription` for
    `data.object`) instead of the previously erased `WebhookEvent` / `unknown`.
    Invalid suffixes for a given prefix are now rejected at compile time.

  - The framework adapters (`honoAdapter`, `expressAdapter`, `lambdaAdapter`) now
    infer the verifier's event type as an independent generic, decoupled from the
    router's event map. A typed router (such as `StripeWebhookRouter`) is no
    longer rejected when the verifier returns an event union that differs from the
    router's map — for example when the installed Stripe SDK ships events that the
    hand-maintained `StripeEventMap` does not yet include. This removes the need
    for `as unknown as WebhookRouter` workarounds at the call site.

## 1.0.0

### Major Changes

- e8e57b4: Rename npm scope from `@tayori/*` to `@kotodayori/*` and CLI from `create-tayori` to `create-kotodayori` to avoid trademark conflict with tayori.com (PR TIMES customer support SaaS).

  Migration: replace `@tayori/<pkg>` with `@kotodayori/<pkg>` in your imports and `package.json` dependencies, and use `npx create-kotodayori` instead of `npx create-tayori`. The public API is unchanged.

## 0.0.1

### Minor Changes

- Initial release of `@kotodayori/core`: the core webhook routing framework for Kotodayori.

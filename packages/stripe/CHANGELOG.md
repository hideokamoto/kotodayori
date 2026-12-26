# @kotodayori/stripe

## 2.2.1

### Patch Changes

- 5859d19: README: replace the duplicate-event examples with `idempotency()` from `@kotodayori/core`. The old examples skipped failed events on retry and let concurrent duplicates both run. The SQL store example acquires a key, or takes over an expired one, in a single `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE` statement.

## 2.2.0

### Minor Changes

- 647f79f: Derive `StripeEventMap` from `Stripe.Event`, pass a missing Stripe signature through to the SDK, and keep Zod sibling fields on the event. HTTP adapters share `WebhookHandlerOptions`. Hono and Express scaffolds load `.env`.

### Patch Changes

- Updated dependencies [647f79f]
  - @kotodayori/core@2.1.1

## 2.1.0

### Minor Changes

- 2b4a4d1: Resolve mounted routers when an event is dispatched, and align webhook adapters with the core HTTP contract.

  `route()` keeps the child router and looks it up at dispatch, so handlers and middleware registered on the child afterward still run, and only for event types that child owns. Direct handlers and mounts run in registration order. `fanout()` copies its list, rejects blank types and unknown strategies, and awaits `onError`. `handleWebhook` returns 400 for a non-raw body, conflicting header values, or a missing `event.type`, and turns a thrown non-Error into an `Error` whose `cause` is the original value. A context provider is required in the type when the router context cannot be `undefined`. `@kotodayori/core` also exports Web Crypto HMAC helpers.

  `expressWebhook` registers `express.raw` with the adapter. The Express peer dependency is `>=4.17.0`, the release that added `express.raw`. The Lambda adapter accepts API Gateway payload format 2.0. The EventBridge adapter requires `detail.data.object` and awaits `onError`. Stripe verification accepts an optional timestamp tolerance. Zod `registerAll` goes through the same registration guard as `register`.

### Patch Changes

- Updated dependencies [2b4a4d1]
  - @kotodayori/core@2.1.0

## 2.0.1

### Patch Changes

- fad48ec: fix: point the `require` condition's `types` at `dist/index.d.cts`

  The `require` condition resolved to the ESM declaration file (`dist/index.d.ts`) while loading the CommonJS build, so CommonJS consumers type-checking with `moduleResolution: node16` / `nodenext` got ESM types for a CommonJS module ("Masquerading as ESM" in Are the Types Wrong?). The build already emits `dist/index.d.cts`; `@kotodayori/core`, `lambda`, `eventbridge` and `zod` already point at it.

## 2.0.0

### Major Changes

- 0c95925: **BREAKING:** the `stripe` peer dependency is now `>=23.0.0` (it was `>=17.0.0`). This is the major release announced when Stripe SDK versions older than v23 were deprecated. Upgrade `stripe` to v23 or later before upgrading this package. With an older SDK, `createStripeVerifier()` still logs a one-time warning, which now says the SDK is not supported (it previously said the next major release would require v23).

  `createStripeVerifier` also declares its payload as `string | Uint8Array` to match `Verifier` in `@kotodayori/core` 2.0.0. No code change is needed for callers (a Node.js `Buffer` is still accepted); the Stripe SDK's `constructEventAsync` takes `string | Uint8Array` directly.

### Patch Changes

- Updated dependencies [0c95925]
  - @kotodayori/core@2.0.0

## 1.6.0

### Minor Changes

- ababf60: Pass a per-request context to handlers. `WebhookRouter` (and `StripeWebhookRouter`) take a `TContext` type parameter; `dispatch(event, context)` forwards it to handlers (second argument), `fanout()` handlers and middleware (third argument). The context argument of `dispatch()`, `EventHandler` and `Middleware` is optional when `TContext` admits `undefined` (including the default `unknown`), so existing `dispatch(event)`, `handler(event)` and `middleware(event, next)` calls still compile, and a `dispatch(event)` without a context still calls handlers with the event alone.

  **Behaviour change:** when mounted through an adapter, handlers now always receive a second argument (and middleware a third). Handlers that ignore it are unaffected; a function registered as a handler that already used an optional second parameter for something else will now receive the adapter's request object there.

  Adapters now pass their request object by default — Hono `c` (so handlers can reach `c.env` bindings on Cloudflare Workers), the fetch adapter's `Request`, Express `req`, and `{ event, context }` for Lambda (`LambdaInvocation`) and EventBridge (`EventBridgeInvocation`) — and accept a `createContext` option to build a custom context. `createContext` is required by the types when the router's context is not satisfied by the default, and errors thrown from it are handled like handler errors. On Hono, the context a router needs (bindings, path params, validated input) is checked against the app at `app.post(...)`. The Express adapter no longer sends its own 200/500 response when user code (`createContext`, or a handler via `req.res`) has already responded.

  `@kotodayori/core` also exports `ContextFactory`, `ContextFactoryOption`, `contextProvider` and `dispatchWithContext` for adapter authors, and `handleWebhook` takes an optional `getContext` argument (built with `contextProvider`) that is called only after verification succeeds.

### Patch Changes

- Updated dependencies [ababf60]
  - @kotodayori/core@1.5.0

## 1.5.0

### Minor Changes

- a478b52: Add an injectable `Logger` interface. `WebhookRouter`, `StripeWebhookRouter`, the Hono/Express/Lambda adapters, `SchemaRegistry`, and `withValidation` accept a `logger` option (defaults to `consoleLogger`). `consoleLogger` and `silentLogger` are exported from `@kotodayori/core`.

### Patch Changes

- Updated dependencies [a478b52]
  - @kotodayori/core@1.3.0

## 1.4.0

### Minor Changes

- 8eebe84: Add Stripe v23 event types to `StripeEventMap` and deprecate Stripe SDK versions older than v23

  Eight new event types introduced in Stripe v23 are now covered:
  `apps.install.created`, `apps.install.deleted`, `apps.install.updated`,
  `financial_connections.account.expected_deactivation_date_updated`,
  `financial_connections.account.supported_payment_method_types_updated`,
  `financial_connections.account.upcoming_deactivation`,
  `financial_connections.authorization.expected_deactivation_date_updated`,
  `financial_connections.authorization.upcoming_deactivation`.

  Stripe SDK versions older than v23 are now deprecated. The peer dependency still
  accepts `stripe` >= 17.0.0, but the next major release will require `stripe` >= 23.0.0.
  `createStripeVerifier()` logs a one-time `console.warn` when it receives a Stripe
  instance older than v23. With an older SDK and `skipLibCheck: false`, the new event
  types above fail to type-check because the SDK does not define them.

## 1.3.0

### Minor Changes

- e9f6d09: Add `StripeVerifierRuntimeError` for Stripe SDK failures that are not signature verification failures

  `createStripeVerifier` now rethrows Stripe's `StripeSignatureVerificationError` (signature mismatch, expired timestamp, malformed header) unchanged, and wraps any other error from the Stripe SDK in the new `StripeVerifierRuntimeError`, keeping the original error as `cause`. Its message explains that the signature itself was not judged invalid and points to runtime incompatibilities, such as the Stripe SDK's Node.js build throwing from `crypto.timingSafeEqual` on StackBlitz WebContainers (`--conditions=worker` avoids it).

  Code that inspected non-signature errors thrown by the verifier should now read them from `error.cause`.

## 1.2.0

### Minor Changes

- 23dbfa0: Add Stripe v22 `reserve.*` event types to `StripeEventMap`

  Seven new event types introduced in Stripe v22 are now covered:
  `reserve.hold.created`, `reserve.hold.updated`, `reserve.plan.created`,
  `reserve.plan.disabled`, `reserve.plan.expired`, `reserve.plan.updated`,
  `reserve.release.created`.

### Patch Changes

- Updated dependencies [23dbfa0]
  - @kotodayori/core@1.2.1

## 1.1.1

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

## 1.1.0

### Minor Changes

- 55a69c4: Make `createStripeVerifier` use Stripe's asynchronous `constructEventAsync()`
  so webhook signature verification works on Edge runtimes (Cloudflare Workers,
  Deno Deploy) in addition to Node.js.

  On Edge runtimes the Stripe SDK relies on the Web Crypto `SubtleCryptoProvider`,
  which only supports asynchronous verification. The previous synchronous
  `constructEvent()` call threw `SubtleCryptoProvider cannot be used in a
synchronous context`. The verifier now returns a `Promise<VerifyResult>`; all
  Kotodayori adapters already `await` the verifier, so existing Node.js usage
  continues to work unchanged.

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

- Initial release of `@kotodayori/stripe`: Stripe-specific utilities and types for Kotodayori.

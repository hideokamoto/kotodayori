import type Stripe from 'stripe';

/**
 * Maps each Stripe event type string to the SDK event with that `type`.
 * Derived from `Stripe.Event`, so it tracks the installed `stripe` package.
 */
export type StripeEventMap = {
  [E in Stripe.Event as E['type']]: E;
};

/**
 * All valid Stripe event type names
 */
export type StripeEventName = keyof StripeEventMap;

/**
 * Get the event type for a given event name
 */
export type StripeEventType<T extends StripeEventName> = StripeEventMap[T];

/**
 * Re-export Stripe.Event for convenience
 */
export type { Stripe };

import { WebhookRouter, type WebhookDispatcher, type WebhookEvent, type EventHandler, type Verifier, type VerifyResult } from '@kotodayori/core';
export { WebhookRouter, type WebhookDispatcher, type WebhookEvent, type EventHandler, type Verifier, type VerifyResult };

/**
 * Type-safe Stripe Webhook Router
 * Uses Stripe's event types for full type inference
 *
 * @typeParam TContext - Per-dispatch context forwarded to handlers (e.g. Hono's `c` on
 *   Cloudflare Workers, so handlers can reach `c.env` bindings). Defaults to `unknown`.
 */
export class StripeWebhookRouter<TContext = unknown> extends WebhookRouter<StripeEventMap, TContext> {}

/**
 * Creates a Stripe webhook verifier function
 *
 * This verifier handles Stripe signature verification using the stripe-signature header
 * and returns the verified Stripe event.
 *
 * Internally it uses Stripe's asynchronous `constructEventAsync`, which works in
 * both Node.js and Edge runtimes (e.g. Cloudflare Workers, Deno Deploy). On Edge
 * runtimes the Stripe SDK relies on `SubtleCryptoProvider`, which only supports
 * asynchronous signature verification, so the synchronous `constructEvent` cannot
 * be used there. `constructEventAsync` runs fine on Node.js too, making this a
 * single verifier that works across all supported runtimes.
 *
 * A missing or empty `stripe-signature` header is passed through to `constructEventAsync`,
 * which throws `StripeSignatureVerificationError`. Signature mismatches, expired timestamps,
 * and malformed headers are rethrown as that same error. Any other error from the Stripe SDK
 * (for example a runtime whose `node:crypto` is incompatible with it) is wrapped in
 * {@link StripeVerifierRuntimeError}, with the original error as `cause`. `handleWebhook`
 * still maps every verifier throw to HTTP 400.
 *
 * @param stripe - Pre-configured Stripe instance
 * @param webhookSecret - Stripe webhook secret (starts with 'whsec_')
 * @param options - Optional verifier settings (for example signature timestamp tolerance)
 * @returns A Verifier function compatible with all Kotodayori adapters
 *
 * @example
 * ```typescript
 * import Stripe from 'stripe';
 * import { createStripeVerifier, StripeWebhookRouter } from '@kotodayori/stripe';
 * import { honoAdapter } from '@kotodayori/hono';
 *
 * const stripe = new Stripe(process.env.STRIPE_API_KEY!);
 * const router = new StripeWebhookRouter();
 *
 * // With Hono
 * app.post('/webhook', honoAdapter(router, {
 *   verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
 * }));
 *
 * // With Express
 * app.post('/webhook',
 *   express.raw({ type: 'application/json' }),
 *   expressAdapter(router, {
 *     verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
 *   })
 * );
 *
 * // With Lambda
 * export const handler = lambdaAdapter(router, {
 *   verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
 * });
 *
 * // With Cloudflare Workers / Edge runtimes
 * const stripe = new Stripe(env.STRIPE_API_KEY, {
 *   httpClient: Stripe.createFetchHttpClient(),
 * });
 * app.post('/webhook', honoAdapter(router, {
 *   verifier: createStripeVerifier(stripe, env.STRIPE_WEBHOOK_SECRET),
 * }));
 * ```
 */
export interface CreateStripeVerifierOptions {
  /**
   * Seconds of clock skew allowed when validating the `Stripe-Signature` timestamp.
   * When omitted, Stripe's SDK default tolerance is used.
   */
  tolerance?: number;
}

export function createStripeVerifier(
  stripe: Stripe,
  webhookSecret: string,
  options?: CreateStripeVerifierOptions
): Verifier<Stripe.Event> {
  warnIfUnsupportedStripeVersion(stripe);

  return async (
    payload: string | Uint8Array,
    headers: Record<string, string | undefined>
  ): Promise<VerifyResult<Stripe.Event>> => {
    const signature = headers['stripe-signature'] ?? '';

    let event: Stripe.Event;
    try {
      const constructArgs: [string | Uint8Array, string, string, number?] = [
        payload,
        signature,
        webhookSecret,
      ];
      if (options?.tolerance !== undefined) {
        constructArgs.push(options.tolerance);
      }
      event = await stripe.webhooks.constructEventAsync(...constructArgs);
    } catch (err) {
      if (isStripeSignatureVerificationError(err)) {
        throw err;
      }
      throw new StripeVerifierRuntimeError(err);
    }

    return { event };
  };
}

/** The lowest `stripe` major version this package supports (also the floor of the `stripe` peer dependency) */
const MIN_STRIPE_VERSION = 23;

let hasWarnedUnsupportedStripeVersion = false;

/**
 * Warns once per process when the Stripe SDK is older than the minimum supported version, for
 * example when peer dependency warnings were ignored. `stripe.VERSION` exists on instances from
 * Stripe SDK v17 onward; when it is missing or unparseable (for example a mocked instance),
 * nothing is logged.
 */
function warnIfUnsupportedStripeVersion(stripe: Stripe): void {
  if (hasWarnedUnsupportedStripeVersion) {
    return;
  }
  const version = (stripe as { VERSION?: unknown }).VERSION;
  if (typeof version !== 'string') {
    return;
  }
  const major = Number.parseInt(version, 10);
  if (Number.isNaN(major) || major >= MIN_STRIPE_VERSION) {
    return;
  }
  hasWarnedUnsupportedStripeVersion = true;
  console.warn(
    `[@kotodayori/stripe] Stripe SDK v${version} is not supported by this version of @kotodayori/stripe, ` +
      `which requires stripe >= ${MIN_STRIPE_VERSION}.0.0. ` +
      `Event types added in Stripe SDK v${MIN_STRIPE_VERSION} are missing from older SDKs.`
  );
}

/**
 * Checks for Stripe's `StripeSignatureVerificationError` by its `type` field rather than
 * `instanceof`: the Node.js and web-standard builds of the Stripe SDK define separate classes.
 */
export function isStripeSignatureVerificationError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: unknown }).type === 'StripeSignatureVerificationError'
  );
}

/**
 * Thrown by {@link createStripeVerifier} when the Stripe SDK fails for a reason other than
 * signature verification, for example when the runtime's `node:crypto` is incompatible with
 * the Stripe SDK's Node.js build. The original error is kept as `cause`.
 *
 * Signature mismatches, expired timestamps and malformed `Stripe-Signature` headers are not
 * wrapped: they are rethrown as Stripe's own `StripeSignatureVerificationError`.
 *
 * @example
 * On StackBlitz WebContainers, the Stripe SDK's Node.js build throws from
 * `crypto.timingSafeEqual` while comparing signatures. Running Node.js with
 * `--conditions=worker` makes the SDK load its web-standard build, which does not use
 * `node:crypto`.
 */
export class StripeVerifierRuntimeError extends Error {
  override readonly name = 'StripeVerifierRuntimeError';

  constructor(cause: unknown) {
    const original = cause instanceof Error ? cause.message : String(cause);
    super(
      `Stripe webhook verification failed with an error that is not a signature verification failure: ${original}\n` +
        'The signature itself was not judged invalid. If this error comes from crypto or buffer handling, ' +
        "the runtime may be incompatible with the Stripe SDK's Node.js build. On StackBlitz WebContainers, " +
        "run Node.js with `--conditions=worker` so the Stripe SDK loads its web-standard build.",
      { cause }
    );
  }
}

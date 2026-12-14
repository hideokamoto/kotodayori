/**
 * Base interface for webhook events
 */
export interface WebhookEvent {
  id: string;
  type: string;
  data: { object: unknown };
}

/**
 * Default event map that accepts any string event type
 */
export type DefaultEventMap = Record<string, WebhookEvent>;

/**
 * Extracts the valid event suffixes for a given prefix from an event map.
 *
 * For example, given a map with keys `customer.subscription.created` and
 * `customer.subscription.deleted`, `EventSuffix<Map, 'customer.subscription'>`
 * resolves to `'created' | 'deleted'`.
 *
 * For the default (open) event map this resolves to `string`, preserving the
 * previous loosely-typed behaviour.
 */
export type EventSuffix<
  TEventMap,
  TPrefix extends string,
> = Extract<keyof TEventMap, `${TPrefix}.${string}`> extends `${TPrefix}.${infer TSuffix}`
  ? TSuffix
  : never;

/**
 * Dot-separated prefixes of an event key.
 *
 * `'customer.subscription.created'` yields `'customer' | 'customer.subscription'`.
 * The full key is not a prefix. A union of keys distributes.
 */
export type EventKeyPrefixes<TKey extends string> = TKey extends `${infer Head}.${infer Tail}`
  ? Tail extends `${string}.${string}`
    ? Head | `${Head}.${EventKeyPrefixes<Tail>}`
    : Head
  : never;

/**
 * Prefixes accepted by `route()` and `group()`.
 *
 * An open map, where `string extends keyof TEventMap`, accepts any string.
 */
export type RoutePrefix<TEventMap extends Record<string, WebhookEvent>> = string extends keyof TEventMap
  ? string
  : EventKeyPrefixes<keyof TEventMap & string>;

/**
 * Rest arguments that carry the per-dispatch context.
 *
 * The context is required when `TContext` cannot be `undefined`, and optional
 * otherwise (including the default `unknown`), so routers that do not declare
 * a context keep the one-argument `dispatch(event)` call.
 */
export type ContextArgs<TContext> = undefined extends TContext
  ? [context?: TContext]
  : [context: TContext];

/**
 * Rest arguments for a function that builds the per-dispatch context.
 *
 * The provider is required when `TContext` excludes `undefined`, and optional
 * otherwise, including the default `unknown`.
 */
export type ContextProviderArgs<TContext> = undefined extends TContext
  ? [getContext?: () => TContext | Promise<TContext>]
  : [getContext: () => TContext | Promise<TContext>];

/**
 * Event handler function type
 *
 * @typeParam T - The event type
 * @typeParam TContext - The per-dispatch context passed to `dispatch()` (e.g. request bindings)
 */
export type EventHandler<T extends WebhookEvent, TContext = unknown> = (
  event: T,
  ...context: ContextArgs<TContext>
) => Promise<void>;

/**
 * Middleware function type
 *
 * @typeParam T - The event type
 * @typeParam TContext - The per-dispatch context passed to `dispatch()`
 */
export type Middleware<T extends WebhookEvent = WebhookEvent, TContext = unknown> = (
  event: T,
  next: () => Promise<void>,
  ...context: ContextArgs<TContext>
) => Promise<void>;

/**
 * Webhook verification result
 */
export interface VerifyResult<T extends WebhookEvent = WebhookEvent> {
  /** The verified webhook event */
  event: T;
}

/**
 * Webhook verifier function type
 *
 * A verifier is responsible for:
 * 1. Validating the webhook signature/authenticity
 * 2. Parsing the payload into a typed event object
 *
 * @param payload - Raw request body (string or Uint8Array). Node.js `Buffer` is a `Uint8Array`
 *   subclass, so adapters may pass one, but do not rely on `Buffer` methods: call
 *   `new TextDecoder().decode(payload)` rather than `payload.toString()`, which on a plain
 *   `Uint8Array` returns comma-separated numbers instead of the text.
 * @param headers - Request headers for signature verification
 * @returns The verified event wrapped in a VerifyResult
 * @throws Error if verification fails
 *
 * @example
 * ```typescript
 * // Stripe verifier
 * const verifier: Verifier = (payload, headers) => {
 *   const signature = headers['stripe-signature'];
 *   const event = stripe.webhooks.constructEvent(payload, signature, secret);
 *   return { event };
 * };
 *
 * // GitHub verifier
 * const verifier: Verifier = (payload, headers) => {
 *   const signature = headers['x-hub-signature-256'];
 *   // Verify HMAC signature over the raw payload...
 *   const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
 *   return { event: JSON.parse(text) };
 * };
 * ```
 */
export type Verifier<T extends WebhookEvent = WebhookEvent> = (
  payload: string | Uint8Array,
  headers: Record<string, string | undefined>
) => VerifyResult<T> | Promise<VerifyResult<T>>;

/**
 * Fanout strategy options
 */
export type FanoutStrategy = 'all-or-nothing' | 'best-effort';

/**
 * Fanout options. `onError` is only accepted with `best-effort`.
 */
export type FanoutOptions =
  | {
      /** Default: stop all handlers when one fails */
      strategy?: 'all-or-nothing';
      onError?: never;
    }
  | {
      strategy: 'best-effort';
      /** Called when an individual handler fails; omitted failures are logged on the router */
      onError?: (error: Error) => void;
    };

/**
 * Minimal logger contract used by Kotodayori packages.
 *
 * Only `warn` and `error` are required so that most logging libraries
 * (e.g. AWS Lambda Powertools Logger, pino, winston) or a thin wrapper
 * around an error tracker can be injected.
 */
export interface Logger {
  debug?(message: string, ...args: unknown[]): void;
  info?(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}

/**
 * Default logger that forwards to the global `console`
 */
export const consoleLogger: Logger = {
  debug: (message, ...args) => console.debug(message, ...args),
  info: (message, ...args) => console.info(message, ...args),
  warn: (message, ...args) => console.warn(message, ...args),
  error: (message, ...args) => console.error(message, ...args),
};

function logUnregisteredEventType(logger: Logger, message: string): void {
  if (logger.debug) {
    logger.debug(message);
  } else if (logger.info) {
    logger.info(message);
  } else {
    logger.warn(message);
  }
}

async function runWithMiddleware<TContext>(
  event: WebhookEvent,
  middlewares: Middleware<WebhookEvent, TContext>[],
  inner: () => Promise<void>,
  ...args: ContextArgs<TContext>
): Promise<void> {
  let chain = inner;
  for (let i = middlewares.length - 1; i >= 0; i--) {
    const middleware = middlewares[i];
    const next = chain;
    chain = async () => {
      if (middleware) {
        let nextCalled = false;
        const wrappedNext = async () => {
          if (nextCalled) {
            throw new Error('Middleware next() function called multiple times');
          }
          nextCalled = true;
          return await next();
        };
        await middleware(event, wrappedNext, ...args);
      }
    };
  }
  await chain();
}

const asyncFunctionConstructor = (async () => {}).constructor;

function assertNonBlankString(value: string, errorMessage: string): void {
  if (value.trim() === '' || value !== value.trim()) {
    throw new Error(errorMessage);
  }
}

function assertRegisteredEventType(event: string): void {
  if (event.trim() === '' || event !== event.trim()) {
    throw new Error('Event type cannot be an empty string or whitespace');
  }
}

function assertSyncCallback(callback: object): void {
  if (callback instanceof asyncFunctionConstructor) {
    throw new Error('group() callback must be synchronous');
  }
}

function parseEventTypesForRegistration(
  eventOrEvents: string | string[],
  emptyArrayLog: string,
  logger: Logger
): string[] | undefined {
  const events = Array.isArray(eventOrEvents) ? eventOrEvents : [eventOrEvents];
  if (Array.isArray(eventOrEvents) && eventOrEvents.length === 0) {
    logger.warn(emptyArrayLog);
    return undefined;
  }
  for (const event of events) {
    if (typeof event === 'string') {
      assertRegisteredEventType(event);
    }
  }
  return events;
}

type OwnedRegistration<TContext> =
  | { kind: 'handler'; eventType: string; handler: EventHandler<WebhookEvent, TContext> }
  | {
      kind: 'mount';
      prefix: string;
      // route() already checked the child. The list only needs the lookup target.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      child: WebhookRouter<any, any>;
    };

async function runFanoutHandlers<TContext>(
  evt: WebhookEvent,
  handlers: EventHandler<WebhookEvent, TContext>[],
  strategy: FanoutStrategy,
  onError: ((error: Error) => void) | undefined,
  logger: Logger,
  ...args: ContextArgs<TContext>
): Promise<void> {
  switch (strategy) {
    case 'all-or-nothing': {
      const promises = handlers.map((handler) => handler(evt, ...args));
      await Promise.all(promises);
      return;
    }
    case 'best-effort': {
      const promises = handlers.map(async (handler) => {
        try {
          await handler(evt, ...args);
        } catch (error: unknown) {
          const err = error instanceof Error ? error : new Error(String(error), { cause: error });
          if (onError) {
            await onError(err);
          } else {
            try {
              logger.error('Fanout handler failed:', err);
            } catch {
              // Logger failures must not prevent other handlers from running.
            }
          }
        }
      });
      const results = await Promise.allSettled(promises);
      for (const result of results) {
        if (result.status === 'rejected') {
          throw result.reason;
        }
      }
      return;
    }
    default: {
      const _exhaustive: never = strategy;
      throw new Error(`Unknown fanout strategy: ${String(_exhaustive)}`);
    }
  }
}

function webhookHeadersConflict(headers: Record<string, string | undefined>): boolean {
  const seen = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (seen.has(lower) && seen.get(lower) !== value) {
      return true;
    }
    seen.set(lower, value);
  }
  return false;
}

/**
 * Logger that discards every message
 */
export const silentLogger: Logger = {
  warn: () => {},
  error: () => {},
};

/**
 * Options for WebhookRouter
 *
 * @typeParam TContext - The per-dispatch context forwarded to `onUnhandled`
 */
export interface WebhookRouterOptions<TContext = unknown> {
  /** Logger used for warnings emitted by the router. Defaults to `consoleLogger`. */
  logger?: Logger;
  /**
   * Called when a dispatched event type has no registered handlers.
   *
   * Runs inside the middleware chain like a regular handler, so middleware
   * still observes the event and errors propagate through the same path as
   * handler failures. Use it for metrics, dead-letter queues, or alerts that
   * go beyond the built-in log line.
   */
  onUnhandled?: EventHandler<WebhookEvent, TContext>;
}

/**
 * Structural contract an adapter needs from a router: just the ability to
 * dispatch a verified event. Adapters accept this interface instead of the
 * concrete `WebhookRouter` class so that a router from a *different installed
 * copy* of `@kotodayori/core` (duplicate install) is still accepted without a
 * cast — interfaces are matched structurally, whereas `WebhookRouter` is
 * nominal because of its private fields.
 */
export interface WebhookDispatcher<TEvent extends WebhookEvent = WebhookEvent, TContext = unknown> {
  dispatch(event: TEvent, ...context: ContextArgs<TContext>): Promise<void>;
}

/**
 * Builds a router context from an adapter's per-request arguments
 * (e.g. Express `(req, res)`, Lambda `(event, context)`).
 */
export type ContextFactory<TArgs extends unknown[], TContext> = (
  ...args: TArgs
) => TContext | Promise<TContext>;

/**
 * The `createContext` option of an adapter whose default context is `TDefault`:
 * optional when `TDefault` already satisfies the router's `TContext`, required otherwise,
 * so a router can never be handed a context it was not typed for.
 */
export type ContextFactoryOption<TDefault, TContext, TArgs extends unknown[]> = [TDefault] extends [
  TContext,
]
  ? { createContext?: ContextFactory<TArgs, TContext> }
  : { createContext: ContextFactory<TArgs, TContext> };

/**
 * Defers the context for one dispatch: the value built by `createContext(...args)`, or
 * `defaultContext` when no factory is given. For adapters, which pass the result to
 * {@link handleWebhook} / {@link dispatchWithContext}: their option types (see
 * {@link ContextFactoryOption}) guarantee that `defaultContext` satisfies the router's
 * context whenever `createContext` is omitted. Nothing is called until the provider is.
 */
export function contextProvider<TContext, TArgs extends unknown[]>(
  createContext: ContextFactory<TArgs, TContext> | undefined,
  args: TArgs,
  defaultContext: unknown
): () => TContext | Promise<TContext> {
  return () => (createContext ? createContext(...args) : (defaultContext as TContext));
}

/**
 * Dispatches `event` with the context from `getContext`. `getContext` is required when
 * `TContext` excludes `undefined`, and optional otherwise, including the default
 * `unknown`. Omit it to dispatch the event alone when it is optional. Errors from
 * `getContext` propagate before anything is dispatched.
 */
export async function dispatchWithContext<TEvent extends WebhookEvent, TContext = unknown>(
  router: WebhookDispatcher<TEvent, TContext>,
  event: TEvent,
  ...contextProvider: ContextProviderArgs<TContext>
): Promise<void> {
  const getContext = contextProvider[0];
  const dispatcher = router as unknown as { dispatch(event: TEvent, ...context: unknown[]): Promise<void> };
  if (getContext) {
    await dispatcher.dispatch(event, await getContext());
  } else {
    await dispatcher.dispatch(event);
  }
}

/**
 * WebhookRouter - A type-safe event router for webhook events
 *
 * @typeParam TEventMap - A mapping of event type strings to their event types
 * @typeParam TContext - The per-dispatch context passed as the second argument of
 *   `dispatch()` and forwarded to every handler and middleware. Use it for values
 *   that only exist per request, such as Cloudflare Workers bindings (`c.env`).
 */
export class WebhookRouter<
  TEventMap extends Record<string, WebhookEvent> = DefaultEventMap,
  TContext = unknown,
> implements WebhookDispatcher<TEventMap[keyof TEventMap] | WebhookEvent, TContext> {
  private registrations: OwnedRegistration<TContext>[] = [];
  private middlewares: Middleware<WebhookEvent, TContext>[] = [];
  private readonly logger: Logger;
  private readonly onUnhandled: EventHandler<WebhookEvent, TContext> | undefined;

  constructor(options: WebhookRouterOptions<TContext> = {}) {
    this.logger = options.logger ?? consoleLogger;
    this.onUnhandled = options.onUnhandled;
  }

  /**
   * Register a handler for a specific event type
   *
   * @param event - The event type to handle
   * @param handler - The handler function
   * @returns this for chaining
   */
  on<T extends keyof TEventMap & string>(
    event: T,
    handler: EventHandler<TEventMap[T], TContext>
  ): this;

  /**
   * Register a handler for multiple event types
   *
   * @param events - Array of event types to handle
   * @param handler - The handler function
   * @returns this for chaining
   */
  on<T extends keyof TEventMap & string>(
    events: T[],
    handler: EventHandler<TEventMap[T], TContext>
  ): this;

  on<T extends keyof TEventMap & string>(
    eventOrEvents: T | T[],
    handler: EventHandler<TEventMap[T], TContext>
  ): this {
    const events = parseEventTypesForRegistration(
      eventOrEvents,
      'WebhookRouter.on(): Empty event array passed. No handlers registered.',
      this.logger
    );
    if (!events) {
      return this;
    }

    const bound = handler as EventHandler<WebhookEvent, TContext>;
    for (const event of events) {
      this.registrations.push({ kind: 'handler', eventType: event, handler: bound });
    }
    return this;
  }

  /**
   * Register a middleware function
   *
   * @param middleware - The middleware function
   * @returns this for chaining
   */
  use(middleware: Middleware<TEventMap[keyof TEventMap], TContext>): this {
    this.middlewares.push(middleware as Middleware<WebhookEvent, TContext>);
    return this;
  }

  /**
   * Mount a nested router with a prefix
   *
   * @param prefix - The event type prefix (e.g., 'customer.subscription')
   * @param router - The nested WebhookRouter instance. Its handlers receive this router's
   *   context, so its own context type must accept it (a router without a context always does).
   * @returns this for chaining
   */
  route<TChildContext>(
    prefix: RoutePrefix<TEventMap>,
    router: WebhookRouter<DefaultEventMap, TChildContext> &
      ([TContext] extends [TChildContext] ? unknown : never)
  ): this {
    assertNonBlankString(prefix, 'Route prefix cannot be an empty string or whitespace');
    this.registrations.push({ kind: 'mount', prefix, child: router });
    return this;
  }

  /**
   * Create a group of handlers with a common prefix
   *
   * @param prefix - The event type prefix (e.g., 'payment_intent')
   * @param callback - Function that receives a prefixed router
   * @returns this for chaining
   */
  group<TPrefix extends RoutePrefix<TEventMap>>(
    prefix: TPrefix,
    callback: (router: PrefixedRouter<TEventMap, TPrefix, TContext>) => void
  ): this {
    assertNonBlankString(prefix, 'Group prefix cannot be an empty string or whitespace');
    assertSyncCallback(callback);

    const prefixedRouter = new PrefixedRouter<TEventMap, TPrefix, TContext>(prefix, this, this.logger);
    callback(prefixedRouter);
    return this;
  }

  /**
   * Register multiple handlers to be executed in parallel (fanout pattern)
   *
   * @param event - The event type to handle
   * @param handlers - Array of handler functions to execute in parallel
   * @param options - Fanout options
   * @returns this for chaining
   */
  fanout<T extends keyof TEventMap & string>(
    event: T,
    handlers: Array<EventHandler<TEventMap[T], TContext>>,
    options: FanoutOptions = {}
  ): this {
    assertRegisteredEventType(event);
    const { strategy = 'all-or-nothing', onError } = options;
    if (strategy !== 'all-or-nothing' && strategy !== 'best-effort') {
      throw new Error(`Unknown fanout strategy: ${String(strategy)}`);
    }
    if (onError !== undefined && strategy !== 'best-effort') {
      throw new Error('onError is only valid with the best-effort strategy');
    }
    if (handlers.length === 0) {
      this.logger.warn('WebhookRouter.fanout(): Empty handlers array passed. No handlers registered.');
      return this;
    }

    const registered = [...handlers];
    const fanoutHandler: EventHandler<WebhookEvent, TContext> = async (evt, ...args) => {
      await runFanoutHandlers(
        evt,
        registered as EventHandler<WebhookEvent, TContext>[],
        strategy,
        onError,
        this.logger,
        ...args
      );
    };

    this.registrations.push({ kind: 'handler', eventType: event, handler: fanoutHandler });
    return this;
  }

  /**
   * Dispatch an event to registered handlers
   *
   * @param event - The event to dispatch
   * @param context - Per-dispatch context forwarded to handlers and middleware.
   *   Required when the router declares a `TContext` that excludes `undefined`.
   */
  async dispatch(
    event: TEventMap[keyof TEventMap] | WebhookEvent,
    ...args: ContextArgs<TContext>
  ): Promise<void> {
    const webhookEvent = event as WebhookEvent;
    await runWithMiddleware(
      webhookEvent,
      this.middlewares,
      () => this.runOwned(webhookEvent, webhookEvent.type, args, true),
      ...args
    );
  }

  private owns(lookupType: string): boolean {
    return this.registrations.some((registration) => this.registrationOwns(registration, lookupType));
  }

  private registrationOwns(registration: OwnedRegistration<TContext>, lookupType: string): boolean {
    switch (registration.kind) {
      case 'handler':
        return registration.eventType === lookupType;
      case 'mount': {
        if (!lookupType.startsWith(`${registration.prefix}.`)) {
          return false;
        }
        return registration.child.owns(lookupType.slice(registration.prefix.length + 1));
      }
      default: {
        const _exhaustive: never = registration;
        return _exhaustive;
      }
    }
  }

  private async runOwned(
    event: WebhookEvent,
    lookupType: string,
    args: ContextArgs<TContext>,
    reportUnhandled: boolean
  ): Promise<void> {
    const registrations = this.registrations.slice();
    const steps = registrations.filter((registration) => this.registrationOwns(registration, lookupType));

    if (reportUnhandled && steps.length === 0) {
      logUnregisteredEventType(
        this.logger,
        `No handlers registered for event type "${event.type}" (id: ${event.id})`
      );
      await this.onUnhandled?.(event, ...args);
      return;
    }

    for (const step of steps) {
      switch (step.kind) {
        case 'handler':
          await step.handler(event, ...args);
          break;
        case 'mount': {
          const suffix = lookupType.slice(step.prefix.length + 1);
          await runWithMiddleware(
            event,
            step.child.middlewares,
            () => step.child.runOwned(event, suffix, args, false),
            ...args
          );
          break;
        }
        default: {
          const _exhaustive: never = step;
          throw new Error(`Unknown registration: ${String(_exhaustive)}`);
        }
      }
    }
  }
}

/**
 * Helper class for group() syntax that adds prefix to event types
 *
 * @typeParam TEventMap - The parent router's event map
 * @typeParam TPrefix - The event type prefix this group is scoped to
 * @typeParam TContext - The parent router's per-dispatch context
 */
class PrefixedRouter<
  TEventMap extends Record<string, WebhookEvent> = DefaultEventMap,
  TPrefix extends string = string,
  TContext = unknown,
> {
  constructor(
    private prefix: TPrefix,
    private parent: WebhookRouter<TEventMap, TContext>,
    private logger: Logger
  ) {}

  /**
   * Register a handler for a single event type (with prefix)
   */
  on<TSuffix extends EventSuffix<TEventMap, TPrefix>>(
    event: TSuffix,
    handler: EventHandler<TEventMap[`${TPrefix}.${TSuffix}` & keyof TEventMap], TContext>
  ): this;

  /**
   * Register a handler for multiple event types (with prefix)
   */
  on<TSuffix extends EventSuffix<TEventMap, TPrefix>>(
    events: TSuffix[],
    handler: EventHandler<TEventMap[`${TPrefix}.${TSuffix}` & keyof TEventMap], TContext>
  ): this;

  on(
    eventOrEvents: string | string[],
    handler: EventHandler<never, TContext>
  ): this {
    const events = parseEventTypesForRegistration(
      eventOrEvents,
      'PrefixedRouter.on(): Empty event array passed. No handlers registered.',
      this.logger
    );
    if (!events) {
      return this;
    }

    const parent = this.parent as unknown as WebhookRouter<DefaultEventMap, TContext>;
    const bound = handler as EventHandler<WebhookEvent, TContext>;

    for (const event of events) {
      parent.on(`${this.prefix}.${event}`, bound);
    }
    return this;
  }

  /**
   * Register a middleware function on the parent router (not limited to this group's prefix).
   */
  use(middleware: Middleware<TEventMap[keyof TEventMap], TContext>): this {
    this.parent.use(middleware);
    return this;
  }
}

/**
 * Lowercases header names before signature verification (e.g. `Stripe-Signature` → `stripe-signature`).
 */
export function lowercaseWebhookHeaders(
  headers: Record<string, string | undefined>
): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}

/**
 * Collects headers from a Web `Headers` instance (Fetch API, Hono raw request).
 */
export function headersFromHeadersObject(headers: Headers): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((value, key) => {
    record[key] = value;
  });
  return record;
}

/**
 * Flattens Node-style incoming headers (Express `req.headers`, API Gateway).
 */
export function headersFromIncomingHeaders(
  headers: Record<string, string | string[] | undefined | null>
): Record<string, string | undefined> {
  const record: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === null || value === undefined) {
      continue;
    }
    record[key] = Array.isArray(value) ? value[0] : value;
  }
  return record;
}

/**
 * Options shared by HTTP adapters built on {@link handleWebhook}
 */
export interface WebhookHandlerOptions<T extends WebhookEvent = WebhookEvent> {
  /** Webhook verifier function for signature validation and event parsing */
  verifier: Verifier<T>;
  /** Custom error handler, called when dispatching a verified event fails */
  onError?: (error: Error, event: T) => Promise<void> | void;
  /** Logger for adapter diagnostics such as verification failures. Defaults to `consoleLogger`. */
  logger?: Logger;
}

/**
 * Framework-agnostic HTTP result produced by {@link handleWebhook}
 */
export type WebhookHandlerResult =
  | { status: 200; body: { received: true } }
  | { status: 400 | 500; body: { error: string } };

/**
 * Runs the shared verify → dispatch → respond flow for an HTTP webhook request.
 *
 * Adapters only need to extract the raw body and headers from their framework's
 * request object and translate the returned `{ status, body }` into their
 * framework's response. The raw body is handed to the verifier as-is; it must
 * never be a parsed JSON object.
 *
 * - Empty or whitespace-only body → 400 `Request body cannot be empty`
 * - Body that is not a string or Uint8Array → 400 `Request body must be a string or Uint8Array`
 * - Header names that differ only by case and carry different values → 400 `Conflicting header values`
 * - Verifier throws/rejects, or `event.type` is not a string → log, then 400 `Verification failed`
 * - Dispatch (or `getContext`) throws/rejects → `onError` is called (failures from `onError`
 *   are logged), then 500
 * - Otherwise → 200 `{ received: true }`
 *
 * @param router - A WebhookDispatcher (any object with a `dispatch(event)` method, e.g. WebhookRouter)
 * @param options - Verifier and optional error handler
 * @param rawBody - Raw request body (string or Uint8Array; a Node.js Buffer is accepted)
 * @param headers - Request headers; keys are lowercased before reaching the verifier
 * @param getContext - Builds the per-request context forwarded to handlers (see
 *   {@link contextProvider}). Called only after verification succeeds. Required when the
 *   router context excludes `undefined`. Omit it when the context is optional.
 */
export async function handleWebhook<TEvent extends WebhookEvent = WebhookEvent, TContext = unknown>(
  router: WebhookDispatcher<TEvent, TContext>,
  options: WebhookHandlerOptions<TEvent>,
  rawBody: string | Uint8Array,
  headers: Record<string, string | undefined>,
  ...contextProvider: ContextProviderArgs<TContext>
): Promise<WebhookHandlerResult> {
  const { verifier, onError, logger = consoleLogger } = options;

  if (typeof rawBody !== 'string' && !(rawBody instanceof Uint8Array)) {
    return { status: 400, body: { error: 'Request body must be a string or Uint8Array' } };
  }

  const bodyString = payloadToText(rawBody);
  if (!bodyString.trim()) {
    return { status: 400, body: { error: 'Request body cannot be empty' } };
  }

  if (webhookHeadersConflict(headers)) {
    return { status: 400, body: { error: 'Conflicting header values' } };
  }

  let event: TEvent;

  try {
    const result = await verifier(rawBody, lowercaseWebhookHeaders(headers));
    if (typeof result?.event?.type !== 'string') {
      try {
        logger.error('Webhook verification failed: event.type is not a string');
      } catch {
        // Logger failures must not prevent the 400 response.
      }
      return { status: 400, body: { error: 'Verification failed' } };
    }
    event = result.event;
  } catch (err) {
    try {
      logger.error('Webhook verification failed:', err);
    } catch {
      // Logger failures must not prevent the 400 response.
    }
    return { status: 400, body: { error: 'Verification failed' } };
  }

  try {
    await dispatchWithContext(router, event, ...contextProvider);
    return { status: 200, body: { received: true } };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err), { cause: err });

    if (onError) {
      try {
        await onError(error, event);
      } catch (onErrorFailure) {
        try {
          logger.error('onError handler failed:', onErrorFailure);
        } catch {
          // Logger failures must not prevent the 500 response.
        }
      }
    }

    return { status: 500, body: { error: 'Internal server error' } };
  }
}

/**
 * Result of {@link IdempotencyStore.acquire}. Only `acquired` carries the token that
 * `complete` and `release` must present.
 */
export type AcquireResult =
  | { status: 'acquired'; token: string }
  | { status: 'in_progress' }
  | { status: 'completed' };

/**
 * Storage for {@link idempotency}. Expiry is decided by comparing the stored time with
 * `now`, not by the backend's own eviction, which may lag.
 */
export interface IdempotencyStore {
  /**
   * If the key is absent or its record has expired, writes an in-progress record and returns
   * `acquired`. The check and the write must be one atomic operation.
   */
  acquire(key: string, opts: { inProgressTtlMs: number; now: number }): Promise<AcquireResult>;
  /** Marks the in-progress record whose token matches as completed, expiring `ttlMs` after `now`. */
  complete(key: string, token: string, opts: { ttlMs: number; now: number }): Promise<void>;
  /** Deletes the in-progress record whose token matches (the handler failed). */
  release(key: string, token: string): Promise<void>;
}

/** Returns the idempotency key for an event. `undefined` or `''` skips deduplication. */
export type IdempotencyKeyFn<T extends WebhookEvent, TContext = unknown> = (
  event: T,
  ...context: ContextArgs<TContext>
) => string | undefined;

export interface IdempotencyOptions<T extends WebhookEvent, TContext = unknown> {
  /** Where records are kept. Supplied by the caller. */
  store: IdempotencyStore;
  /** Defaults to `(event) => event.id` */
  key?: IdempotencyKeyFn<T, TContext>;
  /** How long a completed record is kept, in milliseconds */
  ttlMs: number;
  /** How long an in-progress record is honoured, in milliseconds */
  inProgressTtlMs: number;
  /** Defaults to `consoleLogger` */
  logger?: Logger;
  /** Current time in milliseconds. Defaults to `Date.now`. */
  now?: () => number;
}

/**
 * Thrown when the same key is already being processed. HTTP adapters answer 500,
 * so the sender retries later.
 */
export class IdempotencyInProgressError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Webhook event with idempotency key "${key}" is already being processed`);
    this.name = 'IdempotencyInProgressError';
    this.key = key;
  }
}

function logSafely(logger: Logger, message: string, error: unknown): void {
  try {
    logger.error(message, error);
  } catch {
    // Logger failures must not change the dispatch outcome.
  }
}

/**
 * Middleware that runs the rest of the chain at most once per key. Register it with
 * `router.use()` on the outermost router.
 *
 * - First delivery: acquire, run, complete.
 * - Handler throws: release, then rethrow so the sender retries.
 * - Completed duplicate: skip.
 * - In-progress duplicate: throw {@link IdempotencyInProgressError}.
 * - `acquire` fails: throw. `complete` / `release` fail: log only.
 * - No key: warn and run without deduplication.
 */
export function idempotency<T extends WebhookEvent, TContext = unknown>(
  options: IdempotencyOptions<T, TContext>
): Middleware<T, TContext> {
  const {
    store,
    key: getKey = (event: T) => event.id,
    ttlMs,
    inProgressTtlMs,
    logger = consoleLogger,
    now = Date.now,
  } = options;

  return async (event, next, ...context) => {
    const key = getKey(event, ...context);
    if (!key) {
      logger.warn(`idempotency: no key for event "${event.type}" (id: ${event.id}); duplicates are not skipped`);
      await next();
      return;
    }

    const acquired = await store.acquire(key, { inProgressTtlMs, now: now() });
    switch (acquired.status) {
      case 'completed':
        return;
      case 'in_progress':
        throw new IdempotencyInProgressError(key);
      case 'acquired':
        break;
      default: {
        const _exhaustive: never = acquired;
        throw new Error(`Unknown acquire status: ${String(_exhaustive)}`);
      }
    }

    try {
      await next();
    } catch (error) {
      try {
        await store.release(key, acquired.token);
      } catch (releaseError) {
        logSafely(logger, `idempotency: failed to release key "${key}"`, releaseError);
      }
      throw error;
    }

    try {
      await store.complete(key, acquired.token, { ttlMs, now: now() });
    } catch (completeError) {
      logSafely(logger, `idempotency: failed to complete key "${key}"`, completeError);
    }
  };
}

/**
 * In-memory {@link IdempotencyStore} for tests. Records live in one process only,
 * so do not use it in production.
 */
export function createInMemoryIdempotencyStore(): IdempotencyStore {
  type Entry = { state: 'in_progress'; token: string; expiresAt: number } | { state: 'completed'; expiresAt: number };
  const entries = new Map<string, Entry>();
  let lastToken = 0;

  return {
    async acquire(key, { inProgressTtlMs, now }) {
      const entry = entries.get(key);
      if (entry && now < entry.expiresAt) {
        return { status: entry.state };
      }
      const token = String(++lastToken);
      entries.set(key, { state: 'in_progress', token, expiresAt: now + inProgressTtlMs });
      return { status: 'acquired', token };
    },
    async complete(key, token, { ttlMs, now }) {
      const entry = entries.get(key);
      if (entry?.state === 'in_progress' && entry.token === token) {
        entries.set(key, { state: 'completed', expiresAt: now + ttlMs });
      }
    },
    async release(key, token) {
      const entry = entries.get(key);
      if (entry?.state === 'in_progress' && entry.token === token) {
        entries.delete(key);
      }
    },
  };
}

const hmacEncoder = new TextEncoder();

function hmacBytes(data: string | Uint8Array): Uint8Array<ArrayBuffer> {
  return typeof data === 'string' ? hmacEncoder.encode(data) : new Uint8Array(data);
}

function importHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    hmacEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

/** Decodes a raw webhook payload as UTF-8. A string payload is returned unchanged. */
export function payloadToText(payload: string | Uint8Array): string {
  return typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
}

/** HMAC-SHA256 of `data` under `secret`, using Web Crypto. */
export async function hmacSha256(secret: string, data: string | Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', await importHmacKey(secret, 'sign'), hmacBytes(data))
  );
}

/**
 * Constant-time HMAC-SHA256 check. Web Crypto's `verify` compares the signature.
 * `signature` is the raw MAC bytes, not hex or base64.
 */
export async function verifyHmacSha256(
  secret: string,
  data: string | Uint8Array,
  signature: Uint8Array
): Promise<boolean> {
  return crypto.subtle.verify(
    'HMAC',
    await importHmacKey(secret, 'verify'),
    hmacBytes(signature),
    hmacBytes(data)
  );
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Returns null when `hex` is not an even-length hex string. */
export function hexToBytes(hex: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) {
    return null;
  }
  return new Uint8Array(hex.match(/../g)!.map((pair) => parseInt(pair, 16)));
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/** Returns null when `base64` is not valid base64. */
export function base64ToBytes(base64: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

import { consoleLogger, WebhookRouter, type Logger, type WebhookEvent, type Middleware, type Verifier, type VerifyResult, type WebhookRouterOptions } from '@kotodayori/core';
import { z } from 'zod';

/**
 * Safe parse result type (Zod v4 compatible)
 */
export type SafeParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: z.ZodError };

/**
 * Base Zod schema for webhook events
 */
export const baseEventSchema = z.object({
  id: z.string(),
  type: z.string(),
  data: z.object({
    object: z.unknown(),
  }),
});

/**
 * Create a typed event schema with a specific event type and data object schema
 *
 * @param type - The event type string (e.g., 'issue.opened')
 * @param dataObjectSchema - Zod schema for the data.object property
 * @returns A Zod schema for the complete event
 *
 * @example
 * ```typescript
 * const issueOpenedSchema = createEventSchema('issue.opened', z.object({
 *   id: z.number(),
 *   title: z.string(),
 *   body: z.string().optional(),
 * }));
 *
 * type IssueOpenedEvent = z.infer<typeof issueOpenedSchema>;
 * ```
 */
export function createEventSchema<
  TType extends string,
  TDataObject extends z.ZodTypeAny,
>(type: TType, dataObjectSchema: TDataObject) {
  return z
    .object({
      id: baseEventSchema.shape.id,
      type: z.literal(type),
      data: z
        .object({
          object: dataObjectSchema,
        })
        .passthrough(),
    })
    .passthrough();
}

/**
 * Event schema definition for building event maps
 */
export interface EventSchemaDefinition<
  TType extends string = string,
  TSchema extends z.ZodTypeAny = z.ZodTypeAny,
> {
  type: TType;
  schema: TSchema;
}

/**
 * Define an event schema for use with createEventMap
 *
 * @param type - The event type string
 * @param dataObjectSchema - Zod schema for the data.object property
 * @returns An event schema definition
 *
 * @example
 * ```typescript
 * const issueOpened = defineEvent('issue.opened', z.object({
 *   id: z.number(),
 *   title: z.string(),
 * }));
 * ```
 */
export function defineEvent<TType extends string, TDataObject extends z.ZodTypeAny>(
  type: TType,
  dataObjectSchema: TDataObject
): EventSchemaDefinition<TType, ReturnType<typeof createEventSchema<TType, TDataObject>>> {
  return {
    type,
    schema: createEventSchema(type, dataObjectSchema),
  };
}

/**
 * Infer event type from schema definition
 */
export type InferEventType<T extends EventSchemaDefinition> = z.infer<T['schema']>;

/**
 * Create an event map type from event schema definitions
 *
 * @example
 * ```typescript
 * const issueOpened = defineEvent('issue.opened', z.object({ id: z.number() }));
 * const issueClosed = defineEvent('issue.closed', z.object({ id: z.number() }));
 *
 * const schemas = { issueOpened, issueClosed };
 * type GitHubEventMap = InferEventMap<typeof schemas>;
 * // Results in:
 * // {
 * //   'issue.opened': { id: string; type: 'issue.opened'; data: { object: { id: number } } };
 * //   'issue.closed': { id: string; type: 'issue.closed'; data: { object: { id: number } } };
 * // }
 * ```
 */
export type InferEventMap<T extends Record<string, EventSchemaDefinition>> = {
  [K in keyof T as T[K]['type']]: InferEventType<T[K]>;
};

/**
 * Schema registry for runtime validation
 */
export class SchemaRegistry<TEventMap extends Record<string, WebhookEvent> = Record<string, WebhookEvent>> {
  private schemas: Map<string, z.ZodTypeAny> = new Map();
  private options: SchemaRegistryOptions;

  constructor(options: SchemaRegistryOptions = {}) {
    this.options = options;
  }

  /**
   * Register a schema for an event type
   *
   * @throws Error if a schema already exists for this type and strict mode is enabled
   */
  register<TType extends keyof TEventMap & string>(
    type: TType,
    schema: z.ZodTypeAny
  ): this {
    if (this.schemas.has(type)) {
      const message = `Schema for event type "${type}" is already registered`;
      if (this.options.strict) {
        throw new Error(message);
      }
      (this.options.logger ?? consoleLogger).warn(`[SchemaRegistry] ${message}`);
    }
    this.schemas.set(type, schema);
    return this;
  }

  /**
   * Register multiple event definitions
   */
  registerAll(definitions: Record<string, EventSchemaDefinition>): this {
    for (const def of Object.values(definitions)) {
      this.register(def.type, def.schema);
    }
    return this;
  }

  /**
   * Get the schema for an event type
   */
  get(type: string): z.ZodTypeAny | undefined {
    return this.schemas.get(type);
  }

  /**
   * Check if a schema exists for an event type
   */
  has(type: string): boolean {
    return this.schemas.has(type);
  }

  /**
   * Validate an event against its registered schema.
   *
   * A schema failure throws {@link WebhookValidationError}. An event type with no
   * schema is returned unchanged. Parsed `id`, `type`, and `data.object` are written
   * back onto `event`. Fields the schema does not describe, such as `created` or
   * `data.previous_attributes`, stay on `event`.
   */
  validate(event: WebhookEvent): WebhookEvent {
    const schema = this.schemas.get(event.type);
    if (!schema) {
      return event;
    }
    const result = schema.safeParse(event);
    if (!result.success) {
      throw validationError(event.type, result.error);
    }
    return applyParsedEvent(event, result.data as WebhookEvent);
  }

  /**
   * Safely validate an event, returning a result object
   */
  safeParse(event: WebhookEvent): SafeParseResult<WebhookEvent> {
    const schema = this.schemas.get(event.type);
    if (!schema) {
      return { success: true, data: event };
    }
    const result = schema.safeParse(event);
    if (result.success) {
      return { success: true, data: result.data as WebhookEvent };
    }
    return { success: false, error: result.error };
  }
}

/**
 * Options for schema registry
 */
export interface SchemaRegistryOptions {
  /**
   * Whether to throw an error when registering a schema that already exists
   * @default false (logs warning instead)
   */
  strict?: boolean;

  /**
   * Logger used for non-strict duplicate registration warnings
   * @default consoleLogger
   */
  logger?: Logger;
}

/**
 * Validation error class for webhook events
 */
export class WebhookValidationError extends Error {
  constructor(
    message: string,
    public readonly zodError: z.ZodError,
    public readonly eventType: string
  ) {
    super(message);
    this.name = 'WebhookValidationError';
  }
}

/**
 * Error thrown when an unregistered event type is received and allowUnknownEvents is false
 */
export class UnknownEventTypeError extends Error {
  constructor(public readonly eventType: string) {
    super(`Unknown event type: "${eventType}"`);
    this.name = 'UnknownEventTypeError';
  }
}

function validationError(eventType: string, error: z.ZodError): WebhookValidationError {
  return new WebhookValidationError(
    `Validation failed for event type "${eventType}": ${error.message}`,
    error,
    eventType
  );
}

/** Copies parsed id, type, and data.object onto the original event. Other fields stay. */
function applyParsedEvent(target: WebhookEvent, parsed: WebhookEvent): WebhookEvent {
  target.id = parsed.id;
  target.type = parsed.type;
  target.data.object = parsed.data.object;
  return target;
}

function assertRegisteredOrAllowUnknown(
  event: WebhookEvent,
  hasSchema: boolean,
  allowUnknownEvents: boolean
): void {
  if (hasSchema) {
    return;
  }

  if (allowUnknownEvents) {
    const baseResult = baseEventSchema.safeParse(event);
    if (!baseResult.success) {
      throw new WebhookValidationError(
        `Unknown event type "${event.type}" failed base structure validation: ${baseResult.error.message}`,
        baseResult.error,
        event.type
      );
    }
    return;
  }

  throw new UnknownEventTypeError(event.type);
}

/**
 * Options for validation middleware
 */
export interface ValidationMiddlewareOptions {
  /**
   * Whether to skip validation for events without registered schemas
   * @default true
   */
  allowUnknownEvents?: boolean;

  /**
   * Custom error handler for validation or unknown event errors
   */
  onError?: (error: WebhookValidationError | UnknownEventTypeError) => void | Promise<void>;

  /**
   * Logger used when the onError callback itself throws
   * @default consoleLogger
   */
  logger?: Logger;
}

/**
 * Create a validation middleware using a schema registry
 *
 * @param registry - The schema registry to use for validation
 * @param options - Validation options
 * @returns A middleware function
 *
 * @example
 * ```typescript
 * const registry = new SchemaRegistry()
 *   .registerAll({ issueOpened, issueClosed });
 *
 * const router = new WebhookRouter()
 *   .use(withValidation(registry))
 *   .on('issue.opened', async (event) => {
 *     // event is validated before reaching this handler
 *   });
 * ```
 */
export function withValidation<TEventMap extends Record<string, WebhookEvent>>(
  registry: SchemaRegistry<TEventMap>,
  options: ValidationMiddlewareOptions = {}
): Middleware<WebhookEvent> {
  const { allowUnknownEvents = true, onError, logger = consoleLogger } = options;

  return async (event, next) => {
    const hasSchema = registry.has(event.type);

    try {
      assertRegisteredOrAllowUnknown(event, hasSchema, allowUnknownEvents);
    } catch (error) {
      if (
        onError &&
        (error instanceof WebhookValidationError || error instanceof UnknownEventTypeError)
      ) {
        try {
          await onError(error);
        } catch (callbackError) {
          logger.error('[withValidation] Error in onError callback:', callbackError);
        }
      }
      throw error;
    }

    if (!hasSchema) {
      return next();
    }

    const result = registry.safeParse(event);

    if (!result.success) {
      const error = validationError(event.type, result.error);

      if (onError) {
        try {
          await onError(error);
        } catch (callbackError) {
          logger.error('[withValidation] Error in onError callback:', callbackError);
        }
      }

      throw error;
    }

    applyParsedEvent(event, result.data);

    return next();
  };
}

/**
 * Options for Zod verifier wrapper
 */
export interface ZodVerifierOptions<T extends WebhookEvent> {
  /**
   * The underlying verifier to wrap
   */
  verifier: Verifier<T>;

  /**
   * The schema registry for validation
   */
  registry: SchemaRegistry;

  /**
   * Whether to skip validation for events without registered schemas
   * @default true
   */
  allowUnknownEvents?: boolean;
}

/**
 * Create a verifier that validates events using Zod schemas after signature verification
 *
 * @param options - Verifier options
 * @returns A new verifier that validates events
 *
 * @example
 * ```typescript
 * import { createStripeVerifier } from '@kotodayori/stripe';
 *
 * const registry = new SchemaRegistry()
 *   .registerAll({ paymentIntentSucceeded });
 *
 * const verifier = createZodVerifier({
 *   verifier: createStripeVerifier(stripe, 'whsec_...'),
 *   registry,
 * });
 * ```
 */
export function createZodVerifier<T extends WebhookEvent>(
  options: ZodVerifierOptions<T>
): Verifier<T> {
  const { verifier, registry, allowUnknownEvents = true } = options;

  return async (payload, headers): Promise<VerifyResult<T>> => {
    const result = await verifier(payload, headers);

    const hasSchema = registry.has(result.event.type);

    assertRegisteredOrAllowUnknown(result.event, hasSchema, allowUnknownEvents);

    if (!hasSchema) {
      return result;
    }

    const parseResult = registry.safeParse(result.event);

    if (!parseResult.success) {
      throw validationError(result.event.type, parseResult.error);
    }

    applyParsedEvent(result.event, parseResult.data);
    return result;
  };
}

/**
 * Builds a router whose event map is the `defineEvent` list, and attaches
 * {@link withValidation} for that list.
 */
export function createValidatedRouter<
  TDefs extends Record<string, EventSchemaDefinition<string, z.ZodType<WebhookEvent>>>,
  TContext = unknown,
>(
  definitions: TDefs,
  options?: {
    router?: WebhookRouterOptions<TContext>;
    validation?: ValidationMiddlewareOptions;
  }
): WebhookRouter<InferEventMap<TDefs>, TContext> {
  const registry = new SchemaRegistry<InferEventMap<TDefs>>().registerAll(definitions);
  const router = new WebhookRouter<InferEventMap<TDefs>, TContext>(options?.router);
  // `keyof` of a generic mapped type includes `number` and `symbol`, so the
  // event union is not proven to be `WebhookEvent`. `defineEvent` schemas are.
  router.use(withValidation(registry, options?.validation) as never);
  return router;
}

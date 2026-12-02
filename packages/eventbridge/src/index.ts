import type { EventBridgeEvent, Context } from 'aws-lambda';
import {
  contextProvider,
  dispatchWithContext,
  type ContextFactory,
  type ContextFactoryOption,
  type WebhookDispatcher,
  type WebhookEvent,
} from '@kotodayori/core';

/**
 * Options for the EventBridge adapter
 */
export interface EventBridgeAdapterOptions<
  TEvent extends WebhookEvent = WebhookEvent,
  TContext = EventBridgeInvocation,
> {
  /** Custom error handler */
  onError?: (error: Error, event: TEvent) => Promise<void> | void;
  /**
   * Builds the per-invocation context passed to handlers as their second argument.
   * Defaults to `{ event, context }` (an {@link EventBridgeInvocation}). Required when
   * the router's context type is not satisfied by `EventBridgeInvocation`. Errors are
   * handled like handler errors.
   */
  createContext?: ContextFactory<[event: EventBridgeEvent<string, unknown>, context: Context], TContext>;
}

/**
 * The default per-invocation context: the EventBridge event and the Lambda context
 */
export interface EventBridgeInvocation {
  event: EventBridgeEvent<string, unknown>;
  context: Context;
}

/**
 * Options argument for a router with context `TContext`: optional when
 * `EventBridgeInvocation` already satisfies `TContext`, and otherwise required
 * with `createContext`.
 */
export type EventBridgeAdapterOptionsArgs<TEvent extends WebhookEvent, TContext> = [
  EventBridgeInvocation,
] extends [TContext]
  ? [options?: EventBridgeAdapterOptions<TEvent, TContext>]
  : [
      options: Omit<EventBridgeAdapterOptions<TEvent, TContext>, 'createContext'> &
        ContextFactoryOption<
          EventBridgeInvocation,
          TContext,
          [event: EventBridgeEvent<string, unknown>, context: Context]
        >,
    ];

/**
 * Creates an AWS Lambda handler for processing webhook events from EventBridge
 *
 * Note: EventBridge events don't require signature verification as AWS
 * guarantees the authenticity of events delivered through EventBridge.
 *
 * @param router - A WebhookDispatcher (any object with a `dispatch(event)` method, e.g. WebhookRouter)
 * @param options - Adapter options
 * @returns Lambda handler function
 */
export function eventBridgeAdapter<TEvent extends WebhookEvent = WebhookEvent, TContext = unknown>(
  router: WebhookDispatcher<TEvent, TContext>,
  ...[options = {}]: EventBridgeAdapterOptionsArgs<TEvent, NoInfer<TContext>>
): (event: EventBridgeEvent<string, unknown>, context: Context) => Promise<void> {
  const { onError, createContext } = options as EventBridgeAdapterOptions<TEvent, TContext>;

  return async (
    eventBridgeEvent: EventBridgeEvent<string, unknown>,
    lambdaContext: Context
  ): Promise<void> => {
    const detail = eventBridgeEvent.detail;

    if (typeof detail !== 'object' || detail === null) {
      throw new Error('Invalid event detail: must be an object');
    }

    const detailObj = detail as Record<string, unknown>;

    if (!detailObj['id'] || typeof detailObj['id'] !== 'string') {
      throw new Error('Invalid event detail: missing or invalid "id" field');
    }

    if (!detailObj['type'] || typeof detailObj['type'] !== 'string') {
      throw new Error('Invalid event detail: missing or invalid "type" field');
    }

    const data = detailObj['data'];
    if (typeof data !== 'object' || data === null || !('object' in data)) {
      throw new Error('Invalid event detail: missing or invalid "data" field');
    }

    const webhookEvent = detail as TEvent;

    try {
      const invocation: EventBridgeInvocation = { event: eventBridgeEvent, context: lambdaContext };
      await dispatchWithContext(
        router,
        webhookEvent,
        contextProvider(createContext, [eventBridgeEvent, lambdaContext], invocation)
      );
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err), { cause: err });

      if (onError) {
        await onError(error, webhookEvent);
      }

      throw error;
    }
  };
}

export { WebhookRouter, type WebhookDispatcher, type WebhookEvent, type EventHandler, type Middleware, type Verifier, type VerifyResult } from '@kotodayori/core';

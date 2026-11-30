import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { APIGatewayProxyEvent, APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { lambdaAdapter } from '../src/index.js';
import { WebhookRouter, type Verifier, type WebhookEvent } from '@kotodayori/core';

describe('lambdaAdapter', () => {
  let mockEvent: Partial<APIGatewayProxyEvent>;
  let mockContext: Context;
  let router: WebhookRouter;
  let mockVerifier: Verifier<WebhookEvent>;

  const testEvent = {
    id: 'evt_123',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_123' } },
  };

  beforeEach(() => {
    mockEvent = {
      body: JSON.stringify(testEvent),
      headers: {
        'stripe-signature': 'test_signature',
      },
      isBase64Encoded: false,
    };

    mockContext = {
      callbackWaitsForEmptyEventLoop: false,
      functionName: 'test',
      functionVersion: '1',
      invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:test',
      memoryLimitInMB: '128',
      awsRequestId: 'test-request-id',
      logGroupName: '/aws/lambda/test',
      logStreamName: '2021/01/01/[$LATEST]test',
      getRemainingTimeInMillis: () => 30000,
      done: vi.fn(),
      fail: vi.fn(),
      succeed: vi.fn(),
    };

    router = new WebhookRouter();

    // Create mock verifier
    mockVerifier = vi.fn().mockReturnValue({ event: testEvent });
  });

  it('should return a Lambda handler function', () => {
    const handler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    expect(typeof handler).toBe('function');
  });

  it('should return 200 and call handlers when event matches', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(mockVerifier).toHaveBeenCalledWith(
      JSON.stringify(testEvent),
      expect.objectContaining({
        'stripe-signature': 'test_signature',
      })
    );
    expect(handler).toHaveBeenCalledOnce();
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ received: true });
    expect(result.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('should return 400 when body is missing', async () => {
    mockEvent.body = null;

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Request body is required' });
    expect(result.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(mockVerifier).not.toHaveBeenCalled();
  });

  it('should return 400 when body is undefined', async () => {
    mockEvent.body = undefined;

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Request body is required' });
    expect(result.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('should return 400 when verifier throws', async () => {
    (mockVerifier as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('Invalid signature');
    });

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Verification failed' });
  });

  describe('logger', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should log verification failures to the injected logger', async () => {
      const verificationError = new Error('Invalid signature');
      (mockVerifier as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw verificationError;
      });
      const logger = { warn: vi.fn(), error: vi.fn() };
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const lambdaHandler = lambdaAdapter(router, {
        verifier: mockVerifier,
        logger,
      });

      const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

      expect(result.statusCode).toBe(400);
      expect(logger.error).toHaveBeenCalledWith('Webhook verification failed:', verificationError);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('should log verification failures to console.error by default', async () => {
      const verificationError = new Error('Invalid signature');
      (mockVerifier as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw verificationError;
      });
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const lambdaHandler = lambdaAdapter(router, {
        verifier: mockVerifier,
      });

      await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

      expect(consoleError).toHaveBeenCalledWith('Webhook verification failed:', verificationError);
    });
  });

  it('should handle base64 encoded bodies', async () => {
    mockEvent.body = Buffer.from(JSON.stringify(testEvent)).toString('base64');
    mockEvent.isBase64Encoded = true;

    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(mockVerifier).toHaveBeenCalledWith(
      JSON.stringify(testEvent), // Decoded from base64
      expect.any(Object)
    );
    expect(handler).toHaveBeenCalledOnce();
    expect(result.statusCode).toBe(200);
    expect(result.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('should filter out undefined header values', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    mockEvent.headers = {
      'stripe-signature': 'test_signature',
      'x-undefined-header': undefined,
      'x-valid-header': 'valid_value',
    };

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(mockVerifier).toHaveBeenCalledExactlyOnceWith(JSON.stringify(testEvent), {
      'stripe-signature': 'test_signature',
      'x-valid-header': 'valid_value',
    });
    const passedHeaders = (mockVerifier as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(passedHeaders).not.toHaveProperty('x-undefined-header');
    expect(result.statusCode).toBe(200);
  });

  it('should omit null and undefined headers together', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    mockEvent.headers = {
      'stripe-signature': 'test_signature',
      'x-null-header': null,
      'x-undefined-header': undefined,
      'x-empty-header': '',
    } as Record<string, string | null | undefined>;

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(mockVerifier).toHaveBeenCalledExactlyOnceWith(JSON.stringify(testEvent), {
      'stripe-signature': 'test_signature',
      'x-empty-header': '',
    });
  });

  it('should return 500 when handler throws', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(500);
    expect(JSON.parse(result.body)).toHaveProperty('error');
  });

  it('should call custom onError handler when provided', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
    const onError = vi.fn();
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
      onError,
    });

    await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(onError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ type: 'payment_intent.succeeded' })
    );
  });

  it('should handle async onError handler', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
    const onError = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
      onError,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(onError).toHaveBeenCalled();
    expect(result.statusCode).toBe(500);
  });

  it('should not crash if onError throws', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
    const onError = vi.fn().mockRejectedValue(new Error('onError failed'));
    router.on('payment_intent.succeeded', handler);

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
      onError,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(onError).toHaveBeenCalled();
    expect(result.statusCode).toBe(500);
  });

  it('should return 400 when body is an empty string', async () => {
    mockEvent.body = '';

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Request body cannot be empty' });
  });

  it('should return 400 when body is whitespace-only', async () => {
    mockEvent.body = '   \n\t  ';

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Request body cannot be empty' });
  });

  it('should filter out null header values', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);

    mockEvent.headers = {
      'stripe-signature': 'test_signature',
      'x-null-header': null,
      'x-valid-header': 'valid_value',
    } as Record<string, string | null>;

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(mockVerifier).toHaveBeenCalledExactlyOnceWith(JSON.stringify(testEvent), {
      'stripe-signature': 'test_signature',
      'x-valid-header': 'valid_value',
    });
    expect(handler).toHaveBeenCalledOnce();
    expect(result.statusCode).toBe(200);
  });

  it('should handle base64 encoded whitespace-only body', async () => {
    mockEvent.body = Buffer.from('   \n\t  ').toString('base64');
    mockEvent.isBase64Encoded = true;

    const lambdaHandler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'Request body cannot be empty' });
  });

  it('should verify a payload format 2.0 event and return 200', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    router.on('payment_intent.succeeded', handler);
    const body = JSON.stringify(testEvent);
    const v2Event = {
      version: '2.0',
      body,
      isBase64Encoded: false,
      headers: { 'stripe-signature': 'test_signature' },
    } as APIGatewayProxyEventV2;

    const result = await lambdaAdapter(router, { verifier: mockVerifier })(v2Event, mockContext);

    expect(mockVerifier).toHaveBeenCalledWith(
      body,
      expect.objectContaining({ 'stripe-signature': 'test_signature' })
    );
    expect(handler).toHaveBeenCalledOnce();
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ received: true });
  });

  it('should pass the first multiValueHeaders value when that header is absent', async () => {
    mockEvent.headers = { 'content-type': 'application/json' };
    mockEvent.multiValueHeaders = {
      'stripe-signature': ['sig_from_multi', 'sig_second'],
    };

    await lambdaAdapter(router, { verifier: mockVerifier })(
      mockEvent as APIGatewayProxyEvent,
      mockContext
    );

    expect(mockVerifier).toHaveBeenCalledWith(
      JSON.stringify(testEvent),
      expect.objectContaining({
        'content-type': 'application/json',
        'stripe-signature': 'sig_from_multi',
      })
    );
  });

  it('should keep a header value when multiValueHeaders also has that key', async () => {
    mockEvent.headers = { 'stripe-signature': 'from-headers' };
    mockEvent.multiValueHeaders = { 'stripe-signature': ['from-multi'] };

    await lambdaAdapter(router, { verifier: mockVerifier })(
      mockEvent as APIGatewayProxyEvent,
      mockContext
    );

    expect(mockVerifier).toHaveBeenCalledWith(
      JSON.stringify(testEvent),
      expect.objectContaining({ 'stripe-signature': 'from-headers' })
    );
  });

  it('should treat null or undefined headers as an empty header map', async () => {
    for (const headers of [null, undefined]) {
      mockVerifier = vi.fn().mockReturnValue({ event: testEvent });
      const event = {
        body: JSON.stringify(testEvent),
        headers,
        isBase64Encoded: false,
      } as APIGatewayProxyEvent;

      const result = await lambdaAdapter(router, { verifier: mockVerifier })(event, mockContext);

      expect(result.statusCode).toBe(200);
      expect(mockVerifier).toHaveBeenCalledWith(JSON.stringify(testEvent), {});
    }
  });

  describe('per-invocation context', () => {
    it('should pass { event, context } to handlers by default', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      router.on('payment_intent.succeeded', handler);

      const lambdaHandler = lambdaAdapter(router, { verifier: mockVerifier });
      await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

      expect(handler).toHaveBeenCalledWith(testEvent, { event: mockEvent, context: mockContext });
    });

    it('should pass the value built by createContext(event, context) to handlers', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const typedRouter = new WebhookRouter<Record<string, WebhookEvent>, { requestId: string }>();
      typedRouter.on('payment_intent.succeeded', handler);
      const createContext = vi.fn(async (_event: APIGatewayProxyEvent, context: Context) => ({
        requestId: context.awsRequestId,
      }));

      const lambdaHandler = lambdaAdapter(typedRouter, { verifier: mockVerifier, createContext });
      const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

      expect(createContext).toHaveBeenCalledWith(mockEvent, mockContext);
      expect(handler).toHaveBeenCalledWith(testEvent, { requestId: 'test-request-id' });
      expect(result.statusCode).toBe(200);
    });

    it('should return 500 and call onError when createContext throws', async () => {
      const contextError = new Error('boom');
      const handler = vi.fn().mockResolvedValue(undefined);
      const onError = vi.fn();
      const typedRouter = new WebhookRouter<Record<string, WebhookEvent>, { requestId: string }>();
      typedRouter.on('payment_intent.succeeded', handler);

      const lambdaHandler = lambdaAdapter(typedRouter, {
        verifier: mockVerifier,
        onError,
        createContext: () => {
          throw contextError;
        },
      });
      const result = await lambdaHandler(mockEvent as APIGatewayProxyEvent, mockContext);

      expect(handler).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(contextError, testEvent);
      expect(result.statusCode).toBe(500);
    });
  });
});

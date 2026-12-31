# @kotodayori/lambda

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Flambda.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/lambda)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Flambda.svg)](https://www.npmjs.com/package/@kotodayori/lambda)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Flambda.svg)](https://www.npmjs.com/package/@kotodayori/lambda)

AWS Lambda adapter for Kotodayori webhook router.

## Overview

`@kotodayori/lambda` provides a seamless integration between Kotodayori's type-safe webhook routing and AWS Lambda. Perfect for serverless webhook handlers with API Gateway or Lambda Function URLs.

## Installation

```bash
npm install @kotodayori/lambda @kotodayori/core
# or
pnpm add @kotodayori/lambda @kotodayori/core
# or
yarn add @kotodayori/lambda @kotodayori/core
```

**Note**: `@kotodayori/core` is a peer dependency and must be installed separately.

## Features

- **Serverless-Ready**: Optimized for AWS Lambda cold starts
- **API Gateway Support**: Works with both REST API and HTTP API
- **Function URLs**: Compatible with Lambda Function URLs
- **Type-Safe**: Full TypeScript support with AWS Lambda types
- **Error Handling**: Built-in error handling with proper HTTP responses
- **Base64 Decoding**: Automatic handling of base64-encoded payloads

## Quick Start

### With Stripe Webhooks

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { lambdaAdapter } from '@kotodayori/lambda';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment succeeded:', event.data.object.id);
  // Update database, send email, etc.
});

router.on('customer.subscription.created', async (event) => {
  console.log('New subscription:', event.data.object.id);
  // Provision access, send welcome email, etc.
});

export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
});
```

### With Custom Webhooks

```typescript
import { WebhookRouter, type Verifier, type WebhookEvent } from '@kotodayori/core';
import { lambdaAdapter } from '@kotodayori/lambda';

// Define your event types
interface MyEvent extends WebhookEvent {
  type: 'my.event';
  data: { object: { id: string; message: string } };
}

type MyEventMap = {
  'my.event': MyEvent;
};

// Create a custom verifier
const myVerifier: Verifier = (payload, headers) => {
  // Verify signature and parse payload
  const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
  const body = JSON.parse(text);
  return {
    event: {
      id: body.id,
      type: body.type,
      data: { object: body.data },
    },
  };
};

const router = new WebhookRouter<MyEventMap>();

router.on('my.event', async (event) => {
  console.log('Custom event:', event.data.object.message);
});

export const handler = lambdaAdapter(router, {
  verifier: myVerifier,
});
```

## API Reference

### lambdaAdapter

Creates an AWS Lambda handler from a Kotodayori webhook router.

```typescript
function lambdaAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: LambdaAdapterOptions
): Handler<APIGatewayProxyEvent | APIGatewayProxyEventV2, APIGatewayProxyResult>
```

The handler accepts API Gateway payload format 1.0 and payload format 2.0. Both return `APIGatewayProxyResult`.

When using a REST API integration, configure the API Gateway mapping template so the Lambda receives the **raw** webhook body (for example `$input.body` without `JSON.parse`), and enable **Lambda proxy integration** or otherwise pass through `headers` unchanged. Signature verification depends on the exact bytes the provider signed. A mapping template that replaces `event.body` breaks signature verification.

**Parameters:**

- `router` - A `WebhookRouter` instance from `@kotodayori/core`
- `options` - Configuration options

**Returns:** An AWS Lambda `Handler` function

### LambdaAdapterOptions

```typescript
interface LambdaAdapterOptions {
  /**
   * Verifier function for webhook signature validation
   * @required
   */
  verifier: Verifier;

  /**
   * Custom error handler
   * @optional
   */
  onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;

  /**
   * Logger for adapter diagnostics such as verification failures
   * @optional
   * @default consoleLogger
   */
  logger?: Logger;

  /**
   * Builds the per-invocation context passed to handlers as their second argument.
   * Required when the router's context type is not satisfied by `LambdaInvocation`.
   * @optional
   * @default (event, context) => ({ event, context })
   */
  createContext?: (event: APIGatewayProxyEvent | APIGatewayProxyEventV2, context: Context) => TContext | Promise<TContext>;
}
```

### Per-invocation context in handlers

Handlers receive `{ event, context }` (`LambdaInvocation`) as their second argument
(middleware receive it as the third). To pass something else, give the router a context
type and build it with `createContext`:

```typescript
import type { LambdaInvocation } from '@kotodayori/lambda';

const router = new StripeWebhookRouter<LambdaInvocation>();
router.on('invoice.paid', async (event, { context }) => {
  console.log('request', context.awsRequestId, event.id);
});
```

## AWS Deployment

### With AWS SAM

```yaml
# template.yaml
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31

Resources:
  WebhookFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: index.handler
      Runtime: nodejs24.x
      Environment:
        Variables:
          STRIPE_API_KEY: !Ref StripeApiKey
          STRIPE_WEBHOOK_SECRET: !Ref StripeWebhookSecret
      Events:
        Webhook:
          Type: Api
          Properties:
            Path: /webhook
            Method: post

Parameters:
  StripeApiKey:
    Type: String
    NoEcho: true
  StripeWebhookSecret:
    Type: String
    NoEcho: true
```

Deploy:

```bash
sam build
sam deploy --guided
```

### With Serverless Framework

```yaml
# serverless.yml
service: stripe-webhooks

provider:
  name: aws
  runtime: nodejs24.x
  environment:
    STRIPE_API_KEY: ${env:STRIPE_API_KEY}
    STRIPE_WEBHOOK_SECRET: ${env:STRIPE_WEBHOOK_SECRET}

functions:
  webhook:
    handler: index.handler
    events:
      - httpApi:
          path: /webhook
          method: post
```

Deploy:

```bash
serverless deploy
```

### With CDK

```typescript
import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';

const webhookFn = new lambda.Function(this, 'WebhookHandler', {
  runtime: lambda.Runtime.NODEJS_24_X,
  handler: 'index.handler',
  code: lambda.Code.fromAsset('dist'),
  environment: {
    STRIPE_API_KEY: process.env.STRIPE_API_KEY!,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET!,
  },
});

const api = new apigateway.RestApi(this, 'WebhookApi');
const webhookResource = api.root.addResource('webhook');
webhookResource.addMethod('POST', new apigateway.LambdaIntegration(webhookFn));
```

### With Lambda Function URLs

```typescript
// Lambda function code (no changes needed)
import { lambdaAdapter } from '@kotodayori/lambda';
// ... rest of your code

export const handler = lambdaAdapter(router, { verifier });
```

```bash
# Create function
aws lambda create-function \
  --function-name stripe-webhook-handler \
  --runtime nodejs24.x \
  --handler index.handler \
  --zip-file fileb://function.zip \
  --role arn:aws:iam::ACCOUNT:role/lambda-role

# Create Function URL
aws lambda create-function-url-config \
  --function-name stripe-webhook-handler \
  --auth-type NONE

# Get the URL
aws lambda get-function-url-config \
  --function-name stripe-webhook-handler
```

## Advanced Usage

### Custom Error Handling

```typescript
export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, secret),
  onError: async (error, event) => {
    // Log to CloudWatch
    console.error(`Webhook error for ${event?.type}:`, error);

    // Send to external monitoring
    await sendToDatadog({
      event: 'webhook.error',
      eventType: event?.type,
      error: error.message,
    });
  },
});
```

### Multiple Event Types

```typescript
const router = new StripeWebhookRouter();

// Payment events
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    await processPayment(event.data.object);
  });

  r.on('payment_failed', async (event) => {
    await notifyPaymentFailure(event.data.object);
  });
});

// Subscription events
router.group('customer.subscription', (r) => {
  r.on('created', async (event) => {
    await provisionAccess(event.data.object);
  });

  r.on('deleted', async (event) => {
    await revokeAccess(event.data.object);
  });
});

export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, secret),
});
```

## Error Responses

### Success (200)

```json
{
  "statusCode": 200,
  "headers": {
    "Content-Type": "application/json"
  },
  "body": "{\"received\":true}"
}
```

### Verification failed (400)

```json
{
  "statusCode": 400,
  "headers": {
    "Content-Type": "application/json"
  },
  "body": "{\"error\":\"Verification failed\"}"
}
```

### Handler error (500)

```json
{
  "statusCode": 500,
  "headers": {
    "Content-Type": "application/json"
  },
  "body": "{\"error\":\"Internal server error\"}"
}
```

## Testing

### Local Testing with SAM CLI

```bash
# Start local API
sam local start-api

# Send test webhook
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d @test-event.json
```

### Unit Testing

```typescript
import { describe, it, expect } from 'vitest';
import type { APIGatewayProxyEvent, Context } from 'aws-lambda';
import { StripeWebhookRouter } from '@kotodayori/stripe';
import { lambdaAdapter } from '@kotodayori/lambda';

describe('Lambda webhook handler', () => {
  it('processes webhook events', async () => {
    const router = new StripeWebhookRouter();
    let processed = false;

    router.on('payment_intent.succeeded', async () => {
      processed = true;
    });

    const handler = lambdaAdapter(router, {
      verifier: mockVerifier,
    });

    const event: APIGatewayProxyEvent = {
      body: JSON.stringify(mockPayload),
      headers: { 'stripe-signature': 'mock-sig' },
      // ... other required fields
    };

    const result = await handler(event, {} as Context, () => {});

    expect(result.statusCode).toBe(200);
    expect(processed).toBe(true);
  });
});
```

### Integration Testing with Stripe CLI

```bash
# Forward webhooks to local Lambda
stripe listen --forward-to http://localhost:3000/webhook

# Trigger test events
stripe trigger payment_intent.succeeded
```

## Performance Optimization

### Minimize Cold Starts

```typescript
// Initialize Stripe client outside handler
const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

// Configure handlers outside
router.on('payment_intent.succeeded', async (event) => {
  // Handler logic
});

// Export handler (called on each invocation)
export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
});
```

### Use Lambda Layers

Package common dependencies in Lambda Layers:

```bash
# Create layer
mkdir -p layer/nodejs
cd layer/nodejs
npm install stripe @kotodayori/stripe @kotodayori/lambda @kotodayori/core

# Package layer
cd ..
zip -r layer.zip nodejs/
```

## Common Patterns

### DynamoDB Integration

```typescript
import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocument.from(new DynamoDB({}));

router.on('customer.subscription.created', async (event) => {
  await ddb.put({
    TableName: 'Subscriptions',
    Item: {
      id: event.data.object.id,
      customerId: event.data.object.customer,
      status: event.data.object.status,
      createdAt: Date.now(),
    },
  });
});
```

### SQS Integration

```typescript
import { SQS } from '@aws-sdk/client-sqs';

const sqs = new SQS({});

router.on('payment_intent.succeeded', async (event) => {
  await sqs.sendMessage({
    QueueUrl: process.env.QUEUE_URL!,
    MessageBody: JSON.stringify({
      type: 'payment.process',
      paymentIntentId: event.data.object.id,
    }),
  });
});
```

## Requirements

- Node.js 22.x, 24.x, or 26.x and later
- TypeScript >= 5.3
- AWS Lambda Node.js runtime `nodejs22.x` or later

## Related Packages

- [`@kotodayori/core`](../core) - Core webhook routing logic
- [`@kotodayori/stripe`](../stripe) - Stripe-specific type definitions and verifier
- [`@kotodayori/hono`](../hono) - Hono framework adapter
- [`@kotodayori/express`](../express) - Express framework adapter
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge adapter
- [`@kotodayori/zod`](../zod) - Zod schema validation helpers

## Documentation

For more examples and guides, see the [main documentation](../../README.md).

## License

MIT

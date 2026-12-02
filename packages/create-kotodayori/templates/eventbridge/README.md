# {{PROJECT_NAME}}

A Stripe webhook handler built with [Kotodayori](https://github.com/hideokamoto/kotodayori) and [AWS EventBridge](https://aws.amazon.com/eventbridge).

## Architecture

Stripe can send events to Amazon EventBridge. This Lambda receives that delivery. EventBridge has already authenticated the event, so this handler does not check a Stripe signature.

1. In the Stripe Dashboard, add an Amazon EventBridge destination.
2. In AWS, associate the partner event source. Its name starts with `aws.partner/stripe.com/`.
3. Add a rule on that partner event bus whose `source` prefix is `aws.partner/stripe.com`.

`detail` on the delivery is the Stripe event (`id`, `type`, `data.object`).

## Getting Started

### 1. Install Dependencies

```bash
{{PACKAGE_MANAGER}} install
```

### 2. Build the Handler

```bash
{{PACKAGE_MANAGER}} run build
```

The compiled handler will be in `dist/index.js`.

## Project Structure

```text
src/
├── index.ts              # Lambda handler entry point (EventBridge consumer)
└── handlers/
    ├── payment.ts        # Payment-related event handlers
    └── subscription.ts   # Subscription-related event handlers
```

## Deployment

### Deploy with AWS SAM

Create a `template.yaml`:

```yaml
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31

Resources:
  WebhookFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: dist/index.handler
      Runtime: nodejs22.x
      Events:
        StripePartnerEvents:
          Type: EventBridgeRule
          Properties:
            Pattern:
              source:
                - prefix: aws.partner/stripe.com
```

Deploy:

```bash
sam build
sam deploy --guided
```

## Setting Up Stripe → EventBridge Integration

Use [Stripe's Amazon EventBridge integration](https://stripe.com/docs/event-destinations/eventbridge):

1. Go to [Stripe Dashboard → Event Destinations](https://dashboard.stripe.com/event_destinations)
2. Click "Create event destination"
3. Select "Amazon EventBridge"
4. Enter your AWS Account ID and region
5. Select the events you want to forward

Or configure it programmatically with the Stripe API.

## Adding New Handlers

To handle additional Stripe events, register them in the appropriate handler file:

```typescript
// src/handlers/payment.ts
router.on('payment_intent.created', async (event) => {
  const paymentIntent = event.data.object;
  // Your logic here
});
```

All Stripe event types are fully typed for TypeScript autocomplete and type safety.

## Resources

- [Kotodayori Documentation](https://github.com/hideokamoto/kotodayori)
- [Stripe EventBridge Integration](https://stripe.com/docs/event-destinations/eventbridge)
- [AWS EventBridge Documentation](https://docs.aws.amazon.com/eventbridge)
- [Stripe Event Types Reference](https://stripe.com/docs/api/events/types)

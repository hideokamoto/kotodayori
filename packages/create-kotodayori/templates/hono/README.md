# {{PROJECT_NAME}}

A Stripe webhook handler built with [Kotodayori](https://github.com/hideokamoto/kotodayori) and [Hono](https://hono.dev).

## Getting Started

### 1. Install Dependencies

```bash
{{PACKAGE_MANAGER}} install
```

### 2. Configure Environment Variables

Copy the example environment file and fill in your Stripe credentials:

```bash
cp .env.example .env
```

Then edit `.env` and add your Stripe API keys:

- `STRIPE_API_KEY`: Get from [Stripe Dashboard → API Keys](https://dashboard.stripe.com/apikeys)
- `STRIPE_WEBHOOK_SECRET`: Get from [Stripe Dashboard → Webhooks](https://dashboard.stripe.com/webhooks)

### 3. Run the Development Server

```bash
{{PACKAGE_MANAGER}} dev
```

The server will start on `http://localhost:3000`.

### 4. Test with Stripe CLI

Install the [Stripe CLI](https://stripe.com/docs/stripe-cli) and forward webhooks to your local server:

```bash
stripe listen --forward-to localhost:3000/webhook
```

Trigger a test event:

```bash
stripe trigger payment_intent.succeeded
```

## Project Structure

```
src/
├── index.ts              # Hono app (routes)
├── server.ts             # Node.js entry point (@hono/node-server); `{{PACKAGE_MANAGER}} run dev` runs this
└── handlers/
    ├── payment.ts        # Payment-related event handlers
    └── subscription.ts   # Subscription-related event handlers
```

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

## Deployment

### Build for Production

```bash
{{PACKAGE_MANAGER}} build
```

This template targets Node.js via `@hono/node-server`. For Cloudflare Workers with `fetchAdapter`, scaffold with `create-kotodayori --fw=workers` instead.

### Deploy to Node or platform hosts

This Hono application can run on Vercel, AWS Lambda with an HTTP adapter, Google Cloud Functions, or any Node.js host. See the [Hono deployment docs](https://hono.dev/getting-started/basic#starter) for platform-specific instructions.

## Resources

- [Kotodayori Documentation](https://github.com/hideokamoto/kotodayori)
- [Hono Documentation](https://hono.dev)
- [Stripe Webhooks Guide](https://stripe.com/docs/webhooks)
- [Stripe Event Types Reference](https://stripe.com/docs/api/events/types)

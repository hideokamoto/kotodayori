---
title: Overview
description: Introduction to Kotodayori and its architecture
---

Kotodayori is a Hono-inspired, type-safe webhook routing library for TypeScript. Originally built for Stripe webhooks, it has evolved into a framework-agnostic webhook handling solution that works with any event source.

## Key characteristics

- **Type-safe webhook routing** — Full TypeScript support with generic event type definitions
- **Framework-agnostic core** — Core routing logic has zero framework dependencies
- **First-class Stripe support** — Stripe event types from the installed `stripe` package with full type inference
- **Monorepo structure** — Multiple packages for core, adapters, and tooling
- **Node.js 22.x, 24.x, or 26.x and later** — Modern runtime support

## Architecture

Kotodayori follows an **adapter pattern**: the core package (`@kotodayori/core`) contains all routing logic and has no framework dependencies. Framework-specific packages (Hono, Express, Lambda, EventBridge) wrap the core and expose it for their environment.

```mermaid
flowchart LR
  Core["@kotodayori/core"]
  Stripe["@kotodayori/stripe"]
  Hono["@kotodayori/hono"]
  Express["@kotodayori/express"]
  Lambda["@kotodayori/lambda"]
  EB["@kotodayori/eventbridge"]

  Stripe --> Core
  Hono --> Core
  Express --> Core
  Lambda --> Core
  EB --> Core
```

## Design principles

1. **Type safety first** — All events are fully typed using generics
2. **Framework-agnostic core** — Core has zero framework dependencies
3. **Adapter pattern** — Framework integrations wrap the core
4. **Chainable API** — Hono-inspired fluent interface for registering handlers
5. **Pluggable verification** — Bring your own verifier for any webhook provider
6. **Runtime validation** — Optional Zod integration for schema validation

## Next steps

- [Quick Start](/getting-started/quick-start/) — Scaffold a new project with `create-kotodayori`
- [Add to an Existing App](/getting-started/add-to-existing-app/) — Add Kotodayori to an app you already have
- [Stripe Webhooks](/guides/stripe-webhooks/) — Set up Stripe webhooks with type safety
- [Custom Webhooks](/guides/custom-webhooks/) — Use Kotodayori with any webhook provider

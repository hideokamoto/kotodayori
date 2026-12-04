---
title: "@kotodayori/hono"
description: Kotodayori の Hono フレームワークアダプター
---

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fhono.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/hono)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fhono.svg)](https://www.npmjs.com/package/@kotodayori/hono)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fhono.svg)](https://www.npmjs.com/package/@kotodayori/hono)

Hono アダプターは、Kotodayori ルーターを Hono アプリに接続し、生のリクエストボディの取得・署名検証・レスポンス生成を処理します。

## インストール

```bash
pnpm add @kotodayori/hono hono
```

**ピア依存関係**: `hono` >= 4.0.0

## 使い方

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  console.log('支払い成功:', event.data.object.id);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
  onError: async (error, event) => {
    console.error('ハンドラーエラー:', error);
  },
}));

export default app;
```

## API

```typescript
function honoAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: {
    verifier: Verifier;
    onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;
    logger?: Logger;
    createContext?: (c: THonoContext) => TContext | Promise<TContext>;
  }
): (c: Context) => Promise<Response>
```

- **verifier**. 必須。リクエストを検証してイベントを返します（例: `createStripeVerifier`）。
- **onError**. 任意。ハンドラーが例外を投げたとき、エラーと検証済みイベントを受け取ります。
- **logger**. 任意。署名検証の失敗など、アダプターの診断を受け取ります。既定は `consoleLogger` です。
- **createContext**. 任意。ハンドラーに渡すコンテキストを組み立てます。ルーターのコンテキスト型を Hono の `Context` が満たさないときは必須です。既定は `(c) => c` です。

アダプターは生のリクエストボディの取得に `c.req.text()` を使用し（署名検証に必要）、標準の Hono `Response` オブジェクトを返します（成功: 200・検証失敗: 400・ハンドラーエラー: 500）。

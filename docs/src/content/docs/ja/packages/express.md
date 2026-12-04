---
title: "@kotodayori/express"
description: Kotodayori の Express フレームワークアダプター
---

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Fexpress.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/express)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Fexpress.svg)](https://www.npmjs.com/package/@kotodayori/express)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Fexpress.svg)](https://www.npmjs.com/package/@kotodayori/express)

Express アダプターは、Kotodayori ルーターを Express アプリに接続します。署名検証のために生のリクエストボディを提供する必要があります。

## インストール

```bash
pnpm add @kotodayori/express express
```

**ピア依存関係**: `express` >= 4.17.0

## 使い方

Webhook ルートでは **`express.raw({ type: 'application/json' })`** を使用して、生のリクエストボディを受け取るようにしてください。Webhook ルートに `express.json()` を使用しないでください。`expressWebhook(router, options)` は、その `express.raw` と `expressAdapter` を組にして返します。テンプレートと Express のサンプルは、2 つの呼び出しを分けたままにしています。

```typescript
import express from 'express';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { expressAdapter } from '@kotodayori/express';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('charge.succeeded', async (event) => {
  console.log('チャージ成功:', event.data.object.id);
});

const app = express();

app.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  expressAdapter(router, {
    verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
    onError: async (error, event) => console.error(error, event.type),
  })
);

app.listen(3000);
```

## API

```typescript
function expressAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: {
    verifier: Verifier;
    onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;
    logger?: Logger;
    createContext?: (req: Request, res: Response) => TContext | Promise<TContext>;
  }
): express.RequestHandler
```

`expressWebhook` は `express.raw({ type: 'application/json' })` と `expressAdapter` を返します。

```typescript
app.post('/webhook', ...expressWebhook(router, { verifier }));
```

- **verifier**. 必須。
- **onError**. 任意。ハンドラーが例外を投げたとき、エラーと検証済みイベントを受け取ります。
- **logger**. 任意。署名検証の失敗など、アダプターの診断を受け取ります。既定は `consoleLogger` です。
- **createContext**. 任意。ハンドラーに渡すコンテキストを組み立てます。ルーターのコンテキスト型を Express の `Request` が満たさないときは必須です。既定は `(req) => req` です。

`expressWebhook` は Express 4.17.0 以降が必要です。`express.raw` がそのリリースで追加されました。

ボディが既にパース済みの場合（`express.json()` を使ったときなど）、アダプターは **400 Bad Request** を返し、verifier は呼び出されません。

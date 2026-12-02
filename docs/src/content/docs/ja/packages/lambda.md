---
title: "@kotodayori/lambda"
description: Kotodayori の AWS Lambda（API Gateway）アダプター
---

[![npm version](https://img.shields.io/npm/v/%40kotodayori%2Flambda.svg?logo=npm&label=npm)](https://www.npmjs.com/package/@kotodayori/lambda)
[![npm downloads](https://img.shields.io/npm/dm/%40kotodayori%2Flambda.svg)](https://www.npmjs.com/package/@kotodayori/lambda)
[![license](https://img.shields.io/npm/l/%40kotodayori%2Flambda.svg)](https://www.npmjs.com/package/@kotodayori/lambda)

Lambda アダプターは、API Gateway HTTP イベント（例: API Gateway 経由の Webhook エンドポイント）に応答して Kotodayori ルーターを実行します。

## インストール

```bash
pnpm add @kotodayori/lambda
```

## 使い方

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { lambdaAdapter } from '@kotodayori/lambda';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('invoice.paid', async (event) => {
  console.log('請求書支払い済み:', event.data.object.id);
});

export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
  onError: async (error, event) => console.error(error, event.type),
});
```

## API

```typescript
function lambdaAdapter<TEventMap>(
  router: WebhookRouter<TEventMap>,
  options: {
    verifier: Verifier;
    onError?: (error: Error, event: WebhookEvent) => Promise<void> | void;
    logger?: Logger;
    createContext?: (
      event: APIGatewayProxyEvent | APIGatewayProxyEventV2,
      context: Context
    ) => TContext | Promise<TContext>;
  }
): Handler<APIGatewayProxyEvent | APIGatewayProxyEventV2, APIGatewayProxyResult>
```

- **verifier**. 必須。
- **onError**. 任意。ハンドラーが例外を投げたとき、エラーと検証済みイベントを受け取ります。
- **logger**. 任意。署名検証の失敗など、アダプターの診断を受け取ります。既定は `consoleLogger` です。
- **createContext**. 任意。ハンドラーに渡すコンテキストを組み立てます。ルーターのコンテキスト型を `LambdaInvocation` が満たさないときは必須です。既定は `(event, context) => ({ event, context })` です。

ハンドラーは API Gateway ペイロード形式 1.0 と 2.0 を受け付けます。どちらも `APIGatewayProxyResult` を返します。

アダプターは `event.body` から生のリクエストボディを読み取り（API Gateway からの base64 エンコードペイロードも処理）、`event.headers` からヘッダーを取得し、`APIGatewayProxyResult` を返します（成功: 200・検証失敗: 400・ハンドラーエラー: 500）。

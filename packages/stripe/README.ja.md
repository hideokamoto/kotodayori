[English](./README.md) | **日本語**

# @kotodayori/stripe

Kotodayori 向けの、Stripe 固有の型定義、ルーター、Webhook 検証ロジック。

## 概要

`@kotodayori/stripe` は、インストールした `stripe` の Stripe イベント型に対する完全な型定義、型安全なイベント処理を備えた専用ルーター、署名検証ユーティリティを提供し、Stripe Webhook を第一級でサポートします。

## インストール

```bash
npm install @kotodayori/stripe stripe
# または
pnpm add @kotodayori/stripe stripe
# または
yarn add @kotodayori/stripe stripe
```

**注意**: `stripe` はピア依存関係であり、個別にインストールする必要があります。

**Stripe SDK のバージョン**: `@kotodayori/stripe` は `stripe` v23 以上を必要とします（ピア依存関係 `>=23.0.0`）。それより古い SDK はサポート対象外で、`createStripeVerifier()` が一度だけ警告を出します。また、ライブラリの型チェックを行う設定（`skipLibCheck: false`）では、Stripe SDK v23 で追加されたイベント型が型エラーになります。

## 特徴

- **完全な型カバレッジ**: インストールした `stripe` の Stripe イベント型を、完全な TypeScript サポート付きで提供します
- **型安全なルーター**: すべての Stripe イベントを補完できる `StripeWebhookRouter`
- **署名検証**: Webhook のセキュリティのための組み込み `createStripeVerifier()`
- **イベントのグループ化**: イベントのプレフィックス（例: `payment_intent`、`customer`）ごとにハンドラーを整理できます
- **設定不要**: Stripe SDK とそのまま動作します

## クイックスタート

### 基本的な例

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';
import { Hono } from 'hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

// 完全な型安全性を備えたイベントハンドラーを登録する
router.on('payment_intent.succeeded', async (event) => {
  // event.data.object は Stripe.PaymentIntent として型付けされます
  console.log('Payment succeeded:', event.data.object.id);
  console.log('Amount:', event.data.object.amount);
});

router.on('customer.subscription.created', async (event) => {
  // event.data.object は Stripe.Subscription として型付けされます
  console.log('New subscription:', event.data.object.id);
  console.log('Customer:', event.data.object.customer);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

## API リファレンス

### StripeWebhookRouter

完全な型安全性を備えた、Stripe Webhook イベント専用のルーターです。

```typescript
import { StripeWebhookRouter } from '@kotodayori/stripe';

const router = new StripeWebhookRouter();
```

[`WebhookRouter`](../core#webhookrouter) のすべてのメソッドが、Stripe 固有の型付きで利用できます。

#### イベントハンドラー

```typescript
// 単一のイベント
router.on('charge.succeeded', async (event) => {
  // event は Stripe.ChargeSucceededEvent として型付けされます
  const charge = event.data.object; // Stripe.Charge
});

// 複数のイベント
router.on(['invoice.paid', 'invoice.payment_failed'], async (event) => {
  // event は Stripe.InvoicePaidEvent | Stripe.InvoicePaymentFailedEvent として型付けされます
});
```

#### イベントのグループ化

プレフィックスごとに関連するイベントをグループ化します。

```typescript
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    // 'payment_intent.succeeded' を処理する
  });

  r.on('payment_failed', async (event) => {
    // 'payment_intent.payment_failed' を処理する
  });

  r.on('canceled', async (event) => {
    // 'payment_intent.canceled' を処理する
  });
});

router.group('customer.subscription', (r) => {
  r.on('created', async (event) => {
    // 'customer.subscription.created' を処理する
  });

  r.on('updated', async (event) => {
    // 'customer.subscription.updated' を処理する
  });

  r.on('deleted', async (event) => {
    // 'customer.subscription.deleted' を処理する
  });
});
```

### createStripeVerifier

Stripe Webhook の署名検証を行う検証関数を作成します。

```typescript
import Stripe from 'stripe';
import { createStripeVerifier } from '@kotodayori/stripe';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);

const verifier = createStripeVerifier(
  stripe,
  process.env.STRIPE_WEBHOOK_SECRET!
);
```

**パラメータ:**
- `stripe` - Stripe SDK のインスタンス
- `secret` - Stripe ダッシュボードで取得した Webhook 署名シークレット

この検証関数は次の処理を行います。
1. `stripe.webhooks.constructEventAsync()` を使って Webhook の署名を検証する
2. イベントペイロードをパースする
3. 型付けされた Stripe イベントを返す（`Promise<VerifyResult<Stripe.Event>>` として）

**エラー:**
- 署名の不一致、タイムスタンプの期限切れ、`Stripe-Signature` ヘッダーの形式不正は、Stripe の `StripeSignatureVerificationError` のまま投げ直します。
- それ以外の Stripe SDK のエラーは `StripeVerifierRuntimeError` で包み、元のエラーを `cause` に保持します。この場合はリクエストではなく実行環境側に原因があることが多いです。たとえば StackBlitz の WebContainers では、Stripe SDK の Node.js 版ビルドが `crypto.timingSafeEqual` で例外を投げます。Node.js を `--conditions=worker` 付きで起動すると、SDK は代わりに Web 標準版のビルドを読み込みます。

> **注意:** この検証関数は非同期であり、Stripe の `constructEventAsync()` を使用します。
> これは Node.js に加えて、Cloudflare Workers や Deno Deploy のような Edge ランタイムでも動作します。
> これらの環境では Stripe は Web Crypto の `SubtleCryptoProvider` に依存しており、非同期の署名検証のみをサポートします。
> Kotodayori のすべてのアダプターはすでに検証関数を `await` しているため、追加の配線は不要です。
> [Cloudflare Workers / Edge ランタイム](#cloudflare-workers--edge-ランタイムでの利用)を参照してください。

## フレームワークアダプターとの併用

### Hono との併用

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment:', event.data.object.id);
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

### Express との併用

```typescript
import express from 'express';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { expressAdapter } from '@kotodayori/express';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('charge.succeeded', async (event) => {
  console.log('Charge:', event.data.object.id);
});

const app = express();

app.post('/webhook',
  express.raw({ type: 'application/json' }),
  expressAdapter(router, {
    verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
  })
);

app.listen(3000);
```

### AWS Lambda との併用

```typescript
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { lambdaAdapter } from '@kotodayori/lambda';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.on('invoice.paid', async (event) => {
  console.log('Invoice paid:', event.data.object.id);
});

export const handler = lambdaAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
});
```

### Cloudflare Workers / Edge ランタイムでの利用

Cloudflare Workers（および Deno Deploy のような他の Edge ランタイム）では、
Stripe SDK を `Stripe.createFetchHttpClient()` で構成します。このモードでは
SDK は Web Crypto の `SubtleCryptoProvider` を使用し、**非同期**の署名検証のみをサポートします。
`createStripeVerifier` は内部ですでに `constructEventAsync()` を使用しているため、
追加の設定なしで動作します。

```typescript
import { Hono } from 'hono';
import Stripe from 'stripe';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';

type Bindings = {
  STRIPE_API_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// ルーターを定義し、ハンドラーをモジュールスコープで一度だけ登録する
const router = new StripeWebhookRouter();
router.on('payment_intent.succeeded', async (event) => {
  console.log('Payment:', event.data.object.id);
});

app.post('/webhook', (c) => {
  // Workers では、シークレットは process.env ではなく `env` バインディングから取得します
  const stripe = new Stripe(c.env.STRIPE_API_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  return honoAdapter(router, {
    verifier: createStripeVerifier(stripe, c.env.STRIPE_WEBHOOK_SECRET),
  })(c);
});

export default app;
```

> **これが重要な理由:** 同期版の `constructEvent()` を使うと、Edge ランタイムでは
> `SubtleCryptoProvider cannot be used in a synchronous context` というエラーが発生します。
> `createStripeVerifier` は非同期であり、アダプターがそれを `await` するため、
> 同じコードが Node.js でも Edge でも変更なしで動作します。

## よくあるユースケース

### 決済処理

```typescript
router.group('payment_intent', (r) => {
  r.on('succeeded', async (event) => {
    const payment = event.data.object;
    await fulfillOrder(payment.id, payment.amount);
  });

  r.on('payment_failed', async (event) => {
    const payment = event.data.object;
    await notifyPaymentFailure(payment.customer, payment.last_payment_error);
  });
});
```

### サブスクリプション管理

```typescript
router.group('customer.subscription', (r) => {
  r.on('created', async (event) => {
    const subscription = event.data.object;
    await sendWelcomeEmail(subscription.customer);
    await provisionAccess(subscription.customer, subscription.items);
  });

  r.on('updated', async (event) => {
    const subscription = event.data.object;
    await updateAccess(subscription.customer, subscription.items);
  });

  r.on('deleted', async (event) => {
    const subscription = event.data.object;
    await revokeAccess(subscription.customer);
  });
});
```

### ファンアウトによる複数ハンドラー

```typescript
router.fanout('checkout.session.completed', [
  async (event) => {
    await fulfillOrder(event.data.object);
  },
  async (event) => {
    await sendReceipt(event.data.object.customer_email);
  },
  async (event) => {
    await trackConversion(event.data.object);
  },
], {
  strategy: 'best-effort',
  onError: (error) => console.error('Handler failed:', error),
});
```

## サポートされるイベント型

このパッケージには、インストールした `stripe` の Stripe Webhook イベントの型定義が含まれます。代表的なものは次のとおりです。

### 決済 (Payments)
- `payment_intent.*`（succeeded、payment_failed、canceled など）
- `charge.*`（succeeded、failed、refunded など）
- `payment_method.*`（attached、detached、updated など）

### サブスクリプション (Subscriptions)
- `customer.subscription.*`（created、updated、deleted など）
- `invoice.*`（created、paid、payment_failed など）
- `subscription_schedule.*`

### 顧客 (Customers)
- `customer.*`（created、updated、deleted など）
- `customer.source.*`
- `customer.tax_id.*`

### チェックアウト (Checkout)
- `checkout.session.*`（completed、async_payment_succeeded など）

### その他多数...

完全な一覧については、[Stripe API ドキュメント](https://stripe.com/docs/api/events/types)を参照してください。

## セキュリティ

### Webhook の署名検証

すべての Webhook イベントは、真正性を保証し改ざんを防ぐために、Stripe が提供する署名を使って検証する必要があります。このパッケージには、HMAC-SHA256 を使った署名検証が組み込まれています。

```typescript
import Stripe from 'stripe';
import { createStripeVerifier } from '@kotodayori/stripe';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);

const verifier = createStripeVerifier(
  stripe,
  process.env.STRIPE_WEBHOOK_SECRET!
);
```

**仕組み:**
1. Stripe は各 Webhook を、Webhook エンドポイントの署名シークレットを使って署名します
2. 署名は `stripe-signature` ヘッダーに含まれます
3. 検証関数は HMAC-SHA256 を使って署名を検証します
4. 署名内のタイムスタンプが許容範囲内（デフォルト: 5 分）であることを検証します

**タイムスタンプの許容範囲:**
デフォルトのタイムスタンプ許容範囲は 300 秒（5 分）です。これにより、古い Webhook が再送されるリプレイ攻撃を防ぎます。Stripe SDK は、署名ヘッダー内のタイムスタンプがこの範囲内であることを検証します。

### リプレイ攻撃の防止

上の署名検証は、タイムスタンプが許容範囲（既定は 300 秒。変えるには `createStripeVerifier` の第 3 引数に `{ tolerance }` を渡す）より古い署名付きリクエストを拒否します。これは盗まれた古いリクエストの再送を防ぐものです。同じイベントが二度届くことは防ぎません。Stripe は配信に失敗すると再送し、同じイベントを複数回届けることがあります。これは次の冪等性ミドルウェアで扱います。

### 重複配信の防止（冪等性）

`@kotodayori/core` の `idempotency()` を一番外側のルーターに登録します。同じ `event.id` ではハンドラを多くても一度しか実行しません。

```typescript
import Stripe from 'stripe';
import { idempotency } from '@kotodayori/core';
import { StripeWebhookRouter, createStripeVerifier } from '@kotodayori/stripe';
import { honoAdapter } from '@kotodayori/hono';
import { Hono } from 'hono';

const stripe = new Stripe(process.env.STRIPE_API_KEY!);
const router = new StripeWebhookRouter();

router.use(
  idempotency({
    store: sqlStore, // 自分で用意する IdempotencyStore（後述）
    ttlMs: 3 * 24 * 60 * 60 * 1000, // Stripe が再送しうる間は完了済みのキーを残す
    inProgressTtlMs: 60 * 1000, // 最も遅いハンドラより長くする
  })
);

router.on('payment_intent.succeeded', async (event) => {
  // 同じ event.id では一度だけ実行される
});

const app = new Hono();

app.post('/webhook', honoAdapter(router, {
  verifier: createStripeVerifier(stripe, process.env.STRIPE_WEBHOOK_SECRET!),
}));

export default app;
```

ミドルウェアの動き:

| 状況 | 結果 |
| --- | --- |
| 初めて届いて成功した | キーを完了にする。200 |
| ハンドラが例外を投げた | キーを消して例外を投げ直す。500 なので Stripe が再送し、もう一度処理される |
| 完了済みイベントの重複 | ハンドラを呼ばない。200 |
| 一通目の処理中に届いた重複 | `IdempotencyInProgressError` を投げる。500 なので Stripe が後で再送する |
| store の `acquire` が失敗した | 例外を投げる。500 |
| store の `complete` または `release` が失敗した | logger に出す。応答はハンドラの結果に従う |

`ttlMs` と `inProgressTtlMs` は必須です。正しい値は送信元が再送を続ける期間によって変わるためです。Stripe の自動再送は本番モードで最長 3 日です。

**store の書き方:** `acquire` は確認と書き込みを一回の原子的な操作で行います。「探してから作る」の二段にすると、同時に届いた二通が両方とも処理されます。`complete` と `release` は `token` が一致する記録だけを変えます。こうすると、遅れて失敗した一通目が、後から確保した二通目の記録を消しません。期限切れかどうかは、記録した時刻と `now` を比べて判定します。PostgreSQL の store の例（node-postgres 風の `db.query` を使った疑似コード）:

```typescript
import type { IdempotencyStore } from '@kotodayori/core';

// CREATE TABLE webhook_idempotency (
//   idempotency_key TEXT PRIMARY KEY,
//   status TEXT NOT NULL,       -- 'in_progress' | 'completed'
//   token TEXT,
//   expires_at BIGINT NOT NULL  -- エポックからのミリ秒
// );
const sqlStore: IdempotencyStore = {
  async acquire(key, { inProgressTtlMs, now }) {
    const token = crypto.randomUUID();
    // キーが無ければ追加し、期限切れの記録なら上書きする。期限内の記録があれば何も書かない（rowCount は 0）
    const written = await db.query(
      `INSERT INTO webhook_idempotency (idempotency_key, status, token, expires_at)
       VALUES ($1, 'in_progress', $2, $3)
       ON CONFLICT (idempotency_key) DO UPDATE
         SET status = EXCLUDED.status, token = EXCLUDED.token, expires_at = EXCLUDED.expires_at
         WHERE webhook_idempotency.expires_at <= $4`,
      [key, token, now + inProgressTtlMs, now]
    );
    if (written.rowCount === 1) {
      return { status: 'acquired', token };
    }
    const { rows } = await db.query(
      'SELECT status FROM webhook_idempotency WHERE idempotency_key = $1',
      [key]
    );
    return { status: rows[0]?.status === 'completed' ? 'completed' : 'in_progress' };
  },
  async complete(key, token, { ttlMs, now }) {
    await db.query(
      `UPDATE webhook_idempotency SET status = 'completed', expires_at = $3
       WHERE idempotency_key = $1 AND token = $2 AND status = 'in_progress'`,
      [key, token, now + ttlMs]
    );
  },
  async release(key, token) {
    await db.query(
      `DELETE FROM webhook_idempotency
       WHERE idempotency_key = $1 AND token = $2 AND status = 'in_progress'`,
      [key, token]
    );
  },
};
```

Cloudflare D1 が同じ `ON CONFLICT` 構文を受け付けるかは未確認です。Cloudflare KV は結果整合で原子的な確認と書き込みができないため、使わないでください。`@kotodayori/core` の `createInMemoryIdempotencyStore()` は記録がプロセスの外に出ないため、テスト専用です。

**キーの選び方:** 既定のキーは `event.id` です。一つの store を複数の送信元で共有するときは、ID が重ならないように接頭辞を付けます: ``key: (event) => `stripe:${event.id}` ``。Stripe のドキュメントは、まれに同じ出来事に対して別々の Event オブジェクトが作られることがあり、その場合は `data.object` の ID と `event.type` を使うよう書いています。このキーは、一人の顧客に対する複数の `customer.updated` のような正当な繰り返しも落とすので、既定にはしていません。ハンドラに合う場合だけ自分で渡してください: ``key: (event) => `${event.type}:${(event.data.object as { id: string }).id}` ``。

**イベント ID の形式:**
Stripe のイベント ID は、"evt_" プレフィックスに続いて、大文字・小文字の英字と数字が混在した英数字文字列が付きます（例: `evt_1NG8Du2eZvKYlo2CUI79vXWy`）。テストモードのイベント ID は "evt_test_" プレフィックスで表示されることがあります。これらの ID は、あなたのすべての Stripe イベントにわたって一意であることが保証されています。

### エラーハンドリングと情報漏洩

Webhook 検証によるエラーメッセージが、内部の詳細をクライアントに公開することは決してあってはなりません。このパッケージは、すべての検証エラーレスポンスをサニタイズします。

```typescript
// 次のようにエラーの詳細を公開する代わりに:
// { error: "Unable to verify signature: invalid timestamp" }

// アダプターは次のように応答します:
// { error: "Verification failed" }

// 実際のエラーの詳細はサーバー側でログに記録されます:
// console.error('Webhook verification failed:', err)
```

クライアントへのレスポンスを安全に保ちつつ、デバッグのためにこれらの詳細を記録できるようにロギングを構成してください。

```typescript
// アプリケーションのロギング（本番では適切なロギングサービスを使用してください）
router.on('payment_intent.succeeded', async (event) => {
  try {
    // 決済を処理する
  } catch (error) {
    console.error('Payment processing failed for event:', event.id, error);
    throw error; // このエラーは onError ハンドラーで処理されます
  }
});
```

## 型安全性の例

ルーターは完全な IntelliSense と型チェックを提供します。

```typescript
// TypeScript は正確な型を認識します
router.on('payment_intent.succeeded', async (event) => {
  const amount = event.data.object.amount; // number
  const currency = event.data.object.currency; // string
  const status = event.data.object.status; // "succeeded"
});

// 無効なイベント名はコンパイル時に検出されます
router.on('invalid.event.name', async (event) => {
  // ❌ TypeScript エラー: "invalid.event.name" は有効な Stripe イベント型ではありません
});
```

## イベント型のメンテナンス

`StripeEventMap` は `Stripe.Event` から導出します。新しい `stripe` を入れると、コンパイル時にマップが追従します。更新後は `pnpm typecheck` を実行してください。

## 動作要件

- Node.js 22.x、24.x、または 26.x 以降
- TypeScript >= 5.3
- Stripe SDK >= 23.0.0

## 関連パッケージ

- [`@kotodayori/core`](../core) - コアとなる Webhook ルーティングロジック
- [`@kotodayori/hono`](../hono) - Hono フレームワークアダプター
- [`@kotodayori/express`](../express) - Express フレームワークアダプター
- [`@kotodayori/lambda`](../lambda) - AWS Lambda アダプター
- [`@kotodayori/eventbridge`](../eventbridge) - AWS EventBridge アダプター
- [`@kotodayori/zod`](../zod) - Zod スキーマ検証ヘルパー

## ドキュメント

その他の例やガイドについては、[メインドキュメント](../../README.md)を参照してください。

## ライセンス

MIT

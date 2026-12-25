---
title: カスタム Webhook
description: Kotodayori をあらゆる Webhook プロバイダーで使用する
---

Kotodayori は Stripe 専用ではありません。次の 2 つを用意すれば、コアルーターを任意の Webhook プロバイダー（CircleCI、LINE、独自 API など）で使えます。

1. **イベント型マップ**: イベント型の文字列と型付きイベントの対応表。各ハンドラーが正しい型を受け取れるようにします。
2. **Verifier**: 生のボディに対してリクエストの署名を検証し、`{ event }` を返す関数。

このガイドでは、Webhook の届き方が異なる 2 つのプロバイダーについて、この 2 つを作ります。CircleCI は 1 リクエストに 1 イベント、LINE は 1 リクエストに複数のイベントをまとめて送ります。以下のコードを動く形にしたものが [`examples/custom-webhooks-demo`](https://github.com/hideokamoto/kotodayori/tree/main/examples/custom-webhooks-demo) にあり、[StackBlitz で開く](https://stackblitz.com/github/hideokamoto/kotodayori/tree/main/examples/custom-webhooks-demo?file=src/routers.ts)こともできます。

## HMAC 署名の検証

多くのプロバイダーは、生のリクエストボディを HMAC-SHA256 で署名します。`@kotodayori/core` は `verifyHmacSha256`、`hmacSha256`、`bytesToHex`、`hexToBytes`、`bytesToBase64`、`base64ToBytes`、`payloadToText` を出しています。Web Crypto の `crypto.subtle.verify` は署名を定時間で比較し、同じコードが Node.js 20 以降、Cloudflare Workers などのエッジランタイムでも動きます。

```typescript
import { verifyHmacSha256 } from '@kotodayori/core';
```

署名は、受け取ったままの生のボディ（`string` または `Uint8Array`。Node.js の `Buffer` は `Uint8Array` です）に対して検証してください。先に JSON をパースして再シリアライズするとバイト列が変わり、署名が一致しなくなります。シークレットはログに出力しないでください。

## 1 リクエストに 1 イベント: CircleCI

CircleCI の [outbound webhooks](https://circleci.com/docs/guides/integration/outbound-webhooks/) は、イベントの種類を `circleci-event-type` ヘッダー（`workflow-completed` または `job-completed`）で送り、ボディの署名を `circleci-signature: v1=<hex>` に入れます。

### イベント型

```typescript
import type { WebhookEvent } from '@kotodayori/core';

interface WorkflowCompletedEvent extends WebhookEvent {
  type: 'workflow-completed';
  data: {
    object: {
      id: string;
      project: { slug: string };
      workflow: { name: string; status: 'success' | 'failed' | 'error' | 'canceled' | 'unauthorized'; url: string };
    };
  };
}

interface JobCompletedEvent extends WebhookEvent {
  type: 'job-completed';
  data: {
    object: {
      id: string;
      job: { name: string; number: number; status: 'success' | 'failed' | 'canceled' | 'unauthorized' };
    };
  };
}

type CircleCIEventMap = {
  'workflow-completed': WorkflowCompletedEvent;
  'job-completed': JobCompletedEvent;
};
```

### Verifier

このヘッダーには複数のバージョンが並ぶことがあります（`v1=...,v2=...`）。CircleCI のドキュメントは、ダウングレード攻撃を防ぐために最新のバージョンだけを検証するよう求めています。現時点で最新かつ唯一のバージョンは `v1` です。

```typescript
import { hexToBytes, verifyHmacSha256, type Verifier } from '@kotodayori/core';

function createCircleCIVerifier(secret: string): Verifier {
  return async (payload, headers) => {
    const header = headers['circleci-signature'];
    if (!header) throw new Error('Missing circleci-signature header');

    const v1 = header.split(',').map((part) => part.trim()).find((part) => part.startsWith('v1='));
    const signature = v1 ? hexToBytes(v1.slice('v1='.length)) : null;
    if (!signature || !(await verifyHmacSha256(secret, payload, signature))) {
      throw new Error('Invalid signature');
    }

    const type = headers['circleci-event-type'];
    if (!type) throw new Error('Missing circleci-event-type header');

    const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    const body = JSON.parse(text);
    return { event: { id: body.id, type, data: { object: body } } };
  };
}
```

### ルーターとアダプター

```typescript
import { Hono } from 'hono';
import { WebhookRouter } from '@kotodayori/core';
import { honoAdapter } from '@kotodayori/hono';

const router = new WebhookRouter<CircleCIEventMap>();

router.on('workflow-completed', async (event) => {
  const { workflow, project } = event.data.object;
  if (workflow.status !== 'success') {
    console.log(`Workflow ${workflow.name} ${workflow.status} on ${project.slug}: ${workflow.url}`);
  }
});

router.on('job-completed', async (event) => {
  console.log(`Job ${event.data.object.job.name}: ${event.data.object.job.status}`);
});

const app = new Hono();
app.post('/webhooks/circleci', honoAdapter(router, {
  verifier: createCircleCIVerifier(process.env.CIRCLECI_WEBHOOK_SECRET!),
}));
```

ハンドラーを登録していないイベントの種類（CircleCI が今後追加する種類など）は、`200` を返して無視されます。

## 1 リクエストに複数イベント: LINE

[LINE Messaging API](https://developers.line.biz/ja/reference/messaging-api/) は `{ destination, events: [...] }` を送り、ボディの署名を base64 で `x-line-signature` に入れます。1 リクエストに複数のイベントが入りうるため、検証とルーティングを 2 段階に分けます。

1. Verifier は署名を 1 回だけ検証し、ボディ全体を 1 つの `line.callback` イベントとして返します。
2. 小さな `WebhookDispatcher` がそのまとまりを受け取り、LINE の各イベントをルーターに 1 件ずつディスパッチします。アダプターは `dispatch(event)` メソッドを持つオブジェクトなら何でも受け付けるので、ルーターの代わりにこの分割役をアダプターに渡します。

メッセージイベントはメッセージの種類ごと（`message.text`、`message.sticker` など）にルーティングし、各ハンドラーが絞り込まれたメッセージ型を受け取れるようにします。ペイロードの型は LINE 公式の [`@line/bot-sdk`](https://github.com/line/line-bot-sdk-nodejs) パッケージのものを使います。

```typescript
import { Hono } from 'hono';
import { WebhookRouter, payloadToText, base64ToBytes, verifyHmacSha256, type Verifier, type WebhookDispatcher, type WebhookEvent } from '@kotodayori/core';
import { honoAdapter } from '@kotodayori/hono';
import type { webhook } from '@line/bot-sdk';

interface LineEvent<TType extends string, TEvent> extends WebhookEvent {
  type: TType;
  data: { object: TEvent };
}
type MessageEventOf<T extends webhook.MessageContent> = Omit<webhook.MessageEvent, 'message'> & { message: T };

type LineEventMap = {
  'message.text': LineEvent<'message.text', MessageEventOf<webhook.TextMessageContent>>;
  'message.sticker': LineEvent<'message.sticker', MessageEventOf<webhook.StickerMessageContent>>;
  follow: LineEvent<'follow', webhook.FollowEvent>;
};

interface LineCallbackEvent extends WebhookEvent {
  type: 'line.callback';
  data: { object: webhook.CallbackRequest };
}

function createLineVerifier(channelSecret: string): Verifier<LineCallbackEvent> {
  return async (payload, headers) => {
    const header = headers['x-line-signature'];
    if (!header) throw new Error('Missing x-line-signature header');

    const signature = base64ToBytes(header);
    if (!signature || !(await verifyHmacSha256(channelSecret, payload, signature))) {
      throw new Error('Invalid signature');
    }

    const body = JSON.parse(payloadToText(payload)) as webhook.CallbackRequest;
    return { event: { id: crypto.randomUUID(), type: 'line.callback', data: { object: body } } };
  };
}

function splitLineEvents(router: WebhookDispatcher): WebhookDispatcher<LineCallbackEvent> {
  return {
    async dispatch(batch) {
      for (const event of batch.data.object.events) {
        const type = event.type === 'message' ? `message.${event.message.type}` : event.type;
        await router.dispatch({ id: event.webhookEventId, type, data: { object: event } });
      }
    },
  };
}

const router = new WebhookRouter<LineEventMap>();

router.on('message.text', async (event) => {
  console.log('Text:', event.data.object.message.text);
});

router.on('follow', async (event) => {
  console.log('New friend:', event.data.object.source?.type);
});

const app = new Hono();
app.post('/webhooks/line', honoAdapter(splitLineEvents(router), {
  verifier: createLineVerifier(process.env.LINE_CHANNEL_SECRET!),
}));
```

## イベントの種類の決め方

ルーターが受け取る `type` は Verifier が決めます。プロバイダーが実際に送ってくる内容から組み立ててください。イベント名をヘッダーに、細かい動作をボディに入れるプロバイダーなら、両方を組み合わせて、ハンドラーを登録する型にします。Verifier が一度も作らない型にハンドラーを登録しても、そのハンドラーは呼ばれません。しかもリクエストには `200` が返るので、この誤りは表に出ません。実際の（または実際に近い）配信で Verifier を試し、ハンドラーが動くことを確かめてください。

## 重複配信を落とす

プロバイダーは配信に失敗すると再送します。一回目が成功した後に再送が届くこともあります。`@kotodayori/core` の `idempotency()` ミドルウェアは、同じキーではハンドラーを多くても一度しか実行しません。既定のキーは `event.id` です。そのため **Verifier は、プロバイダーが再送しても変わらない値を `event.id` に入れる必要があります**。`crypto.randomUUID()` のようにリクエストごとに作る値は前の配信と一致しないので、重複は一件も落ちません。Standard Webhooks の仕様に従うプロバイダーなら、その値は `webhook-id` ヘッダーです。CircleCI の本文の `id` が再送で変わらないかは未確認です。

```typescript
import { idempotency } from '@kotodayori/core';

router.use(
  idempotency({
    store: myStore, // 自分で用意する IdempotencyStore。SQL の例は @kotodayori/stripe の README を参照
    ttlMs: 24 * 60 * 60 * 1000,
    inProgressTtlMs: 60 * 1000,
  })
);
```

**LINE:** ミドルウェアは `splitLineEvents` が dispatch する内側の `router` に登録し、`line.callback` の束を受け取る側には付けません。上の束の `id` は `crypto.randomUUID()` でリクエストごとに変わりますが、内側の各イベントは `webhookEventId` を `id` にしています。束の中の一件が失敗するとリクエストには `500` が返ります。束が再び配信されたときは、成功済みのイベントは飛ばされ、失敗したものだけが処理されます。

**fanout:** ミドルウェアが見るのは dispatch 全体の結果です。

- `strategy: 'best-effort'` では、ハンドラーが失敗しても dispatch は成功するので、キーは完了になります。再送されても失敗したハンドラーはもう走りません。そのハンドラーの処理が失われてもよい場合だけ best-effort を選んでください。
- `all-or-nothing`（既定）では、一つでも失敗すると dispatch が失敗するので、キーは消え、再送で成功済みのものも含めて全部のハンドラーが走り直します。各ハンドラーは二度走っても困らない作りにしてください。

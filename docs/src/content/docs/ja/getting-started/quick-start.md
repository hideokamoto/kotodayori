---
title: クイックスタート（create-kotodayori）
description: create-kotodayori でゼロから新規 Kotodayori プロジェクトをセットアップ
---

ゼロから最速で始めるには、スキャフォールディングツール `create-kotodayori` を使います。選んだフレームワーク・サンプルハンドラー・開発環境がそろった、すぐ動くプロジェクトを生成します。

すでにあるアプリに Kotodayori を組み込みたい場合は、[既存アプリへの追加](/ja/getting-started/add-to-existing-app/) を参照してください。

インストール前に試したい場合は、[StackBlitz のデモ](https://stackblitz.com/github/hideokamoto/kotodayori/tree/main/examples/stackblitz-demo?file=src/router.ts) を開いてください。ブラウザ上で動き、署名付きの偽 Stripe イベントを送るため、Stripe アカウントは不要です。

## 前提条件

- **Node.js** 22.x、24.x、または 26.x 以降
- **パッケージマネージャー**: pnpm・npm・yarn・bun のいずれか

## プロジェクトを生成する

ツールを実行し、対話形式でフレームワークとパッケージマネージャーを選択します：

```bash
npx create-kotodayori
```

オプションを直接指定して、対話をスキップすることもできます：

```bash
# Hono ベースの Webhook ハンドラーを新規作成
npx create-kotodayori my-webhook-handler --fw=hono

# パッケージマネージャーを指定
npx create-kotodayori my-webhook-handler --fw=hono --pm=pnpm
```

### オプション

`--fw`・`--pm` のほかに、`--skip-install`・`--skill <agents>` / `--no-skill`・`--help`・`--version` を受け付けます。すべてのオプションと値の検査については [create-kotodayori リファレンス](/ja/packages/create-kotodayori/) を参照してください。

## 生成される内容（Hono）

Hono テンプレートには次が含まれます：

- Webhook ルートが結線済みの Hono アプリ
- 支払い・サブスクリプションイベント向けのサンプルハンドラー
- ロギングミドルウェア
- TypeScript・tsup・開発サーバーのセットアップ
- `.env.example` とテンプレート変数を記載した README

> **その他のフレームワーク**: `--fw=express`・`--fw=lambda`・`--fw=eventbridge`・`--fw=workers` でそれぞれのテンプレートを生成できます。

## プロジェクトを実行する

Hono と Express の `dev` は `.env` を読みます。例のファイルをコピーして Stripe のキーを入れ、サーバーを起動します。

```bash
cd my-webhook-handler
cp .env.example .env
pnpm run dev
```

Lambda と EventBridge に `dev` はありません。`pnpm run build` でビルドします。各 README に SAM の見本があります。`template.yaml` は含まれません。

Workers は `.dev.vars` と `pnpm run dev`（`wrangler dev`、ポート 8787）です。`.env.example` は使いません。

あとは必要に応じてハンドラーをカスタマイズし、イベントを追加してください。

## 次のステップ

- [Stripe Webhooks](/ja/guides/stripe-webhooks/) — 型安全な Stripe Webhook のセットアップ
- [カスタム Webhook](/ja/guides/custom-webhooks/) — Kotodayori をあらゆる Webhook プロバイダーで使用
- [create-kotodayori](/ja/packages/create-kotodayori/) — CLI の詳細リファレンス

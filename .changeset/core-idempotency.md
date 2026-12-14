---
'@kotodayori/core': minor
---

Add the `idempotency()` middleware. It acquires a key before the handlers run, completes it on success, and releases it when a handler throws, so the sender's retry runs the event again. A duplicate that is still in progress throws `IdempotencyInProgressError`, which HTTP adapters answer with 500. The store is passed in through the `IdempotencyStore` interface (`acquire`, `complete`, `release`). `createInMemoryIdempotencyStore()` is for tests only.

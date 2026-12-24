---
'@kotodayori/stripe': patch
---

README: replace the duplicate-event examples with `idempotency()` from `@kotodayori/core`. The old examples skipped failed events on retry and let concurrent duplicates both run. The SQL store example acquires a key, or takes over an expired one, in a single `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE` statement.

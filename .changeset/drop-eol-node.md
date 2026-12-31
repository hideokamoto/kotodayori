---
'create-kotodayori': major
---

Drop support for end-of-life Node.js versions. The CLI now requires Node.js `^22.0.0 || ^24.0.0 || >=26.0.0`, and generated projects target Node.js 22 (`tsup` target and `@types/node`). The Lambda and Docker examples in the templates use Node.js 24.

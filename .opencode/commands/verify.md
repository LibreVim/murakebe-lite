---
description: Run typecheck + smoke test and report the result
---

Run both checks and report pass/fail per check, with the failing output if any:

1. `pnpm typecheck`
2. `bash scripts/smoke.sh`

Do not fix failures unless $ARGUMENTS says to.

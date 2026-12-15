# Working on Zovany

Read docs/ARCHITECTURE.md and docs/LOCAL.md first. Use fictional data. Keep calculations testable without accounts. Preserve brand authorization on every route, local-only defaults and the separate demo database. Never commit secrets, dumps, logs, login files or merchant exports. Do not enable external writes as a side effect of a UI change.

Check node --test demo/test.cjs and pnpm test. If the calculator changed, rebuild with node scripts/offline.cjs and compare the example totals. For application changes run pnpm build followed by pnpm typecheck. Report test failures and untested environments.

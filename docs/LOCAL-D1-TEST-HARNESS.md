# Isolated local D1 test harness

This harness is **local-only**. It uses Wrangler's local D1 emulator and a test-only config:
- Config: `wrangler.d1-test.jsonc`
- Database label: `swenetr-d1-test-only`
- Binding: `DB`
- Migrations: `migrations/`

Run from the repository root:

```sh
bun run test:d1:local
```

The script applies migrations to the local emulator twice and lists migration state. This checks fresh-schema migration execution and migration-ledger idempotency in the local D1 emulator. It does **not** create or contact a remote Cloudflare database, does not prove remote D1 behavior, and does not yet invoke the application order handlers. Keep `--local` in every command. Do not add this database to `app.manifest.json`: the platform's normal preview and production deployment may share a database, so enabling app-managed D1 is not an acceptable isolated test strategy.

Remaining acceptance work: call the real order handlers against an isolated test Worker/D1 environment; test concurrency, cancellation-vs-fulfillment, injected batch failure/rollback, stock restoration exactly once, Association membership/listing races, and reward-plus-reserve conservation. No production/preview migrations, payouts, or reserve releases are authorized by this harness.


The harness now fails closed before running Wrangler if the test config name, database label, placeholder database ID, or migrations directory differ from the expected local-only values. It also checks that every executable Wrangler D1 command in the script includes `--local` and contains no remote/preview flag. This is a configuration safety guard, not proof that application handlers have been exercised.

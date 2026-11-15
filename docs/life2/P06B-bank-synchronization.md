# P06B — Bank synchronization and Finance ledger

## Status and scope

P06B is implemented on `life2/p06b-bank-synchronization`, based on the
integrated P06A foundation. It adds owner-initiated AIS synchronization for
already authorized, already mapped bank accounts, immutable bank-balance
snapshots, idempotent sync runs, duplicate/review handling, and Finance API
adapters. The React banking UI was implemented later in
[P06C-banking-ui.md](./P06C-banking-ui.md).

The provider is not called against Sandbox or Production in this milestone.
All provider responses, accounts, transaction references, and credentials used
by tests are synthetic. P06B does not add scheduled synchronization, payment
initiation, currency conversion, automatic reconciliation, or P06C UI work.

## Flow and safety boundaries

The sync service is `backend/life/finance/banking/financeBankSyncService.js`.
It verifies active tenant membership and Finance entitlement for every
operation, and additionally requires the owner role for synchronization,
mapping exclusion, and review decisions. The global administrator flag is not
an alternate authorization path. Before fetching, it verifies the authorized
connection, current consent, account link, matching currency, and that the
provider session still grants access to the linked account. Membership,
mapping, and the fenced lease are checked again before any ledger or snapshot
changes are committed.

Provider reads occur outside MongoDB transactions. The run is bounded to 40
seconds, eight pages, and 500 transaction rows. A continuation-key cycle,
truncated/oversized range, provider error, or lost lease fails the run without
committing partially fetched transactions or balances. A per-tenant/account
lease uses a monotonically increasing fencing token so a former lease holder
cannot commit after a takeover.

Only a `BOOK` transaction with a valid booking date and stable
`entry_reference` is eligible for automatic ledger import. Amounts are parsed
as decimal money in the mapped account currency and signed once using the
provider credit/debit indicator. Pending, malformed, unknown-status,
unstably-identified, and potentially duplicate records are stored as review
candidates; they are not silently booked. Provider account references and
transaction identifiers are never persisted in plaintext. Versioned HMAC
digests support stable identity lookup and key rotation.

Stable bank identities are checked before import to prevent repeated source
entries. Potential CSV/manual cross-source matches are held for explicit owner
review; matching does not automatically merge or skip a ledger row. A review
can link the bank identity to an existing Finance transaction, explicitly
import a distinct movement, mark an item booked, or ignore it. Link decisions
recheck the tenant, mapped account, candidate and transaction data inside a
transaction.

Incremental runs use the last completed run's requested end date with a
three-day overlap. Idempotency keys are required, stored as SHA-256 digests,
and compared against the original request parameters so a replay remains
stable if a later incremental run changes the resolved overlap range.

Balance data is stored separately from ledger movements. The API compares the
ledger total only with a same-currency `CLBD` (closing booked) snapshot and
labels the result `comparison_only`; it never marks a balance reconciled or
changes ledger state based on a difference.

## Persistence

New models in `backend/life/finance/banking/models/`:

- `FinanceBankSyncRun` stores the tenant-scoped requested range, mode, hashed
  idempotency key and request, status, bounded counts, and sanitized error
  code. History is explicitly recorded as requested-range-only.
- `FinanceBankSyncLease` stores one current lease per tenant/account link and
  the fencing token.
- `FinanceBankBalanceSnapshot` stores typed, signed minor-unit balances by
  sync run and currency, separately from the Finance ledger.
- `FinanceBankReviewCandidate` stores a bounded normalized transaction view,
  HMAC identities, possible matching ledger IDs, observation count, and
  explicit review resolution. Provider IDs and raw references are not stored.

The Finance transaction schema now supports versioned bank identity digests.
Bank-synchronized rows use the ledger's signed amount while remaining
unclassified for cashflow reporting until the owner categorizes them.
Exclusion state on an account link survives provider renewal; it does not
delete the Finance account or its ledger.

## API

All routes are under the existing authenticated Finance router and require
Finance entitlement. Current workspace members can read sync history, review
candidates, and bank snapshots, consistently with Finance's read-only access.
Synchronization, mapping exclusion, and review decisions require the current
workspace owner role; read operations never grant mutation rights.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/life/v1/finance/banking/connections/:connectionId/accounts/:accountLinkId/sync?tenantId=<id>` | Start or replay a bounded initial, incremental, or explicit-range sync; requires `Idempotency-Key` |
| GET | `/api/life/v1/finance/banking/connections/:connectionId/accounts/:accountLinkId/sync-runs?tenantId=<id>` | List tenant-scoped sync history; Finance members |
| GET | `/api/life/v1/finance/banking/review-candidates?tenantId=<id>` | List review candidates and safe matching Finance-movement summaries; Finance members |
| POST | `/api/life/v1/finance/banking/review-candidates/:candidateId/decision?tenantId=<id>` | Resolve a candidate with an explicit decision; owner only |
| PUT | `/api/life/v1/finance/banking/connections/:connectionId/accounts/:accountLinkId/exclusion?tenantId=<id>` | Exclude or re-include an account mapping |
| GET | `/api/life/v1/finance/banking/accounts/:financeAccountId/balances?tenantId=<id>` | Return ledger balance, snapshots, and non-authoritative comparison; Finance members |

Sync request modes are `initial`, `incremental`, and `range`. Initial and range
requests require `from`; `to` defaults to the current date. Incremental requests
can omit `from` to derive the overlap from the last completed run. Invalid
dates, unsupported properties, missing idempotency keys, and conflicting
replays return explicit Finance errors.

The new Vercel adapters forward to the same Finance handler used by Express;
the Express routes remain the shared implementation.

## Verification

Executed locally with Node.js **24.5.0** (the environment's `nvm` offered only
Node 19.6.0 and 18.15.0, and `nvm install 26.13.1` reported that this version
was not released or available):

- Focused P06B normalizer and MongoDB replica-set tests:
  **10 passed, 0 failed, 0 skipped**.
- Full `npm test`: **214 passed, 0 failed, 0 skipped**.
- ESLint for the banking module, modified Finance models/repository/controller/
  routes, and new Vercel banking adapters: passed.
- Production Vite build with a temporary empty `envDir`: passed. Bundle checks
  found no `/private/design-lab`, `DesignLabPage`, or `OverviewPreview`
  markers.
- `node --check` on the sync service and `git diff --check`: passed.
- `.env` is ignored and not tracked.
- No dependency manifest or lockfile changes were made.

The build emitted existing warnings for stale `caniuse-lite`, `eval` in
`three-stdlib/libs/lottie.js`, and an application JavaScript chunk above 500
kB. The package declares Node `26.x`, so repeat the full suite and build on
Node 26 before release. The current verification does not claim that runtime
requirement was met.

MongoDB integration tests use an ephemeral single-node replica set and
synthetic provider clients. They cover booked stable import, replay and
deduplication, cross-source review, identity linking, balance comparison,
membership revocation, and lease fencing. HTTP-level API smoke tests and live
provider testing were not performed. No OpenCode/Ollama delegation was used;
no source or secrets were sent to an external model.

## Reproduction

From the repository root, with dependencies installed and Node 26 available:

```powershell
npm test
npx eslint backend/life/finance/banking backend/life/finance/models/financeAuditSchema.js backend/life/finance/models/financeTransactionSchema.js backend/life/finance/repositories/financeTransactionRepository.js backend/life/finance/controllers/financeController.js backend/life/finance/routes/financeRoutes.js api/life/v1/finance/banking
```

For production build verification, call Vite's `build()` API with
`envDir` pointing to an empty temporary directory and `outDir` outside the
repository. Do not copy `.env` into the build environment. The build is
frontend-only and does not contact the banking provider.

## Remaining boundaries

- Repeat validation with the declared Node 26 runtime before release.
- Add an HTTP-level smoke test for the new sync/review endpoints if the
  integration layer is expanded; current P06B tests exercise the services and
  MongoDB persistence directly.
- Provider Sandbox availability and institution-specific behavior remain
  unverified. Production use requires the provider's separate approval and
  compliance process.
- No push, deployment, or merge to `main` is included in this P06B report.

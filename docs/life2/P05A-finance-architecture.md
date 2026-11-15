# P05A — Finance architecture

## Status and scope

**Status: completed locally; awaiting Product Owner review.**

P05A establishes the Finance domain vocabulary, invariants, deduplication
policy, provider/API contracts, synthetic fixtures, and a staged implementation
plan. It does not activate Finance or make it available to users.

The work is on `life2/p05a-finance-architecture`, based on the locally
integrated P04 commit `a742def`. P05A has not been merged into
`develop/life2`; no push, deployment, or P05B implementation is included.

## Reference application audit

The configured myCFO source directories were not present in the available
workspace. The historical task identifiers and expected myCFO behaviors in the
request therefore could not be inspected or independently verified. No
myCFO/Qwen workspace, private keys, bank data, production credentials, or
production service was accessed.

| Requested reference | Audit result |
| --- | --- |
| myCFO source and tests | Not available at the configured local paths |
| Historical tasks 040.0 / 040A / 040B | User-provided context only; not independently verified |
| Reusable models, repositories, services, validators, controllers | None verified; none copied |
| Bank-provider credentials or live connections | Not accessed |

Consequently, this document describes a new, test-backed proposal rather than
claiming a verified myCFO migration. Revisit the comparison if the source
workspace becomes available.

## Implemented P05A artifacts

Pure domain functions are in `backend/life/finance/domain/`:

- `money.js`: currency validation, minor-unit scale, exact decimal parsing and
  formatting, checked arithmetic, and signed balance deltas.
- `dateOnly.js`: strict calendar-date validation and day arithmetic without
  local-time or daylight-saving ambiguity.
- `accounts.js`: normalized account definitions, provider provenance, and
  masked display-only account references.
- `transactions.js`: canonical transaction validation, account/tenant/currency
  consistency, explicit source provenance, and reversal linkage.
- `transfers.js`: balanced transfer legs and explicit included/separately
  posted fee treatment.
- `deduplication.js`: exact source-identity matching, candidate matching, and
  classification that never silently merges ambiguous events.

`backend/life/finance/fixtures/syntheticFinance.js` contains synthetic-only
examples. Focused Node tests exercise the domain and fixtures. No Mongoose
models, repositories, routes, controllers, UI, provider integration, or CRUD
were added. The existing Finance registry entry remains unimplemented.

## Domain proposal

### Tenant ownership and authorization

- Every Finance account, transaction, transfer, import, provider connection,
  balance snapshot, and deduplication record is tenant-owned.
- APIs may accept a `tenantId` only as a workspace-context selector. The
  existing Platform Core middleware must validate authentication, active
  membership, and Finance entitlement. Downstream handlers and repositories
  must use the server-resolved tenant (`req.life.tenant`), never trust a
  resource tenant ID supplied in the body or query string.
- Every resource lookup, update, and delete is scoped by both its ID and the
  resolved tenant. Cross-tenant IDs must not disclose whether a record exists.
- Global `isAdmin` does not replace membership. Tenant ownership and module
  entitlement follow the existing Platform Core invariants.
- Do not cache Finance data across tenant contexts. Any later cache key must
  include the tenant and authorization-relevant context.

### Account

Proposed persisted fields:

| Field | Meaning |
| --- | --- |
| `_id`, `tenantId` | Record identity and owning workspace |
| `name`, `type`, `currency` | User-facing label, account kind, and ledger currency |
| `openingBalanceMinor`, `openingDate` | Explicit opening position and effective date |
| `status` | P05A accepts `active` or `archived`; connection/revocation state belongs to the provider link |
| `origin` | `manual`, `import`, or `bank_sync` provenance |
| `providerLinkId`, `providerAccountId` | Optional references to a separately managed provider link |
| `maskedReference` | Optional masked display-only reference; never a raw credential or full account number |

The P05A validator requires IDs, tenant, name, type, supported currency,
status, and origin. It accepts only `active` and `archived`; a disconnected
state is not currently an account status. Imported or synchronized accounts
require a provider key. A provider account reference is not an authorization
credential. Opening balances/dates and persistence timestamps are future
schema proposals, not accepted fields in the current pure validator.

Recommended P05B indexes:

- `{ tenantId, status, type }` for tenant-scoped account lists.
- A partial unique index on `{ tenantId, provider, providerLinkId,
  providerAccountId }` when all provider identity fields exist.

Manual accounts do not participate in the provider uniqueness index. Account
currency changes after a posted ledger movement should be rejected; users
should archive the old account and create a correctly denominated one.

### Transaction ledger

Proposed persisted fields:

| Field | Meaning |
| --- | --- |
| `_id`, `tenantId`, `accountId` | Record identity and tenant/account ownership |
| `amountMinor`, `currency` | Signed integer delta in the account's currency scale |
| `bookingDate`, optional `valueDate` | Strict `YYYY-MM-DD` dates |
| `description` | Required normalized display text |
| `origin`, `sourceReference` | Manual/import/provider provenance; import rows use batch/row IDs and bank sync uses a sync-run ID |
| `status` | P05A accepts `pending`, `booked`, or `reversed`; lifecycle transitions remain to be specified |
| `reversalOfTransactionId`, `reversedByTransactionId` | Optional reciprocal links; a reversal entry must be booked |
| `provider`, `externalIds` | Provider key and optional provider/pending transaction IDs |
| `counterparty`, `categoryId` | Optional normalized display/categorization metadata |

The P05A validator also requires a non-empty description and booking date, and
limits descriptions to 500 characters and counterparties to 160. It validates
the transaction against the supplied account definition. A `transferId` is
only a future persistence proposal; P05A's transfer helper validates and
returns the pair but does not create ledger records.

**Signed amount semantics:** a positive amount increases the account balance;
a negative amount decreases it. `direction` is derived as `increase` or
`decrease`; zero is available for Money values but is rejected for ledger
transactions. This is intentionally not an income/expense classification.
Card purchases commonly decrease a card balance while increasing household
spending, so an adapter must not map `increase` to P04's `income` or every
`decrease` to an expense without a separately defined cash-flow/category
contract.

Money uses integer minor units and rejects values outside JavaScript's safe
integer range. Decimal inputs are strings parsed with integer arithmetic;
floating-point amounts are not accepted. Arithmetic requires matching
currencies and checks overflow. Currency fraction digits currently come from
the Node.js ICU/`Intl` currency metadata. This runtime metadata may omit valid
special ISO units (for example CLF/UYW) or expose codes that are not useful for
an account ledger. Before broad currency support, P05B must choose and test a
versioned ISO-4217 allow-list with explicit minor-unit metadata.

Recommended P05B indexes:

- Unique partial `{ tenantId, accountId, exactFingerprint }` when an exact
  stable source identity exists.
- `{ tenantId, accountId, bookingDate: -1, _id: -1 }` for stable ledger pages.
- A non-unique candidate lookup on tenant/account/candidate signature/date.

MongoDB `Number` values must remain safe integers. Schemas/services must reject
fractional, non-finite, or unsafe values rather than trusting Mongoose casting.
References to Account, Transfer, and ProviderLink must be checked in
tenant-scoped service code; MongoDB references alone do not enforce ownership.

### Balance and transfer semantics

- A balance is derived from an opening balance, signed ledger deltas, and any
  explicit reconciliation adjustment/snapshot. Provider-reported balances are
  observations, not silent ledger mutations.
- Store provider snapshots with observation time, provider source, currency,
  and reconciliation state. Display the as-of time and distinguish a
  reconciled ledger balance from a provider-reported balance.
- A transfer is proposed as a logical relationship with two account-local ledger legs.
  Each leg retains its observed amount and currency; cross-currency transfers
  do not invent an exchange rate. A later exchange-rate record must include
  source, timestamp, and rate basis.
- Included fees are metadata and do not create an extra ledger movement. A
  separately posted fee must link to its own negative transaction, validated
  against the same tenant, account, and currency. P05A tests this invariant.
- Reversals/corrections create linked records; do not overwrite or delete the
  original financial event.

## Provenance and retention

`source` is explicit (`manual`, `import`, or `bank_sync`). Non-manual
transactions require a source reference; provider-synchronized records also
require provider identity. Preserve original source identifiers and
provider-supplied dates/statuses as provenance, while storing normalized
canonical fields separately.

Do not store raw authentication secrets, full PANs, online-banking passwords,
or unmasked account numbers in Account or Transaction records. Provider
credentials and consent tokens belong in an approved secrets store and should
be referenced, not copied into ordinary documents or logs. Revoke/disconnect
must stop future access but must not silently erase the user's ledger history.

Retention periods, export/deletion obligations, consent retention, and audit
requirements are open Product Owner/legal decisions before importing real
financial data. Hashes/fingerprints are not encryption or anonymization:
candidate hashes can be guessed from likely transaction descriptions and
amounts. Keep them server-side, tenant-scoped, and out of public APIs/logs.

## Deduplication policy

Two different operations are deliberately kept separate:

1. **Exact identity / idempotency.** A stable provider event ID or exact
   file-row identity is scoped to tenant, account, and source. It may make a
   repeated delivery idempotent. Provider IDs are considered exact only when
   the adapter contract declares their stability. Re-importing the same
   source row is not a second transaction.
2. **Candidate similarity.** Normalized description/counterparty, amount,
   currency, tenant, account, and a bounded booking-date window produce a
   review candidate. The current pure helper uses a three-day window and
   returns candidate matches, never an exact duplicate decision.

Candidate matches are not merged or discarded automatically. Two legitimate
same-day purchases with the same merchant and amount remain separately
representable. Pending-to-booked events may move within the candidate date
window; status promotion must be handled by the import/provider workflow, not
by deleting either record. Cross-account, cross-tenant, or cross-source events
are not exact duplicates.

The pure classifier returns `same_record` only when the transaction ID and
tenant/account scope are present and match. It does not treat an unscoped
matching ID as the same record.

Exact and candidate fingerprints are distinct. Changes to normalization,
candidate fields, or date-window policy require versioning and regression
fixtures. Fingerprints are server-side implementation details, not stable
public API identifiers.

## API contract proposal (not implemented in P05A)

All routes should be under `/api/life/v1/finance` and use the existing
authenticated Platform Core and Finance entitlement middleware. The request's
`tenantId` selects a context; the server-resolved tenant scopes all queries.
Responses should follow the repository's API envelope and stable error-code
conventions. No route below exists as a result of P05A.

| Method and path | Proposed contract |
| --- | --- |
| `GET /accounts?tenantId=...` | Tenant's active/archived account summaries; no credentials |
| `POST /accounts` | Create a manual account with currency, opening balance, and effective date |
| `PATCH /accounts/:accountId` | Update allowed metadata only; no tenant, posted currency, or opening-balance rewrite |
| `POST /accounts/:accountId/archive` | Archive an account without deleting its ledger |
| `GET /transactions?tenantId=...&accountId=...` | Cursor-paginated ledger, date/status filters, stable date/ID ordering |
| `POST /transactions` | Create a manual non-zero transaction with explicit account/date/currency |
| `GET /summary?tenantId=...` | Tenant-scoped summary with explicit as-of time and balance semantics |
| `GET /transfers/:transferId` | Return both tenant-scoped legs and fee treatment |
| `GET /imports/:importId/review` | Later P05C: preview normalized rows and exact/candidate classifications |
| `POST /imports/:importId/confirm` | Later P05C: idempotent confirmation of explicitly accepted rows |

List APIs should have a bounded page size (recommended maximum 100), stable
cursor pagination, and no unbounded export response. Error contracts should
distinguish authentication, missing membership/entitlement, validation,
not-found-within-tenant, and idempotency conflicts without revealing
cross-tenant resource existence. Owner/admin-only actions and member write
permissions remain a Product decision; global administration must never
bypass tenant membership.

### Provider adapter contract proposal (not implemented in P05A)

Provider integration must be read-only for account data. Define a provider
adapter boundary around capabilities rather than importing a vendor SDK into
domain functions:

- `listInstitutions(region, locale)`
- `beginAuthorization(tenantContext, redirectUri, state)`
- `completeAuthorization(callback, state)`
- `listAccounts(connectionRef)`
- `getBalances(connectionRef, accountRef)`
- `listTransactions(connectionRef, accountRef, cursor, dateRange)`
- `getConsent(connectionRef)` and `revokeConsent(connectionRef)`

Provider responses should normalize to explicit `ProviderAccount`,
`ProviderBalanceSnapshot`, and paginated `ProviderTransaction` DTOs. Include
provider event identity and whether it is stable, cursor/has-more state,
observation time, currency, original provider dates/status, and consent
expiration/revocation state. The provider adapter must not initiate payments,
transfers, or other write actions.

Store a provider connection separately from Account, tenant-scoped, with
provider name, consent state/expiry, minimal connection metadata, and a
reference to protected credentials. Never include a secret in logs, errors,
fixtures, screenshots, or ordinary database records. Provider callbacks must
validate one-time state/nonce and tenant ownership before linking an account.
P06 is not authorized by P05A; it requires Product approval and sandbox-first
validation before any live consent.

## P04 Overview integration boundary

P05A does not modify P04 or fabricate Finance data for the Overview. A future
server-side adapter may expose a small stable snapshot contract, for example:

```json
{
  "asOf": "2026-03-01T12:00:00.000Z",
  "currency": "EUR",
  "balanceMinor": 12345,
  "period": { "from": "2026-02-01", "to": "2026-02-28" },
  "incomeMinor": 0,
  "expenseMinor": 0,
  "freshness": "manual"
}
```

The example is illustrative, not application data or an implemented endpoint.
An adapter must explicitly classify income/expense and choose a reporting
currency; do not derive those values directly from increase/decrease or sum
different currencies. Empty/not-connected states must remain distinct from
zero balance. When Finance becomes operational, include the tenant and `asOf`
in cache/invalidation contracts and ensure stale async results cannot replace
a newly selected workspace.

## Privacy-safe synthetic fixtures

The checked-in fixture set contains fabricated EUR accounts and transaction
IDs. It includes apparently identical events from different sources and
demonstrates that they remain candidate matches, not automatic merges. It
contains no full account references, bank data, user records, real
credentials, or provider responses copied from a live service.

## Local model delegation

One tool-free, sanitized local Ollama review request was sent to
`qwen3-coder:30b` for a bounded review of deduplication policy. No repository
files, environment values, credentials, personal/financial data, or
filesystem/shell access were provided. No generated code was applied.

The response did not establish any myCFO behavior and was not treated as an
authority. Its general edge-case prompts were checked against the pure
implementation and covered by tests for stable source IDs, repeated file
rows, cross-source candidates, same-day legitimate purchases, and pending to
booked date shifts. No OpenCode delegation or cloud implementation was used.

## Decisions required before operational Finance

1. Approve the account types, opening-balance semantics, and account archive
   policy.
2. Select a versioned ISO-4217 allow-list/minor-unit table, including the
   treatment of special currencies such as CLF/UYW and fund codes.
3. Approve transaction lifecycle/status transitions and category-based
   income/expense reporting; signed balance direction alone is insufficient.
4. Approve exact provider identity guarantees, candidate normalization fields,
   and candidate-window versioning.
5. Decide member versus owner permissions for manual writes, imports,
   provider consent/revocation, exports, and deletion.
6. Define retention, privacy, audit, backup, and user export/deletion policy.
7. Approve the first import formats and provider regions before implementing
   parsers or provider adapters.
8. Confirm the Overview reporting currency, period boundaries, and freshness
   semantics.

## Staged implementation plan

| Stage | Scope | Gate |
| --- | --- | --- |
| P05A | Architecture, pure domain primitives, dedup policy, synthetic tests | This milestone; await Product Owner review |
| P05B | Account and ledger models/indexes, tenant-scoped repositories/services, manual account/transaction APIs, balances/transfers, MongoDB integration and authorization tests | Start only after explicit approval |
| P05C | Statement import, preview/review, exact idempotency, candidate review, confirmation/audit and synthetic format fixtures | Approve formats and retention first |
| P06 | Read-only bank aggregation/provider consent, sync cursor, revocation and reconciliation; sandbox before any live access | Separate approval; no payment capability |

## Validation and delivery record

Final complete suite on Node.js 26.13.1: **155 passed, 0 failed, 0 skipped**.
The focused Finance selection also passed **35/35**. The complete suite
includes the existing P03/P04 API, authorization, route, widget, and component
regressions. A separate Playwright/browser run was not performed: P05A changed
only pure backend domain helpers and documentation, not routes, APIs, or UI.

ESLint passed for all new Finance files. The production build passed using Vite's
programmatic build API with an isolated empty `envDir`; no real `.env` values
were loaded. Existing build warnings remain: `caniuse-lite` data is 22 months
old, `three-stdlib/libs/lottie.js` contains `eval`, and the minified main JS
chunk exceeds Vite's 500 kB advisory threshold (1,365.70 kB; 398.03 kB gzip).

The generated JavaScript contains no `/private/design-lab`,
`DesignLabPage`/`DesignLabRoute`, or visible “Design Lab” marker. Shared CSS
does still contain `.life-design-lab__*` selectors; P05A did not change the
existing stylesheet/build split. This confirms the page/route is absent from
the production JavaScript but does not claim that every unused Design Lab CSS
rule is removed.

`.env` is ignored by `.gitignore` and is not tracked. No P05A API/browser
harness was started and no production data, credentials, or database were
used. Final `git diff --check` and the staged secret review are part of the
local commit verification.

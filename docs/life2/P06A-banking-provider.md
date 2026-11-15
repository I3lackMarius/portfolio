# P06A — Enable Banking AIS provider foundation

## Status and scope

P06A implements a server-only, read-only AIS foundation on
`life2/p06a-banking-provider`. Provider calls are disabled unless explicitly
configured. The deliverable includes the Enable Banking client, temporary
consent authorization, a protected callback, tenant-owned connections and
account links, consent status and revocation, and contracts for the future
read-only account-data calls.

The authenticated React banking experience was subsequently completed in
[P06C-banking-ui.md](./P06C-banking-ui.md).

No live Enable Banking request was made during implementation or validation.
All provider responses, keys, account references, consent codes, and session
IDs used in tests are synthetic. No Production application, user credential,
or real account was used. P06A itself does not include ledger synchronization,
scheduled jobs, payment initiation, or final banking UI. P06B synchronization
is implemented separately and documented in
[P06B-bank-synchronization.md](./P06B-bank-synchronization.md).

## P05C preflight and regression evidence

P05C is present at checkpoint `c15e986`. Its report documents atomic CSV/XLSX
confirmation, rollback, idempotency, concurrent confirmation, candidate
decisions, tenant isolation, duplicate handling after ledger edits, and the
opening-balance date boundary. The P05C XLSX integration path was extended
before this provider work to persist a complete import and exercise concurrent
confirmation and deduplication; its targeted Finance tests passed.

The full Node 26.13.1 test suite includes the P05C regression tests and passed
after P06A changes. P05C's documented isolated Chrome run remains the browser
regression evidence: 15 E2E checkpoints and 20 responsive measurements passed.
P06A changes only backend/API code, adapters, tests, and documentation; browser
E2E was not repeated for this backend-only milestone.

The production build contains neither the Design Lab module/route nor the
Overview Preview module/route or its preview fixtures. Shared Overview widget
code retains preview-only presentation branches, but no preview screen or
fixture module is included in production chunks.

The dependency manifests and lockfile were not changed. `npm audit --omit=dev`
reports the same existing production dependency totals recorded for the P05B /
P05C baseline: 3 high and 2 moderate findings. Findings include React Router
open-redirect/XSS advisories (`GHSA-2w69-qvjg-hvjx`,
`GHSA-9jcx-v3wj-wh4m`, and related router advisories), `fflate`
(`GHSA-px8p-9vwx-vf98`), and `@babel/runtime`
(`GHSA-968p-4wvh-cqc8`). No blanket dependency update was performed.

## Architecture and API

The implementation is under `backend/life/finance/banking/`:

- `configuration.js` parses explicit server-side configuration, validates the
  RSA key and redirect URL, and reports disabled/unconfigured state without
  preventing the rest of the application from starting.
- `jwt.js` signs short-lived RS256 JWTs. The header uses the Application ID as
  `kid`; claims use the documented issuer, audience, `iat`, and `exp`.
- `providerClient.js` fixes the API origin to `https://api.enablebanking.com`,
  disables redirects, validates identifiers and JSON responses, supports
  bounded timeouts/abort, read-only retries, continuation keys, PSU headers,
  structured errors, and `Retry-After`. It never retries `POST /auth` or
  `POST /sessions`.
- `contracts.js` validates the current AIS application, ASPSP, authorization,
  session, account, balance, and transaction shapes. Access values and
  continuation keys are not treated as application data until validated.
- `financeBankingService.js` owns the consent state machine, entitlement and
  membership recheck, account mapping, renewal and revocation workflows.
- `bankingRepository.js` scopes all persisted reads and writes by tenant and
  resource IDs. MongoDB state changes that involve connections and account
  links use the existing Finance transaction runner.
- The Mongoose schemas persist temporary authorizations, connections, and
  account links with tenant-scoped indexes.
- Explicit Vercel adapters forward the supported `/api/life/v1/finance/banking`
  paths to the existing Finance handler. Express remains the shared route
  implementation.

Internal endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/life/v1/finance/banking/configuration?tenantId=<id>` | Non-secret provider availability |
| GET | `/api/life/v1/finance/banking/aspsps?tenantId=<id>&country=FI&psuType=personal` | Live provider ASPSP catalog, fixed to AIS |
| POST | `/api/life/v1/finance/banking/authorizations?tenantId=<id>` | Start consent; owner only |
| POST | `/api/life/v1/finance/banking/callback` | Authenticated callback exchange with `state` and `code` in the request body; workspace derived from stored state |
| GET | `/api/life/v1/finance/banking/connections?tenantId=<id>` | Sanitized connection list |
| GET | `/api/life/v1/finance/banking/connections/:connectionId?tenantId=<id>` | Sanitized connection and account-link details |
| GET | `/api/life/v1/finance/banking/connections/:connectionId/consent?tenantId=<id>` | Refresh session consent state; owner only |
| PUT | `/api/life/v1/finance/banking/connections/:connectionId/accounts/:accountLinkId?tenantId=<id>` | Link to an existing Finance account; owner only |
| DELETE | `/api/life/v1/finance/banking/connections/:connectionId/accounts/:accountLinkId?tenantId=<id>` | Remove that mapping; owner only |
| DELETE | `/api/life/v1/finance/banking/connections/:connectionId?tenantId=<id>` | Revoke provider session; owner only |

The provider's registered `ENABLE_BANKING_REDIRECT_URL` must point to the
authenticated React route
`/private/modules/finance/banking/callback` on the deployed application
origin, not directly to the JSON API endpoint above. The callback page removes
`state` and `code` from browser history immediately, then sends them in a
protected API POST body; that backend operation remains the authority for
validating and persisting the one-time authorization. The legacy protected API
GET remains available for compatibility.

All tenant API routes use the existing authenticated Finance entitlement
middleware and tenant context. The callback is authenticated but deliberately
does not depend on a frontend-selected `tenantId`; its one-time state resolves
the stored tenant and user, after which active membership, Finance entitlement,
and owner role are checked again. `isAdmin` does not bypass membership.

The callback state is a random 256-bit value. Only its SHA-256 digest is stored;
it expires after ten minutes and is atomically claimed once. Callback code,
provider session ID, account UID, and raw identification hashes are never
returned to the browser or written to application logs. Provider failures are
reduced to bounded error codes.

## Configuration and key handling

The provider is off by default. Configuration is backend-only and never uses a
`VITE_` variable. The supported names are:

| Variable | Use |
| --- | --- |
| `ENABLE_BANKING_ENABLED` | Must be `true` to enable provider operations |
| `ENABLE_BANKING_APP_ID` | Registered Enable Banking Application ID |
| `ENABLE_BANKING_PRIVATE_KEY` | PEM string; literal `\n` sequences are expanded |
| `ENABLE_BANKING_PRIVATE_KEY_PATH` | Optional explicitly configured external PEM path; mutually exclusive with inline PEM |
| `ENABLE_BANKING_REDIRECT_URL` | Exact authenticated React callback route registered with Enable Banking |
| `ENABLE_BANKING_ENVIRONMENT` | `SANDBOX` or `PRODUCTION` |
| `ENABLE_BANKING_DATA_ENCRYPTION_KEYS` | JSON keyring of base64-encoded 32-byte application keys |
| `ENABLE_BANKING_ACTIVE_DATA_KEY_VERSION` | Active keyring version for AES-GCM and HMAC |

No API base URL override is accepted: the provider client is pinned to the
documented Enable Banking API origin. The application encryption key is
independent of the RSA signing key. Provider session references and account
UIDs are AES-256-GCM encrypted with random 96-bit IVs and authenticated tags.
Provider identification hashes are HMAC-SHA-256 digests derived with
HKDF-separated, versioned keys. The keyring retains old versions for lookup
and decryption during rotation; the active version is used for new records.
Raw provider account hashes and UIDs are not persisted.

Example values are intentionally omitted. A deployment owner must inject
values through a secure backend-only secret store. Tests pass synthetic
configuration objects and generated RSA keys; they do not load `.env`.

## Authorization, account links, and consent

Authorization verifies the selected ASPSP against the current provider
catalogue and verifies that the application is active, in the configured
environment, offers AIS, and has the exact callback URL registered. Consent
duration is bounded by the returned ASPSP maximum and a 180-day implementation
ceiling; the default is at most 90 days. The provider authorization URL is
accepted only from the HTTPS `auth.enablebanking.com` origin.

The callback consumes an authenticated user's code only after checking state,
expiry, user identity, current tenant membership, Finance entitlement, and
owner role. It exchanges the code once, fetches the provider session, verifies
`AUTHORIZED` and the consent expiry, then atomically persists the connection,
account links, renewal supersession, and authorization completion. A failed
local persistence attempts provider-side cleanup; if cleanup fails, the
encrypted session is saved as `revocation_pending` for explicit recovery.

`FinanceBankConnection` keeps provider, environment, exact ASPSP name/country,
PSU type, consent dates, status, encrypted session reference, and sanitized
error state. `FinanceAccountLink` keeps the tenant and connection relationship,
encrypted account UID, versioned provider identity digests, currency, and
optional existing `FinanceAccount` mapping. It does not create Finance
accounts. Linking requires an active same-tenant Finance account in the exact
same currency; one active provider account link per Finance account is
enforced. Unsupported/unknown currency is not auto-linked.

The provider's account `uid` is session-scoped and must not be assumed stable
after reauthorization. Renewal can match a single prior Finance account by
the opaque identification-hash digest and currency, but it does not duplicate
the Finance account or ledger. Ambiguous matches remain unlinked. A
different-provider account that would create a second active mapping remains
unlinked for explicit review. Multicurrency support requires separate,
explicit mapping decisions; no balance is converted or written as an opening
balance.

Consent status is refreshed from `GET /sessions/{session_id}` where needed.
Revocation calls `DELETE /sessions/{session_id}`; already-missing provider
sessions are treated as closed. A failed revocation remains
`revocation_pending`. Provider-reported closure or expiry transactionally
revokes active account mappings while retaining their Finance account IDs;
owners can remove those mappings after revocation. Revocation does not delete
Finance accounts, ledger transactions, or audit history.

## Provider contracts and P06B integration

The AIS client implements the documented operations:

- `GET /application`
- `GET /aspsps?service=AIS`, optionally filtered by country and PSU type
- `POST /auth`
- `POST /sessions`
- `GET /sessions/{session_id}`
- `DELETE /sessions/{session_id}`
- `GET /accounts/{account_id}/details`
- `GET /accounts/{account_id}/balances`
- `GET /accounts/{account_id}/transactions`

The client supports the provider's `continuation_key`, date range,
transaction-status and strategy parameters. Response contracts cover amount
currency, credit/debit direction, status, booking/value/transaction dates,
entry reference, transaction ID, remittance text, and balance types without
assuming that transaction IDs are globally unique. PSU headers can only be
forwarded through the explicit allowlist; the client does not invent an IP,
user agent, referer, or location.

P06B adds owner-initiated synchronization on top of these provider contracts.
It re-checks consent and the selected account link, stores typed bank-balance
snapshots separately from the ledger, and imports only booked transactions
with a stable entry reference. Pending, ambiguous, malformed, or potentially
duplicate entries require explicit review. Provider `entry_reference` is
account-scoped and `transaction_id` is not a permanent identity; versioned
HMAC digests, bounded idempotency, and the existing Finance review model are
used instead of treating either raw value as globally unique. CSV/XLSX import
and manual Finance behavior remain unchanged. See the P06B report for service,
API, persistence, limits, and validation details.

## Verification

On Node.js 26.13.1:

- Full `npm test`: **204 passed, 0 failed, 0 skipped**.
- Banking unit and MongoDB replica-set integration tests: included in the full
  suite; all synthetic provider tests passed without network access.
- Targeted ESLint on all changed JavaScript and Vercel adapter files: passed.
- Production Vite build: passed with a temporary empty `envDir` and no
  `VITE_*` environment values. Existing warnings remain for stale
  `caniuse-lite`, `eval` in `three-stdlib/libs/lottie.js`, and the large
  application chunk.
- Production bundle inspection: no Design Lab or Overview Preview component,
  route, or preview fixture module was present.
- Vercel adapter imports were resolved locally to the existing
  `backend/life/vercelFinanceHandler.js`.
- `.env` is ignored and not tracked. No dependency manifest or lockfile
  changes were made.
- No OpenCode/Ollama delegation was used; the implementation and tests were
  completed directly, without sending source or secrets to a model.
- No browser/provider Sandbox or Production connection was tested live.

The npm audit baseline remains **3 high, 2 moderate**; there were no dependency
changes in P06A. The full audit details are recorded in the P05A/P05C security
reports and current lockfile advisory output.

## Explicit Sandbox smoke check

The opt-in script `backend/scripts/enableBankingSandboxSmoke.js` does nothing
unless invoked with `--run-sandbox`. It then requires
`ENABLE_BANKING_ENABLED=true` and `ENABLE_BANKING_ENVIRONMENT=SANDBOX` before
loading the configured key. It performs only `GET /application` and
`GET /aspsps`; it does not start consent, exchange a code, fetch account data,
or access Production.

To run it later, use a dedicated shell and provide a Sandbox-only private-key
path outside the repository plus the exact registered redirect URL, app ID,
and a separately generated application data-encryption keyring. Do not paste
keys into chat, commit them, or place them in frontend variables. Set the
runtime variables in that shell, then run:

```powershell
node backend/scripts/enableBankingSandboxSmoke.js --run-sandbox
```

No test credential or API key is included here. The default invocation was
verified to exit without making a provider request.

Enable Banking's Sandbox availability is institution-specific and does not
prove that a live bank flow works. The current implementation does not confirm
availability for Fineco, Revolut, Banco BPM, or any other target institution.
The [official Sandbox guide](https://enablebanking.com/docs/api/sandbox/)
describes simulator limitations.

Enable Banking documents that restricted Production applications can retrieve
only accounts explicitly linked to the application, and that restricted
activation is not authorization to offer the service publicly. Its [linked
accounts guidance](https://enablebanking.com/docs/api/linked-accounts/) and
[FAQ](https://enablebanking.com/docs/faq/) state that public use requires the
applicable agreement and compliance steps. P06A made no Production request and
does not enable a public banking service.

## Sources

- [Enable Banking API reference](https://enablebanking.com/docs/api/reference/)
- [Enable Banking OpenAPI specification](https://enablebanking.com/docs/api/reference/enablebanking-api.yaml)
- [Enable Banking Sandbox](https://enablebanking.com/docs/api/sandbox/)
- [Whitelisting own accounts for restricted Production use](https://enablebanking.com/docs/api/linked-accounts/)
- [Enable Banking FAQ](https://enablebanking.com/docs/faq/)

P06A was the foundation for P06B and P06C. Those implementations are described
in their respective reports; no push, deployment, or merge to `main` is
included in this P06A report.

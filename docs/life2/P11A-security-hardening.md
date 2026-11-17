# P11A - Security hardening

Status: local implementation and verification; Product Owner acceptance and
external security gates remain pending. Work is on
`life2/p11-release-readiness`, based on accepted P10 (`6f283c4`).

## Changes

- Request logs use the matched Express route template, not the submitted path
  or query. Unmatched or early-rejected requests are logged as `[unmatched]`.
  Request bodies, cookies and authorization headers are not logged. The
  tradeoff is less route detail for middleware rejections and for mounted
  routes with the same template.
- An unknown login account now performs a bcrypt comparison against a
  non-account sentinel hash at the same cost as newly created accounts,
  before returning the same `401 INVALID_CREDENTIALS` response. This reduces
  the large account-existence timing difference; it does not guarantee
  constant-time authentication across accounts, networks or older hashes.

## Existing controls reviewed

Opaque sessions are stored as hashes, expire server-side and are revoked on
logout. Production cookies are host-only, HttpOnly, Secure and SameSite=Lax.
Unsafe requests require the CSRF cookie/header pair and an exact allowed
Origin. Login has persistent account and network rate limits; registration
remains disabled. Tenant middleware checks active membership and module
entitlement, rather than treating an administrator as a tenant bypass.

Enable Banking is opt-in. Server-side provider references are encrypted with
versioned AES-GCM keys; identifiers used for matching are versioned HMACs.
Provider calls in tests use synthetic keys and fakes. This is a targeted review,
not an independent penetration test or a guarantee of absence of defects.

## Verification

- Node 26.13.1, isolated environment and synthetic MongoDB: the serial P10
  regression run passed **312/312**, with zero failures or skips. This run
  started before the security edits and overlapped them; it is not a clean
  final P11 regression.
- Focused authentication, security configuration, limiter and HTTP logging
  tests: **30/30** passed, zero failures or skips. The logging test exercises
  route parameters, query, cookie, body and unmatched paths using synthetic
  markers; the login test verifies that unknown accounts still perform a
  password check and cannot authenticate.
- Targeted ESLint on all changed JavaScript passed with the Node environment.
- `.env` and private-key filename patterns are ignored; `.env.example` is the
  only tracked environment file. Local environment-file contents and keys
  were not read. No historical secret values were read.
- `npm audit --offline --omit=dev` returned zero, but npm's installed Arborist
  explicitly skips advisory evaluation in offline mode. **This is not a clean
  vulnerability assessment.** The previous P06A report recorded dependency
  advisories; a current authorized advisory check and remediation assessment
  are pending.

## External gates and residual risks

- P01A documented a database credential in public Git history. Rotation and
  revocation have not been confirmed. Treat it as compromised; see the
  [rotation runbook](./P11-credentials-rotation-runbook.md).
- Production/Preview configuration, origin allowlists, provider credentials,
  real cookie behavior, rate-limit deployment, Atlas network rules and access
  restrictions were not inspected or changed.
- A current dependency advisory review, independent security review, real
  backup/restore and Product Owner release approval remain pending.
- No local model was delegated this milestone. No production database,
  external provider, deployment, push or cloud configuration was used.

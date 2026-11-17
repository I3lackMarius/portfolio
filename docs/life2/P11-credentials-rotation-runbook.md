# P11 - Credentials rotation runbook

Status: **PENDING OWNER ACTION**. This document does not assert that any key,
password or credential has been rotated or revoked. Never paste secret values
into chat, tickets, logs, screenshots, source code, `VITE_` variables or Git.

## Prerequisites

1. Inventory the environments and secret owners in a secure channel. Keep
   Production, Preview and development credentials separate and least
   privileged. Confirm who can access the Vercel, MongoDB Atlas and provider
   accounts.
2. Verify a current backup and a separately tested restore before making
   changes. Agree a maintenance window, rollback and monitoring. Do not run
   a production migration or change cloud resources without explicit
   approval.
3. Treat the database credential documented in P01A's public history as
   compromised until replacement and revocation are independently confirmed.
   Rotating credentials does not remove historical Git copies. Any history
   rewrite requires separate approval.

## Database credential

1. In Atlas, create a new dedicated, least-privilege application user; do not
   reuse the previously exposed credential. Review network access separately.
2. Place the replacement `MONGODB_URI` in the approved server-only secret
   store for each environment. Use a separate development database and user.
3. With owner approval, deploy the configuration and verify connectivity and
   application health without exposing the URI. Check all active deployments
   and rollback targets before disabling the old user.
4. Revoke the old credential in Atlas only after confirmation, then record
   the date and verification evidence without recording secret values. If
   connectivity fails, use the approved rollback while keeping the old
   credential under incident controls.

## Authentication and application secrets

- Set a unique random `LOGIN_RATE_LIMIT_SECRET` of at least 32 characters in
  each environment. Rotate all replicas coherently; changing it creates new
  rate-limit bucket keys. Monitor for unusual login traffic during the switch.
- Confirm exact HTTPS production `APP_ORIGINS` and the session age; do not
  expose backend secrets through frontend variables.
- If an account password or session may have been exposed, an authorized owner
  must reset the password through a separately approved administrative
  procedure and revoke affected sessions. Existing opaque sessions do not use
  `LOGIN_RATE_LIMIT_SECRET` as a signing key; rotating that secret alone does
  not log users out. Registration remains disabled.
- Replace other exposed integration credentials in their respective providers,
  update only their intended environments, validate, and revoke old values.

## Enable Banking

- If enabled, rotate the provider RSA key through the provider's approved
  process and update the server-side private key securely. Verify the
  configured environment and callback with the provider before revoking the
  old key. No provider operation was performed by this milestone.
- The application data encryption keyring is separate from the provider RSA
  key. Introduce a new version while retaining old versions required to
  decrypt existing references and match persisted HMACs. Confirm backup and
  restore access to the keyring.
- **Do not remove an old key merely because a new version is active.** There
  is no verified migration in this milestone for all encrypted references and
  historical matching digests; raw provider identifiers are not necessarily
  retained to reconstruct those digests. Plan and test migration or an
  explicitly approved reconnect/reconciliation procedure with synthetic data,
  including deduplication and recovery, before retiring any version.

## Evidence and gate

The owner records, per environment, only the credential category, responsible
person, completion date, validation result and revocation status in a secure
location. Release remains **NOT PRODUCTION APPROVED** until rotation,
configuration, backup/restore, vulnerability review and explicit Product
Owner approval are evidenced.

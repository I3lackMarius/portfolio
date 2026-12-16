# P11B - Cross-module integration

Status: locally verified; Product Owner acceptance pending. This checkpoint
uses synthetic identities and an isolated MongoDB replica set only.

## Integrated workspace

An HTTP integration test creates one workspace with Finance, Journal,
Productivity and Health enabled, two members, and a separate Journal-only
workspace. The owner creates a EUR 1,000 account, EUR 125 expense, personal
task and Journal metric. Both members see the shared Finance balance of EUR
875; the second member does not see the owner's task, Journal entry or Health
metric. Health reads the owner's Journal water metric without exposing the
reflection. The restricted workspace rejects the three unavailable modules
and still permits Journal settings.

Finance is intentionally shared at tenant scope; Journal, Health and
Productivity personal projections are scoped by both tenant and user. This
test does not replace browser, production deployment or independent security
validation.

## Numerical and transaction regression

The existing Finance acceptance scenario verifies EUR 2,500 initial cash,
EUR 2,000 income, EUR 700 expenses and EUR 200 internal transfer: EUR 3,800
cash, EUR 700 budget use and EUR 200 remaining. A EUR 1,000 brokerage
contribution and EUR 1,100 valuation produce EUR 2,800 cash, EUR 100 investment
gain and EUR 43,900 net worth with the synthetic EUR 100,000 property and
EUR 60,000 liability. Transfers do not inflate operating income or expenses.

The selected regression also covers transfer and import rollback, concurrent
idempotency, multi-currency separation, recurring plans, savings, mortgage and
investment corrections. Journal/Health tests verify version conflicts,
explicit workout reconciliation, preservation of private reflections, and
separate Journal activity and workout totals. Analytics checks two sleep
observations of 8 and 6 hours averaging 7, workout durations of 60 and 45
minutes totaling 105, and a 150 g meal yielding 300 kcal.

## Verification

Node 26.13.1 with a clean environment, synthetic data and runtime MongoDB
downloads disabled: **68/68** selected Finance, Journal, Health, Productivity,
platform-route and Overview projection tests passed, with no failures or
skips. The newly added all-module test is included. No production service,
credential or data was accessed. No local model was delegated.

Browser-based cross-module, accessibility and release checks are separate
P11C/P11D work. External operations remain pending owner authorization.

# P09B — Projects and Goals

P09B extends private Productivity data with projects, milestones and goals.
Records and references are restricted to the authenticated user and selected
tenant, including when another user owns the same workspace. CSRF, entitlement
checks and no-store responses continue to apply.

## Behaviour and policies

- Projects and goals are archived by their explicit status; there is no hard
  delete. Historical linked tasks, milestones and projects remain readable.
  Archiving does not complete or delete linked records.
- Project progress is the number of completed, non-archived tasks divided by
  all non-archived linked tasks, including cancelled tasks. No tasks means
  unknown progress. This unweighted task count is not a measure of actual
  work completed and never changes the project status.
- Open tasks are inbox, to-do, in-progress or blocked tasks. Estimated minutes
  sum only known estimates and the response also reports the number of tasks
  without estimates. P09C adds actual time from active manual time entries;
  without entries the project reports actual time as unavailable.
- Milestone completion is explicit. Milestones can be ordered and have target
  dates; each milestone may reference one milestone-based goal. A goal can
  collect milestones from multiple projects; each linked, non-cancelled
  milestone is counted once. No linked milestone means unknown progress.
- Binary goals use an explicit achieved flag. Numeric goal progress uses
  `(current - initial) / (target - initial)`, clamped to 0–100; missing
  values remain unknown. Decreasing and zero targets are supported. When
  initial equals target, progress is 100 only if current equals target;
  otherwise direction is ambiguous and progress is unknown. A numeric goal
  stores one unit and does not perform unit conversions.
- Goal target and start dates are date-only; remaining days are calculated
  against the current UTC calendar date. Goal measurement type is fixed after
  creation, and measurement and status changes are recorded in event history.
- Task-project and task-milestone links are validated against the current
  user and tenant; a task's milestone must belong to its project. New links to
  archived projects and goals are rejected; existing historical links remain.
- Creation uses idempotency keys and writes use optimistic versions. The UI
  offers pagination for lists and additional project, milestone and goal
  choices; conflicts are presented rather than overwritten.

## API

All endpoints are relative to `/api/life/v1/productivity` and require the
selected `tenantId` query parameter. Identity is derived from the session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/projects` | Paginated list / idempotent creation |
| GET / PATCH | `/projects/:projectId` | Dashboard / versioned edit or archive |
| GET / POST | `/projects/:projectId/milestones` | Ordered list / idempotent creation |
| PATCH | `/milestones/:milestoneId` | Versioned edit, ordering and completion |
| GET / POST | `/goals` | Paginated list / idempotent creation |
| GET / PATCH | `/goals/:goalId` | Progress and history / versioned edit |
| GET | `/tasks?projectId=...&milestoneId=...` | Filter linked tasks |

Creation requires `Idempotency-Key`; edits require the current `version`.

## Validation and remaining work

The full synthetic suite passed **279/279** on Node 26.13.1 (zero failures,
cancellations or skips) using MongoDB Memory Replica Set. Targeted ESLint on
the Productivity backend, frontend and adapters passed. P09B's synthetic
integration and domain tests cover project and goal
creation, linked tasks, milestone progress, numeric edge cases, isolation,
CSRF, version conflicts and idempotent retries. A browser smoke test with the
ephemeral P09 harness created a project, milestone, milestone-based goal and
linked task, completed the milestone, observed 100% goal progress and
confirmed the task links after reload. These are not the P09D E2E or responsive
matrix. A production Vite build with an empty environment directory passed;
the existing Browserslist, `three-stdlib` eval and large-chunk warnings remain.

At this checkpoint planning, manual time entries and actual time aggregation
were P09C work; see the P09C report for their implementation. Insights and
Overview integration were P09D work; see the [P09D report](./P09D-productivity-insights.md).
No real environment, external service or production database was used.

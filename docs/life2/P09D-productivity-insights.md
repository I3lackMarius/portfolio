# P09D — Productivity insights and Overview

## Architecture and access

Productivity analytics and Overview are read-only projections of existing
tasks, occurrences, projects, milestones, goals, planning blocks, entries and
settings. They require a session, active membership and the Productivity
entitlement, and are restricted to the selected tenant and authenticated user.
Responses are `no-store`; no shared analytics cache or external AI is used.
The Overview request is cancelled and its result is guarded by workspace and
calendar date. It returns only the fields needed by its widgets.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/life/v1/productivity/analytics?tenantId=...&from=YYYY-MM-DD&to=YYYY-MM-DD&today=YYYY-MM-DD&timezone=...` | Complete aggregates for an inclusive period of at most 366 days, plus bounded lists |
| GET | `/api/life/v1/productivity/overview?tenantId=...` | Today's tasks and up to five active projects, resolved using the user's planning timezone |

Express routes and explicit Vercel adapters use the same authorization layer.
Analytics aggregates all matching records rather than treating a page as a
total. Project and goal lists and insight examples are explicitly bounded and
labelled. The project widget shows at most three milestones per project.
Independent aggregate queries are not a transactional point-in-time snapshot;
concurrent edits can briefly make related figures disagree until reloaded.

## Definitions

- Current task counts include non-archived tasks and subtasks. Open means
  Inbox, to-do, in progress or blocked; overdue means open with a due date
  strictly before today. Planned today means the task's planned date is today.
  The task completion percentage is completed divided by all non-archived
  tasks; with no tasks it is unavailable. The project uses the same formula
  on its linked tasks, including cancelled tasks. Project status remains
  explicit.
- Period completions use the latest `completedAt` of tasks still completed
  and not archived; reopening or archiving removes them from that snapshot.
  Completed recurring occurrences are counted separately from task records.
  Weekly periods are ISO weeks in the requested timezone; monthly periods
  use the same timezone. Weeks/months without completions are not displayed
  as failed days.
- Known estimates are the sum of non-null current task estimates; the number
  of tasks without an estimate is shown separately. Estimated, planned and
  actual time are distinct. Planned time sums non-cancelled blocks; actual
  time sums active entries, both attributed to their start date. Overlapping
  entries are added separately, not deduplicated.
- The estimate/actual difference is actual minus estimate for tasks that have
  both an estimate and active entries in the selected period. Estimates are
  current values, not historical snapshots. Without comparable tasks the
  difference is unavailable. Project time and completion rankings show only
  the top five, not an asserted total of projects.
- Weekly capacity is optional. Remaining capacity is
  `max(0, capacity - planned weekly minutes)`; actual time is not added.
  Missing capacity remains unavailable. Goals in progress count active goals.
- Insight rules: overdue and blocked tasks; active projects without a project
  or linked non-archived task update for 30 days; planned milestones and
  planned/active goals due today through seven days ahead; weekly planned
  time exceeding configured capacity; and a paired estimate/actual difference
  of at least 30 minutes and 25% of the estimate. Empty lists and unknown
  comparisons do not generate alerts. These rules never perform actions.

Today in Overview refers to tasks with an explicit planned date; recurring
occurrences are visible in Planning and are reported separately in analytics.
The existing Weekly TODOs and Activity/Growth widgets remain unavailable
placeholders; the new Today and active-project widgets use live data.
Changing tasks does not modify Journal, Health or Finance.

## Validation

The integrated scenario is exercised through authenticated APIs and a
synthetic MongoDB replica set: four tasks, two completed, 50% completion,
210 known estimated minutes, one missing estimate, 190 actual minutes,
minus 20 minutes for the paired comparison, 600 minutes capacity, 420
planned, 180 remaining, and a numeric goal at 25% with 30 units remaining.
The project remains active with 50% progress. A 105-task test verifies
aggregate totals beyond list pagination. Additional tests cover absent and
exceeded capacity, significant differences, empty data, invalid periods,
entitlements, workspace and user isolation, and minimal Overview fields.

The synthetic browser runner exercises login, quick capture, task edits,
subtasks, recurrence, numeric goal updates, persistence, empty Statistics and
the Overview view, workspace changes, same-workspace member privacy and
logout. It also creates synthetic project, goal, milestone, block and
time-entry data through APIs. P09A–C reports
record their separate UI smoke checks. The responsive runner measures document
and section horizontal overflow after resizing each of Today, Inbox, Tasks,
Projects, Goals, Planning and Statistics at 320×568, 390×844, 430×932,
768×1024, 820×1180, 1024×768, 1280×720, 1440×900, 1920×1080 and 2560×1440
in light and dark themes: 140 combinations. This is an automated width check,
not a claim that every possible form state was manually inspected.

The full Node 26.13.1 synthetic suite passed 288/288 with no failures or skips.
The production build uses an isolated process environment and imports the
actual `vite.config.js` with an empty environment directory. Existing
Browserslist, third-party `eval`, and large bundle warnings remain. See the
P09 report for bundle sizes and browser limitations.

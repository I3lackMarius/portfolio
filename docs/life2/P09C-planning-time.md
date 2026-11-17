# P09C — Planning and Time

P09C adds private daily and ISO-weekly planning, date-specific recurring
occurrences, time blocks, manual time entries and optional weekly capacity.
No external calendar or background timer is used.

## Semantics

- A task's planned date is independent of its due date. A recurring task
  remains a single task; its dated occurrences are generated for bounded
  periods. A block or time entry linked to a recurring task explicitly stores
  the occurrence date, which can differ from the block's scheduled date.
- Blocks have start/end local dates and times, an IANA timezone and explicit
  first/second choices for repeated DST times. Nonexistent local times are
  rejected. An ambiguous time is rejected unless the user chooses the earlier
  or later offset. Durations use elapsed real minutes, including across
  midnight and DST transitions. Overlapping blocks are allowed and flagged.
- A completed block does not complete its task or create a time entry.
  Planned, estimated and actual minutes are separate. A manual entry records a
  duration or an explicitly resolved interval. Editing records a correction;
  cancellation is a reversible status change and excluded from totals. The
  planner can explicitly show and restore cancelled records.
- Entries retain their project association at recording time. Active entries
  are aggregated per task/project/period, and project dashboards show the sum
  of active entries. No entries produce an unavailable project actual value.
- Weekly capacity is optional, per user and tenant, and may be zero. Overload
  is advisory and calculated only for an entire Monday–Sunday ISO week. The
  period summary attributes an overnight block or entry to its start date.
- Each planner collection is paginated independently using the shared page
  number; `hasMore` identifies truncated collections. Aggregate totals cover
  the full requested period, not only the current page. Planner periods are
  limited to 31 calendar days.
- Writes use optimistic versions and idempotent creation. References are
  checked against the authenticated user and selected tenant. Records can be
  cancelled without deleting their history.

## API

Paths are relative to `/api/life/v1/productivity` and require `tenantId`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/planning?from=YYYY-MM-DD&to=YYYY-MM-DD` | Paginated planner, occurrences, conflicts and totals; `includeCancelled=true` includes cancelled records |
| POST | `/planning/blocks` | Idempotent block creation |
| PATCH | `/planning/blocks/:blockId` | Versioned move, edit or cancellation |
| POST | `/time-entries` | Idempotent manual recording |
| PATCH | `/time-entries/:entryId` | Versioned correction or cancellation |
| GET | `/time-summary?from=...&to=...` | Period totals and grouped task/project minutes; optional `taskId`, `projectId` |
| GET / PUT | `/settings` | Read / versioned timezone and weekly capacity |

## Validation and pending work

The full synthetic suite passed **284/284** on Node 26.13.1 (zero failures,
cancellations or skips) with MongoDB Memory Replica Set. Targeted Productivity
ESLint passed. Synthetic domain and API tests cover DST gaps and repeated times,
midnight, overlaps, recurrence identity, time corrections, distinct planned
and actual totals, capacity, privacy, version conflicts and adapter loading.
An isolated browser smoke test scheduled a synthetic task, created a
60-minute block, recorded and corrected actual time from 25 to 35 minutes,
switched to weekly view and verified persistence after reload. The isolated
production Vite build succeeded; existing Browserslist, `three-stdlib` eval
and large-chunk warnings remain. These checks do not substitute for the P09D
end-to-end and responsive matrix.

Productivity insights, live Overview integration and final P09 QA are
documented in the [P09D report](./P09D-productivity-insights.md).

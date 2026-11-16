# P08C — Wellbeing goals and statistics

## Status

P08C is implemented on `life2/p08-journal`. Daily wellbeing values remain part
of each user's private Journal entry. Goals and aggregates are scoped to the
same tenant/user pair as entries and habits.

## Delivered

- Daily sleep, water, steps, movement minutes, energy, mood, and health notes.
- User-configurable sleep, water, steps, and movement targets. Defaults are
  8 hours, 2 liters, 8,000 steps, and 30 minutes. A blank target is stored as
  `null` and excluded from goal-progress calculations.
- Period statistics for an inclusive date range up to 366 days:
  - entry and completed-day counts;
  - per-metric averages over days with a numeric value;
  - goal days met, where the daily value is greater than or equal to target,
    divided by days with data;
  - mood frequencies;
  - per-habit done/not-done/skipped counts and completion rate.
- The habit completion rate is `done / (done + not done)`. Skipped and unset
  values are excluded from its denominator. Daily statistics return
  measurements and values, not reflection text or health notes.
- The Journal page presents period summaries, goal progress, mood counts, and
  habit completion in responsive tables/cards.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/statistics?from=YYYY-MM-DD&to=YYYY-MM-DD` | Aggregate private entries for a bounded date period |
| GET / PATCH | `/settings` | Read or update the IANA timezone and wellbeing targets |

Statistics reads do not create profiles or entries. Profile versioning covers
timezone, targets, habits, and order so concurrent profile changes cannot
silently replace each other.

## Verification

Synthetic API integration checks cover target defaults and validation,
date-range bounds, aggregate formulas, mood counts, habit completion, no
reflection text in statistics responses, and isolation between two users in
one workspace.

```powershell
node --test backend/life/journal/domain/journal.test.js backend/life/journal/journal.integration.test.js
```

P08D completes the authorized Overview projection, browser end-to-end flows,
responsive viewport/theme verification, screenshots, and acceptance
documentation in [P08D-overview-acceptance.md](./P08D-overview-acceptance.md).

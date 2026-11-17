# P10B — Fitness & Workouts

This is a local implementation checkpoint, not Product Owner acceptance.
Do not deploy or merge P10.

## Implemented so far

- A small, immutable system exercise catalogue and tenant/user-scoped
  personal exercises with versioned changes.
- Personal workout plans with ordered exercises, planned values, duplication
  and archiving. A session created from a plan stores a snapshot rather than
  depending on later edits.
- Versioned sessions with planned, in-progress, completed and cancelled
  states; actual sets and cardio data; controlled soft deletion; idempotent
  creation; and personal paginated export.
- Strength volume is `reps × weight`, converted to kg for comparisons.
  Missing values remain missing and incomplete totals are labelled. Zero
  weight remains a valid recorded bodyweight set. Cardio speed and pace
  require positive duration and distance. Calorie values must be labelled
  as declared or estimated by the user; none are invented by the app.
- Completed session analytics are recalculated from stored sessions, and a
  weekly workout goal counts only the current user's completed sessions in
  the current week, from the goal's start date.
- The Fitness interface supports exercise and plan management, session
  recording, cardio, and a basic progression view.

## Journal reconciliation

Session durations are not automatically added to a Journal value. The user
can explicitly review and replace the shared activity value with the total of
all completed workout sessions for that date. Publication requires a
confirmation, the previously observed Journal version, the expected
workout total and an idempotency key. A stale version or total is rejected.
The shared value is labelled with `workout` provenance.

Once published, subsequent workout corrections, date changes or deletions
recalculate the derived value transactionally. If any completed session has
an unknown duration, or the total is not an integer number of minutes
between 0 and 1440, the derived value becomes unrecorded rather than being
guessed. Journal or Health can explicitly replace the derived value with a
manual value; subsequent workout changes then leave that independent value
alone. No Journal habit or Productivity task is changed automatically.

Session writes and reconciliation require MongoDB transactions and therefore
a replica set or compatible managed MongoDB deployment; a standalone MongoDB
server is insufficient. The synthetic browser and integration fixtures use
isolated local replica sets. No migration or production database operation
was performed.

## Verification

Using synthetic identities and isolated MongoDB Memory Server:

- The targeted Fitness, Foundation and Journal run passed 19 tests,
  including CSRF, explicit confirmation, idempotency, privacy, two same-day
  workouts, concurrent creation, date changes, incomplete durations,
  historical corrections and manual overrides.
- The full synthetic regression passed 304/304 with
  `node --import ./backend/testEnv.js --test --test-concurrency=1`. An
  earlier parallel run had MongoDB replica-set startup failures in unrelated
  Finance fixtures while other browser/build checks were running; the serial
  rerun passed.
- Targeted ESLint reported no errors or warnings; the Vite production build
  succeeded with environment-file loading disabled. Existing Browserslist,
  third-party `eval` and bundle-size warnings remain.
- The synthetic browser flow created an exercise, plan and session, recorded
  a completed set, checked volume, verified that Journal's pre-existing
  60 minutes were not automatically doubled, explicitly shared the total,
  and verified recalculation after a correction. Four Fitness views at ten
  viewport sizes and two themes passed 80 document-overflow checks.
- The P10A browser regression also passed its 100 document-overflow checks.
  These checks are not a full accessibility, visual, security, integration
  or P10 acceptance audit.

At the P10B checkpoint, P10C Nutrition and P10D Analytics/Integration had not
yet been implemented.

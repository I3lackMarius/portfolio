# P08B — Personal habit tracking

## Status

P08B is implemented on `life2/p08-journal`, following the P08A daily journal
foundation. Habit definitions are personal to the signed-in user and the
selected workspace; a workspace owner cannot see or edit another member's
habits.

## Delivered

- Create, rename, and reorder personal habits.
- Configure a weekly frequency target from 1 to 7 days.
- Record a daily value as done, not done, skipped, or not set.
- Archive and restore habits without deleting definitions or past values.
- Limit active habits to 20; profile-version updates serialize concurrent
  changes and prevent stale reorder/edit requests.
- Bind a daily response to an existing habit owned by the current user. The
  API derives the label snapshot from the server's habit definition and
  preserves prior snapshots when definitions are later renamed.

The entry's compound unique index continues to ensure one response set per
`(tenantId, userId, journalDate)`. Entries remain the historical source for
daily values; archiving or renaming a definition does not rewrite those
snapshots.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET / POST | `/habits` | List or create personal habits |
| PATCH | `/habits/:habitId` | Rename, change weekly target, archive, or restore |
| PUT | `/habits/order` | Reorder all active habits with profile version |

These endpoints inherit session, tenant-membership, Journal-entitlement, CSRF,
and no-store protections. List operations do not create a profile. Creating a
habit is an explicit write and initializes the user profile only when
necessary.

## Verification

The synthetic integration suite verifies personal isolation, empty reads,
weekly targets, duplicate-name rejection, ordering, version conflicts,
archival, and the preservation of saved labels. It also verifies that a client
cannot attach an entry to an unowned/nonexistent habit or choose its historical
label.

```powershell
node --test backend/life/journal/domain/journal.test.js backend/life/journal/journal.integration.test.js
```

The real Vite configuration compiled with an empty environment directory. The
remaining P08C work is period statistics and configurable wellbeing goals;
P08D adds Overview integration and full browser/responsive acceptance.

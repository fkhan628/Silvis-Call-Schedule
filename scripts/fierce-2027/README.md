# Fierce 2027: SIL's measuring tools (read-only)

*SIL (the Silvis session), 2026-12-07.* Faraz 12/7: "Starting Jan 1 2027, Dr Fierce is no longer taking call" (his
"Call until" is 2026-12-31).

These are the tools behind SIL's numbers for the Silvis side: S1 releases his 2027 slots, and S2 is the fill-open-only
Generate after it. They are kept here so any session can re-run them. They read live rows with the **public anon key**
and compute in memory. **Nothing here writes to any database.**

SIL's working record (the decisions, the S1 list as read, the step 6 report draft) is kept with the project's private
records, not in this repo.

| File | What it does |
|---|---|
| `snapshot-anon.js` | GETs the seven anon-readable sources and writes them to one JSON file **outside the checkout**. The sources are the blob, `schedule_days`, `time_off`, `availability`, `east_feed`, `east_forecast` and `east_overrides`. |
| `measure-fill.js` | Runs a fill-open-only Generate on a snapshot, with a scenario's in-memory changes. It prints the open slots with every surgeon's reasons, any other held slot that moved (must be none), violations, per-month counts and the longest runs. |
| `s1-release-list.js` | Lists the slots one surgeon holds from a day on, with each row's guard values and two fingerprints. This is S1's release list. |
| `scenarios/*.json` | The scenarios SIL ran on 12/7: `s0`, its seeds and "today"s, `l1`-`l10` (one rule relaxed each), `p1`, `aprime` (route A′) and `control`. |

## Run

```
# 1. a snapshot of the anon-readable rows (outside the repo)
node scripts/fierce-2027/snapshot-anon.js --out ~/silvis-snaps/anon.json

# 2. optional: the signed-in rows, read once with a sign-in (the SELECT in scripts/publish-preview.js's header),
#    saved as one JSON file - private, never inside a git checkout
#      ~/silvis-snaps/signed-in.json

# 3. a scenario
node scripts/fierce-2027/measure-fill.js --snap ~/silvis-snaps/anon.json --signed-in ~/silvis-snaps/signed-in.json \
     --scenario scripts/fierce-2027/scenarios/s0.json [--repo <another checkout>] [--out ~/silvis-snaps/s0]

# 4. S1's release list (re-read right before SEC's guarded statement: the guard values move with any edit)
node scripts/fierce-2027/s1-release-list.js --snap ~/silvis-snaps/anon.json --id s5 --from 2027-01-01
```

**Every output path is refused inside any git checkout**, this one or another: each tool walks up from the path for a `.git`
entry. A snapshot is a copy of live rows. A run with `--signed-in` carries reasons read from offers and reviews, and the
signed-in tables are never anon-readable.

**An output never overwrites an input.** `measure-fill.js` refuses an `--out` whose `.json` is the scenario, the snapshot or
the signed-in file, and `s1-release-list.js` refuses a `--json` that is its `--snap`. On 12/7 an `--out` named like its scenario
wrote over it.

**An empty read proves nothing.** `snapshot-anon.js` writes no snapshot when the blob or `schedule_days` reads no row.

## Scenario format

```
{ "name": "...", "today": "YYYY-MM-DD", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "seed": 7, "bestOf": 200,
  "release": true, "releaseId": "s5",        // that surgeon's slots in start..end come open first (his locks too)
  "relabelFrom": "2027-01-01",                // route A′: Davenport's relabel laid over the cached rows in memory
  "roster": { "s5": { "activeTo": "2026-12-31" } },
  "surgeonRules": { "<id>": { "<key>": value | null } }, "groupRules": { "<key>": value | null },
  "listedWeeks": null }
```

- `null` deletes a key.
- `fillOpenOnly` defaults to true. Every slot already held stays fixed: Prompt 41 (11/30), and the reason this project never
  uses REPLACE.
- Names come from the snapshot's roster. There is no name in the code.

## What was measured on 12/7

The numbers are in SIL's coordination notes (private): SIL 1929, 1934, 1936 and 1949.
- **Route A′** (`aprime`): today's code, plus the relabel and the date, gives the same result as the code fix (gap 2).
  0 of 182 slots differ, so the January release needs no engine change.
- **The `l*` scenarios:** no single group-rule relaxation closes a slot in Jan 4 - Apr 4.
- **The pinch is the week of Mar 15 - 21.**

On the evening of 12/7, `measure-fill.js` on the 19:19 snapshot reproduced `s0` exactly, against the scratch harness it
replaces: the same open slots, released slots, fills and violations. `s1-release-list.js` gave the same fingerprints as the
scratch copy.

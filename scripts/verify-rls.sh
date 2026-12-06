#!/usr/bin/env bash
# Silvis Call Schedule - RLS + trigger verification (Prompt 2).
#
#   bash scripts/verify-rls.sh                 anon checks (1-2, 5c, 7a, 8, 9a-9b, 10a, 16a-16b, 18a-18d, 19a-19e, 19i, 20a-20d, 20h, 20i, 22c-22e, 25a-25e) + trigger checks (4) + trade-guard probe (5) + claim probe (7b) + offers probe (8e) + east-vacation probe (9c) + pre-launch probe (10c) + coordinator probe (11b) + followers probe (12b) + audit read-back probe (13) + call pay anon checks and probe (14) + vacation guard probe (15) + no-primary days anon RPC checks and probe (16) + APP call days anon checks and probe (18) + phone push anon checks and probe (19) + East vacations anon checks and probe (20) + trade offers probe (21) + push follow-ups anon checks and probe (22) + East reset backstop probe (23) + locked trades probe (24) + APP shifts anon checks and probe (25) via the linked Supabase CLI
#   SILVIS_JWT=<scheduler jwt> bash scripts/verify-rls.sh   also runs the authenticated write checks (3, 8c, 8d)
#   SILVIS_SURGEON_JWT=<surgeon jwt> ...                      also runs the REST trade-guard checks (6), REST claim checks (7c-7e) and the surgeon reads (9d, 18e, 19f, 20e, 25f; a SURGEON-role user's access token)
#   SILVIS_WORKDIR=<dir linked with `supabase link`>          where the CLI's linked project lives (default: $HOME/supabase-silvis)
#   SILVIS_PREFS_ROWS_BEFORE=<n>                              the notification_preferences row count read BEFORE the followers migration; set it on the run right after the apply and 12b also requires R1 person=<n> profile=0 (later runs leave it unset: R1 is then graded by its invariants)
#
# Never put a JWT or the service-role key in a file. Reads SUPABASE_URL / anon key from config.js.
# The Supabase CLI runs in agent mode (AI_AGENT=1, exported below unless already set): q() / verdict() read its JSON envelope.
# Section 5 (Prompt 12 D) runs sql/probes/trade-guards-probe.sql, which rolls itself back: it ends by
# RAISING an exception whose message carries the per-case results, and this script grades them.
# Section 7 (Prompt 13 part 2) does the same with sql/probes/claim-open-slot-probe.sql (claim_open_slot).
#
# --help / -h prints usage and exits BEFORE anything runs (the scripts/ contract, audit 9/23 + review follow-up);
# any other argument is refused the same way - every option of this script is an environment variable, never a flag.
case "${1:-}" in
  -h|--help) echo "usage: bash scripts/verify-rls.sh   (no flags; options are the env vars SILVIS_JWT / SILVIS_SURGEON_JWT / SILVIS_WORKDIR / SILVIS_PREFS_ROWS_BEFORE - see the header of this file). Runs the live RLS / trigger probes against the Silvis project: anon REST checks, then linked-CLI probes that roll themselves back."; exit 0;;
  "") ;;
  *) echo "unknown argument: $1 (this script takes no flags; see --help)" >&2; exit 2;;
esac
set -u
# Supabase CLI agent mode (the vacation guard's record step, 10/1): `supabase db query -o json` prints the
# {"warning","boundary","rows"} envelope only in agent mode, which the CLI (2.84) auto-detects from env vars such as CLAUDECODE /
# AI_AGENT. q() prints that envelope and verdict() tells a success by its "rows" key (the trigger checks, every probe setup and
# cleanup); outside an agent shell the CLI prints a bare array, so every q() success would read as an error (Faraz's first 10/1
# apply run stopped on that shape). Set it here so any shell behaves like the tested one; an AI_AGENT already set is kept.
export AI_AGENT="${AI_AGENT:-1}"
cd "$(dirname "$0")/.." || exit 1
URL=$(grep -oE 'SUPABASE_URL\s*=\s*"[^"]+"' config.js | head -1 | sed 's/.*"\(.*\)"/\1/')
ANON=$(grep -oE 'SUPABASE_ANON_KEY\s*=\s*"[^"]+"' config.js | head -1 | sed 's/.*"\(.*\)"/\1/')
[ -n "$URL" ] && [ -n "$ANON" ] || { echo "FAIL: could not read SUPABASE_URL / SUPABASE_ANON_KEY from config.js"; exit 1; }
WORKDIR="${SILVIS_WORKDIR:-$HOME/supabase-silvis}"
pass=0; fail=0
T=$(mktemp -d "${TMPDIR:-/tmp}/silvis-verify-rls.XXXXXX") || { echo "FAIL: mktemp"; exit 1; }   # every curl body lands here, never a fixed /tmp name (B10 9/23)
trap 'rm -rf "$T"' EXIT
ok()   { echo "PASS  $1"; pass=$((pass+1)); }
bad()  { echo "FAIL  $1"; fail=$((fail+1)); }
# Linked-CLI helpers (sections 4, 5, 6b). q prints the CLI's JSON (a "rows" key on success) or its
# error text; "accepted" means a real success, never merely the absence of the conflict message.
linked()  { command -v supabase >/dev/null 2>&1 && [ -f "$WORKDIR/supabase/.temp/project-ref" ]; }
q()       { supabase db query --linked --workdir "$WORKDIR" -o json "$1" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising'; }
verdict() { # $1 = output; prints conflict | accepted | error
  if echo "$1" | grep -q ON_CALL_CONFLICT; then echo conflict; elif echo "$1" | grep -q '"rows"'; then echo accepted; else echo error; fi; }

echo "== 1. anon read (schedule_days) =="
line=$(curl -s -o $T/vr1.json -w 'HTTP %{http_code}' "$URL/rest/v1/schedule_days?select=day&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
echo "   $line  body: $(head -c 120 $T/vr1.json)"
case "$line" in "HTTP 200") ok "anon read returns 200";; *) bad "anon read: $line";; esac

echo "== 2. anon write blocked (schedule_days) =="
line=$(curl -s -o $T/vr2.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/schedule_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"day":"2030-01-01"}')
echo "   $line  body: $(head -c 160 $T/vr2.json)"
case "$line" in "HTTP 401"|"HTTP 403") ok "anon write blocked ($line)";; *) bad "anon write: $line (expected 401/403)";; esac

echo "== 3. scheduler JWT write (schedule_days) =="
if [ -n "${SILVIS_JWT:-}" ]; then
  line=$(curl -s -o $T/vr3.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/schedule_days" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"day":"2030-01-01","source":"verify-rls","note":"verify-rls.sh probe"}')
  echo "   $line  body: $(head -c 160 $T/vr3.json)"
  case "$line" in "HTTP 201") ok "scheduler JWT write returns 201";; *) bad "scheduler JWT write: $line";; esac
  del=$(curl -s -o /dev/null -w 'HTTP %{http_code}' -X DELETE "$URL/rest/v1/schedule_days?day=eq.2030-01-01" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT")
  echo "   cleanup DELETE: $del"
else
  echo "   SKIP  (set SILVIS_JWT=<scheduler access token> in the environment to run this check)"
fi

echo "== 4. time_off trigger (via linked Supabase CLI: $WORKDIR) =="
if linked; then
  q "delete from public.time_off where person_id = 's9test'; delete from public.schedule_days where day between '2030-01-01' and '2030-01-10';" >/dev/null
  r=$(q "insert into public.schedule_days (day, primary_id, backup_id, source) values ('2030-01-03','s9test',null,'verify-rls'), ('2030-01-06',null,'s9test','verify-rls');")
  [ "$(verdict "$r")" = "accepted" ] || { echo "   setup insert failed: $(echo "$r" | tr -d '\n' | head -c 200)"; bad "trigger checks could not be set up"; }
  r=$(q "insert into public.time_off (person_id, start_date, end_date, note) values ('s9test','2030-01-03','2030-01-03','probe')"); v=$(verdict "$r")
  echo "   over a published day  -> $v: $(echo "$r" | tr -d '\n' | grep -oE 'ON_CALL_CONFLICT[^"]{0,90}|"rows"' | head -1)"
  [ "$v" = "conflict" ] && ok "trigger refuses a vacation over a published day" || bad "trigger did not refuse a vacation over a published day ($v)"
  r=$(q "insert into public.time_off (person_id, start_date, end_date, note) values ('s9test','2030-01-04','2030-01-04','probe')"); v=$(verdict "$r")
  echo "   day after PRIMARY day -> $v: $(echo "$r" | tr -d '\n' | grep -oE 'ON_CALL_CONFLICT[^"]{0,90}|"rows"' | head -1)"
  [ "$v" = "conflict" ] && ok "trigger refuses a vacation starting the day after a PRIMARY day (trailing edge)" || bad "trailing-edge check missing ($v)"
  r=$(q "insert into public.time_off (person_id, start_date, end_date, note) values ('s9test','2030-01-07','2030-01-07','probe')"); v=$(verdict "$r")
  echo "   day after BACKUP day  -> $v"
  [ "$v" = "accepted" ] && ok "day after a BACKUP day is accepted" || bad "day after a BACKUP day: $v"
  r=$(q "insert into public.time_off (person_id, start_date, end_date, note) values ('s9test','2030-01-09','2030-01-10','probe')"); v=$(verdict "$r")
  echo "   clean range           -> $v"
  [ "$v" = "accepted" ] && ok "clean range accepted" || bad "clean range: $v"
  q "delete from public.time_off where person_id = 's9test'; delete from public.schedule_days where day between '2030-01-01' and '2030-01-10';" >/dev/null
  echo "   cleanup done"
else
  echo "   SKIP  (supabase CLI not linked at $WORKDIR; run: supabase init --workdir $WORKDIR && supabase link --project-ref bzhsroegtagqhutbnsrp --workdir $WORKDIR)"
fi

echo "== 5. trade guards (rolled-back probe via the linked CLI; Prompt 12 D) =="
# sql/probes/trade-guards-probe.sql builds fixtures in 2030-03 + throwaway auth users, acts as a
# surgeon / a scheduler, and ends with RAISE 'PROBE_RESULTS A=..;B=..;END' so the whole batch rolls
# back. The message is cut at the ';END' sentinel: whatever the CLI appends after the raised text
# (' (SQLSTATE P0001)', a CONTEXT line, a closing JSON quote) must never leak into the last case.
# Expectations below are the AFTER-migration picture; the probe's header lists BEFORE per case.
# The rollback is then OBSERVED, not assumed: a leftover count over every fixture table must be 0.
if linked; then
  PROBE="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/trade-guards-probe.sql"   # the CLI needs an absolute path (pwd -W = Windows form under Git Bash)
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results" | tr ';' '\n' | sed 's/^/   /'
    case_val()  { echo "$results" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq() { v=$(case_val "$1"); [ "$v" = "$2" ] && ok "probe $1: $3" || bad "probe $1: $3 (got '$v', expected '$2')"; }
    expect_ineligible() { v=$(case_val "$1"); if echo "$v" | grep -q 'TRADE_INELIGIBLE' && echo "$v" | grep -q -- "$2"; then ok "probe $1: $3"; else bad "probe $1: $3 (got '$v', expected TRADE_INELIGIBLE ... $2)"; fi; }
    expect_eq         A "status=pending from=s2 decided=null"    "surgeon insert with status 'accepted' + decided_at lands as 'pending', undecided"
    expect_ineligible B "vacation"                               "apply on the receiver's vacation day is refused"
    expect_ineligible C "already holds"                          "receiver already holding the other role is refused"
    # since revision ab (sql/migrations/2026-10-25-locked-trade.sql, applied 2026-10-26 03:50:31Z): a party applies a locked slot once the
    # trade is accepted (before it: TRADE_INELIGIBLE ... is locked - the scheduler applied those)
    expect_eq         D "status=applied locked=false"             "a party applies an accepted trade on a locked slot and the lock clears (revision ab; before it a non-scheduler was refused)"
    expect_eq         E "status=applied 03-11p=s2 03-13b=s3"    "control: a clean accepted trade applies (then rolls back)"
    expect_eq         F "status=applied locked=false"            "scheduler applies a locked slot and the lock clears"
    expect_ineligible G "two different"                          "from = to is refused"
    expect_eq         H "status=pending from=s2"                 "from_surgeon_id is forced to the caller's roster id"
    # 2026-09-23 (audit RLS-6): TRADE_PAST. "today" is Central at run time, so match the token + the day, not the sentence.
    expect_past() { v=$(case_val "$1"); if echo "$v" | grep -q 'TRADE_PAST' && echo "$v" | grep -q -- "$2"; then ok "probe $1: $3"; else bad "probe $1: $3 (got '$v', expected TRADE_PAST ... $2)"; fi; }
    expect_past       I "2020-02-03"                             "surgeon applying an accepted trade on a past day is refused"
    expect_eq         J "status=applied 02-05p=s2"               "scheduler applies a past-day trade (past days are the scheduler's to change)"
    expect_past       K "2020-02-03"                             "surgeon accepting a pending trade on a past day is refused (trade_update_guard)"
    expect_eq         L "status=accepted"                        "scheduler accepts the same past-day trade"
    expect_eq         M "status=declined"                        "surgeon may still decline a past-day trade (only accept is gated)"
    # 2026-09-24 (Prompt 16 B6, sql/migrations/2026-09-24-definer-locks.sql): the time_off table lock (SHARE, seen in pg_locks after E committed) and the roster names.
    expect_eq         E2 "share_locks=1"                         "apply_trade holds SHARE on time_off (pg_locks, this backend) after E applied - a vacation inserted or edited concurrently waits (before the migration: share_locks=0)"
    expect_eq         N "from_name=Burchett to_name=Acton"       "trade_insert_guard writes the display names from the roster (the client sent Mallory / Eve; before the migration: from_name=Mallory to_name=Eve)"
    # 2026-09-24 (Prompt 16 follow-up 5b, sql/migrations/2026-09-24-trade-audit-names.sql): the audit row apply_trade writes - actor_name + detail.summary.
    # E3 = E's two-way row applied by the surgeon (roster fallback: no display_name; ';' is flattened to a space by the probe's report, hence the two spaces);
    # F2 = F's one-way row applied by the scheduler (display_name 'Probe Scheduler'). Before the migration both read actor=null summary=null.
    expect_eq         E3 "actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 11 (from Acton  Acton takes Backup Wed Mar 13 in return)" "apply_trade's audit row names the actor (roster name) and carries the two-way summary"
    expect_eq         F2 "actor=Probe Scheduler summary=Trade applied: Burchett takes Primary Fri Mar 15 (from Acton, one-way)" "apply_trade's audit row takes the caller's display_name and carries the one-way summary"
    # 2026-09-24 (Prompt 19 give a day, sql/migrations/2026-09-24-give-kind.sql): shift_trade_requests.kind 'trade' | 'give'. Before the migration
    # GIVE_SETUP and every case naming kind read 'ERR column  kind  ... does not exist', P2 / T read TRADE_NOT_FOUND, T2 actor=null summary=null
    # and S3 rows=0 status=null (the probe header lists them); U, Q and Q3 are the same before and after. Q / Q3 (a member 'trade' with no or half
    # a return leg) stayed STORED under that file: the member return-leg refusal was split out into the follow-up
    # sql/migrations/2026-09-25-member-trade-return-leg.sql (old installed builds sent unit-tail rows without a return leg). That file is applied
    # (2026-09-27 00:43:01Z, the 24-hour gate; revision p) and its record step made the refused sentence the only grading of Q / Q3.
    expect_eq         GIVE_SETUP "ok"                          "the give fixtures insert (the kind column exists)"
    expect_eq         O "status=pending from=s2 kind=give return=null" "a member gives his own day with no return leg (kind 'give')"
    expect_eq         P "status=pending from=s2 kind=give"       "a member's give naming someone else's day lands FROM HIM (from forced, never refused at insert)"
    expect_eq         P2 "ERR TRADE_STALE: 2030-03-03 primary is no longer held by s2" "apply_trade refuses a give of a day the giver does not hold"
    expect_eq         Q "ERR TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead" "a member 'trade' without a return leg is refused (the return-leg follow-up, applied 2026-09-27)"
    expect_eq         Q3 "ERR TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead" "a member 'trade' with a half leg (return day, no return role) is refused (the return-leg follow-up, applied 2026-09-27)"
    expect_eq         Q2 "ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift" "a member 'give' with a return leg is refused"
    expect_eq         Q4 "ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift" "a member 'give' carrying only a return role is refused"
    expect_eq         R "ERR TRADE_IMMUTABLE: only the scheduler may change the legs of a trade" "a member may not change kind on his own pending row"
    expect_eq         S "rows=0 kind=trade"                      "a member may not change kind on a row he is no party to (RLS filters it: 0 rows)"
    expect_eq         S2 "ERR TRADE_IMMUTABLE: only the scheduler may change the legs of a trade" "the receiver may not change kind on another person's row"
    expect_eq         S3 "rows=1 status=accepted"                "the receiver still ACCEPTS a pending give through the changed trade_update_guard"
    expect_eq         T "status=applied 03-25p=s2"               "the RECEIVER applies an accepted give (apply_trade unchanged)"
    expect_eq         T2 "actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 25 (from Acton, one-way)" "the give's audit row reads the 5b one-way form"
    expect_eq         U "status=pending from=s3 return=null"     "the scheduler may still insert a one-way 'trade' (unchanged)"
    expect_eq         U2 "ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift" "a give with a return leg is refused for the scheduler too"
    expect_eq         U3 "status=pending from=s3 kind=give"      "the scheduler may insert a give (the same one-way move, labelled)"
  fi
  # Did it roll back? Count every kind of fixture the probe creates (all anon-readable or auth rows).
  LEFTOVER_SQL="select ((select count(*) from public.schedule_days where day between '2030-03-01' and '2030-03-31' and source = 'probe') + (select count(*) from public.schedule_days where day between '2020-02-01' and '2020-02-29' and source = 'probe') + (select count(*) from public.shift_trade_requests where detail like 'probe %') + (select count(*) from public.time_off where note = 'probe') + (select count(*) from auth.users where email like 'probe-%@example.test') + (select count(*) from public.audit_log where action = 'trade.apply' and detail ->> 'trade_id' like '00000000-0000-4000-8000-0000000000%'))::int as leftover"
  r=$(q "$LEFTOVER_SQL")
  if [ "$(verdict "$r")" != "accepted" ]; then
    bad "probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then   # ::int, but tolerate a string-typed 0
    ok "probe persisted nothing (leftover count 0: schedule_days 2030-03 + 2020-02 / trades / time_off / auth.users / trade.apply audit rows)"
  else
    bad "probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.shift_trade_requests where detail like 'probe %';"
    echo "      delete from public.time_off where note = 'probe';"
    echo "      delete from public.schedule_days where day between '2030-03-01' and '2030-03-31' and source = 'probe';"
    echo "      delete from public.schedule_days where day between '2020-02-01' and '2020-02-29' and source = 'probe';"
    echo "      delete from auth.users where email like 'probe-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP  (supabase CLI not linked at $WORKDIR)"
fi

echo "== 5c. PostgREST exposes shift_trade_requests.kind (anon; Prompt 19 give a day - the gate before the client push) =="
# The trade probe (5) runs SQL directly and never goes through PostgREST's schema cache, which the migration's
# `notify pgrst, 'reload schema'` refreshes. A client that sends `kind` before PostgREST knows the column fails every
# insert, so this anon read is the before / after signal: HTTP 400 42703 "column shift_trade_requests.kind does not
# exist" before sql/migrations/2026-09-24-give-kind.sql, HTTP 200 [] after it (anon reads no trade rows - RLS; limit=0).
# SEC's proposal 5 (12/6, not applied yet): once anon holds no SELECT on the private tables the same read answers HTTP 401 with
# 42501 "permission denied for table shift_trade_requests". Postgres resolves the column before it checks the grant (a missing one
# still answers 400 42703 first), so that answer proves the column too; any other 401 / 403 is a FAIL.
line=$(curl -s -o $T/vr5c.json -w 'HTTP %{http_code}' "$URL/rest/v1/shift_trade_requests?select=kind&limit=0" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
echo "   $line  body: $(head -c 160 $T/vr5c.json)"
case "$line" in "HTTP 200") ok "PostgREST knows shift_trade_requests.kind (anon select=kind -> 200): the Prompt 19 client may send it";;
  "HTTP 401"|"HTTP 403") if grep -q '42501' $T/vr5c.json && grep -q 'permission denied for table shift_trade_requests' $T/vr5c.json; then ok "PostgREST knows shift_trade_requests.kind and anon is refused the table ($line 42501 - a missing column would answer 400 42703 first): the Prompt 19 client may send it"; else bad "anon select=kind on shift_trade_requests: $line without 42501 for the table ($(head -c 160 $T/vr5c.json))"; fi;;
  *) bad "PostgREST does not expose shift_trade_requests.kind yet: $line (expected 200, or 401 / 403 with 42501 for the table; 400 / 42703 = the give-kind migration is not applied or the schema cache is stale) - do NOT push the Prompt 19 client";; esac

echo "== 6. trade guards over REST (JWT-gated; SILVIS_SURGEON_JWT = a surgeon-role user's access token) =="
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  # 6a. insert with status 'accepted' as a surgeon -> lands as 'pending' (from_surgeon_id = the caller). It carries a return
  #     leg: once the Prompt 19 follow-up (sql/migrations/2026-09-25-member-trade-return-leg.sql) is applied, a member 'trade'
  #     without one is refused (TRADE_INELIGIBLE); with one, 6a passes before and after it.
  line=$(curl -s -o $T/vr6a.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/shift_trade_requests" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"from_surgeon_id":"s9x","to_surgeon_id":"s9test","day":"2030-03-20","role":"primary","return_day":"2030-03-22","return_role":"backup","status":"accepted","detail":"verify-rls.sh 6a probe"}')
  st=$(grep -oE '"status":"[a-z]+"' $T/vr6a.json | head -1)
  echo "   $line  $st  body: $(head -c 200 $T/vr6a.json)"
  if [ "$line" = "HTTP 201" ] && [ "$st" = '"status":"pending"' ]; then ok "surgeon POST with status 'accepted' lands as 'pending'"; else bad "surgeon POST with status 'accepted': $line $st"; fi
  tid=$(grep -oE '"id":"[0-9a-f-]{36}"' $T/vr6a.json | head -1 | cut -d'"' -f4)
  if [ -n "$tid" ]; then
    # cleanup: delete the row through the linked CLI (trade_read is `using (true)`, so a leftover row would
    # show in every user's trade list); members have no delete policy, so without the CLI the best the
    # proposer can do is cancel their own pending trade.
    if linked; then
      r=$(q "delete from public.shift_trade_requests where id = '$tid' and detail = 'verify-rls.sh 6a probe'")
      if [ "$(verdict "$r")" = "accepted" ]; then echo "   cleanup: 6a row deleted through the CLI"; else bad "6a cleanup delete failed: $(echo "$r" | tr -d '\n' | head -c 200)"; fi
    else
      curl -s -o /dev/null -w '   cleanup PATCH cancelled (no CLI; row stays as cancelled): HTTP %{http_code}\n' -X PATCH "$URL/rest/v1/shift_trade_requests?id=eq.$tid" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"status":"cancelled"}'
    fi
  fi
  # 6b. apply_trade on the receiver's vacation day -> error. Fixtures need the CLI (postgres): the caller
  #     receives 2030-03-21 primary from the throwaway 's9test' while holding a time_off row that day.
  if linked; then
    sub=$(curl -s "$URL/auth/v1/user" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" | grep -oE '"id":"[0-9a-f-]{36}"' | head -1 | cut -d'"' -f4)
    pid=$(curl -s "$URL/rest/v1/user_profiles?id=eq.$sub&select=person_id" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" | grep -oE '"person_id":"[^"]+"' | head -1 | cut -d'"' -f4)
    if [ -z "$sub" ] || [ -z "$pid" ]; then
      bad "6b: could not resolve the caller's roster id from the JWT (sub='$sub' person_id='$pid')"
    else
      TID6='00000000-0000-4000-8000-0000000000a6'
      q "delete from public.shift_trade_requests where id = '$TID6'; delete from public.time_off where person_id = '$pid' and note = 'verify-rls 6b'; delete from public.schedule_days where day = '2030-03-21';" >/dev/null
      r=$(q "insert into public.schedule_days (day, primary_id, source) values ('2030-03-21','s9test','verify-rls'); insert into public.shift_trade_requests (id, from_surgeon_id, to_surgeon_id, day, role, status, detail) values ('$TID6','s9test','$pid','2030-03-21','primary','accepted','verify-rls 6b'); insert into public.time_off (person_id, start_date, end_date, note, created_by) values ('$pid','2030-03-21','2030-03-21','verify-rls 6b','verify-rls');")
      if [ "$(verdict "$r")" != "accepted" ]; then
        bad "6b: fixture setup failed: $(echo "$r" | tr -d '\n' | head -c 200)"
      else
        line=$(curl -s -o $T/vr6b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/apply_trade" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d "{\"p_trade_id\":\"$TID6\"}")
        echo "   $line  body: $(head -c 200 $T/vr6b.json)"
        if [ "$line" != "HTTP 200" ] && grep -q 'TRADE_INELIGIBLE' $T/vr6b.json && grep -q 'vacation' $T/vr6b.json; then ok "apply_trade on the receiver's vacation day is refused ($line TRADE_INELIGIBLE)"; else bad "apply_trade on a vacation day: $line $(head -c 120 $T/vr6b.json)"; fi
      fi
      q "delete from public.shift_trade_requests where id = '$TID6'; delete from public.time_off where person_id = '$pid' and note = 'verify-rls 6b'; delete from public.schedule_days where day = '2030-03-21';" >/dev/null
      echo "   cleanup done"
    fi
  else
    echo "   SKIP 6b (needs the linked supabase CLI for fixtures)"
  fi
else
  echo "   SKIP  (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment; no such user exists until invites go out)"
fi

echo "== 7. claim_open_slot (Prompt 13 part 2: a linked surgeon takes an OPEN slot) =="
# 7a. anon may not call it at all - no JWT needed. 404 = the function is not created yet (before the
#     migration); 401/403 = execute revoked from anon (after). A 400 here would mean anon reached the
#     body (CLAIM_NOT_LINKED): the revoke is missing. Nothing is written either way.
line=$(curl -s -o $T/vr7a.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/claim_open_slot" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_day":"2030-04-07","p_role":"backup"}')
echo "   7a anon rpc: $line  body: $(head -c 160 $T/vr7a.json)"
case "$line" in "HTTP 401"|"HTTP 403"|"HTTP 404") ok "anon rpc claim_open_slot refused ($line)";; *) bad "anon rpc claim_open_slot: $line (expected 401/403/404)";; esac
# 7b. the rolled-back probe (sql/probes/claim-open-slot-probe.sql): fixtures in 2030-04 plus a 2020-01-01 lower
#     bound, throwaway auth users probe-claim-<uuid>@example.test linked to s3 (surgeon) / s1 (scheduler), and
#     the same 'PROBE_RESULTS ...;END' sentinel as section 5. Expectations are the AFTER-migration picture;
#     before it every case but L reads 'ERR 42883 function public.claim_open_slot(date, unknown) does not exist'.
#     The rollback is then OBSERVED: a leftover count over every row the probe or the function writes must be 0.
if linked; then
  CPROBE="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/claim-open-slot-probe.sql"   # absolute path for the CLI (pwd -W = Windows form under Git Bash)
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$CPROBE" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "claim probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results" | tr ';' '\n' | sed 's/^/   /'
    case_val()    { echo "$results" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq()   { v=$(case_val "$1"); [ "$v" = "$2" ] && ok "claim probe $1: $3" || bad "claim probe $1: $3 (got '$v', expected '$2')"; }
    expect_code() { v=$(case_val "$1"); case "$v" in "ERR $2 $3"*) ok "claim probe $1: $4 ($2 $3)";; *) bad "claim probe $1: $4 (got '$v', expected 'ERR $2 $3 ...')";; esac; }
    expect_code A  42501 "permission denied for function claim_open_slot" "anon (role anon, no jwt sub) cannot execute the function"
    expect_eq   B  "ok version=2 backup=s3 source=claim audit=1 notif=Acton took 4/7 backup" "linked surgeon claims an open unlocked backup: version 2, source claim, audit row, feed row titled '<Name> took 4/7 backup'"
    # 2026-09-24 (Prompt 16 B6, sql/migrations/2026-09-24-definer-locks.sql): the time_off table lock (SHARE, seen in pg_locks after B committed).
    expect_eq   B2 "share_locks=1" "claim_open_slot holds SHARE on time_off (pg_locks, this backend) after B claimed - a vacation inserted or edited concurrently waits (before the migration: share_locks=0)"
    # 2026-09-24 (Prompt 16 follow-up 5b, sql/migrations/2026-09-24-trade-audit-names.sql): the audit row B wrote carries detail.summary = the feed title (before the migration: actor=Acton summary=null).
    expect_eq   B3 "actor=Acton summary=Acton took 4/7 backup" "claim_open_slot's audit row names the actor (roster name) and carries the summary '<Name> took <M/D> <role>'"
    expect_code C  CL005 CLAIM_HELD          "held slot is refused"
    expect_code D  CL007 CLAIM_LOCKED        "locked slot is refused"
    expect_code E  CL003 CLAIM_PAST          "past day (2020-01-01, inside the range) is refused - PAST is checked before RANGE"
    expect_code F  CL006 CLAIM_EXTERNAL      "primary under external cover is refused"
    expect_code G  CL008 CLAIM_OTHER_ROLE    "caller already holding the other role that day is refused"
    expect_code H  CL009 CLAIM_VACATION      "vacation on the day is refused"
    expect_code I  CL009 CLAIM_VACATION      "PRIMARY the day before a vacation start is refused (trailing edge)"
    expect_eq   I2 "ok version=2 backup=s3" "BACKUP the day before a vacation start is allowed"
    expect_code J  CL004 CLAIM_OUTSIDE_RANGE "day after max(day) is refused"
    expect_eq   K  "ok version=2 backup=s3 source=claim" "day inside the range with NO row gets a row (source claim) and the claim succeeds"
    expect_eq   L  "ok rows=1 primary=s4" "scheduler's direct schedule_days update (day-editor path) is untouched"
  fi
  # Did it roll back? Count every kind of row the probe creates or the function writes.
  LEFTOVER7_SQL="select ((select count(*) from public.schedule_days where day between '2030-04-01' and '2030-04-30' or day = '2020-01-01') + (select count(*) from public.time_off where note = 'probe-claim') + (select count(*) from auth.users where email like 'probe-claim-%@example.test') + (select count(*) from public.audit_log where action = 'schedule.claim' and detail ->> 'day' like '2030-04-%') + (select count(*) from public.notifications where type = 'shift_claimed' and data ->> 'day' like '2030-04-%'))::int as leftover"
  r=$(q "$LEFTOVER7_SQL")
  if [ "$(verdict "$r")" != "accepted" ]; then
    bad "claim probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then   # ::int, but tolerate a string-typed 0
    ok "claim probe persisted nothing (leftover count 0: schedule_days 2030-04 + 2020-01-01 / time_off / auth.users / audit_log / notifications)"
  else
    bad "claim probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.notifications where type = 'shift_claimed' and data ->> 'day' like '2030-04-%';"
    echo "      delete from public.audit_log where action = 'schedule.claim' and detail ->> 'day' like '2030-04-%';"
    echo "      delete from public.time_off where note = 'probe-claim';"
    echo "      delete from public.schedule_days where day between '2030-04-01' and '2030-04-30' or day = '2020-01-01';"
    echo "      delete from auth.users where email like 'probe-claim-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 7b (supabase CLI not linked at $WORKDIR)"
fi
# 7c-7e. over REST as a linked SURGEON (SILVIS_SURGEON_JWT). Only refusals are exercised: a successful claim over
#        REST would be a real, persisted schedule change. 7c and 7d need no fixture and write nothing.
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr7c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/claim_open_slot" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_day":"2020-01-01","p_role":"backup"}')
  echo "   7c past day: $line  body: $(head -c 200 $T/vr7c.json)"
  if [ "$line" != "HTTP 200" ] && grep -q 'CLAIM_PAST' $T/vr7c.json; then ok "surgeon claim of a past day is refused ($line CLAIM_PAST)"; else bad "surgeon claim of a past day: $line $(head -c 120 $T/vr7c.json)"; fi
  line=$(curl -s -o $T/vr7d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/claim_open_slot" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_day":"2030-04-07","p_role":"observer"}')
  echo "   7d bad role: $line  body: $(head -c 200 $T/vr7d.json)"
  if [ "$line" != "HTTP 200" ] && grep -q 'CLAIM_BAD_ROLE' $T/vr7d.json; then ok "surgeon claim with an unknown role is refused ($line CLAIM_BAD_ROLE)"; else bad "surgeon claim with an unknown role: $line $(head -c 120 $T/vr7d.json)"; fi
  # 7e. a HELD slot (fixture through the CLI: 2030-04-20 backup held by the throwaway 's9test'); deleted afterwards
  #     BY DAY ALONE (nothing real lives on 2030-04-20): if the REST claim ever succeeded - the failure this case
  #     exists to catch - the row's source becomes 'claim' and a source-filtered delete would leave it behind.
  if linked; then
    q "delete from public.schedule_days where day = '2030-04-20';" >/dev/null
    r=$(q "insert into public.schedule_days (day, backup_id, source) values ('2030-04-20','s9test','verify-rls');")
    if [ "$(verdict "$r")" != "accepted" ]; then
      bad "7e: fixture setup failed: $(echo "$r" | tr -d '\n' | head -c 200)"
    else
      line=$(curl -s -o $T/vr7e.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/claim_open_slot" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_day":"2030-04-20","p_role":"backup"}')
      echo "   7e held slot: $line  body: $(head -c 200 $T/vr7e.json)"
      if [ "$line" != "HTTP 200" ] && grep -q 'CLAIM_HELD' $T/vr7e.json; then ok "surgeon claim of a held slot is refused ($line CLAIM_HELD)"; else bad "surgeon claim of a held slot: $line $(head -c 120 $T/vr7e.json)"; fi
    fi
    # The cleanup is verified, never assumed: a stray 2030-04-20 row widens the published range (min(day)..max(day))
    # that claim_open_slot and the Open shifts board use, and trips the claim probe's PROBE_SETUP guard.
    r=$(q "delete from public.schedule_days where day = '2030-04-20';")
    if [ "$(verdict "$r")" = "accepted" ]; then
      echo "   cleanup done"
    else
      bad "7e cleanup delete failed - a stray 2030-04-20 row widens the published range; delete it by hand: $(echo "$r" | tr -d '\n' | head -c 200)"
    fi
  else
    echo "   SKIP 7e (needs the linked supabase CLI for the fixture)"
  fi
else
  echo "   SKIP 7c-7e (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment; no such user exists until invites go out)"
fi

echo "== 8. offers + periods (Prompt 14 part 1): anon sees nothing, anon cannot insert, JWT own row, rolled-back probe =="
# call_offers / call_periods are authenticated-read only (never anon: offers carry person ids + free-text notes).
# RLS-SILENT-READ CAVEAT: an RLS-blocked anon read is NOT an error - PostgREST answers 200 + [] - so a 200 alone proves
# nothing. The assertion is the exact row count anon can see, asked for with `Prefer: count=exact` and read from the
# Content-Range header: it must be */0. A 401/403 would also mean "anon cannot read" and is accepted.
for t in call_offers call_periods; do
  hdr=$(curl -s -D - -o $T/vr8_$t.json "$URL/rest/v1/$t?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Prefer: count=exact")
  code=$(echo "$hdr" | grep -oE '^HTTP/[0-9.]+ [0-9]+' | head -1 | awk '{print $2}')
  range=$(echo "$hdr" | grep -i '^content-range:' | tr -d '\r' | awk '{print $2}')
  echo "   anon GET $t -> HTTP $code  Content-Range: ${range:-<none>}  body: $(head -c 120 $T/vr8_$t.json)"
  case "$code" in
    200) if [ "$range" = "*/0" ]; then ok "anon sees 0 rows of $t (200 + [] with count=exact -> Content-Range */0)"; else bad "anon read of $t: 200 with Content-Range '$range' (expected */0 - RLS must hide every row from anon)"; fi;;
    401|403) ok "anon read of $t refused (HTTP $code)";;
    *) bad "anon read of $t: HTTP ${code:-<none>}";;
  esac
done
line=$(curl -s -o $T/vr8b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/call_offers" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"person_id":"s9test","day":"2030-06-20","role_pref":"either","entered_by":"s9test","source":"app"}')
echo "   anon POST call_offers -> $line  body: $(head -c 160 $T/vr8b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon insert into call_offers refused ($line)";;
  *) if grep -q '42501' $T/vr8b.json; then ok "anon insert into call_offers refused (42501)"; else bad "anon insert into call_offers: $line (expected 401/403 or 42501)"; fi;;
esac
if [ -n "${SILVIS_JWT:-}" ]; then
  # 8c. own-row insert as the JWT's roster id (a scheduler passes either way), then DELETE by id and confirm it is gone.
  #     The fixture day 2030-07-21 sits OUTSIDE the probe's leftover window (8e counts call_offers 2030-05-01..2030-06-30),
  #     so a failed 8c DELETE is reported here, never misread as "the probe did not roll back".
  sub8=$(curl -s "$URL/auth/v1/user" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" | grep -oE '"id":"[0-9a-f-]{36}"' | head -1 | cut -d'"' -f4)
  pid8=$(curl -s "$URL/rest/v1/user_profiles?id=eq.$sub8&select=person_id" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" | grep -oE '"person_id":"[^"]+"' | head -1 | cut -d'"' -f4)
  if [ -z "$sub8" ] || [ -z "$pid8" ]; then
    bad "8c: could not resolve the caller's roster id from SILVIS_JWT (sub='$sub8' person_id='$pid8')"
  else
    line=$(curl -s -o $T/vr8c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/call_offers" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" -H "Content-Type: application/json" -H "Prefer: return=representation" -d "{\"person_id\":\"$pid8\",\"day\":\"2030-07-21\",\"role_pref\":\"either\",\"entered_by\":\"$pid8\",\"source\":\"app\",\"note\":\"verify-rls.sh 8c probe\"}")
    echo "   JWT POST call_offers (own row $pid8, 2030-07-21) -> $line  body: $(head -c 160 $T/vr8c.json)"
    case "$line" in "HTTP 201") ok "JWT own-row insert into call_offers returns 201";; *) bad "JWT own-row insert into call_offers: $line";; esac
    oid=$(grep -oE '"id":"[0-9a-f-]{36}"' $T/vr8c.json | head -1 | cut -d'"' -f4)
    if [ -n "$oid" ]; then
      del=$(curl -s -o /dev/null -w 'HTTP %{http_code}' -X DELETE "$URL/rest/v1/call_offers?id=eq.$oid" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT")
      left=$(curl -s "$URL/rest/v1/call_offers?id=eq.$oid&select=id" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT")
      echo "   cleanup DELETE by id: $del  still there: $left"
      [ "$left" = "[]" ] && ok "8c row deleted (read back as [])" || bad "8c row NOT deleted: $left  (delete it: delete from public.call_offers where id = '$oid')"
    else
      echo "   (no id in the response; nothing to clean up)"
    fi
    # 8d. offer_modes over REST (needs sql/migrations/2026-09-23-offer-modes.sql applied): a period with a mode map is
    #     stored and read back; a non-object is refused by the check constraint (23514); the row is deleted by id.
    line=$(curl -s -o $T/vr8d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/call_periods" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" -H "Content-Type: application/json" -H "Prefer: return=representation" -d "{\"label\":\"verify-rls 8d\",\"start_day\":\"2030-08-01\",\"end_day\":\"2030-08-31\",\"offers_close_at\":\"2030-06-20\",\"publish_by\":\"2030-07-04\",\"status\":\"upcoming\",\"created_by\":\"verify-rls\",\"offer_modes\":{\"$pid8\":\"preferred\"}}")
    echo "   JWT POST call_periods with offer_modes -> $line  body: $(head -c 200 $T/vr8d.json)"
    if [ "$line" = "HTTP 201" ] && grep -q "\"offer_modes\":{\"$pid8\":\"preferred\"}" $T/vr8d.json; then ok "offer_modes stored and read back over REST"; elif grep -q '42703' $T/vr8d.json; then bad "offer_modes column missing live: apply sql/migrations/2026-09-23-offer-modes.sql first"; else bad "offer_modes insert: $line $(head -c 120 $T/vr8d.json)"; fi
    pid8d=$(grep -oE '"id":"[0-9a-f-]{36}"' $T/vr8d.json | head -1 | cut -d'"' -f4)
    line=$(curl -s -o $T/vr8e.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/call_periods" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT" -H "Content-Type: application/json" -d '{"label":"verify-rls 8d bad","start_day":"2030-09-01","end_day":"2030-09-30","offers_close_at":"2030-07-20","publish_by":"2030-08-04","status":"upcoming","created_by":"verify-rls","offer_modes":["s1"]}')
    echo "   JWT POST call_periods with offer_modes = array -> $line  body: $(head -c 160 $T/vr8e.json)"
    if [ "$line" != "HTTP 201" ] && grep -q '23514' $T/vr8e.json; then ok "a non-object offer_modes is refused (23514 call_periods_offer_modes_object)"; else bad "non-object offer_modes: $line $(head -c 120 $T/vr8e.json)"; fi
    for lbl in "verify-rls%208d" "verify-rls%208d%20bad"; do
      del=$(curl -s -o /dev/null -w 'HTTP %{http_code}' -X DELETE "$URL/rest/v1/call_periods?label=eq.$lbl" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT")
      echo "   cleanup DELETE call_periods label=$lbl: $del"
    done
    left=$(curl -s "$URL/rest/v1/call_periods?label=like.verify-rls*&select=id" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_JWT")
    [ "$left" = "[]" ] && ok "8d periods deleted (read back as [])" || bad "8d periods NOT deleted: $left  (id from the 201: ${pid8d:-<none>})"
  fi
else
  echo "   SKIP 8c/8d (set SILVIS_JWT=<scheduler access token> in the environment to run the authenticated checks)"
fi
# 8e. sql/probes/offers-probe.sql: fixtures in 2030-05 / 2030-06 + throwaway auth users, acts as a surgeon / the
#     scheduler / anon, ends with RAISE 'PROBE_RESULTS ...;END' so the whole batch rolls back. Expectations are the
#     picture AFTER sql/migrations/2026-09-23-offer-modes.sql (the probe header lists BEFORE for the K cases).
if linked; then
  PROBE8="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/offers-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE8" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "offers probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results8=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results8" | tr ';' '\n' | sed 's/^/   /'
    case_val8()     { echo "$results8" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq8()    { v=$(case_val8 "$1"); [ "$v" = "$2" ] && ok "offers probe $1: $3" || bad "offers probe $1: $3 (got '$v', expected '$2')"; }
    expect_err8()   { v=$(case_val8 "$1"); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -q -- "$3"; then ok "offers probe $1: $4"; else bad "offers probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    # expect_ok8: the value starts with 'ok ' and carries both substrings - used where the exact text would embed jsonb
    # quotes (K-set) that a CLI might escape in its error text; a false negative there would fail a working column.
    expect_ok8()    { v=$(case_val8 "$1"); if echo "$v" | grep -q '^ok ' && echo "$v" | grep -qF -- "$2" && echo "$v" | grep -qF -- "$3"; then ok "offers probe $1: $4"; else bad "offers probe $1: $4 (got '$v', expected ok ... $2 ... $3)"; fi; }
    expect_err8  A        OF001 "OFFER_PAST: 2020-01-01 is before today"                    "a past day is refused (OF001)"
    expect_err8  B        OF002 "OFFER_ON_VACATION: 2030-06-11 is inside a vacation of s3"  "a day inside the person's vacation is refused (OF002)"
    expect_eq8   C        "ok rows=1"                                                       "a surgeon inserts their own future offer"
    expect_err8  D        42501 "row-level security"                                        "a surgeon cannot write another surgeon's offer (RLS)"
    expect_eq8   E        "ok updated=1"                                                    "a surgeon updates their own row"
    expect_err8  F        OF003 "OFFER_FROZEN: offers for probe frozen closed on 2026-09-01" "a surgeon's insert inside a frozen period is refused (OF003)"
    expect_eq8   G        "ok rows=1 status=submitted"                                      "the scheduler may enter a late offer (email-relay); offer_status reads submitted"
    expect_err8  H        OF003 "OFFER_FROZEN: offers for probe frozen closed on 2026-09-01" "a surgeon's delete inside a frozen period is refused (OF003)"
    expect_eq8   I-read   "rows=0"                                                          "anon reads 0 rows (RLS-silent, no error)"
    # revision ah (2026-12-06): anon holds no INSERT grant on public tables any more, so the refusal reads "permission denied for
    # table call_offers" (the grant, the first lock) where it read the RLS words - 42501 either way
    expect_err8  I-insert 42501 "row-level security\|permission denied for table call_offers" "anon cannot insert"
    expect_eq8   J        "s2=not_started s6=rules_only s3=submitted"                       "derived statuses not_started / rules_only / submitted"
    expect_ok8   K-set    'modes={' 's2=exhaustive s3=absent'                               "offer_modes is stored and read back (absent key = preferred, read by the client)"
    expect_err8  K-type   23514 "call_periods_offer_modes_object"                           "a non-object offer_modes is refused by the check constraint"
    expect_eq8   K-default "modes={}"                                                       "a period inserted without offer_modes reads {}"
  fi
  # Did it roll back? Count every kind of fixture the probe creates.
  LEFTOVER8_SQL="select ((select count(*) from public.call_offers where day between '2030-05-01' and '2030-06-30') + (select count(*) from public.call_periods where label in ('probe frozen', 'probe modes')) + (select count(*) from public.time_off where note = 'probe offers') + (select count(*) from auth.users where email like 'probe-offers-%@example.test'))::int as leftover"
  r=$(q "$LEFTOVER8_SQL")
  if [ "$(verdict "$r")" != "accepted" ]; then
    bad "offers probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "offers probe persisted nothing (leftover count 0: call_offers 2030-05/06 / probe periods / time_off / auth.users)"
  else
    bad "offers probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.call_offers where day between '2030-05-01' and '2030-06-30';"
    echo "      delete from public.call_periods where label in ('probe frozen', 'probe modes');"
    echo "      delete from public.time_off where note = 'probe offers';"
    echo "      delete from auth.users where email like 'probe-offers-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 8e (supabase CLI not linked at $WORKDIR)"
fi

echo "== 9. east_vacation_reviews (Prompt 15 part 2: the away/home decision per mirrored East vacation range) =="
# 9a. anon READ. The table has no anon policy, so an anon GET is a silent HTTP 200 + [] - exactly the
#     Davenport-lesson shape; the probe (9c) is what proves rows exist and stay invisible. Before the
#     migration the table is missing and PostgREST answers 404 (accepted, named). A 200 with a non-empty
#     body means anon can read decisions: FAIL. SEC's proposal 5 (12/6, not applied yet): once anon holds no SELECT on
#     the table the read answers 401 with 42501 "permission denied for table east_vacation_reviews" - a PASS; any other
#     401 / 403 is a FAIL.
line=$(curl -s -o $T/vr9a.json -w 'HTTP %{http_code}' "$URL/rest/v1/east_vacation_reviews?select=person_id,start,end,decision&limit=5" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
body9a=$(tr -d ' \n\r' < $T/vr9a.json)
echo "   9a anon GET: $line  body: $(head -c 160 $T/vr9a.json)"
case "$line" in
  "HTTP 200") if [ "$body9a" = "[]" ]; then ok "anon read of east_vacation_reviews is a silent empty list (no anon policy)"; else bad "anon read of east_vacation_reviews returned rows: $(head -c 120 $T/vr9a.json)"; fi;;
  "HTTP 401"|"HTTP 403") if grep -q '42501' $T/vr9a.json && grep -q 'permission denied for table east_vacation_reviews' $T/vr9a.json; then ok "anon read of east_vacation_reviews refused ($line 42501 - anon holds no SELECT on the table)"; else bad "anon read of east_vacation_reviews: $line without 42501 for the table ($(head -c 120 $T/vr9a.json))"; fi;;
  "HTTP 404") ok "east_vacation_reviews not created yet (404 - before the migration); apply sql/migrations/2026-09-23-east-vacation-reviews.sql";;
  *) bad "anon read of east_vacation_reviews: $line (expected 200 + [] after the migration - or 401 / 403 with 42501 once anon holds no SELECT on it - and 404 before)";;
esac
# 9b. anon WRITE (nothing can land: no anon insert policy; 404 before the migration)
line=$(curl -s -o $T/vr9b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/east_vacation_reviews" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"person_id":"s9test","start":"2030-05-01","end":"2030-05-02","decision":"home","decided_by":"verify-rls"}')
echo "   9b anon POST: $line  body: $(head -c 160 $T/vr9b.json)"
case "$line" in "HTTP 401"|"HTTP 403"|"HTTP 404") ok "anon write to east_vacation_reviews blocked ($line)";; *) bad "anon write to east_vacation_reviews: $line (expected 401/403; 404 before the migration)";; esac
# 9c. the rolled-back probe (sql/probes/east-vacation-reviews-probe.sql): fixtures in 2030-05 (decided_by
#     'probe-eastvac'), throwaway auth users probe-eastvac-<uuid>@example.test linked to s3 (surgeon) / s1
#     (scheduler), the same 'PROBE_RESULTS ...;END' sentinel as sections 5 and 7. Expectations are the
#     AFTER-migration picture; before it the setup raises PROBE_SETUP (no table) and this reports no sentinel.
#     The rollback is then OBSERVED: a leftover count over the fixture rows and the auth users must be 0.
if linked; then
  VPROBE="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/east-vacation-reviews-probe.sql"   # absolute path for the CLI (pwd -W = Windows form under Git Bash)
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$VPROBE" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "east-vacation-reviews probe reported no sentinel-terminated PROBE_RESULTS (table missing - apply the migration first - or a setup error: $(echo "$out" | head -c 400))"
  else
    results=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results" | tr ';' '\n' | sed 's/^/   /'
    case_val()    { echo "$results" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq()   { v=$(case_val "$1"); [ "$v" = "$2" ] && ok "eastvac probe $1: $3" || bad "eastvac probe $1: $3 (got '$v', expected '$2')"; }
    expect_code() { v=$(case_val "$1"); case "$v" in "ERR $2 "*) ok "eastvac probe $1: $3 ($2)";; *) bad "eastvac probe $1: $3 (got '$v', expected 'ERR $2 ...')";; esac; }
    expect_eq   A1 "rows=0"                              "anon sees none of the fixture rows (RLS: silent, not an error)"
    expect_code A2 42501                                 "anon insert is refused by RLS"
    expect_eq   B  "ok visible=3"                        "a linked surgeon inserts his own review and reads every row (authenticated read-all)"
    expect_code C  42501                                 "a surgeon cannot review someone else's range"
    expect_eq   D  "updated=0 decision=home"             "a surgeon's update of someone else's row touches nothing (USING filter, silent)"
    expect_eq   E  "deleted=0"                           "a surgeon's delete of someone else's row touches nothing"
    expect_eq   F  "updated=1 decision=home"             "a surgeon updates his own row"
    expect_eq   G  "updated=1 decision=away deleted=1"   "the scheduler updates and deletes anyone's row"
    expect_code H  23514                                 "decision outside away/home is refused by the check constraint"
    expect_code I  23505                                 "a second review of the same exact range is refused by the unique constraint"
    expect_code J  23514                                 "end before start is refused by the check constraint"
  fi
  LEFTOVER9_SQL="select ((select count(*) from public.east_vacation_reviews where decided_by = 'probe-eastvac') + (select count(*) from auth.users where email like 'probe-eastvac-%@example.test'))::int as leftover"
  r=$(q "$LEFTOVER9_SQL")
  if [ "$(verdict "$r")" != "accepted" ]; then
    bad "eastvac probe leftover count could not be read (table missing before the migration is expected): $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then   # ::int, but tolerate a string-typed 0
    ok "eastvac probe persisted nothing (leftover count 0: east_vacation_reviews probe-eastvac rows / auth.users)"
  else
    bad "eastvac probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.east_vacation_reviews where decided_by = 'probe-eastvac';"
    echo "      delete from auth.users where email like 'probe-eastvac-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 9c (supabase CLI not linked at $WORKDIR)"
fi
# 9d. authenticated READ over REST as a linked SURGEON (SILVIS_SURGEON_JWT): a 200 with an array. Read only -
#     a REST write here would be a real, persisted decision.
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr9d.json -w 'HTTP %{http_code}' "$URL/rest/v1/east_vacation_reviews?select=person_id,start,end,decision&limit=5" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT")
  echo "   9d surgeon GET: $line  body: $(head -c 160 $T/vr9d.json)"
  if [ "$line" = "HTTP 200" ] && head -c 1 $T/vr9d.json | grep -q '\['; then ok "a linked surgeon reads east_vacation_reviews ($line, array)"; else bad "surgeon read of east_vacation_reviews: $line $(head -c 120 $T/vr9d.json)"; fi
else
  echo "   SKIP 9d (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment; no such user exists until invites go out)"
fi

echo "== 10. pre-launch RLS (Prompt 16 A1): profiles / contacts / feed / audit / email pin / offer immutability / freeze by status / offer_status grant =="
# sql/migrations/2026-09-24-prelaunch-rls.sql (report-first; applied only after Faraz's go). Client reads checked for
# a) user_profiles_read and b) contacts_read - the reads the new policies must not turn into a silent 200 + [] (file:line
# as of build 2026.09.23n; test/schema.test.js pins the same gates against the source):
#   index-source.html:656   fetchProfile           user_profiles?id=eq.<own uid>                 own row - readable by everyone
#   index-source.html:1077  schedulerIdsLoud       user_profiles?...&role=in.(scheduler,admin)   those rows stay readable to every signed-in user
#   index-source.html:874   loadClientVersions     user_profiles?select=*                        called only at :904 (view settings && isScheduler)
#   index-source.html:2077  loadAllProfilesLoud    user_profiles?select=*                        called only at :2115 (view setup && isAdmin); saveUserProfile :2088 refuses a non-admin
#   index-source.html:3272  office_contacts?select=*                                             the effect returns at :3269 unless isScheduler
#   index-source.html:828   logAudit               audit_log.actor_id = userProfile.person_id     what audit_insert now requires of a non-scheduler
#   index-source.html:2786  addNotification        notifications insert                          reached only from linked-person / scheduler actions
#   scripts/verify-rls.sh:157 and :300             user_profiles?id=eq.<own uid>&select=person_id own row
#   edge-functions/*        read user_profiles / office_contacts with the service role (RLS bypassed) - unaffected
# 10a. anon may not execute offer_status(uuid, text). 401/403 = the grant is revoked (after). A 200 = anon still runs it
#      (before: it answers "not_started" - anon sees no offers). Nothing is written either way.
line=$(curl -s -o $T/vr10a.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/offer_status" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_period":"00000000-0000-0000-0000-000000000000","p_person":"s3"}')
echo "   10a anon rpc offer_status: $line  body: $(head -c 160 $T/vr10a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc offer_status refused ($line - execute revoked from anon)";;
  "HTTP 200") bad "anon can still execute offer_status ($line, body $(head -c 60 $T/vr10a.json)) - apply sql/migrations/2026-09-24-prelaunch-rls.sql";;
  *) bad "anon rpc offer_status: $line (expected 401/403)";;
esac
# 10b. the client gates for a) / b), read from the source (a regression here would make the new policies 200 + [] a live read)
n10=$(grep -n 'rest/v1/office_contacts?select=\*' index-source.html | head -1 | cut -d: -f1)
if [ -n "$n10" ] && sed -n "$((n10-4)),${n10}p" index-source.html | grep -q 'if (!loaded || !isScheduler) return;'; then ok "client: the office_contacts read (index-source.html:$n10) is behind the isScheduler gate"; else bad "client: the office_contacts read is not behind 'if (!loaded || !isScheduler) return;' (line ${n10:-?})"; fi
if grep -q 'if (view === "settings" && isScheduler) { loadAudit(); loadSnapshots(); loadClientVersions(); }' index-source.html && grep -q 'if (view === "setup" && isAdmin) loadAllProfilesLoud();' index-source.html; then ok "client: both whole-table user_profiles reads are role-gated (loadClientVersions: isScheduler; loadAllProfilesLoud: isAdmin)"; else bad "client: a whole-table user_profiles read lost its role gate"; fi
if grep -q 'user_profiles?select=person_id,role&role=in.(scheduler,admin)&person_id=not.is.null' index-source.html; then ok "client: schedulerIdsLoud reads scheduler/admin rows only (kept readable for every signed-in user)"; else bad "client: schedulerIdsLoud no longer filters to role=in.(scheduler,admin)"; fi
# 10c. sql/probes/prelaunch-rls-probe.sql: three throwaway users (stranger / surgeon s3 / admin s1), fixtures in 2030-07 keyed
#      'probe-prelaunch', acts as each of them and as anon, ends with RAISE 'PROBE_RESULTS ...;END' so everything rolls back.
#      Expectations are the AFTER-migration picture; the probe header lists the BEFORE string of every case (the holes).
#      L4 inserts the surgeon's audit row WITHOUT RETURNING, so it never asked for the read-back the client's db.insert does
#      (Prefer: return=representation) - the gap Acton's 9/24 vacations fell into; section 13 (Prompt 21 step 1) probes that shape.
if linked; then
  PROBE10="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/prelaunch-rls-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE10" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "prelaunch probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results10=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results10" | tr ';' '\n' | sed 's/^/   /'
    case_val10()   { echo "$results10" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq10()  { v=$(case_val10 "$1"); [ "$v" = "$2" ] && ok "prelaunch probe $1: $3" || bad "prelaunch probe $1: $3 (got '$v', expected '$2')"; }
    # expect_err10: the CLI escapes the quotes around identifiers in its error text ("table \"x\""), so the value is unescaped first
    expect_err10() { v=$(case_val10 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "prelaunch probe $1: $4"; else bad "prelaunch probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    expect_eq10  S1  "own=1 leak=0 sched_ok=t"                       "a stranger (unlinked viewer) reads own row + scheduler/admin rows, no other row"
    expect_eq10  S2  "contacts=0"                                     "a stranger reads no office contact"
    expect_err10 S3  42501 'row-level security policy for table "notifications"' "a stranger cannot insert into the feed"
    expect_err10 S4  42501 'row-level security policy for table "audit_log"'     "a stranger cannot insert into the audit log"
    expect_eq10  L1  "own=1 leak=0 sched_ok=t"                       "a linked surgeon reads own row + scheduler/admin rows, no other row"
    expect_eq10  L2  "contacts=0"                                     "a linked surgeon reads no office contact"
    expect_eq10  L3  "ok"                                             "a linked surgeon inserts a notification"
    expect_eq10  L4  "ok"                                             "a linked surgeon writes an audit row as himself (actor_id = his roster id)"
    expect_err10 L5  42501 'row-level security policy for table "audit_log"'     "a linked surgeon cannot write an audit row as someone else"
    expect_err10 L6  42501 'row-level security policy for table "user_profiles"' "a surgeon cannot change his own email (pinned)"
    expect_eq10  L7  "updated=1"                                      "a surgeon still changes his own display_name"
    expect_eq10  L8  "deleted=0"                                      "a surgeon's delete of a notification touches nothing (no policy: silent)"
    expect_err10 L9  OF004 "OFFER_IMMUTABLE"                          "a surgeon's UPDATE may not move an offer to another day"
    expect_err10 L10 OF004 "OFFER_IMMUTABLE"                          "a surgeon's UPDATE may not re-point an offer to another person"
    expect_eq10  L11 "updated=1"                                      "a surgeon's UPDATE of role_pref alone is fine"
    expect_err10 L12 OF003 "closed on 2030-06-20"                     "insert inside a PUBLISHED period whose close date lies ahead is refused (freeze by status)"
    expect_err10 L13 OF003 "closed on 2030-06-20"                     "delete inside a PUBLISHED period whose close date lies ahead is refused (freeze by status)"
    expect_eq10  L14 "ok rows=1"                                      "insert inside an upcoming period is fine"
    expect_err10 L15 OM005 "MODE_FROZEN"                              "set_offer_mode on a published period was already refused (control)"
    expect_eq10  A1  "own=1 sees_surgeon=1 sees_stranger=1"          "the admin reads every profile"
    expect_eq10  A2  "contacts=1"                                     "the admin reads office contacts"
    expect_eq10  A3  "ok deleted=3"                                   "the admin inserts a notification and deletes the probe's three (notif_delete_sched)"
    expect_eq10  A4  "ok"                                             "the admin writes an audit row for another actor"
    expect_eq10  A5  "updated=1"                                      "the admin corrects a surgeon's email (user_profiles_admin, unchanged)"
    expect_eq10  A6  "updated=1"                                      "the admin moves a surgeon's offer to another day"
    expect_eq10  A7  "ok rows=1"                                      "the admin enters a late offer inside the published period (email relay)"
    expect_err10 N1  42501 "permission denied for function offer_status" "anon cannot execute offer_status()"
  fi
  LEFTOVER10_SQL="select ((select count(*) from public.office_contacts where name = 'probe-prelaunch') + (select count(*) from public.notifications where title = 'probe-prelaunch') + (select count(*) from public.audit_log where action = 'probe.prelaunch') + (select count(*) from public.call_offers where note = 'probe-prelaunch') + (select count(*) from public.call_periods where label like 'probe prelaunch%') + (select count(*) from auth.users where email like 'probe-prelaunch-%@example.test'))::int as leftover"
  r=$(q "$LEFTOVER10_SQL")
  if [ "$(verdict "$r")" != "accepted" ]; then
    bad "prelaunch probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "prelaunch probe persisted nothing (leftover count 0: office_contacts / notifications / audit_log / call_offers / call_periods / auth.users)"
  else
    bad "prelaunch probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.call_offers where note = 'probe-prelaunch';"
    echo "      delete from public.call_periods where label like 'probe prelaunch%';"
    echo "      delete from public.audit_log where action = 'probe.prelaunch';"
    echo "      delete from public.notifications where title = 'probe-prelaunch';"
    echo "      delete from public.office_contacts where name = 'probe-prelaunch';"
    echo "      delete from auth.users where email like 'probe-prelaunch-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 10c (supabase CLI not linked at $WORKDIR)"
fi

echo "== 11. coordinator role (Prompt 16 A7): office users - vacations / availability / offers relay, no scheduler power =="
# sql/migrations/2026-09-24-coordinator-role.sql (report-first; applied by the orchestrator after A1). Nothing here writes
# over REST. 11a checks the client gates the new role reads on (the Activity log read for a coordinator is
# audit_read_coord: own rows in the timeoff. / offers. / availability. families - a wider read would be a silent 200 + [];
# since Prompt 21 step 1 audit_read_own also answers its own rows outside the families, and still no one else's).
# 11b runs sql/probes/coordinator-probe.sql: three throwaway users (coordinator / surgeon s3 / admin s1), fixtures in
# 2030-08 keyed 'probe-coord', acts as each of them, ends with RAISE 'PROBE_RESULTS ...;END' so everything rolls back.
# Expectations are the AFTER-migration picture; BEFORE it the fixture setup raises PROBE_SETUP (no coordinator role) and
# this section reports no sentinel - which IS the before picture. C21 grades the picture after
# sql/migrations/2026-09-25-audit-read-own.sql (Prompt 21 step 1): own_other=1 - the coordinator reads its own 'probe.coord'
# row through audit_read_own. Until that file is applied C21 reads own_other=0 and is RED here (expected; section 13 is the
# same apply's own probe). The 24-hour gate runs the 33e529d copy of this file, which still expects own_other=0.
# 11a. client gates (read from the source)
if grep -q 'const isCoordinator = userProfile?.role === "coordinator";' index-source.html && grep -q 'if (view === "settings" && isCoordinator) loadAudit();' index-source.html; then ok "client: isCoordinator is derived from user_profiles.role and the coordinator's Activity log read is its own gated effect (audit_read_coord / audit_read_own answer its own rows only)"; else bad "client: the coordinator role flag or its Activity log effect is missing from index-source.html"; fi
if grep -qE '\{!isPublicMode && isUnlinked && !isCoordinator( && !isViewer)? && \(' index-source.html; then ok "client: the unlinked-account banner is not shown to a coordinator (an office account has no roster link by design)"; else bad "client: the unlinked banner is not gated off for a coordinator"; fi
if grep -q 'created_by: userProfile?.person_id || authUser?.id || null,' index-source.html; then ok "client: time_off.created_by carries the caller's roster id or profile id (a coordinator's profile id)"; else bad "client: time_off.created_by no longer falls back to the profile id"; fi
# 11b. the rolled-back probe
if linked; then
  PROBE11="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/coordinator-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE11" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    if echo "$out" | grep -q 'PROBE_SETUP: the role check refuses coordinator'; then bad "coordinator probe: the role check still refuses 'coordinator' - sql/migrations/2026-09-24-coordinator-role.sql is not applied (the BEFORE picture)"; else bad "coordinator probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"; fi
  else
    results11=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results11" | tr ';' '\n' | sed 's/^/   /'
    case_val11()   { echo "$results11" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq11()  { v=$(case_val11 "$1"); [ "$v" = "$2" ] && ok "coordinator probe $1: $3" || bad "coordinator probe $1: $3 (got '$v', expected '$2')"; }
    # expect_err11: the CLI escapes the quotes around identifiers in its error text, so the value is unescaped first
    expect_err11() { v=$(case_val11 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "coordinator probe $1: $4"; else bad "coordinator probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    expect_eq11  C1  "ok created_by=self"                          "a coordinator adds another person's vacation; created_by = the coordinator's profile id"
    expect_eq11  C2  "updated=1"                                   "a coordinator edits that vacation"
    expect_eq11  C3  "deleted=1"                                   "a coordinator deletes that vacation"
    expect_err11 C4  P0001 "ON_CALL_CONFLICT"                      "a coordinator's vacation over a published on-call day is refused by the trigger (untouched)"
    expect_eq11  C5  "ok"                                          "a coordinator writes an availability row for another person"
    expect_eq11  C6  "ok entered_by=self source=office-relay"      "save_offers for another person: entered_by = the coordinator's id, source office-relay"
    expect_err11 C7  42501 'row-level security policy for table "call_offers"' "a direct insert into call_offers by a coordinator is refused (RLS: the relay flag exists only inside save_offers)"
    expect_eq11  C8  "ok mode=preferred"                           "set_offer_mode relay in an upcoming period"
    expect_err11 C9  OM005 "MODE_FROZEN"                           "set_offer_mode relay in a published period is refused (a coordinator is not a scheduler)"
    expect_err11 C10 OF003 "closed on 2030-07-20"                  "save_offers into a published period is refused (freeze by status, close date still ahead)"
    expect_eq11  C11 "updated=0"                                   "a coordinator's schedule_days update touches nothing (no policy: silent)"
    expect_eq11  C12 "updated=0"                                   "a coordinator's call_schedule_data update touches nothing"
    expect_err11 C13 42501 'row-level security policy for table "call_periods"' "a coordinator cannot insert a period"
    expect_err11 C14 P0001 "TRADE_FORBIDDEN"                       "a coordinator cannot propose a trade (the insert guard: no roster link)"
    expect_eq11  C15 "updated=1"                                   "a coordinator changes its own display_name"
    expect_err11 C16 42501 'row-level security policy for table "user_profiles"' "a coordinator cannot change its own role (pinned by A1's self-update policy)"
    expect_eq11  C17 "own=1 leak=0 sched_ok=t"                     "a coordinator reads own row + scheduler/admin rows, no surgeon row"
    expect_eq11  C18 "ok"                                          "a coordinator writes audit rows as itself (actor_id = its profile id)"
    expect_err11 C19 42501 'row-level security policy for table "audit_log"' "a coordinator cannot write an audit row as a surgeon"
    expect_eq11  C20 "ok"                                          "a coordinator inserts a notification (the vacation-logged feed row)"
    expect_eq11  C21 "own_family=1 others=0 own_other=1"           "a coordinator reads its own audit rows - the timeoff./offers./availability. family (audit_read_coord) and outside it (audit_read_own, Prompt 21 step 1) - and no one else's"
    expect_eq11  C22 "updated=0"                                   "a coordinator's direct UPDATE of an offer touches nothing"
    expect_eq11  C23 "deleted=0"                                   "a coordinator's direct DELETE of an offer touches nothing"
    expect_err11 C24 42501 'row-level security policy for table "call_schedule_snapshots"' "a coordinator cannot write a snapshot"
    expect_eq11  C25 "contacts=0"                                  "a coordinator reads no office contact"
    expect_err11 C26 OS004 "OFFERS_UNKNOWN_PERSON"                 "save_offers relay for an id that is not on the roster is refused (the office relays for a roster surgeon only; no FK on call_offers.person_id)"
    expect_err11 C27 OM007 "MODE_UNKNOWN_PERSON"                   "set_offer_mode relay for an id that is not on the roster is refused"
    expect_eq11  L1  "ok"                                          "a surgeon still enters his own vacation"
    expect_eq11  L2  "ok rows=1"                                   "a surgeon still inserts his own offer directly (RLS unchanged for surgeons)"
    expect_eq11  L3  "visible=0"                                   "a surgeon reads none of the probe's audit rows (he wrote none of them; audit_read_own shows him his own only)"
    expect_eq11  A1  "ok entered_by=scheduler source=email-relay"  "the scheduler's relay keeps entered_by scheduler / source email-relay"
    expect_eq11  A2  "ok"                                          "the scheduler sets a mode on a published period (never frozen)"
    expect_err11 A3  23514 "user_profiles_coordinator_unlinked"    "the admin cannot link a coordinator to a roster id (check constraint)"
  fi
  LEFTOVER11_SQL="select ((select count(*) from public.schedule_days where day between '2030-08-01' and '2030-08-31' and source = 'probe-coord') + (select count(*) from public.time_off where note = 'probe-coord') + (select count(*) from public.availability where note = 'probe-coord') + (select count(*) from public.call_offers where note = 'probe-coord') + (select count(*) from public.call_periods where label like 'probe coord%') + (select count(*) from public.audit_log where action = 'probe.coord' or detail ->> 'probe' = 'probe-coord') + (select count(*) from public.notifications where title = 'probe-coord') + (select count(*) from public.call_schedule_snapshots where reason = 'probe-coord') + (select count(*) from auth.users where email like 'probe-coord-%@example.test'))::int as leftover"
  r=$(q "$LEFTOVER11_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "coordinator probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "coordinator probe persisted nothing (leftover count 0: schedule_days 2030-08 / time_off / availability / call_offers / call_periods / audit_log / notifications / snapshots / auth.users)"
  else
    bad "coordinator probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.call_offers where note = 'probe-coord';"
    echo "      delete from public.call_periods where label like 'probe coord%';"
    echo "      delete from public.time_off where note = 'probe-coord';"
    echo "      delete from public.availability where note = 'probe-coord';"
    echo "      delete from public.schedule_days where day between '2030-08-01' and '2030-08-31' and source = 'probe-coord';"
    echo "      delete from public.audit_log where action = 'probe.coord' or detail ->> 'probe' = 'probe-coord';"
    echo "      delete from public.notifications where title = 'probe-coord';"
    echo "      delete from public.call_schedule_snapshots where reason = 'probe-coord';"
    echo "      delete from auth.users where email like 'probe-coord-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 11b (supabase CLI not linked at $WORKDIR)"
fi

echo "== 12. followers (Prompt 20 F1): user_profiles.follows (admin-set) + notification_preferences keyed by id (person_id unique, profile_id for an unlinked follower) =="
# sql/migrations/2026-09-24-followers.sql (report-first; applied by the orchestrator after Faraz's go, AFTER the client that
# names on_conflict=person_id is live). Nothing here writes over REST. 12a checks that client pin from the source (without it
# PostgREST merges the surgeons' prefs upsert on the primary key, which moves to id: 23505 / HTTP 409 - probe S2).
# 12b runs sql/probes/followers-probe.sql: four throwaway users (follower / second follower / surgeon linked to the NON-roster
# id 'probe-follow' / admin), acts as each of them, ends with RAISE 'PROBE_RESULTS ...;END' so everything rolls back.
# Expectations are the AFTER-migration picture; BEFORE it the first block raises PROBE_SETUP carrying the prefs row count
# (this section prints it - pass it back as SILVIS_PREFS_ROWS_BEFORE=<n> after the apply and R1 is compared with it).
# 12a. client pin (read from the source). Since P20 R2 the one prefs upsert is config.js notifPrefsDb.save (db.upsert with the
# request's own onConflict), the row is helpers.js notifPrefSaveRequest's (a surgeon's -> on_conflict=person_id), and Settings
# saves a surgeon through notifPrefsDb.save({ personId }. test/schema.test.js checks every string below exists in its file.
if grep -qF 'notifPrefsDb.save({ personId }' index-source.html && grep -qF 'db.upsert("notification_preferences", req.row, { onConflict: req.onConflict })' config.js && grep -qF 'on_conflict=${encodeURIComponent(opts.onConflict)}' config.js && grep -qF '? { onConflict: "person_id", row: { person_id: personId' helpers.js; then ok "client: the prefs upsert names on_conflict=person_id (valid before and after the key move)"; else bad "client: the prefs upsert does not name on_conflict=person_id - after the migration PostgREST would merge on the new id key and 409 every existing surgeon's save"; fi
# 12a'. the LIVE client (three anon GETs of the Pages build - read-only; review 9/24, helpers.js added P20 R2): the source pin
# above says nothing about what the surgeons' browsers run. The migration may be applied only once the served config.js sends
# ?on_conflict= through notifPrefsDb.save, the served helpers.js builds a surgeon's row with on_conflict=person_id and the
# served index.html saves a surgeon through notifPrefsDb.save({ personId } (babel splits that call over lines, hence tr -d)
# (the push merged, CI built, Pages redeployed). Red before the push - expected.
PAGES="https://fkhan628.github.io/Silvis-Call-Schedule"
c12a=$(curl -s -o "$T/vr12-config.js" -w '%{http_code}' "$PAGES/config.js?vr=$$")
c12b=$(curl -s -o "$T/vr12-index.html" -w '%{http_code}' "$PAGES/index.html?vr=$$")
c12c=$(curl -s -o "$T/vr12-helpers.js" -w '%{http_code}' "$PAGES/helpers.js?vr=$$")
if [ "$c12a" = "200" ] && [ "$c12b" = "200" ] && [ "$c12c" = "200" ] && grep -qF 'on_conflict=${encodeURIComponent(opts.onConflict)}' "$T/vr12-config.js" && grep -qF 'db.upsert("notification_preferences", req.row, { onConflict: req.onConflict })' "$T/vr12-config.js" && grep -qF '? { onConflict: "person_id", row: { person_id: personId' "$T/vr12-helpers.js" && tr -d ' \r\n' < "$T/vr12-index.html" | grep -qF 'notifPrefsDb.save({personId}'; then ok "live client: the served build sends the prefs upsert with on_conflict=person_id (config.js + helpers.js + index.html from $PAGES)"; else bad "live client: the served build (config.js HTTP $c12a, index.html HTTP $c12b, helpers.js HTTP $c12c) does not carry the on_conflict=person_id prefs upsert - do NOT apply sql/migrations/2026-09-24-followers.sql until Pages serves it (the CDN can lag a few minutes after the deploy)"; fi
# grade_r1_12 <R1> [<count before>]: R1 counts EVERY live prefs row, so it is graded by what stays true once followers own rows -
# ids = rows (each row its own id) and person + profile = rows (exactly one owner each). The apply-time run
# (SILVIS_PREFS_ROWS_BEFORE=<N> set) adds the strict picture: profile=0 and person=N (no follower row can exist yet; no row lost
# or added by the key move). Without the variable the strict half is skipped, so a later run on healthy data stays green.
grade_r1_12() {
  r1v="$1"; r1b="$2"
  r1f=$(echo "$r1v" | sed -n 's/^rows=\([0-9][0-9]*\) person=\([0-9][0-9]*\) profile=\([0-9][0-9]*\) ids=\([0-9][0-9]*\)$/\1 \2 \3 \4/p')
  if [ -z "$r1f" ]; then bad "followers probe R1: expected rows=N person=P profile=F ids=N (got '$r1v')"; return 0; fi
  set -- $r1f
  if [ "$4" -eq "$1" ] && [ $(($2 + $3)) -eq "$1" ]; then ok "followers probe R1: every prefs row has its own id and exactly one owner ($r1v)"; else bad "followers probe R1: ids must equal rows and person + profile must equal rows (got '$r1v')"; fi
  if [ -n "$r1b" ]; then
    if [ "$3" -eq 0 ] 2>/dev/null && [ "$2" -eq "$r1b" ] 2>/dev/null; then ok "followers probe R1 (apply-time run): no follower row yet and the $2 surgeon rows equal the count before ($r1b)"; else bad "followers probe R1 (apply-time run): expected person=$r1b profile=0, got '$r1v' - a row was lost or added by the key move (or SILVIS_PREFS_ROWS_BEFORE is stale)"; fi
  else
    echo "   (R1 graded by its lasting invariants; on the run right after the apply set SILVIS_PREFS_ROWS_BEFORE=<the count the BEFORE run printed> to also require person=N profile=0)"
  fi
}
# 12b. the rolled-back probe
if linked; then
  PROBE12="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/followers-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE12" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    if echo "$out" | grep -q 'PROBE_SETUP: user_profiles.follows'; then bad "followers probe: sql/migrations/2026-09-24-followers.sql is not applied (the BEFORE picture; $(echo "$out" | grep -oE 'notification_preferences rows=[0-9]+' | head -1) - keep that count for SILVIS_PREFS_ROWS_BEFORE)"; else bad "followers probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"; fi
  else
    results12=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results12" | tr ';' '\n' | sed 's/^/   /'
    case_val12()   { echo "$results12" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    # expect_eq12 / expect_err12: the CLI escapes the quotes inside the probe's text, so the value is unescaped first
    expect_eq12()  { v=$(case_val12 "$1" | sed 's/\\//g'); [ "$v" = "$2" ] && ok "followers probe $1: $3" || bad "followers probe $1: $3 (got '$v', expected '$2')"; }
    expect_err12() { v=$(case_val12 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "followers probe $1: $4"; else bad "followers probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    grade_r1_12 "$(case_val12 R1)" "${SILVIS_PREFS_ROWS_BEFORE:-}"
    expect_eq12  K1  "pk=id unique=person_id,profile_id"             "the key is id; person_id and profile_id are each UNIQUE (on_conflict=person_id / profile_id resolve)"
    expect_err12 F1  42501 'for table "user_profiles"'               "a follower cannot set his own follows (user_profiles_self_update pins it)"
    expect_eq12  F2  "updated=1"                                     "a follower still changes his own display_name"
    expect_eq12  P1  "ok rows=1 schedule=false"                      "a follower upserts his own prefs row by profile_id"
    expect_eq12  P2  "updated=1"                                     "a follower updates his own prefs row"
    expect_eq12  P3  "own=1 others=0"                                "a follower reads his own prefs row and no other"
    expect_eq12  P4  "updated=0"                                     "a follower's update of another person's prefs touches nothing (RLS is silent)"
    expect_eq12  P5  "deleted=0"                                     "a follower's delete of another person's prefs touches nothing"
    expect_err12 P6  42501 'for table "notification_preferences"'    "a follower cannot insert a prefs row for a roster id"
    expect_err12 P7  42501 'for table "notification_preferences"'    "a follower cannot insert a prefs row for another profile"
    expect_err12 P8  42501 'for table "notification_preferences"'    "a follower cannot re-point his row to a roster id"
    expect_err12 P9  23514 "notification_preferences_one_owner"      "a prefs row never carries both keys"
    expect_eq12  A1  "updated=1 follows=[\"s2\"]"                    "the admin sets a follower's follows (user_profiles_admin - the Setup > Users path)"
    expect_err12 A2  23514 "user_profiles_follows_shape"             "follows must be an array of strings ([1] refused)"
    expect_err12 A3  23514 "user_profiles_follows_shape"             "follows must be an array (an object refused)"
    expect_err12 A4  23514 "user_profiles_follows_shape"             "follows may not nest arrays (strict jsonpath)"
    expect_eq12  A5  "probe_rows=3"                                  "the admin reads every prefs row (surgeon's and followers')"
    expect_err12 A6  23514 "notification_preferences_one_owner"      "a prefs row never carries neither key"
    expect_eq12  F3  "follows=[\"s2\"]"                              "a follower reads whom he follows"
    expect_err12 F4  42501 'for table "user_profiles"'               "a follower cannot clear his own follows"
    expect_eq12  S1  "ok rows=1 schedule=false"                      "a surgeon's upsert on person_id still resolves on his existing row (the client's on_conflict=person_id)"
    expect_err12 S2  23505 "notification_preferences_person_id_key"  "an upsert on the primary key (no on_conflict) now hits the person_id key - why the client names on_conflict=person_id"
    expect_eq12  S3  "own=1 others=0"                                "a surgeon reads his own prefs row and no follower's"
    expect_err12 S4  42501 'for table "user_profiles"'               "a surgeon cannot set his own follows"
    expect_err12 I1  42501 'for table "user_profiles"'               "a self-insert may not choose whom it follows (user_profiles_self_insert pins follows = [])"
    expect_eq12  I2  "ok follows=[]"                                 "a self-insert still lands as a viewer following nobody"
    expect_eq12  X1  "before=1 after=0"                              "deleting a follower's account removes his prefs row (profile_id on delete cascade)"
  fi
  LEFTOVER12_SQL="select ((select count(*) from auth.users where email like 'probe-follow-%@example.test') + (select count(*) from public.user_profiles where display_name like 'probe follow%') + (select count(*) from public.notification_preferences where person_id = 'probe-follow'))::int as leftover"
  r=$(q "$LEFTOVER12_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "followers probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "followers probe persisted nothing (leftover count 0: auth.users / user_profiles / notification_preferences)"
  else
    bad "followers probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.notification_preferences where person_id = 'probe-follow';"
    echo "      delete from auth.users where email like 'probe-follow-%@example.test';   -- user_profiles rows cascade, and the followers' prefs rows with them"
    echo "      delete from public.user_profiles where display_name like 'probe follow%';"
  fi
else
  echo "   SKIP 12b (supabase CLI not linked at $WORKDIR)"
fi

echo "== 13. audit_log read-back (Prompt 21 step 1): a user reads back the audit rows he wrote (audit_read_own) =="
# sql/migrations/2026-09-25-audit-read-own.sql (report-first; applied by the orchestrator only AFTER the 24-hour gate and
# Faraz's go). The client's db.insert sends Prefer: return=representation, so logAudit runs INSERT ... RETURNING; without a
# SELECT policy that sees the new row a linked surgeon's audit insert is refused with 42501 (HTTP 403) - Acton's two vacations
# of 9/24 never reached audit_log. Section 10's L4 inserts WITHOUT RETURNING, which is why it stayed green. Nothing here writes
# over REST. sql/probes/audit-read-own-probe.sql: six throwaway users probe-auditown-<uuid>@example.test (surgeon s3, second
# surgeon s2, coordinator, second coordinator, unlinked viewer, admin s1), every audit row tagged detail.probe =
# 'probe-auditown', inserts WITH RETURNING * and in PostgREST's return=representation shape (RLS-equivalent: a column-reading
# RETURNING inside a CTE pgrst_source - not PostgREST's byte-identical statement, and no REST call), fixture rows for a CLI
# writer (actor_id null) and the daily-reminder ('cron') that no non-scheduler may read, ends with RAISE
# 'PROBE_RESULTS ...;END' so everything rolls back.
# Expectations are the AFTER-apply picture (precedent: sections 11 / 12 grade the AFTER picture and are red before their
# apply). BEFORE the apply the probe runs clean and nine cases are RED - expected: P1 (the policy list lacks audit_read_own),
# S1 and S2 (the surgeon's RETURNING insert: ERR 42501), S5 (own=0), T1 (own=0 s3=0), C2 and C4 (the coordinator's prefs.save
# RETURNING insert: ERR 42501), C5 (own_other=0), D1 (own_other=0). Every other case reads the same before and after.
if linked; then
  PROBE13="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/audit-read-own-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE13" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "audit read-back probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results13=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results13" | tr ';' '\n' | sed 's/^/   /'
    case_val13()   { echo "$results13" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    # expect_eq13 / expect_err13: the CLI escapes the quotes inside the probe's text, so the value is unescaped first
    expect_eq13()  { v=$(case_val13 "$1" | sed 's/\\//g'); [ "$v" = "$2" ] && ok "audit read-back probe $1: $3" || bad "audit read-back probe $1: $3 (got '$v', expected '$2')"; }
    expect_err13() { v=$(case_val13 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "audit read-back probe $1: $4"; else bad "audit read-back probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    if ! case_val13 P1 | grep -q 'audit_read_own'; then echo "   (the BEFORE picture: audit_read_own is not live - sql/migrations/2026-09-25-audit-read-own.sql is not applied; P1 S1 S2 S5 T1 C2 C4 C5 D1 below are red until it is)"; fi
    expect_eq13  P1  "policies=audit_insert,audit_read,audit_read_coord,audit_read_own" "audit_log carries the three policies it had plus audit_read_own, nothing else"
    expect_eq13  S1  "ok"                                            "a linked surgeon's own audit row inserts WITH RETURNING * (what the client's db.insert asks for)"
    expect_eq13  S2  "ok rows=1"                                     "the same insert in PostgREST's return=representation shape (CTE pgrst_source ... returning public.audit_log.*) returns its row"
    expect_eq13  S3  "ok"                                            "RETURNING 1 (reads no column) was never refused (control)"
    expect_eq13  S4  "ok"                                            "a plain insert (section 10's L4) was never refused (control)"
    expect_eq13  S5  "own=5"                                         "the surgeon reads back every probe row he wrote (the fixture, S1-S4)"
    expect_eq13  S6  "s2=0 s1=0 coord=0 cli=0 cron=0"                "the surgeon reads no row another author wrote (s2, s1, the coordinators, a CLI row - actor_id null - and a daily-reminder 'cron' row)"
    expect_err13 S7  42501 'row-level security policy for table "audit_log"' "a surgeon still cannot write an audit row as another surgeon (audit_insert unchanged)"
    expect_eq13  T1  "own=1 s3=0"                                    "a second surgeon reads his own row and none of s3's"
    expect_eq13  C1  "ok"                                            "a coordinator's timeoff.add row with RETURNING * (audit_read_coord already covered the family)"
    expect_eq13  C2  "ok"                                            "a coordinator's prefs.save row with RETURNING * (outside the three families: audit_read_own)"
    expect_eq13  C3  "ok"                                            "a coordinator's prefs.save row without RETURNING (control)"
    expect_eq13  C4  "ok rows=1"                                     "a coordinator's prefs.save in PostgREST's return=representation shape returns its row"
    expect_eq13  C5  "own_family=1 own_other=4"                      "a coordinator reads back its own rows in and outside the three families"
    expect_eq13  C6  "coord2=0 surgeons=0 cli=0 cron=0"              "a coordinator reads no other coordinator's row, no surgeon's, no CLI row and no 'cron' row"
    expect_err13 C7  42501 'row-level security policy for table "audit_log"' "a coordinator still cannot write an audit row as a surgeon (audit_insert unchanged)"
    expect_eq13  D1  "own_family=1 own_other=1 coord=0"              "a second coordinator reads its own rows and none of the first coordinator's"
    expect_err13 V1  42501 'row-level security policy for table "audit_log"' "an unlinked viewer (a follower) writes no audit row (audit_insert unchanged; decision 1c)"
    expect_err13 V2  42501 'row-level security policy for table "audit_log"' "an unlinked viewer's RETURNING insert is refused by the same WITH CHECK"
    expect_eq13  V3  "visible=0"                                     "an unlinked viewer reads no audit row"
    expect_eq13  A1  "ok"                                            "the admin's audit row with RETURNING * (control: audit_read)"
    expect_eq13  A2  "sees_all=t"                                    "the admin reads every probe row (audit_read unchanged)"
  fi
  LEFTOVER13_SQL="select ((select count(*) from public.audit_log where detail ->> 'probe' = 'probe-auditown') + (select count(*) from auth.users where email like 'probe-auditown-%@example.test'))::int as leftover"
  r=$(q "$LEFTOVER13_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "audit read-back probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "audit read-back probe persisted nothing (leftover count 0: audit_log detail.probe = probe-auditown / auth.users)"
  else
    bad "audit read-back probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.audit_log where detail ->> 'probe' = 'probe-auditown';"
    echo "      delete from auth.users where email like 'probe-auditown-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 13 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 14. call pay (2026-09-27): anon sees neither table, anon cannot write, rolled-back probe =="
# sql/migrations/2026-09-27-call-pay.sql (report-first; applied 2026-09-28 01:15:26Z, revision r): call_pay_settings (the rates +
# flags + the per-surgeon stipend switch; scheduler / office coordinator (read-only) / switched-on linked-surgeon read) and
# call_pay_logs (the primary's call-ins; own rows while switched on / scheduler; the coordinator reads every row). Neither table is
# anon-readable and anon's table privileges are revoked, so an anon request is refused (401 / 403 / 42501); an anon 200 is a FAIL
# even with Content-Range */0 - it would mean the revoke did not take. Nothing here writes over REST except the anon POST that must
# be refused, and nothing reads or prints a rate. The tables exist since the apply, so a 404 (PGRST205 / 42P01) or the probe's
# PROBE_SETUP is a FAIL (strict since the record step, which dropped SILVIS_CALL_PAY_APPLIED; before it they passed as not applied).
for t in call_pay_settings call_pay_logs; do
  hdr=$(curl -s -D - -o $T/vr14_$t.json "$URL/rest/v1/$t?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Prefer: count=exact")
  code=$(echo "$hdr" | grep -oE '^HTTP/[0-9.]+ [0-9]+' | head -1 | awk '{print $2}')
  range=$(echo "$hdr" | grep -i '^content-range:' | tr -d '\r' | awk '{print $2}')
  echo "   anon GET $t -> HTTP $code  Content-Range: ${range:-<none>}  body: $(head -c 120 $T/vr14_$t.json)"
  case "$code" in
    200) bad "anon read of $t: HTTP 200 (Content-Range '${range:-<none>}') - anon's privileges are revoked, so a refusal (401 / 403) is expected, not an answer (pay data must never reach anon)";;
    401|403) ok "anon read of $t refused (HTTP $code)";;
    404) bad "anon read of $t: HTTP 404 (the table exists since the 2026-09-28 apply)";;
    *) bad "anon read of $t: HTTP ${code:-<none>}";;
  esac
done
line=$(curl -s -o $T/vr14b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/call_pay_logs" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"person_id":"s9test","day":"2020-03-02","hours":1,"note":"verify-rls anon"}')
echo "   anon POST call_pay_logs -> $line  body: $(head -c 160 $T/vr14b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon insert into call_pay_logs refused ($line)";;
  "HTTP 404") bad "anon POST call_pay_logs: HTTP 404 (the table exists since the 2026-09-28 apply)";;
  *) if grep -q '42501' $T/vr14b.json; then ok "anon insert into call_pay_logs refused (42501)"; else bad "anon insert into call_pay_logs: $line (expected 401/403 or 42501)"; fi;;
esac
# 14c. As a surgeon (read-only): every call_pay_logs row he can read is his own
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr14c.json -w 'HTTP %{http_code}' "$URL/rest/v1/call_pay_logs?select=person_id" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT")
  echo "   surgeon GET call_pay_logs -> $line  distinct person_id: $(grep -oE '"person_id":"[^"]*"' $T/vr14c.json | sort -u | tr '\n' ' ')"
  n14c=$(grep -oE '"person_id":"[^"]*"' $T/vr14c.json | sort -u | wc -l | tr -d ' ')
  case "$line" in
    "HTTP 200") if [ "$n14c" -le 1 ]; then ok "a surgeon reads only his own call-in rows ($n14c distinct person_id)"; else bad "a surgeon reads call-in rows of $n14c people (expected his own only)"; fi;;
    "HTTP 404") bad "surgeon GET call_pay_logs: HTTP 404 (the table exists since the 2026-09-28 apply)";;
    *) bad "surgeon GET call_pay_logs: $line";;
  esac
else
  echo "   SKIP 14c (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment)"
fi
# 14d. sql/probes/call-pay-probe.sql through the linked CLI (rolls itself back; never reads a rate). Expectations are the
# AFTER-apply picture; the probe's header lists every case. The probe flips the stipend switches of s2 / s3 inside its own
# transaction; the switch list (roster ids, never a rate) is read before and after and must be unchanged. Only the "off_ids"
# value is compared: the CLI's JSON carries a random "boundary" per call (CLI 2.84+), so two whole outputs never match
# (the 9/28 apply run's false FAIL, stipend_off_ids [] both times).
if linked; then
  PROBE14="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/call-pay-probe.sql"
  OFF14_SQL="select coalesce((select stipend_off_ids::text from public.call_pay_settings where id = 'main'), 'none') as off_ids"
  off14_val() { q "$OFF14_SQL" | tr -d ' \n' | grep -oE '"off_ids":"([^"\\]|[\\].)*"' | head -1; }   # [\\]. = one backslash then any char (an escaped quote inside the value)
  off14_before=$(off14_val)
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE14" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  applied14=1
  if echo "$out" | grep -q 'PROBE_SETUP: call_pay_logs is absent'; then
    applied14=0
    bad "call pay probe: PROBE_SETUP - call_pay_logs is absent (the tables exist since the 2026-09-28 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "call pay probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results14=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results14" | tr ';' '\n' | sed 's/^/   /'
    case_val14()   { echo "$results14" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq14()  { v=$(case_val14 "$1" | sed 's/\\//g'); [ "$v" = "$2" ] && ok "call pay probe $1: $3" || bad "call pay probe $1: $3 (got '$v', expected '$2')"; }
    expect_err14() { v=$(case_val14 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "call pay probe $1: $4"; else bad "call pay probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    expect_eq14  P1  "policies=call_pay_logs_delete,call_pay_logs_insert,call_pay_logs_read,call_pay_logs_update,call_pay_settings_read,call_pay_settings_write" "the two tables carry exactly the six call pay policies"
    expect_eq14  P2  "anon_logs=f anon_settings=f auth_truncate=f"   "anon holds no privilege on either table; authenticated no TRUNCATE / REFERENCES / TRIGGER (revoked)"
    expect_eq14  P3  "rows=1"                                        "the settings table holds the one 'main' row"
    expect_eq14  P4  "anon_exec=f auth_exec=t definer=t"             "silvis_pay_enabled is security definer, executable by authenticated, not by anon"
    expect_err14 N1  42501 "permission denied for table call_pay_logs"      "anon cannot read the call-ins"
    expect_err14 N2  42501 "permission denied for table call_pay_settings"  "anon cannot read the rates"
    expect_err14 N3  42501 "permission denied for table call_pay_logs"      "anon cannot log a call-in"
    expect_eq14  S1  "ok created_by=s3 hours=1.50"                   "a surgeon logs a call-in on his primary day and reads it back (RETURNING)"
    expect_err14 S2  PY002 "PAY_NOT_PRIMARY"                          "a surgeon cannot log his backup day (backup is never paid)"
    expect_err14 S3  42501 'row-level security policy for table "call_pay_logs"' "a surgeon cannot log a call-in for another surgeon"
    expect_err14 S4  PY001 "PAY_FUTURE"                               "a call-in is not logged ahead of the day"
    expect_err14 S5  23514 "call_pay_logs_hours_check"                "hours are quarter hours"
    expect_eq14  S6  "ok"                                            "23 h on one call day is accepted"
    expect_err14 S7  PY003 "PAY_HOURS_OVER"                           "a call day holds at most 24 h across its rows"
    expect_err14 S8  23514 "call_pay_logs_note_check"                 "a note carries no contact data ('@')"
    expect_err14 S9  PY003 "PAY_HOURS_OVER"                           "24.25 h in one row is refused"
    expect_eq14  S10 "own=2 others=0"                                "a surgeon reads his own call-ins and nobody else's"
    expect_eq14  S11 "updated=1 hours=2.25 created_by=s3"            "a surgeon edits his own call-in"
    expect_eq14  S12 "updated=0"                                     "a surgeon cannot edit another surgeon's call-in"
    expect_eq14  S13 "deleted=0"                                     "a surgeon cannot delete another surgeon's call-in"
    expect_eq14  S14 "rows=1"                                        "a linked surgeon reads the settings row (the rates his pay is computed with)"
    expect_eq14  S15 "updated=0"                                     "a surgeon cannot change the settings"
    expect_err14 S16 42501 'row-level security policy for table "call_pay_settings"' "a surgeon cannot insert a settings row"
    expect_eq14  S17 "updated=1 created_by=s3"                       "created_by is pinned on update"
    expect_err14 X1  PY002 "PAY_NOT_PRIMARY"                          "a row on a day the surgeon no longer holds cannot be edited"
    expect_eq14  X2  "deleted=1"                                     "but its owner can delete it"
    expect_eq14  T1  "own=1 s3=0"                                    "a second surgeon reads his own call-in and none of s3's"
    expect_eq14  C1  "sees_all=t"                                    "the office coordinator reads every call-in (read-only, for preparing the stipends)"
    expect_eq14  C2  "rows=1"                                        "the office coordinator reads the settings row"
    expect_err14 C3  PY004 "PAY_READ_ONLY"                            "the office coordinator cannot log a call-in (the guard refuses it before RLS)"
    expect_eq14  C4  "updated=0"                                     "the office coordinator cannot edit a call-in"
    expect_eq14  C5  "deleted=0"                                     "the office coordinator cannot delete a call-in"
    expect_eq14  C6  "updated=0"                                     "the office coordinator cannot change the rates or the stipend switches"
    expect_err14 C7  42501 'row-level security policy for table "call_pay_settings"' "the office coordinator cannot insert a settings row"
    expect_eq14  V1  "visible=0"                                     "a viewer (a follower) reads no call-in"
    expect_eq14  V2  "rows=0"                                        "a viewer reads no rate"
    expect_eq14  A1  "sees_all=t"                                    "the admin reads every call-in"
    expect_eq14  A2  "updated=1 updated_by=s1"                       "the admin writes the settings row (updated_by stamped)"
    expect_eq14  A3  "ok created_by=s1"                              "the admin logs a call-in for a surgeon on his primary day"
    expect_err14 A4  PY002 "PAY_NOT_PRIMARY"                          "the primary-only guard applies to the admin too"
    expect_eq14  O1  "rows=0"                                        "a surgeon switched off the stipend reads no rate (RLS)"
    expect_eq14  O2  "own=0"                                         "a switched-off surgeon reads none of his call-ins (RLS)"
    expect_err14 O3  PY005 "PAY_STIPEND_OFF"                          "a switched-off surgeon cannot log a call-in"
    expect_eq14  O4  "updated=0"                                     "a switched-off surgeon cannot edit his call-ins"
    expect_eq14  O5  "deleted=0"                                     "a switched-off surgeon cannot delete his call-ins"
    expect_eq14  O6  "settings=1 own=1"                              "a switched-on surgeon is unchanged (the rates and his own row)"
    expect_eq14  O7  "sees_s3=t"                                     "the admin still reads a switched-off surgeon's call-ins"
    expect_err14 O8  PY005 "PAY_STIPEND_OFF"                          "nobody, the admin included, logs a call-in for a switched-off surgeon"
    expect_err14 O9  PY005 "PAY_STIPEND_OFF"                          "nobody, the admin included, edits a switched-off surgeon's call-in"
    expect_eq14  O10 "sees_s3=t"                                     "the office coordinator still reads a switched-off surgeon's call-ins"
    expect_eq14  O11 "viewer=t colleague=t"                          "silvis_pay_enabled over RPC tells a viewer / follower or a colleague nothing (true for a switched-off id)"
    expect_eq14  O12 "admin=f coord=f self=f nojwt=f"                "silvis_pay_enabled gives the real answer to the admin, the coordinator, the person himself and a no-user session"
  fi
  if [ "$applied14" = "1" ]; then
    LEFTOVER14_SQL="select ((select count(*) from auth.users where email like 'probe-pay-%@example.test') + (select count(*) from public.schedule_days where source = 'probe-pay') + (select count(*) from public.call_pay_logs where note like 'probe-pay%'))::int as leftover"
  else
    LEFTOVER14_SQL="select ((select count(*) from auth.users where email like 'probe-pay-%@example.test') + (select count(*) from public.schedule_days where source = 'probe-pay'))::int as leftover"
  fi
  r=$(q "$LEFTOVER14_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "call pay probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "call pay probe persisted nothing (leftover count 0: auth.users probe-pay-* / schedule_days source probe-pay / call_pay_logs probe-pay notes)"
  else
    bad "call pay probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.call_pay_logs where note like 'probe-pay%';"
    echo "      delete from public.schedule_days where source = 'probe-pay';"
    echo "      delete from auth.users where email like 'probe-pay-%@example.test';   -- user_profiles rows cascade"
  fi
  if [ "$applied14" = "1" ]; then
    off14_after=$(off14_val)
    if [ -z "$off14_before" ]; then
      bad "call pay probe: the stipend switch list could not be read before the probe (no \"off_ids\" in the CLI output)"
    elif [ -z "$off14_after" ]; then
      bad "call pay probe: the stipend switch list could not be read after the probe (no \"off_ids\" in the CLI output)"
    elif [ "$off14_before" = "$off14_after" ]; then
      ok "call pay probe left the stipend switches as they were (stipend_off_ids read before and after: unchanged, $off14_after)"
    else
      bad "call pay probe CHANGED the stipend switches (before $off14_before, after $off14_after): the batch did not run as one transaction - Faraz resets them in Setup > Pay rates"
    fi
  fi
else
  echo "   SKIP 14d (supabase CLI not linked at $WORKDIR)"
fi

echo "== 15. vacation guard (2026-09-30, Prompt 27): at least minSurgeonsAround surgeons around - the time_off trigger, rolled-back probe =="
# sql/migrations/2026-09-30-vacation-guard.sql (report-first; applied 2026-10-01 16:53:33Z, revision s): time_off_vacation_guard, a
# BEFORE INSERT OR UPDATE trigger on time_off that fires after the on-call trigger - VG001 VACATION_TOO_FEW_AROUND when, on a day the
# row takes the person off, fewer than groupRules.vacations.minSurgeonsAround (default 2) active roster surgeons would stay around
# (off = a time_off row or an East vacation not reviewed 'home'); the scheduler and a session with no signed-in user pass, the office
# coordinator is refused like a surgeon. Nothing here goes over REST: sql/probes/vacation-guard-probe.sql exercises the trigger
# through the linked CLI and rolls itself back. Its expected strings rest on the live picture P1 'active=6 min=2' / P2 'east=yes'
# (graded first, by name). The trigger exists since the apply, so the probe's PROBE_SETUP (time_off_vacation_guard is absent) is a
# FAIL - strict since the record step, which dropped the flag for the run right after the apply (before the apply PROBE_SETUP
# passed as the not-applied picture). The leftover count runs either way.
if linked; then
  PROBE15="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/vacation-guard-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE15" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if echo "$out" | grep -q 'PROBE_SETUP: time_off_vacation_guard is absent'; then
    bad "vacation guard probe: PROBE_SETUP - time_off_vacation_guard is absent (the trigger exists since the 2026-10-01 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "vacation guard probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results15=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results15" | tr ';' '\n' | sed 's/^/   /'
    case_val15()   { echo "$results15" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq15()  { v=$(case_val15 "$1" | sed 's/\\//g'); [ "$v" = "$2" ] && ok "vacation guard probe $1: $3" || bad "vacation guard probe $1: $3 (got '$v', expected '$2')"; }
    expect_err15() { v=$(case_val15 "$1" | sed 's/\\//g'); if echo "$v" | grep -q "^ERR $2 " && echo "$v" | grep -qF -- "$3"; then ok "vacation guard probe $1: $4"; else bad "vacation guard probe $1: $4 (got '$v', expected ERR $2 ... $3)"; fi; }
    vg15()         { echo "ERR VG001 VACATION_TOO_FEW_AROUND: on $1 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler"; }
    expect_eq15  P1 "active=6 min=2"                    "the live roster has six active surgeons and the default minimum 2 (the expected strings below rest on it)"
    expect_eq15  P2 "east=yes"                          "the live roster has an East person (the E cases exercise his East vacations)"
    expect_eq15  P3 "triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t" "time_off carries the on-call trigger then the vacation guard (name order = firing order); the guard is security definer"
    p4_15=$(case_val15 P4)
    case "$p4_15" in
      "inactive=roster"|"inactive=non-roster") ok "vacation guard probe P4: the I case uses a $(echo "$p4_15" | sed 's/^inactive=//') id that is not an active surgeon";;
      *) bad "vacation guard probe P4: expected inactive=roster or inactive=non-roster (got '$p4_15')";;
    esac
    expect_eq15  S1 "ok"                                "a surgeon may be the 4th off (2 of 6 stay around)"
    expect_eq15  S2 "$(vg15 '10/16, 10/17')"            "the 5th off is refused, naming only the days over the limit (10/18 is only the 4th) with the count"
    expect_eq15  S3 "$(vg15 '10/19')"                   "an update that widens into an over-limit day is refused (only its new days are checked)"
    expect_eq15  S4 "updated=1"                         "an update that narrows a vacation is never checked"
    expect_eq15  E1 "$(vg15 '10/1')"                    "an East vacation reviewed away counts as off"
    expect_eq15  E2 "ok"                                "an East vacation reviewed home does not count"
    expect_eq15  E3 "$(vg15 '10/7')"                    "an unreviewed East vacation counts as off (like away - the app's rule)"
    expect_eq15  I1 "ok"                                "a vacation row of an inactive / outside / unknown id is not counted"
    expect_err15 K1 P0001 "ON_CALL_CONFLICT"            "a range over the surgeon's own call day is refused by the on-call trigger FIRST (it would also be the 5th off)"
    expect_err15 K2 P0001 "ON_CALL_CONFLICT"            "the on-call rule still fires on its own (an uncrowded range over a backup day)"
    expect_eq15  C1 "$(vg15 '10/9, 10/10')"             "the office coordinator entering for a surgeon is refused the same way"
    expect_eq15  M1 "$(vg15 '10/25')"                   "a multi-row insert (the painter's bulk shape) counts its earlier rows: the second row is the 5th"
    expect_eq15  A1 "ok"                                "the scheduler may enter the 5th (the client asks him first)"
    expect_eq15  N1 "ok"                                "a session with no signed-in user (SQL editor / linked CLI / service_role) passes"
    expect_eq15  D1 "ok"                                "a surgeon already off that day (his other row) may enter another row over it - not refused even at the limit (Decision 4)"
    expect_eq15  U1 "$(vg15 '10/10')"                   "the coordinator moving a row to another surgeon onto a day at the limit is refused (a person change checks every day of the row)"
  fi
  LEFTOVER15_SQL="select ((select count(*) from auth.users where email like 'probe-vacguard-%@example.test') + (select count(*) from public.time_off where note like 'probe-vacguard%') + (select count(*) from public.schedule_days where source = 'probe-vacguard') + (select count(*) from public.east_feed where data->>'probe' = 'vacguard') + (select count(*) from public.east_vacation_reviews where decided_by = 'probe-vacguard'))::int as leftover"
  r=$(q "$LEFTOVER15_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "vacation guard probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "vacation guard probe persisted nothing (leftover count 0: auth.users probe-vacguard-* / time_off probe-vacguard notes / schedule_days source probe-vacguard / east_feed data.probe vacguard / east_vacation_reviews decided_by probe-vacguard)"
  else
    bad "vacation guard probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.time_off where note like 'probe-vacguard%';"
    echo "      delete from public.schedule_days where source = 'probe-vacguard';"
    echo "      delete from public.east_feed where data->>'probe' = 'vacguard';"
    echo "      delete from public.east_vacation_reviews where decided_by = 'probe-vacguard';"
    echo "      delete from auth.users where email like 'probe-vacguard-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 15 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 16. no-primary days (2026-10-01, Prompt 28): save_no_primary + save_offers p_np_add / p_np_clear - anon refused, rolled-back probe =="
# sql/migrations/2026-10-01-no-primary-days.sql (report-first; applied 2026-10-02 12:05:22Z, revision t): save_no_primary (security
# definer) writes one availability row per no-primary day (kind backup_only, role any, note null) for a surgeon himself, the office for a
# roster id or the scheduler for anyone, and deletes the person's single-day backup_only rows; save_offers (security invoker, seven
# arguments) calls it inside its own transaction. NP001-NP009 NO_PRIMARY_* refuse before any write. 16a / 16b go over REST as anon and write
# nothing (refused before the body is used): 401/403 = the function exists and anon holds no EXECUTE; a 404 is a FAIL (16b: PGRST202 - the
# schema cache does not know p_np_add / p_np_clear, the gate before the Prompt 28 client push). 16c runs sql/probes/no-primary-probe.sql
# through the linked CLI (rolls itself back; 43 cases graded by name - its header lists each AFTER string). The functions exist since the
# apply, so the probe's PROBE_SETUP (save_no_primary is absent) and an anon 404 are FAILs - strict since the record step, which dropped the
# flag for the run right after the apply (before the apply they passed as the not-applied picture); its collision guard (PROBE_SETUP: live
# rows already sit in the probe window) is a FAIL too. 16d counts the probe's leftovers either way, by the probe's identity only (review
# 10/1): the rows only it writes (tagged) and s3's availability / call_offers rows in its window - never another person's row, and never a
# ready-to-paste DELETE for a row that is not tagged.
# 16a. anon may not execute save_no_primary
line=$(curl -s -o $T/vr16a.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_no_primary" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_person":"s9test","p_add":[],"p_clear":[]}')
echo "   16a anon rpc save_no_primary: $line  body: $(head -c 160 $T/vr16a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc save_no_primary refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc save_no_primary: HTTP 404 (the function exists since the 2026-10-02 apply - or the schema cache is stale)";;
  *) bad "anon rpc save_no_primary: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 16b. the seven-key save_offers call: PostgREST must know p_np_add / p_np_clear before the Prompt 28 client is pushed
line=$(curl -s -o $T/vr16b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_offers" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_person":"s9test","p_rows":[],"p_clear":[],"p_period":null,"p_mode":null,"p_np_add":[],"p_np_clear":[]}')
echo "   16b anon rpc save_offers (seven keys): $line  body: $(head -c 160 $T/vr16b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "PostgREST knows save_offers' p_np_add / p_np_clear (anon seven-key call refused, $line): the Prompt 28 client may send them";;
  "HTTP 404") bad "anon rpc save_offers with seven keys: HTTP 404 (PGRST202: the schema cache does not know p_np_add / p_np_clear, which exist since the 2026-10-02 apply) - do NOT push the Prompt 28 client";;
  *) bad "anon rpc save_offers with seven keys: $line (expected 401/403)";;
esac
if linked; then
  PROBE16="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/no-primary-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE16" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if echo "$out" | grep -q 'PROBE_SETUP: save_no_primary is absent'; then
    bad "no-primary probe: PROBE_SETUP - save_no_primary is absent (the function exists since the 2026-10-02 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "no-primary probe reported no sentinel-terminated PROBE_RESULTS (setup error, a fixture collision or truncated output: $(echo "$out" | head -c 400))"
  else
    results16=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results16" | tr ';' '\n' | sed 's/^/   /'
    case_val16()   { echo "$results16" | tr ';' '\n' | grep "^$1=" | head -1 | sed "s/^$1=//"; }
    expect_eq16()  { v=$(case_val16 "$1" | sed 's/\\//g'); [ "$v" = "$2" ] && ok "no-primary probe $1: $3" || bad "no-primary probe $1: $3 (got '$v', expected '$2')"; }
    expect_err16() { v=$(case_val16 "$1" | sed 's/\\//g'); case "$v" in "ERR $2 "*"$3"*) ok "no-primary probe $1: $4";; *) bad "no-primary probe $1: $4 (got '$v', expected ERR $2 ... $3)";; esac; }
    expect_np16()  { v=$(case_val16 "$1" | sed 's/\\//g'); case "$v" in "ERR $2 $3: "*"$4"*) ok "no-primary probe $1: $5";; *) bad "no-primary probe $1: $5 (got '$v', expected ERR $2 $3: ... $4)";; esac; }
    expect_eq16  P1  "np_fn=yes np_definer=yes np_path=yes offers7=yes offers5=no offers_invoker=yes overloads=1 np_anon=no np_auth=yes offers_anon=no offers_auth=yes" "save_no_primary is security definer with search_path public, pg_temp; save_offers is the one seven-argument invoker overload; both executable by authenticated, not by anon"
    expect_eq16  S1  "ok np_added=2 np_cleared=0 rows=2 src=app by=s3 role=any note=null" "a surgeon marks two days through save_offers: one row per day, backup_only / any, note null, source app, created_by his id"
    expect_eq16  S2  "ok np_added=0 np_kept=2 rows=2"                 "the same Save again duplicates nothing (kept)"
    expect_eq16  S3  "ok deleted=1 np_added=1 offer=none np=1"        "No primary replaces a Primary offer in one Save (the offer cleared, the day marked)"
    expect_eq16  S4  "ok np_added=1 offer=backup np=1"                "a Backup offer stays beside No primary (backup preferred that day)"
    expect_eq16  S5  "ok upserted=1 np_cleared=1 offer=primary np=0"  "Primary offered and No primary lifted in one Save"
    expect_np16  S6  NP009 NO_PRIMARY_OFFER_CONFLICT "offers primary on 11/2 and marks it No primary - keep one of the two (nothing was saved)" "an Either offer on a No primary day without lifting it is refused (save_offers' own check)"
    expect_eq16  S6s "offer=none np=1"                                "... and nothing of that Save was written"
    expect_np16  S7  NP009 NO_PRIMARY_OFFER_CONFLICT "offers primary on 11/13 and marks it No primary" "marking a day that keeps its Primary offer is refused (save_no_primary's check)"
    expect_eq16  S8  "ok np_cleared=1 left=0"                         "a surgeon clears his own single day entered in Setup (any source)"
    expect_np16  S9  NP007 NO_PRIMARY_RANGE "11/11 is part of a longer no-primary range the scheduler set" "a day of a longer Setup range is never cleared by the surgeon"
    expect_eq16  S10 "ok np_cleared=0 unavailable=1"                  "clearing touches backup_only rows only (an unavailable row stays)"
    expect_err16 S11 42501 'row-level security policy for table "availability"' "a surgeon still cannot write availability directly (another kind)"
    expect_err16 S12 42501 'row-level security policy for table "availability"' "a surgeon still cannot write availability directly (backup_only)"
    expect_np16  S13 NP009 NO_PRIMARY_OFFER_CONFLICT "offers primary on 11/10 and marks it No primary" "a Primary offer on a day of a Setup range is refused"
    expect_eq16  V1  "ok np_added=1"                                  "a vacation day may be marked No primary (no vacation refusal)"
    expect_np16  H1  NP008 NO_PRIMARY_ON_CALL "holds primary on 11/5 - trade those days first, then mark them No primary" "a day he holds as primary on the saved schedule is refused (trade first)"
    expect_eq16  H2  "ok np_added=1"                                  "a day he holds as backup may be marked (backup is fine)"
    expect_np16  D1  NP005 NO_PRIMARY_PAST "4/6 is before today (" "a past day cannot be marked"
    expect_np16  D2  NP005 NO_PRIMARY_PAST "4/6 is before today (" "a past day cannot be cleared"
    expect_np16  F1  NP006 NO_PRIMARY_FROZEN "offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/20)" "a day inside a period whose offers closed cannot be marked by a surgeon"
    expect_np16  F2  NP006 NO_PRIMARY_FROZEN "offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/21)" "... nor cleared"
    expect_np16  B1  NP008 NO_PRIMARY_ON_CALL "holds primary on 11/5 - trade those days first" "one refused day refuses the whole Save"
    expect_eq16  B1s "offer_1101=none np_1115=0"                      "... the offer row and the other day rolled back with it (all or nothing)"
    expect_np16  B2  NP004 NO_PRIMARY_BAD_DAY "11/15 is both marked and cleared in one save - nothing was saved" "a day both marked and cleared is refused"
    expect_np16  B3  NP004 NO_PRIMARY_BAD_DAY "a day in the list is empty - nothing was saved" "an empty day in the list is refused"
    expect_err16 R1  OS002 "OFFERS_NOT_YOURS" "a surgeon cannot save another surgeon's days (save_offers' own check answers first)"
    expect_np16  R2  NP002 NO_PRIMARY_NOT_YOURS "only the scheduler or the office can mark another surgeon's no-primary days" "nor through save_no_primary directly"
    expect_np16  R3  NP009 NO_PRIMARY_OFFER_CONFLICT "offers primary on 11/13 and marks it No primary" "a direct save_no_primary call carries the offer-conflict check itself"
    expect_eq16  O1  "ok upserted=1 np_added=0"                       "an older build's three-argument call resolves to the new save_offers and writes no no-primary row"
    expect_eq16  C1  "ok np_added=1 src=office-relay by=self"         "the office relays a no-primary day for a roster surgeon (source office-relay, created_by its profile id)"
    expect_err16 C2  OS004 "OFFERS_UNKNOWN_PERSON" "the office cannot relay through save_offers for an id that is not on the roster"
    expect_np16  C3  NP003 NO_PRIMARY_UNKNOWN_PERSON "zz is not a roster id - the office relays for a roster surgeon only" "nor through save_no_primary directly"
    expect_np16  C4  NP006 NO_PRIMARY_FROZEN "ask the scheduler (11/22)" "the office is frozen like a surgeon"
    expect_np16  C5  NP001 NO_PRIMARY_NOT_LINKED "name the person (your account is not linked to a roster entry)" "an unlinked account that names nobody is refused (the office names the surgeon)"
    expect_eq16  A1  "ok np_added=1 src=email-relay by=scheduler"     "the scheduler marks a day inside a frozen period for a surgeon (exempt from the freeze; source email-relay)"
    expect_eq16  A2  "ok np_cleared=1"                                "the scheduler clears a frozen single day"
    expect_np16  A3  NP008 NO_PRIMARY_ON_CALL "holds primary on 11/5" "a held primary refuses the scheduler too (trade first)"
    expect_np16  A4  NP005 NO_PRIMARY_PAST "4/6 is before today (" "a past day refuses the scheduler too"
    expect_np16  A5  NP007 NO_PRIMARY_RANGE "11/11 is part of a longer no-primary range" "a range is never split, not by the scheduler either (he edits it in Setup)"
    expect_eq16  A6  "ok np_added=0 np_kept=1"                        "a day already covered by a range is not duplicated"
    expect_err16 N1  42501 "permission denied for function save_no_primary" "anon cannot execute save_no_primary"
    expect_np16  N2  NP001 NO_PRIMARY_NOT_LINKED "sign in with an account that is linked to a roster entry" "a session with no signed-in user is refused"
  fi
  # 16d. leftovers, by the probe's identity only (review 10/1): tagged = rows only the probe writes (its users, its schedule_days /
  # time_off / call_periods, its tagged availability / call_offers fixtures); in_window = s3's availability / call_offers rows in its
  # window (2030-11; availability also over 2020-04-06) - the rows save_no_primary / save_offers write there carry no tag. The
  # collision guard refuses to start while any in_window row exists, so after a run that wrote its fixtures (PROBE_RESULTS) they can
  # only be the probe's - a FAIL. Every PROBE_SETUP raise of the probe (the collision guard, the absent and the profile-rows check)
  # sits in its setup block before its first write in the window (the availability insert), so after one they are rows this run
  # never wrote - real rows, or an earlier run's leak (see any tagged rows); no case raises a PROBE_SETUP, so none can sit inside a
  # PROBE_RESULTS. After a run that reported neither (a setup error or cut-off output) nobody can tell. Those two are listed for
  # review, never counted as a leftover and never given a DELETE (a probe row and a real entry of s3 look alike).
  LEFTOVER16_SQL="select ((select count(*) from auth.users where email like 'probe-noprimary-%@example.test') + (select count(*) from public.schedule_days where source = 'probe-noprimary') + (select count(*) from public.time_off where note = 'probe-noprimary') + (select count(*) from public.call_periods where label like 'probe np %') + (select count(*) from public.availability where note = 'probe-noprimary' or source = 'probe-noprimary') + (select count(*) from public.call_offers where note = 'probe-noprimary'))::int as tagged, ((select count(*) from public.availability where person_id = 's3' and ((start_date <= '2030-11-30' and end_date >= '2030-11-01') or '2020-04-06' between start_date and end_date)) + (select count(*) from public.call_offers where person_id = 's3' and day between '2030-11-01' and '2030-11-30'))::int as in_window"
  r=$(q "$LEFTOVER16_SQL")
  rflat16=$(echo "$r" | tr -d ' \n')
  tagged16=$(echo "$rflat16" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  win16=$(echo "$rflat16" | grep -oE '"in_window":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 16c ended: results = the sentinel (the probe wrote its fixtures); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first write in the window); none = neither (a setup error or cut-off output - nobody can tell)
  end16=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end16=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end16=setup; fi
  if [ -z "$tagged16" ] || [ -z "$win16" ]; then
    bad "no-primary probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif [ "$tagged16" = "0" ] && [ "$win16" = "0" ]; then
    ok "no-primary probe persisted nothing (leftover count 0: auth.users probe-noprimary-* / schedule_days, time_off, availability, call_offers tagged probe-noprimary / call_periods probe np * / s3's availability and call_offers in 2030-11 or over 2020-04-06)"
  else
    if [ "$tagged16" != "0" ]; then
      bad "no-primary probe LEFT ROWS BEHIND (tagged=$tagged16 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.availability where note = 'probe-noprimary' or source = 'probe-noprimary';"
      echo "      delete from public.call_offers where note = 'probe-noprimary';"
      echo "      delete from public.schedule_days where source = 'probe-noprimary';"
      echo "      delete from public.time_off where note = 'probe-noprimary';"
      echo "      delete from public.call_periods where label like 'probe np %';"
      echo "      delete from auth.users where email like 'probe-noprimary-%@example.test';   -- user_profiles rows cascade"
    fi
    if [ "$win16" != "0" ]; then
      if [ "$end16" = "results" ]; then
        bad "no-primary probe LEFT ROWS BEHIND (in_window=$win16 - s3's availability / call_offers rows in the probe window after a run that wrote its fixtures): the batch did not run as one transaction. Review them before removing anything (an untagged probe row and a real entry of s3 look alike), then report:"
      elif [ "$end16" = "setup" ]; then
        echo "   16d: s3 has $win16 availability / call_offers row(s) in the probe window - the probe stopped at a PROBE_SETUP raise before writing any row in its window (16c), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   16d: s3 has $win16 availability / call_offers row(s) in the probe window - the run reported neither PROBE_RESULTS nor PROBE_SETUP (16c), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.availability where person_id = 's3' and ((start_date <= '2030-11-30' and end_date >= '2030-11-01') or '2020-04-06' between start_date and end_date);"
      echo "      select * from public.call_offers where person_id = 's3' and day between '2030-11-01' and '2030-11-30';"
    fi
  fi
else
  echo "   SKIP 16 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 18. APP call days (2026-10-02, Prompt 29): app_call_days + save_app_days / app_call_names + user_profiles.is_app - anon refused, rolled-back probe =="
# Section 18 (16 = Prompt 28's no-primary days, the section above; 17 = the weekend pair claim, taken on its own branch).
# sql/migrations/2026-10-02-app-call-days.sql (report-first; applied 2026-10-02 19:19:27Z, revision v): app_call_days (one APP per
# day - day is the primary key; read by every signed-in role through app_call_days_read, never anon: no anon policy AND anon's table
# privileges revoked, so an anon request is refused 401 / 403 - a 200 is a FAIL even with Content-Range */0, it would mean the revoke
# did not take); save_app_days (security definer, the only write path; AP001-AP007 APP_DAY_* refuse before any write) and
# app_call_names (security definer, stable) - EXECUTE for authenticated, never anon; user_profiles.is_app (admin-set, pinned in the
# two self policies). 18a-18d go over REST as anon and write nothing (each is refused before a row or a body is used): 401/403 = the
# object exists and anon holds no privilege; a 404 is a FAIL (18c: PGRST202 - the schema cache does not know the four keys, the gate
# before the Prompt 29 client push). 18e (only with SILVIS_SURGEON_JWT) reads as a surgeon and sends an empty save (refused AP001 at
# the first check). 18c / 18e send p_replace null - valid for Prompt 29's boolean and for revision ac's uuid (Prompt 35, which re-creates
# save_app_days with typed JSON lists under the same four keys). Since revision ac's apply (2026-11-18 03:04:10Z) the probe raises 'PROBE_SETUP: superseded by
# revision ac' (it cannot run its cases on a typed table): 18f reads that as one PASS, and section 25 grades the APP shifts probe. 18f runs sql/probes/app-call-days-probe.sql through the linked CLI (rolls itself back; 69 cases graded by name -
# its header lists each AFTER string). The table and the functions exist since the apply, so the probe's PROBE_SETUP (app_call_days
# is absent) and a 404 are FAILs - strict since the record step, which dropped the flag for the run right after the apply (before
# the apply they passed as the not-applied picture); its partly-applied raise and its collision guard (PROBE_SETUP: live rows
# already sit in the probe window) are FAILs too. 18g counts the probe's leftovers either way, by the probe's identity only: its
# auth users and its audit rows (tagged), and app_call_days rows in its window (in_window).
# 18a. anon may not read app_call_days (revoked: a refusal, never 200 + [])
line=$(curl -s -o $T/vr18a.json -w 'HTTP %{http_code}' "$URL/rest/v1/app_call_days?select=day&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Prefer: count=exact")
echo "   18a anon GET app_call_days: $line  body: $(head -c 160 $T/vr18a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon read of app_call_days refused ($line - the table exists, anon holds no privilege)";;
  "HTTP 404") bad "anon GET app_call_days: HTTP 404 (the table exists since the 2026-10-02 apply - or the schema cache is stale)";;
  "HTTP 200") bad "anon read of app_call_days: HTTP 200 - anon's privileges are revoked, so a refusal (401 / 403) is expected, not an answer (an APP day must never reach anon)";;
  *) bad "anon GET app_call_days: $line (expected 401/403)";;
esac
# 18b. anon may not execute app_call_names (GET: the function is stable)
line=$(curl -s -o $T/vr18b.json -w 'HTTP %{http_code}' "$URL/rest/v1/rpc/app_call_names" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
echo "   18b anon GET rpc/app_call_names: $line  body: $(head -c 160 $T/vr18b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc app_call_names refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc app_call_names: HTTP 404 (the function exists since the 2026-10-02 apply - or the schema cache is stale)";;
  *) bad "anon rpc app_call_names: $line (expected 401/403; anything else - a 200 included - means anon reached the names)";;
esac
# 18c. anon may not execute save_app_days; PostgREST must know its four keys before the Prompt 29 client is pushed
line=$(curl -s -o $T/vr18c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_app_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_profile":null,"p_add":[],"p_clear":[],"p_replace":null}')
echo "   18c anon rpc save_app_days: $line  body: $(head -c 160 $T/vr18c.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc save_app_days refused ($line): PostgREST knows the four keys - the Prompt 29 client may be pushed";;
  "HTTP 404") bad "anon rpc save_app_days: HTTP 404 (PGRST202: the schema cache does not know the function or its four keys, which exist since the 2026-10-02 apply) - do NOT push the Prompt 29 client";;
  *) bad "anon rpc save_app_days: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 18d. anon may not write app_call_days directly (no privilege; the zero uuid names no profile, so even an acceptance could not land)
line=$(curl -s -o $T/vr18d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/app_call_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"day":"2030-12-31","profile_id":"00000000-0000-0000-0000-000000000000","source":"app"}')
echo "   18d anon POST app_call_days: $line  body: $(head -c 160 $T/vr18d.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon insert into app_call_days refused ($line)";;
  "HTTP 404") bad "anon POST app_call_days: HTTP 404 (the table exists since the 2026-10-02 apply - or the schema cache is stale)";;
  *) if grep -q '42501' $T/vr18d.json; then ok "anon insert into app_call_days refused (42501)"; else bad "anon POST app_call_days: $line (expected 401/403 or 42501)"; fi;;
esac
# 18e. as a surgeon (read-only): the table answers 200; an (empty) save is refused at the first check, AP001
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr18e.json -w 'HTTP %{http_code}' "$URL/rest/v1/app_call_days?select=day&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT")
  echo "   18e surgeon GET app_call_days: $line"
  case "$line" in
    "HTTP 200") ok "a surgeon reads app_call_days (every signed-in role sees the APP days)";;
    "HTTP 404") bad "surgeon GET app_call_days: HTTP 404 (the table exists since the 2026-10-02 apply - or the schema cache is stale)";;
    *) bad "surgeon GET app_call_days: $line (expected 200)";;
  esac
  line=$(curl -s -o $T/vr18f.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_app_days" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_profile":null,"p_add":[],"p_clear":[],"p_replace":null}')
  echo "   18e surgeon rpc save_app_days (empty lists): $line  body: $(head -c 160 $T/vr18f.json)"
  case "$line" in
    "HTTP 400") if grep -q 'AP001' $T/vr18f.json; then ok "a surgeon's save_app_days is refused AP001 (only an APP or the scheduler)"; else bad "surgeon rpc save_app_days: HTTP 400 without AP001 ($(head -c 160 $T/vr18f.json))"; fi;;
    "HTTP 404") bad "surgeon rpc save_app_days: HTTP 404 (the function exists since the 2026-10-02 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc save_app_days: $line (expected 400 AP001)";;
  esac
else
  echo "   SKIP 18e (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment)"
fi
if linked; then
  PROBE18="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/app-call-days-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE18" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if echo "$out" | grep -q 'PROBE_SETUP: app_call_days is absent'; then
    bad "APP days probe: PROBE_SETUP - app_call_days is absent (the table exists since the 2026-10-02 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: superseded by revision ac'; then
    ok "APP days probe: superseded by revision ac - app_call_days has shift_type (Prompt 35); section 25 grades sql/probes/app-shifts-probe.sql instead"
  elif echo "$out" | grep -q 'PROBE_SETUP: user_profiles.is_app is absent'; then
    bad "APP days probe: PROBE_SETUP - user_profiles.is_app is absent while app_call_days exists (the migration is partly applied - ask Claude Code)"
  elif echo "$out" | grep -q 'PROBE_SETUP: live rows already sit in the probe window'; then
    bad "APP days probe: PROBE_SETUP - live app_call_days rows sit in the probe window (2030-12 or 2020-05-04): the probe could not run - review them (18g lists them)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "APP days probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results18=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results18" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE: an HTML character (> for '>', <, &) and the backslashes
    # (an escaped double quote); the graders then read a case in plain bash (no process per case - 69 of them)
    lines18=$(echo "$results18" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val18()   { CV18=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV18="${l#"$1="}"; return 0;; esac; done <<< "$lines18"; }
    expect_eq18()  { case_val18 "$1"; v="$CV18"; [ "$v" = "$2" ] && ok "APP days probe $1: $3" || bad "APP days probe $1: $3 (got '$v', expected '$2')"; }
    expect_err18() { case_val18 "$1"; v="$CV18"; case "$v" in "ERR $2 "*"$3"*) ok "APP days probe $1: $4";; *) bad "APP days probe $1: $4 (got '$v', expected ERR $2 ... $3)";; esac; }
    # expect_ap18 <case> <code> <token> <head> <tail> <words>: the exact text with the run's Central date (M/D) between head and tail
    expect_ap18()  { case_val18 "$1"; v="$CV18"; case "$v" in "ERR $2 $3: $4"[0-9]*/[0-9]*"$5") ok "APP days probe $1: $6";; *) bad "APP days probe $1: $6 (got '$v', expected ERR $2 $3: $4<M/D>$5)";; esac; }
    NOTAPP18=" is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)"
    ALLOW18="ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day"
    expect_eq18  P1  "table=yes rls=yes pk=day fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no" "app_call_days: RLS on, day the primary key, profile_id cascades, one select policy for authenticated; anon holds nothing, authenticated SELECT only"
    expect_eq18  P2  "save_definer=yes names_definer=yes isapp_definer=yes paths=3 names_stable=yes save_volatile=yes save_anon=no save_auth=yes names_anon=no names_auth=yes isapp_anon=no isapp_auth=yes" "the three functions are security definer with search_path public, pg_temp; app_call_names stable, save_app_days volatile; EXECUTE for authenticated, never anon"
    expect_eq18  P3  "is_app=boolean not_null=yes default=false check=user_profiles_app_viewer self_pins=2" "user_profiles.is_app boolean not null default false, the APP-is-a-viewer check, pinned in both self policies"
    expect_eq18  A1  "ok added=3 removed=0 kept=0 source=app 12/2=one/app 12/3=one/app 12/11=one/app by=self" "an APP adds three days for itself (source app, created_by itself)"
    expect_eq18  A2  "audit=1 actor=self name=probe app one sums=probe app one: on call 12/2, 12/3, 12/11" "... and the function writes ONE appdays.save audit row as the APP (an APP cannot insert audit rows itself)"
    expect_eq18  A3  "ok added=0 kept=2 audit=false audit_rows=1" "the same days again: kept, nothing written, no audit row (a re-sent Save is safe)"
    expect_eq18  A4  "ok removed=1 12/3=none sums=probe app one: on call 12/2, 12/3, 12/11 | probe app one: removed 12/3" "an APP removes its own day (its own audit row)"
    expect_eq18  A5  "ok removed=0 absent=1 audit=false" "removing a day nobody holds is absent, not an error"
    expect_eq18  A6  "ERR AP004 APP_DAY_BAD_DAY: 12/4 is both added and removed in one save - nothing was saved" "a day both added and removed is refused"
    expect_eq18  A7  "ERR AP004 APP_DAY_BAD_DAY: a day in the list is empty - nothing was saved" "an empty day in the list is refused"
    expect_eq18  A8  "ERR AP004 APP_DAY_BAD_DAY: at most 400 days in one save - nothing was saved" "more than 400 days in one save are refused"
    expect_ap18  A9  AP006 APP_DAY_PAST "5/4 is before today (" ") in Central time - a past day stays as it was" "a past day (Central time) is refused for an APP"
    expect_ap18  A10 AP006 APP_DAY_PAST "5/4 is before today (" ") in Central time - a past day stays as it was" "removing a past day is refused too, and the whole save with it"
    expect_eq18  A10s "12/5=none" "... and its other day was not written (all or nothing)"
    expect_eq18  A11 "ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own days - ask the scheduler" "an APP cannot add days for another APP"
    expect_eq18  A12 "ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a day" "an APP cannot replace (p_replace is the scheduler's)"
    expect_err18 A13 42501 "permission denied for table app_call_days" "an APP cannot insert into app_call_days directly (authenticated holds SELECT only)"
    expect_err18 A14 42501 "permission denied for table app_call_days" "an APP cannot delete from app_call_days directly, not even its own row"
    expect_eq18  A15 "rows=2" "an APP reads the APP days"
    expect_eq18  A16 "names=1 self=yes" "app_call_names gives an APP its own name (and the names of the days' holders)"
    expect_eq18  A17 "ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved" "infinity / -infinity are refused (no calendar day)"
    expect_err18 A18 42501 'row-level security policy for table "user_profiles"' "an APP cannot rename itself (every signed-in user sees its name; the admin names APPs)"
    expect_eq18  A19 "updated=1" "... while an update to its own name, unchanged, still lands"
    expect_eq18  B1  "ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved" "a second APP is refused on a taken day, naming the holder (one APP per day)"
    expect_eq18  B1s "12/2=one/app" "... and the day keeps its APP"
    expect_eq18  B2  "ok added=2 source=app 12/7=two/app 12/8=two/app" "the second APP adds free days"
    expect_eq18  B3  "ERR AP002 APP_DAY_NOT_YOURS: 12/2 is probe app one's day - only that APP or the scheduler can remove it (nothing was saved)" "an APP cannot remove another APP's day"
    expect_eq18  B4  "ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one, 12/11 already has probe app one - nothing was saved" "every taken day is named; the save writes nothing"
    expect_eq18  B4s "12/9=none" "... its free day was not written (all or nothing)"
    expect_eq18  B5  "names=2" "the second APP sees both holders' names"
    expect_eq18  S1  "$ALLOW18" "a surgeon cannot put an APP on a day"
    expect_eq18  S2  "$ALLOW18" "... not for a named APP either"
    expect_eq18  S3  "rows=4" "a surgeon reads every APP day"
    expect_err18 S4  42501 "permission denied for table app_call_days" "a surgeon cannot write app_call_days directly"
    expect_eq18  S5  "names=2 one=probe app one two=probe app two" "a surgeon sees the holders' display names (through app_call_names - user_profiles stays unreadable to him)"
    expect_eq18  C1  "$ALLOW18" "the office coordinator cannot put an APP on a day"
    expect_eq18  C2  "rows=4" "the office coordinator reads every APP day"
    expect_eq18  V1  "$ALLOW18" "a plain viewer (not an APP) cannot put an APP on a day"
    expect_eq18  V2  "rows=4" "a plain viewer reads every APP day"
    expect_err18 V3  42501 'row-level security policy for table "user_profiles"' "a viewer cannot make itself an APP (user_profiles_self_update pins is_app)"
    expect_eq18  V4  "updated=1" "... while its own display_name stays editable"
    expect_eq18  D1  "ok added=1 source=scheduler 12/10=two/scheduler by=admin" "the scheduler puts an APP on a day (source scheduler, created_by the scheduler)"
    expect_eq18  D2  "actor=s1 name=probe admin sums=probe app two: on call 12/10" "... with the same audit row, as the scheduler (his roster id)"
    expect_eq18  D3  "ok removed=1 12/10=none" "the scheduler clears an APP's day"
    expect_eq18  D4  "ok added=1 5/4=one/scheduler" "the scheduler may set a past day (exempt from AP006)"
    expect_eq18  D5  "ok removed=1 5/4=none" "... and clear one"
    expect_eq18  D6  "ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved" "the scheduler is refused a taken day without p_replace"
    expect_eq18  D7  "ok added=1 replaced=1 12/2=two/scheduler last=probe app two: on call 12/2 (was probe app one)" "the scheduler's change replaces the holder in one call; the audit row names the APP replaced"
    expect_eq18  D8  "ERR AP007 APP_DAY_STALE: 12/2 is probe app two's day - reload the calendar (nothing was saved)" "the scheduler clearing a day another APP now holds is refused (a stale picture)"
    expect_eq18  D9  "ERR AP003 APP_DAY_NOT_APP: probe viewer$NOTAPP18" "the scheduler cannot put a non-APP account on a day"
    expect_eq18  D10 "ERR AP003 APP_DAY_NOT_APP: that account$NOTAPP18" "... nor a profile that does not exist"
    expect_eq18  D11 "ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)" "the scheduler must name the APP"
    expect_eq18  D12 "names=2 one=app two=app" "the scheduler sees every APP (the day editor's pick list) with the APP flag"
    expect_eq18  D13 "updated=1 is_app=false" "the admin switches an APP off"
    expect_eq18  F1  "$ALLOW18" "a former APP can no longer save"
    expect_eq18  F2  "12/11=one/app" "... and its days stay"
    expect_eq18  E1  "names=2 one=former two=app" "app_call_names marks the former APP (its day still shows)"
    expect_eq18  E2  "ok removed=1 12/11=none" "the scheduler clears a former APP's day (AP003 binds adds only)"
    expect_eq18  E3  "ERR AP003 APP_DAY_NOT_APP: probe app one$NOTAPP18" "the scheduler cannot add days for a former APP"
    expect_err18 E4  23514 'violates check constraint "user_profiles_app_viewer"' "a surgeon (a roster entry) cannot be an APP"
    expect_err18 E5  23514 'violates check constraint "user_profiles_app_viewer"' "the office coordinator cannot be an APP"
    expect_err18 N1  42501 "permission denied for table app_call_days" "anon cannot read app_call_days"
    expect_err18 N2  42501 "permission denied for function app_call_names" "anon cannot execute app_call_names"
    expect_err18 N3  42501 "permission denied for function save_app_days" "anon cannot execute save_app_days"
    expect_eq18  N4  "$ALLOW18" "a session with no signed-in user is refused"
    expect_eq18  N5  "names=0" "app_call_names gives a session with no signed-in user nothing"
    expect_eq18  X1  "before=3 after=0 audit_kept=yes" "deleting the account removes its APP days; the audit rows stay"
    expect_err18 I1  42501 'row-level security policy for table "user_profiles"' "a self-insert cannot make an APP (user_profiles_self_insert pins is_app)"
    expect_eq18  I2  "ok is_app=false" "a plain self-insert lands as a viewer, not an APP"
  fi
  # 18g. leftovers, by the probe's identity only: tagged = its auth users (profiles and their app_call_days rows cascade) and its
  # appdays.save audit rows (summaries 'probe app ...'); in_window = app_call_days rows in 2030-12 or on 2020-05-04 (read through
  # query_to_xml, guarded by to_regclass: before the apply - or after a rollback - the table does not exist). The collision guard
  # refuses to start while an in_window row exists, so after a run that ran its cases (PROBE_RESULTS) such rows can only be the
  # probe's - a FAIL. Every PROBE_SETUP raise of the probe (the absent and the partly-applied checks, then the collision guard - it
  # reads the table - and the profile-rows check) sits in its setup block, which writes no app_call_days row (case A1 writes the
  # first), so after one they are rows this run never wrote - real rows, or an earlier run's leak (see any tagged rows); no case
  # raises a PROBE_SETUP, so none can sit inside a PROBE_RESULTS. After a run that reported neither (a setup error or cut-off output)
  # nobody can tell. Those two are listed for review, never counted as a leftover and never given a DELETE (a probe row and a real
  # APP day look alike).
  LEFTOVER18_SQL="select ((select count(*) from auth.users where email like 'probe-appdays-%@example.test') + (select count(*) from public.audit_log where action = 'appdays.save' and detail->>'summary' like 'probe app %'))::int as tagged, (case when to_regclass('public.app_call_days') is null then 0 else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.app_call_days where day between ''2030-12-01'' and ''2030-12-31'' or day = ''2020-05-04''', false, true, '')))[1]::text::int end) as in_window"
  r=$(q "$LEFTOVER18_SQL")
  rflat18=$(echo "$r" | tr -d ' \n')
  tagged18=$(echo "$rflat18" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  win18=$(echo "$rflat18" | grep -oE '"in_window":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 18f ended: results = the sentinel (the probe ran its cases); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first write in the window); none = neither (a setup error or cut-off output - nobody can tell)
  end18=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end18=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end18=setup; fi
  if [ -z "$tagged18" ] || [ -z "$win18" ]; then
    bad "APP days probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif [ "$tagged18" = "0" ] && [ "$win18" = "0" ]; then
    ok "APP days probe persisted nothing (leftover count 0: auth.users probe-appdays-* / audit_log appdays.save 'probe app ...' / app_call_days in 2030-12 or on 2020-05-04)"
  else
    if [ "$tagged18" != "0" ]; then
      bad "APP days probe LEFT ROWS BEHIND (tagged=$tagged18 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.audit_log where action = 'appdays.save' and detail->>'summary' like 'probe app %';"
      echo "      delete from auth.users where email like 'probe-appdays-%@example.test';   -- profiles and their app_call_days rows cascade"
    fi
    if [ "$win18" != "0" ]; then
      if [ "$end18" = "results" ]; then
        bad "APP days probe LEFT ROWS BEHIND (in_window=$win18 - app_call_days rows in the probe window after a run that ran its cases): the batch did not run as one transaction. Review them before removing anything (an untagged probe row and a real APP day look alike), then report:"
      elif [ "$end18" = "setup" ]; then
        echo "   18g: $win18 app_call_days row(s) sit in the probe window - the probe stopped at a PROBE_SETUP raise before writing any row in its window (18f), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   18g: $win18 app_call_days row(s) sit in the probe window - the run reported neither PROBE_RESULTS nor PROBE_SETUP (18f), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.app_call_days where day between '2030-12-01' and '2030-12-31' or day = '2020-05-04';"
    fi
  fi
else
  echo "   SKIP 18f/18g (supabase CLI not linked at $WORKDIR)"
fi

echo "== 19. phone push (2026-10-03, Prompt 30): push_subscriptions + save / delete / status RPCs + notification_preferences *_push - anon refused, rolled-back probe =="
# Section 19 (17 = the weekend pair claim, taken on its own branch; 18 = Prompt 29's APP call days, the section above).
# sql/migrations/2026-10-03-push-notifications.sql (report-first; applied 2026-10-03 16:30:43Z, revision w): push_subscriptions (one row per device that
# turned phone notifications on; own rows only - authenticated SELECTs the non-secret columns through a column grant and DELETEs its own
# rows, never INSERTs or UPDATEs; anon holds nothing: no anon policy AND anon's privileges revoked, so an anon request is refused 401 /
# 403 - a 200 is a FAIL even with Content-Range */0, it would mean the revoke did not take); save_push_subscription /
# delete_push_subscription / push_subscription_status (security definer, volatile - POST only, so an endpoint never lands in a URL;
# PS001-PS007 PUSH_* refuse before any write) - EXECUTE for authenticated, never anon; notification_preferences.trade_updates_push /
# schedule_updates_push (boolean not null default true). 19a-19e go over REST as anon and write nothing (each is refused before a row
# or a body is used; 19e reads the two new columns and gets no row): 401/403 (19e: 200 []) = the object exists and anon holds no
# privilege (19e: PostgREST knows both columns); a 404 (19e: a 400 with 42703) is a FAIL (19b: PGRST202 - the schema cache does not
# know the four keys, the gate before the Prompt 30 client push). 19f (only with SILVIS_SURGEON_JWT) reads as a surgeon and asks the
# status RPC about an endpoint nobody holds - never a write. 19g runs sql/probes/push-notifications-probe.sql through the linked CLI
# (rolls itself back; 51 cases graded by name - its header lists each AFTER string). The table, the columns and the functions exist
# since the apply, so the probe's PROBE_SETUP (push_subscriptions is absent), an anon 404 and 19e's 42703 are FAILs - strict since
# the record step, which dropped the flag for the run right after the apply (before the apply they passed as the not-applied
# picture); its partly-applied raise is a FAIL too. 19h counts the probe's leftovers either way, by the probe's identity only: its
# auth users, its push.% audit rows (summaries 'probe ...') and push_subscriptions rows holding its endpoints
# (https://fcm.googleapis.com/fcm/send/probe-push-...) - all three are rows only the probe writes, so each gets its DELETE. 19i grades
# the deployed send-notification (v12, deployed 2026-10-03 16:37:59 UTC) on every run since the record step, which dropped the flag
# for the run after the deploy: GET ?vapid=public answers exactly {"publicKey": <87 base64url characters starting B>}; an
# unauthenticated POST ?push=test answers 401. Neither call can send anything (no session; the GET reads nothing).
# 19a. anon may not read push_subscriptions (revoked: a refusal, never 200 + [])
line=$(curl -s -o $T/vr19a.json -w 'HTTP %{http_code}' "$URL/rest/v1/push_subscriptions?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Prefer: count=exact")
echo "   19a anon GET push_subscriptions: $line  body: $(head -c 160 $T/vr19a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon read of push_subscriptions refused ($line - the table exists, anon holds no privilege)";;
  "HTTP 404") bad "anon GET push_subscriptions: HTTP 404 (the table exists since the 2026-10-03 apply - or the schema cache is stale)";;
  "HTTP 200") bad "anon read of push_subscriptions: HTTP 200 - anon's privileges are revoked, so a refusal (401 / 403) is expected, not an answer (a device's push address must never reach anon)";;
  *) bad "anon GET push_subscriptions: $line (expected 401/403)";;
esac
# 19b. anon may not execute save_push_subscription; PostgREST must know its four keys before the Prompt 30 client is pushed
line=$(curl -s -o $T/vr19b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_push_subscription" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_endpoint":"https://fcm.googleapis.com/fcm/send/verify-rls","p_p256dh":"BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","p_auth":"AAAAAAAAAAAAAAAAAAAAAA","p_label":null}')
echo "   19b anon rpc save_push_subscription: $line  body: $(head -c 160 $T/vr19b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc save_push_subscription refused ($line): PostgREST knows the four keys - the Prompt 30 client may be pushed";;
  "HTTP 404") bad "anon rpc save_push_subscription: HTTP 404 (PGRST202: the schema cache does not know the function or its four keys, which exist since the 2026-10-03 apply) - do NOT push the Prompt 30 client";;
  *) bad "anon rpc save_push_subscription: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 19c. anon may not execute delete_push_subscription (POST: the endpoint travels in the body, never in a URL)
line=$(curl -s -o $T/vr19c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/delete_push_subscription" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_endpoint":"https://fcm.googleapis.com/fcm/send/verify-rls"}')
echo "   19c anon rpc delete_push_subscription: $line  body: $(head -c 160 $T/vr19c.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc delete_push_subscription refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc delete_push_subscription: HTTP 404 (the function exists since the 2026-10-03 apply - or the schema cache is stale)";;
  *) bad "anon rpc delete_push_subscription: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 19d. anon may not execute push_subscription_status (POST, as 19c)
line=$(curl -s -o $T/vr19d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/push_subscription_status" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_endpoint":"https://fcm.googleapis.com/fcm/send/verify-rls"}')
echo "   19d anon rpc push_subscription_status: $line  body: $(head -c 160 $T/vr19d.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc push_subscription_status refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc push_subscription_status: HTTP 404 (the function exists since the 2026-10-03 apply - or the schema cache is stale)";;
  *) bad "anon rpc push_subscription_status: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 19e. PostgREST knows the two prefs columns (anon reads them: 200 with no row - prefs_own gives anon nothing). SEC's proposal 5 (12/6,
#     not applied yet): once anon holds no SELECT on the table the read answers 401 with 42501 "permission denied for table
#     notification_preferences" - a PASS: Postgres resolves the columns before it checks the grant (a missing one still answers 400 42703
#     first); any other 401 / 403 is a FAIL.
line=$(curl -s -o $T/vr19e.json -w 'HTTP %{http_code}' "$URL/rest/v1/notification_preferences?select=trade_updates_push,schedule_updates_push&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
body19e=$(tr -d ' \r\n' < $T/vr19e.json)
echo "   19e anon GET notification_preferences (the two push columns): $line  body: $(head -c 160 $T/vr19e.json)"
case "$line" in
  "HTTP 200") if [ "$body19e" = "[]" ]; then ok "PostgREST knows notification_preferences.trade_updates_push / schedule_updates_push (anon 200 [] - no row for anon): the Prompt 30 client may read and write them"; else bad "anon GET notification_preferences: HTTP 200 WITH ROWS - anon must never read a prefs row (got $(head -c 120 $T/vr19e.json))"; fi;;
  "HTTP 400") if grep -q '42703' $T/vr19e.json; then
                bad "anon GET notification_preferences *_push: HTTP 400 42703 (the two columns exist since the 2026-10-03 apply - or the schema cache is stale) - do NOT push the Prompt 30 client"
              else bad "anon GET notification_preferences *_push: HTTP 400 without 42703 ($(head -c 160 $T/vr19e.json))"; fi;;
  "HTTP 401"|"HTTP 403") if grep -q '42501' $T/vr19e.json && grep -q 'permission denied for table notification_preferences' $T/vr19e.json; then ok "PostgREST knows notification_preferences.trade_updates_push / schedule_updates_push and anon is refused the table ($line 42501 - a missing column would answer 400 42703 first): the Prompt 30 client may read and write them"; else bad "anon GET notification_preferences *_push: $line without 42501 for the table ($(head -c 160 $T/vr19e.json))"; fi;;
  *) bad "anon GET notification_preferences *_push: $line (expected 200 [], or 401 / 403 with 42501 for the table)";;
esac
# 19f. as a surgeon (read-only): his own rows' non-secret columns answer 200; the status RPC about an endpoint nobody holds says saved false
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr19f.json -w 'HTTP %{http_code}' "$URL/rest/v1/push_subscriptions?select=id,device_label&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT")
  echo "   19f surgeon GET push_subscriptions (id, device_label): $line"
  case "$line" in
    "HTTP 200") ok "a surgeon reads his own push_subscriptions rows (the non-secret columns)";;
    "HTTP 404") bad "surgeon GET push_subscriptions: HTTP 404 (the table exists since the 2026-10-03 apply - or the schema cache is stale)";;
    *) bad "surgeon GET push_subscriptions: $line (expected 200)";;
  esac
  line=$(curl -s -o $T/vr19f2.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/push_subscription_status" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_endpoint":"https://fcm.googleapis.com/fcm/send/verify-rls"}')
  echo "   19f surgeon rpc push_subscription_status: $line  body: $(head -c 160 $T/vr19f2.json)"
  case "$line" in
    "HTTP 200") if tr -d ' \r\n' < $T/vr19f2.json | grep -q '"saved":false'; then ok "a surgeon's status RPC about an endpoint nobody holds answers saved false"; else bad "surgeon rpc push_subscription_status: HTTP 200 without \"saved\":false ($(head -c 160 $T/vr19f2.json))"; fi;;
    "HTTP 404") bad "surgeon rpc push_subscription_status: HTTP 404 (the function exists since the 2026-10-03 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc push_subscription_status: $line (expected 200 saved false)";;
  esac
else
  echo "   SKIP 19f (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment)"
fi
if linked; then
  PROBE19="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/push-notifications-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE19" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if echo "$out" | grep -q 'PROBE_SETUP: push_subscriptions is absent'; then
    bad "phone push probe: PROBE_SETUP - push_subscriptions is absent (the table exists since the 2026-10-03 apply)"
  elif echo "$out" | grep -q 'PROBE_SETUP: notification_preferences\.'; then
    bad "phone push probe: PROBE_SETUP - a notification_preferences *_push column is absent while push_subscriptions exists (the migration is partly applied - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "phone push probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results19=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results19" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (an HTML character: > for '>', <, &; the backslashes of an escaped
    # double quote); the graders then read a case in plain bash (no process per case - 51 of them)
    lines19=$(echo "$results19" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val19()   { CV19=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV19="${l#"$1="}"; return 0;; esac; done <<< "$lines19"; }
    expect_eq19()  { case_val19 "$1"; v="$CV19"; [ "$v" = "$2" ] && ok "phone push probe $1: $3" || bad "phone push probe $1: $3 (got '$v', expected '$2')"; }
    expect_err19() { case_val19 "$1"; v="$CV19"; case "$v" in "ERR $2 "*"$3"*) ok "phone push probe $1: $4";; *) bad "phone push probe $1: $4 (got '$v', expected ERR $2 ... $3)";; esac; }
    PS001_19="ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account"
    PS003_19="ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved"
    PS004_19="ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)"
    PS005_19="ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)"
    expect_eq19  P1  "table=yes rls=yes fk=cascade unique_endpoint=yes policies=push_subscriptions_own_delete/delete/authenticated,push_subscriptions_own_read/select/authenticated anon_any=no auth_cols=created_at,device_label,fail_count,id,last_error_at,last_ok_at,profile_id auth_insert=no auth_update=no auth_delete=yes published=no" "push_subscriptions: RLS on, profile_id cascades, endpoint unique, own read / own delete for authenticated; anon holds nothing; authenticated SELECTs the non-secret columns only and never inserts or updates; not in the realtime publication"
    expect_eq19  P2  "save=definer/volatile delete=definer/volatile status=definer/volatile paths=3 public_exec=0 anon_exec=0 auth_exec=3" "the three functions are security definer and volatile (POST only) with search_path public, pg_temp; EXECUTE for authenticated, never PUBLIC or anon"
    expect_eq19  P3  "checks=push_subscriptions_auth_shape,push_subscriptions_endpoint_shape,push_subscriptions_fail_count_check,push_subscriptions_label_shape,push_subscriptions_p256dh_shape" "the five shape checks (endpoint on a known push service, the two keys, the label, fail_count)"
    expect_eq19  P4  "trade_updates_push=boolean/not_null/true schedule_updates_push=boolean/not_null/true" "notification_preferences gains the two push switches, boolean not null default true"
    expect_eq19  S1  "ok action=added devices=1 audit=true" "a surgeon turns phone notifications on for a device (added, one audit row)"
    expect_eq19  S2  "owner=U1 label=iPhone fail=0 ok_at=null" "... the row is his, with its label, no failure, never delivered yet"
    expect_eq19  S3  "audit=1 action=push.save actor=s9push name=probe surgeon sum=probe surgeon: phone notifications on (iPhone) keys=action,device_label,profile_id,summary" "... and the function writes ONE push.save audit row as him: profile id and device label only, never the endpoint or a key"
    expect_eq19  S4  "ok action=kept devices=1 audit=false audit_rows=1" "the same subscription again: kept, nothing written, no audit row (a re-save at every start is safe)"
    expect_eq19  S5  "ok action=refreshed devices=1 label=iPhone" "new keys for the same endpoint: refreshed in place; a missing label keeps the old one"
    expect_eq19  S6  "rows=1" "the owner sees his own row"
    expect_err19 S7  42501 "permission denied for table push_subscriptions" "the owner cannot read the endpoint back (column grant: the capability never comes back)"
    expect_err19 S8  42501 "permission denied for table push_subscriptions" "the owner cannot insert directly (save_push_subscription is the only write path)"
    expect_err19 S9  42501 "permission denied for table push_subscriptions" "the owner cannot update his own row (the bookkeeping is the edge function's, service role)"
    expect_eq19  S10 "ok saved=true devices=1" "the status RPC says this endpoint is saved for him"
    expect_eq19  B1  "$PS003_19" "an endpoint on a host that is not a push service is refused (no server-side request forgery lever)"
    expect_eq19  B2  "$PS003_19" "a plain http endpoint is refused"
    expect_eq19  B3  "$PS004_19" "a malformed p256dh key is refused"
    expect_eq19  B4  "$PS004_19" "a malformed auth secret is refused"
    expect_eq19  B5  "$PS005_19" "a device label with markup is refused"
    expect_eq19  B6  "$PS005_19" "a device label over 40 characters is refused"
    expect_eq19  B7  "rows=1" "... and none of the refused saves wrote a row"
    expect_eq19  O1  "rows=0" "another account sees none of his rows"
    expect_eq19  O2  "deleted=0 still=1" "another account cannot delete his row directly - by id, nor with no WHERE at all (own_delete)"
    expect_eq19  O3  "ok removed=0 devices=0 audit=false still=1" "another account's delete RPC on his endpoint removes nothing (answers like an absent row)"
    expect_eq19  O4  "ok saved=false devices=0" "another account's status RPC on his endpoint says not saved"
    expect_eq19  O5  "ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)" "an endpoint held by another account does not move without the same keys"
    expect_eq19  O5s "owner=U1" "... and stays his"
    expect_eq19  O6  "ok action=moved devices=1 audit=true" "with the same p256dh and auth (what the browser hands over - a shared office PC) the endpoint moves to the caller"
    expect_eq19  O6s "owner=U2 label=Chrome on Windows fail=0" "... the row is the new account's, with its label and a clean slate"
    expect_eq19  O6a "actor=self name=probe viewer two sum=probe viewer two: phone notifications on (Chrome on Windows) - moved from another account other_ids=no" "... with a push.save audit row as the new account that never names the old one"
    expect_eq19  O7  "ok saved=false devices=0" "the old account's status RPC no longer finds it"
    expect_eq19  C1  "ok devices=10" "ten devices on one account"
    expect_eq19  C2  "ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)" "an eleventh device is refused (the cap)"
    expect_eq19  C3  "rows=10" "... and was not written"
    expect_eq19  D1  "ok removed=1 devices=9 audit=true" "the owner turns a device off through the delete RPC"
    expect_eq19  D2  "action=push.delete sum=probe surgeon: phone notifications off (Pixel)" "... with one push.delete audit row"
    expect_eq19  D3  "ok removed=0 devices=9 audit=false" "the same delete again removes nothing and writes no audit row"
    expect_eq19  D4  "deleted=1 rows=8" "the owner may also delete his own row directly (own_delete - the sign-out cleanup)"
    expect_eq19  F1  "trade_updates_push=true schedule_updates_push=true" "a new prefs row without the push keys reads both switches on (the defaults)"
    expect_eq19  F2  "updated=1 trade_updates_push=false" "a surgeon turns his trade phone switch off through prefs_own"
    expect_eq19  F3  "ok schedule_updates_push=false trade_updates_push=true" "a follower writes her own row with the switches (keyed by profile_id)"
    expect_eq19  F4  "updated=0" "a follower cannot change a surgeon's switches"
    expect_err19 N1  42501 "permission denied for table push_subscriptions" "anon cannot read push_subscriptions"
    expect_err19 N2  42501 "permission denied for function save_push_subscription" "anon cannot execute save_push_subscription"
    expect_err19 N3  42501 "permission denied for function delete_push_subscription" "anon cannot execute delete_push_subscription"
    expect_err19 N4  42501 "permission denied for function push_subscription_status" "anon cannot execute push_subscription_status"
    expect_eq19  N5  "$PS001_19" "a session with no signed-in user cannot save"
    expect_eq19  N6  "$PS001_19" "... nor ask the status"
    expect_eq19  N7  "$PS001_19" "... nor delete"
    expect_eq19  N8  "ERR PS002 PUSH_NO_PROFILE: this account has no profile yet - ask the scheduler (nothing was saved)" "an account without a profile row cannot save"
    expect_eq19  X1  "before=1 after=0 audit_kept=yes" "deleting the account removes its devices; the audit rows stay"
  fi
  # 19h. leftovers, by the probe's identity only: its auth users (profiles, their prefs rows and their push rows cascade), its push.%
  # audit rows (summaries 'probe ...') and push_subscriptions rows holding its endpoints (read through query_to_xml, guarded by
  # to_regclass: before the apply - or after a rollback - the table does not exist). The endpoints carry a random tag, so no live row
  # can hold one: every count here is the probe's own, and each gets its DELETE.
  LEFTOVER19_SQL="select ((select count(*) from auth.users where email like 'probe-push-%@example.test') + (select count(*) from public.audit_log where action like 'push.%' and detail->>'summary' like 'probe %'))::int as tagged, (case when to_regclass('public.push_subscriptions') is null then 0 else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.push_subscriptions where endpoint like ''https://fcm.googleapis.com/fcm/send/probe-push-%''', false, true, '')))[1]::text::int end) as endpoints"
  r=$(q "$LEFTOVER19_SQL")
  rflat19=$(echo "$r" | tr -d ' \n')
  tagged19=$(echo "$rflat19" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  ep19=$(echo "$rflat19" | grep -oE '"endpoints":"?[0-9]+' | head -1 | tr -cd '0-9')
  if [ -z "$tagged19" ] || [ -z "$ep19" ]; then
    bad "phone push probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif [ "$tagged19" = "0" ] && [ "$ep19" = "0" ]; then
    ok "phone push probe persisted nothing (leftover count 0: auth.users probe-push-* / audit_log push.% 'probe ...' / push_subscriptions with a probe-push- endpoint)"
  else
    bad "phone push probe LEFT ROWS BEHIND (tagged=$tagged19 endpoints=$ep19 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.push_subscriptions where endpoint like 'https://fcm.googleapis.com/fcm/send/probe-push-%';"
    echo "      delete from public.audit_log where action like 'push.%' and detail->>'summary' like 'probe %';"
    echo "      delete from auth.users where email like 'probe-push-%@example.test';   -- profiles, their prefs rows and their push rows cascade"
  fi
else
  echo "   SKIP 19g/19h (supabase CLI not linked at $WORKDIR)"
fi
# 19i. the deployed send-notification (v12 since 2026-10-03 16:37:59 UTC; graded on every run since the record step): the public key
# and nothing else on GET ?vapid=public (no auth); an unauthenticated POST ?push=test is refused 401 (the function's own caller check)
line=$(curl -s -o $T/vr19i.json -w 'HTTP %{http_code}' "$URL/functions/v1/send-notification?vapid=public")
body19i=$(tr -d ' \r\n' < $T/vr19i.json)
# the body is printed with the key cut to its first 8 characters (like setup-push-keys.sh and the records), never the whole key
echo "   19i GET send-notification?vapid=public: $line  body: $(sed -E 's/("publicKey" *: *"[A-Za-z0-9_-]{8})[A-Za-z0-9_-]+/\1.../g' $T/vr19i.json | head -c 120)"
if [ "$line" = "HTTP 200" ] && echo "$body19i" | grep -qE '^\{"publicKey":"B[A-Za-z0-9_-]{86}"\}$'; then
  ok "send-notification GET ?vapid=public answers exactly {\"publicKey\": <a 65-byte P-256 point in base64url>} (no other key)"
else
  bad "send-notification GET ?vapid=public: $line (expected 200 with exactly one key publicKey matching ^B[A-Za-z0-9_-]{86}\$ - the function rolled back to a pre-Prompt 30 copy (405), the VAPID secrets missing (503), or another key leaked)"
fi
line=$(curl -s -o $T/vr19i2.json -w 'HTTP %{http_code}' -X POST "$URL/functions/v1/send-notification?push=test")
echo "   19i unauthenticated POST send-notification?push=test: $line  body: $(head -c 120 $T/vr19i2.json)"
case "$line" in
  "HTTP 401") ok "send-notification refuses an unauthenticated test push (401 - the function's own caller check)";;
  *) bad "send-notification POST ?push=test without a session: $line (expected 401)";;
esac

echo "== 20. East vacations (2026-10-14, Prompt 31 Part A): silvis_derived_vacations + east_vacation_reset_stale + the re-created vacation guard - anon refused, rolled-back probe =="
# Section 20 (17 = the weekend pair claim, taken on its own branch; 19 = Prompt 30's phone push, the section above).
# sql/migrations/2026-10-14-east-vacations.sql (report-first; applied 2026-10-19 22:53:18Z, revision x): silvis_east_people / silvis_east_ranges (internal - EXECUTE for
# the service role only), silvis_derived_vacations (security definer, stable - EXECUTE for authenticated and the service role, never anon) and
# east_vacation_reset_stale (security definer, volatile - EXECUTE for authenticated, whose body refuses everyone but the scheduler EV001; never anon),
# silvis_vacation_short_days (security invoker, stable - the days under the vacation minimum, critic A12; EXECUTE for the service role only);
# time_off_vacation_guard re-created to read the derived rows for its East leg - section 15 above re-runs its 20 cases unchanged, which proves the
# re-created trigger kept its behaviour. 20a-20d and 20h go over REST as anon and write nothing: 401/403 = the function exists and anon holds no
# EXECUTE; a 404 is a FAIL (the functions exist since the 2026-10-19 apply - or the schema cache is stale); a 200 or a 400
# means anon reached the body - a FAIL. 20b asks the reset for p_from 2099-01-01, so even a body that ran could reset nothing. 20e (only with
# SILVIS_SURGEON_JWT) reads the derived rows as a surgeon (200 with a JSON array), asks the reset for 2099-01-01 (refused 400 EV001 - never a
# write) and asks the short days for 2099-01-01 (refused 401/403 - a signed-in user never reads who is off through an East range). 20h is added
# after 20d (the A1 review), so the letters 20e-20g keep their meaning. 20f runs sql/probes/east-vacations-probe.sql through the linked CLI (rolls
# itself back; 56 cases graded by name - its header lists each
# AFTER string). The functions exist since the apply, so the probe's PROBE_SETUP (silvis_derived_vacations is absent) and a 404 are FAILs -
# strict since the record step, which dropped the flag for the run right after the apply (before the apply they passed as the not-applied
# picture); its partly-applied and collision raises are FAILs too. 20g counts the probe's leftovers either way, by the probe's identity only: its auth users,
# its time_off notes, its east_feed rows (data.probe eastvac31), its review rows (decided_by probe-eastvac31) and the eastvac.review audit rows
# whose start lies in 2031-01 .. 2031-04 - rows only the probe writes, so each gets its DELETE. 20i (the review of 10/18 - the report's section 5
# named it) grades the deployed east-feed-refresh (v1, deployed 2026-10-20 01:42:59 UTC), last in the section like 19i, on every run since the
# deploy's record step dropped its flag (before that, only the run right after the deploy set it; any other run printed a SKIP line -
# edge-functions/README.md section 3). An
# unauthenticated POST and a POST with a wrong x-cron-secret must each be refused by the function's OWN gate: 401 with exactly
# {"error":"unauthorized"} - a 401 with another body is the gateway's JWT check (a redeploy without --no-verify-jwt; the cron's call carries no JWT
# and would never reach the function), a 404 = the function is gone (deleted or renamed since), anything else = the gate let it through. No body is
# sent, so even a gate that let one through would stop at the body check (400): nothing is read or written.
# 20a. anon may not execute silvis_derived_vacations (the signed-in display's rows - never the ?public=1 page's)
line=$(curl -s -o $T/vr20a.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_derived_vacations" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{}')
echo "   20a anon rpc silvis_derived_vacations: $line  body: $(head -c 160 $T/vr20a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc silvis_derived_vacations refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc silvis_derived_vacations: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
  *) bad "anon rpc silvis_derived_vacations: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 20b. anon may not execute east_vacation_reset_stale (p_from 2099-01-01: even a body that ran would find nothing to reset)
line=$(curl -s -o $T/vr20b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/east_vacation_reset_stale" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_from":"2099-01-01"}')
echo "   20b anon rpc east_vacation_reset_stale: $line  body: $(head -c 160 $T/vr20b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc east_vacation_reset_stale refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc east_vacation_reset_stale: HTTP 404 (PGRST202: the schema cache does not know the function, which exists since the 2026-10-19 apply - the live client then falls back to its 9/23 reset loop)";;
  *) bad "anon rpc east_vacation_reset_stale: $line (expected 401/403; a 400 means anon reached the body - its EV001 refused it, but the revoke did not take)";;
esac
# 20c / 20d. anon may not execute the two internal functions (the review states and the East people never leave the database)
line=$(curl -s -o $T/vr20c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_east_ranges" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{}')
echo "   20c anon rpc silvis_east_ranges: $line  body: $(head -c 160 $T/vr20c.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc silvis_east_ranges refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc silvis_east_ranges: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
  *) bad "anon rpc silvis_east_ranges: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
line=$(curl -s -o $T/vr20d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_east_people" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{}')
echo "   20d anon rpc silvis_east_people: $line  body: $(head -c 160 $T/vr20d.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc silvis_east_people refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc silvis_east_people: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
  *) bad "anon rpc silvis_east_people: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 20h. anon may not execute silvis_vacation_short_days (who is off through an East range is the server's and the scheduler's only; read-only anyway)
line=$(curl -s -o $T/vr20h.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_vacation_short_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_from":"2099-01-01","p_to":"2099-01-01"}')
echo "   20h anon rpc silvis_vacation_short_days: $line  body: $(head -c 160 $T/vr20h.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc silvis_vacation_short_days refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc silvis_vacation_short_days: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
  *) bad "anon rpc silvis_vacation_short_days: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 20e. as a surgeon (read-only): the derived rows answer 200 with a JSON array; the reset is refused EV001 (p_from 2099-01-01 - never a write);
# the short days are refused 401/403 (EXECUTE for the service role only)
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr20e.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_derived_vacations" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{}')
  echo "   20e surgeon rpc silvis_derived_vacations: $line  body: $(head -c 160 $T/vr20e.json)"
  case "$line" in
    "HTTP 200") if tr -d ' \r\n' < $T/vr20e.json | grep -q '^\['; then ok "a surgeon reads the derived vacation rows (200, a JSON array)"; else bad "surgeon rpc silvis_derived_vacations: HTTP 200 without a JSON array ($(head -c 160 $T/vr20e.json))"; fi;;
    "HTTP 404") bad "surgeon rpc silvis_derived_vacations: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc silvis_derived_vacations: $line (expected 200 with a JSON array)";;
  esac
  line=$(curl -s -o $T/vr20e2.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/east_vacation_reset_stale" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_from":"2099-01-01"}')
  echo "   20e surgeon rpc east_vacation_reset_stale: $line  body: $(head -c 160 $T/vr20e2.json)"
  case "$line" in
    "HTTP 400") if grep -q 'EV001' $T/vr20e2.json; then ok "a surgeon's reset is refused EV001 EAST_RESET_NOT_ALLOWED (nothing deleted)"; else bad "surgeon rpc east_vacation_reset_stale: HTTP 400 without EV001 ($(head -c 160 $T/vr20e2.json))"; fi;;
    "HTTP 404") bad "surgeon rpc east_vacation_reset_stale: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc east_vacation_reset_stale: $line (expected 400 EV001 - a 200 means a surgeon ran the reset)";;
  esac
  line=$(curl -s -o $T/vr20e3.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_vacation_short_days" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_from":"2099-01-01","p_to":"2099-01-01"}')
  echo "   20e surgeon rpc silvis_vacation_short_days: $line  body: $(head -c 160 $T/vr20e3.json)"
  case "$line" in
    "HTTP 401"|"HTTP 403") ok "a surgeon may not read the short days ($line - EXECUTE for the service role only)";;
    "HTTP 404") bad "surgeon rpc silvis_vacation_short_days: HTTP 404 (the function exists since the 2026-10-19 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc silvis_vacation_short_days: $line (expected 401/403 - a 200 means a signed-in user reads who is off through an East range)";;
  esac
else
  echo "   SKIP 20e (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment)"
fi
if linked; then
  PROBE20="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/east-vacations-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE20" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if echo "$out" | grep -q 'PROBE_SETUP: silvis_derived_vacations is absent'; then
    bad "East vacations probe: PROBE_SETUP - silvis_derived_vacations is absent (the functions exist since the 2026-10-19 apply)"
  elif echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "East vacations probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (partly applied, a fixture collision or the roster - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "East vacations probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results20=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results20" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (< / > / & - R7's <E>; the backslashes of an escaped double
    # quote); the graders then read a case in plain bash (no process per case - 56 of them)
    lines20=$(echo "$results20" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val20()   { CV20=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV20="${l#"$1="}"; return 0;; esac; done <<< "$lines20"; }
    expect_eq20()  { case_val20 "$1"; v="$CV20"; [ "$v" = "$2" ] && ok "East vacations probe $1: $3" || bad "East vacations probe $1: $3 (got '$v', expected '$2')"; }
    expect_err20() { case_val20 "$1"; v="$CV20"; case "$v" in "ERR $2 "*"$3"*) ok "East vacations probe $1: $4";; *) bad "East vacations probe $1: $4 (got '$v', expected ERR $2 ... $3)";; esac; }
    VGA20="ERR VG001 VACATION_TOO_FEW_AROUND: on "
    VGZ20=" only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler"
    EV001_20="ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)"
    expect_eq20  P1  "active=6 min=2" "the live roster has six active surgeons and the default minimum 2 (the expected strings below rest on it)"
    expect_eq20  P2  "east=yes" "the live roster has an East person (the D / G / R cases exercise his ranges)"
    expect_eq20  P3  "people=invoker/stable ranges=invoker/stable derived=definer/stable reset=definer/volatile short=invoker/stable paths=5" "the two internal functions and the short days are security invoker, the derived rows and the reset security definer; the reset volatile (POST only); search_path public, pg_temp on all five"
    expect_eq20  P4  "public=none anon=none authenticated=derived,reset service_role=derived,people,ranges,reset,short" "EXECUTE: never PUBLIC or anon; authenticated the derived rows and the reset (its body refuses all but the scheduler); the service role all five"
    expect_eq20  P5  "result=TABLE(person_id text, start_date date, end_date date)" "the derived rows carry the person and the dates only - no state, no code, no East column"
    expect_eq20  P6  "triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t derived=yes" "time_off keeps the on-call trigger then the vacation guard (security definer), whose body now reads the derived rows"
    expect_eq20  D1  "range=02-03..02-04 state=unreviewed derived=yes" "an unreviewed range is a derived row (counts as away)"
    expect_eq20  D2  "range=02-06..02-07 state=away derived=yes" "a range reviewed away (exact) is a derived row"
    expect_eq20  D3  "range=02-10..02-11 state=home derived=no" "a range reviewed home (exact) is not"
    expect_eq20  D4  "range=02-13..02-14 state=unreviewed derived=yes" "a home review that covers a range but is not it does not decide it (the exact match)"
    expect_eq20  D5  "range=02-17..02-21 state=home derived=no" "copies in two cached weeks that touch merge into one range; its home review exempts it"
    expect_eq20  D6  "range=02-24..02-27 state=unreviewed derived=yes" "overlapping copies and a duplicate merge; a home review of one copy is stale"
    expect_eq20  D7  "range=none" "an entry of a forecast row is never read"
    expect_eq20  D8  "range=none others=0" "a non-East surgeon's code and a code on no roster are never read"
    expect_eq20  D9  "range=03-05..03-06 state=unreviewed derived=yes" "the code is compared upper-cased (as eastVacations does)"
    expect_eq20  D10 "ranges=8 derived=6 malformed_days=0" "the malformed entries (end before start, not YYYY-MM-DD, no such day, no start, not an object, not a list) are dropped without an error"
    expect_eq20  A1  "rows=6" "a surgeon reads the derived rows"
    expect_eq20  A2  "rows=6" "the coordinator reads the derived rows"
    expect_eq20  A3  "rows=6" "a viewer reads the derived rows"
    expect_err20 A4  42501 "permission denied for function silvis_east_ranges" "a signed-in user cannot read the review states"
    expect_err20 A5  42501 "permission denied for function silvis_east_people" "a signed-in user cannot read the East people"
    expect_err20 A6  42501 "permission denied for function silvis_derived_vacations" "anon cannot read the derived rows"
    expect_err20 A7  42501 "permission denied for function east_vacation_reset_stale" "anon cannot run the reset"
    expect_err20 A8  42501 "permission denied for function silvis_east_ranges" "anon cannot read the review states"
    expect_eq20  G1  "${VGA20}2/3${VGZ20}" "the guard counts an unreviewed East range (the 5th off)"
    expect_eq20  G2  "${VGA20}2/6${VGZ20}" "the guard counts an East range reviewed away"
    expect_eq20  G3  "ok" "the guard does not count an East range reviewed home (exact)"
    expect_eq20  G4  "${VGA20}2/13${VGZ20}" "a covering, non-exact home review no longer exempts the day (the 9/30 guard let it through)"
    expect_eq20  G5  "ok" "a home review of the merged range exempts the day of either copy"
    expect_eq20  G6  "${VGA20}2/25${VGZ20}" "a home review of one copy of an overlapping pair is stale - the day counts (the 9/30 guard let it through)"
    expect_eq20  G7  "ok" "the guard never counts a forecast row's entry"
    expect_eq20  G8  "${VGA20}3/5${VGZ20}" "the guard counts a lower-case code's range"
    expect_eq20  G9  "ok" "the guard counts neither a non-East surgeon's code nor a code on no roster"
    expect_eq20  G10 "${VGA20}2/6, 2/7${VGZ20}" "the office coordinator is refused the same way"
    expect_eq20  G11 "ok" "the scheduler may enter the 5th (the client asks him first)"
    expect_eq20  S1  "days=02-03/1,02-04/1" "the short days list the days the scheduler's entry left under the minimum - and no day the guard let a surgeon through"
    expect_eq20  S2  "active=6 min=2 off=E,n1,n3,n4,n5 derived_only=E roster_order=yes" "a short day carries the counts and who is off (roster order), the East person as off through a derived row only"
    expect_eq20  S3  "days=02-03/1,02-04/1,02-13/1,02-25/1" "every day the guard refused a surgeon for is listed once he is off on it anyway (a stale covering or one-copy home exempts nothing); a non-roster row counts for nobody"
    expect_eq20  S4  "lo=02-03,02-04,02-13,02-25 hi=02-04,02-13,02-25 one=02-04 none=0" "the bounds clip the days (a null bound is open; from after to reads nothing)"
    expect_eq20  S5  "result=TABLE(day date, around integer, active integer, minimum integer, off_ids text[], derived_only_ids text[])" "the short days' columns (dates, counts and roster ids - no name, no reason)"
    expect_err20 S6  42501 "permission denied for function silvis_vacation_short_days" "a signed-in user cannot read the short days"
    expect_err20 S7  42501 "permission denied for function silvis_vacation_short_days" "anon cannot read the short days"
    expect_eq20  R1  "$EV001_20" "a surgeon cannot reset reviews"
    expect_eq20  R2  "$EV001_20" "the coordinator cannot reset reviews"
    expect_eq20  R3  "$EV001_20" "a viewer cannot reset reviews"
    expect_eq20  R4  "$EV001_20" "a no-user session with an anon role claim cannot reset reviews (defence in depth behind the revoke)"
    expect_eq20  R5  "ERR EV002 EAST_RESET_BAD_FROM: give the first day whose reviews may be reset (nothing was deleted)" "the reset needs its floor"
    expect_eq20  R6  "n=1 03-25..03-26/away/removed" "the scheduler's reset deletes only the rows ending on or after p_from (a removed range)"
    expect_eq20  R7  "audit=1 actor=self name=probe admin sum=East vacation 2031-03-25..2031-03-26 <E>: reset (removed) keys=decision,end,person_id,reason,removed,start,summary,was was=away" "... with one eastvac.review audit row as the scheduler, in the client's shape plus the deleted decision"
    expect_eq20  R8  "n=2 02-12..02-15/home/changed,02-24..02-26/home/changed" "the server refresh's reset (service role) deletes the changed rows, in start order"
    expect_eq20  R9  "audit=2 actor=cron name=east-feed-refresh (cron)" "... audited as the cron job"
    expect_eq20  R10 "n=1 01-27..01-28/away/removed" "a lower floor brings an older row into scope"
    expect_eq20  R11 "audit=1 actor=cron name=no signed-in user (SQL)" "... a no-user session's rows name it"
    expect_eq20  R12 "n=0 audit=0" "a reset with nothing stale deletes and audits nothing"
    expect_eq20  R13 "kept=E 02-06..02-07 away,E 02-10..02-11 home,E 02-17..02-21 home,n2 02-05..02-05 away" "exact reviews stay, and a non-East surgeon's row is never touched"
    expect_eq20  R14 "time_off=same east_feed=same ranges=8 derived=6" "the resets write no vacation and no cache row; the derived rows are unchanged"
  fi
  # 20g. leftovers, by the probe's identity only (every count here is a row only the probe writes)
  LEFTOVER20_SQL="select ((select count(*) from auth.users where email like 'probe-eastvac31-%@example.test') + (select count(*) from public.time_off where note like 'probe-eastvac31%') + (select count(*) from public.east_feed where data->>'probe' = 'eastvac31') + (select count(*) from public.east_vacation_reviews where decided_by = 'probe-eastvac31') + (select count(*) from public.audit_log where action = 'eastvac.review' and detail->>'start' between '2031-01-01' and '2031-04-30'))::int as leftover"
  r=$(q "$LEFTOVER20_SQL")
  if ! echo "$r" | grep -q '"leftover"'; then
    bad "East vacations probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  elif echo "$r" | tr -d ' \n' | grep -qE '"leftover":"?0"?[,}]'; then
    ok "East vacations probe persisted nothing (leftover count 0: auth.users probe-eastvac31-* / time_off probe-eastvac31 notes / east_feed data.probe eastvac31 / east_vacation_reviews decided_by probe-eastvac31 / eastvac.review audit rows starting in 2031-01 .. 2031-04)"
  else
    bad "East vacations probe LEFT ROWS BEHIND ($(echo "$r" | tr -d ' \n' | grep -oE '"leftover":[0-9]+')): the batch did not run as one transaction. Clean up NOW, then report:"
    echo "      delete from public.time_off where note like 'probe-eastvac31%';"
    echo "      delete from public.east_feed where data->>'probe' = 'eastvac31';"
    echo "      delete from public.east_vacation_reviews where decided_by = 'probe-eastvac31';"
    echo "      delete from public.audit_log where action = 'eastvac.review' and detail->>'start' between '2031-01-01' and '2031-04-30';"
    echo "      delete from auth.users where email like 'probe-eastvac31-%@example.test';   -- user_profiles rows cascade"
  fi
else
  echo "   SKIP 20f/20g (supabase CLI not linked at $WORKDIR)"
fi
# 20i. the deployed east-feed-refresh (v1 since 2026-10-20 01:42:59 UTC; graded on every run since the deploy's record step): an unauthenticated
# POST, then a POST with a wrong x-cron-secret - each must be the function's own 401 {"error":"unauthorized"} (no body is sent: nothing can run,
# even past a broken gate)
line=$(curl -s -o $T/vr20i.json -w 'HTTP %{http_code}' -X POST "$URL/functions/v1/east-feed-refresh")
body20i=$(tr -d ' \r\n' < $T/vr20i.json)
echo "   20i unauthenticated POST east-feed-refresh: $line  body: $(head -c 120 $T/vr20i.json)"
if [ "$line" = "HTTP 401" ] && [ "$body20i" = '{"error":"unauthorized"}' ]; then
  ok "east-feed-refresh refuses an unauthenticated POST (401 {\"error\":\"unauthorized\"} - its own x-cron-secret gate, nothing read)"
else
  bad "east-feed-refresh POST without x-cron-secret: $line $(head -c 120 $T/vr20i.json) (expected 401 {\"error\":\"unauthorized\"} from the function's own gate - a 404 = the function is gone (deployed 2026-10-20 01:42:59 UTC - deleted or renamed since); a 401 with another body = the gateway's JWT check, a redeploy without --no-verify-jwt that the cron's call would never pass; anything else = the gate let it through)"
fi
line=$(curl -s -o $T/vr20i2.json -w 'HTTP %{http_code}' -X POST "$URL/functions/v1/east-feed-refresh" -H "x-cron-secret: verify-rls-20i-not-the-secret")
body20i2=$(tr -d ' \r\n' < $T/vr20i2.json)
echo "   20i POST east-feed-refresh with a wrong x-cron-secret: $line  body: $(head -c 120 $T/vr20i2.json)"
if [ "$line" = "HTTP 401" ] && [ "$body20i2" = '{"error":"unauthorized"}' ]; then
  ok "east-feed-refresh refuses a wrong x-cron-secret (401 {\"error\":\"unauthorized\"} - the gate compares the secret, nothing read)"
else
  bad "east-feed-refresh POST with a wrong x-cron-secret: $line $(head -c 120 $T/vr20i2.json) (expected 401 {\"error\":\"unauthorized\"} - anything else means the gate let a wrong secret through, or the function answering is not the deployed one)"
fi

echo "== 21. trade offers (2026-10-18, revision y): apply_trade writes the receiver's call_offers row + the consent stamps shift_trade_requests.proposed_by / accepted_by - rolled-back probe =="
# Section 21 (17 = the weekend pair claim, taken on its own branch; 20 = Prompt 31 Part A's East vacations, the section above).
# sql/migrations/2026-10-18-trade-offer.sql (report-first; applied 2026-10-20 00:41:25Z, revision y): shift_trade_requests.proposed_by / accepted_by,
# the consent stamps, written by trade_insert_guard / trade_update_guard for EVERY caller (a client's value is overwritten), and apply_trade (security
# definer, EXECUTE for authenticated, never anon) writing each agreeing, submitted receiver's call_offers row the way claim_open_slot does. Nothing
# here goes over REST (the probe's P1 reads anon=f from the catalog); section 5 re-runs apply_trade's checks, locks and writes and section 7
# claim_open_slot's, unchanged (the apply script read their 34 / 15 cases the same before and after the apply). 21a runs sql/probes/trade-offer-probe.sql through the linked CLI
# (rolls itself back; 32 cases graded by name - its header lists each AFTER string - and the number of case lines it reports, whatever
# their names, must be exactly 32, so with the 32 graded names the set is exactly its header's). The columns exist since the apply, so the probe's
# PROBE_SETUP (shift_trade_requests.accepted_by is absent) is a FAIL - strict from the start: the record step added this section after the apply,
# with no flag; its partly-applied raise and its collision guard (PROBE_SETUP: live rows already sit in the probe window) are FAILs too. 21b counts
# the probe's leftovers either way - apply-trade-offer.sh's seven counts, in three columns: tagged = rows only the probe writes (its auth users,
# its trades 'probe-tradeoffer <K>', its periods 'probe-tradeoffer P?'), each with its DELETE; in_window = schedule_days / call_offers /
# availability rows in its windows (2031-05..2031-09, 2020-06, 2029-12-31) - apply_trade rewrites a day's source to 'trade' and writes the
# receivers' offers untagged; audit_in_window = trade.apply audit rows naming a day in them. The collision guard refuses to start while such a
# day, offer or availability row exists, so after a run that wrote its fixtures (PROBE_RESULTS) an in_window row can only be the probe's - a
# FAIL. Every PROBE_SETUP raise of its setup block (the collision guard, the absent, the partly-applied and the profile-rows check) comes
# before its first write in the windows (the schedule_days insert), so after one they are rows this run never wrote - real rows, or an
# earlier run's leak (see any tagged rows); act()'s no-probe-user raise is caught by its case and lands in PROBE_RESULTS, so 21a too reads a
# PROBE_SETUP as the run's end only when no PROBE_RESULTS came back. After a run that reported neither (a setup error or cut-off output)
# nobody can tell. Those two are listed for review, never counted as a leftover and never given a DELETE (a probe row and a real one look
# alike). The guard never reads audit_log, so an audit_in_window row may predate the run (an earlier leak whose days were since removed):
# listed for review, never a FAIL on its own - a leak of this run would leave its day rows behind too.
if linked; then
  # 21a. the graded probe
  PROBE21="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/trade-offer-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE21" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: shift_trade_requests.accepted_by is absent'; then
    bad "trade offer probe: PROBE_SETUP - shift_trade_requests.accepted_by is absent (the columns exist since the 2026-10-20 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "trade offer probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (partly applied, a fixture collision or the profile rows - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "trade offer probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    results21=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//; s/[[:space:]]*$//')
    echo "$results21" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (no AFTER string carries < > & or a double quote, a wrong value may); the
    # graders then read a case in plain bash (no process per case - 32 of them)
    lines21=$(echo "$results21" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val21()   { CV21=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV21="${l#"$1="}"; return 0;; esac; done <<< "$lines21"; }
    expect_eq21()  { case_val21 "$1"; v="$CV21"; [ "$v" = "$2" ] && ok "trade offer probe $1: $3" || bad "trade offer probe $1: $3 (got '$v', expected '$2')"; }
    n21=$(echo "$lines21" | grep -c .)
    [ "$n21" = "32" ] && ok "trade offer probe: 32 cases reported (with the 32 graded below, exactly its header's P1 S1-S9 A1-A11 M1-M3 R1-R8)" || bad "trade offer probe: $n21 cases reported, not the 32 of its header (P1 S1-S9 A1-A11 M1-M3 R1-R8 - a case lost, doubled or added without a grade here)"
    expect_eq21 P1  "cols=proposed_by,accepted_by definer=t loop=t stamps=t anon=f auth=t" "the two stamp columns; apply_trade security definer with its offer loop; both trade triggers stamp; apply_trade executable by authenticated, never anon"
    expect_eq21 S1  "st=pending by=s2/null" "a surgeon's give sent as accepted with both stamps s9 is stored pending, stamped by the trigger (the client's values overwritten)"
    expect_eq21 S2  "st=pending by=s2/null" "the scheduler patching both stamps on a pending row changes neither"
    expect_eq21 S3  "st=accepted by=s2/s3" "the receiver accepting while sending both stamps s9 is stamped with his own id"
    expect_eq21 S4  "st=accepted by=s2/s3" "the scheduler patching both stamps on an accepted row changes neither"
    expect_eq21 S5  "st=accepted by=scheduler/scheduler" "the scheduler inserting an already accepted give s2 to s3 is stamped scheduler / scheduler"
    expect_eq21 S6  "st=accepted by=s1/scheduler" "the scheduler inserting an already accepted give from himself (s1) is stamped s1 / scheduler"
    expect_eq21 S7  "st=accepted by=s2/scheduler" "a give the receiver declined and the scheduler moved to accepted is stamped accepted by the scheduler"
    expect_eq21 S8  "st=accepted by=scheduler/scheduler" "a session with no signed-in user inserting an already accepted give is stamped scheduler / scheduler"
    expect_eq21 S9  "st=accepted by=scheduler/s1" "the scheduler inserting an already accepted give to himself (s1) is stamped scheduler / s1"
    expect_eq21 A1  "st=applied by=s2/s3 o1=primary/s3/app a=true/false flag=off" "the receiver accepts and applies a give in the published period: his offer (primary, his own, app), audit offer=true; the frozen-period bypass is off again"
    expect_eq21 A2  "st=applied by=s2/s3 o1=primary/s3/app o2=backup/s2/app a=true/true lock=f/t" "a two-way trade the giver applies: both receivers' offers (the backup return leg too), audit true/true; the return leg takes s2's offers lock"
    expect_eq21 A3  "st=applied by=scheduler/s3 o1=primary/s3/app a=true/false" "the scheduler proposes a one-way trade, the receiver accepts, the scheduler applies: the receiver's offer"
    expect_eq21 A4  "m=applied st=applied by=s2/s3 o1=primary/s3/app a=true/false" "a locked slot: the receiver's own apply moves it (revision ab, applied 2026-10-26; before it the scheduler applied) - he agreed, so his offer"
    expect_eq21 A5  "st=applied by=s2/scheduler o1=none a=false/false" "the scheduler accepts for the receiver, the receiver applies (Retry apply): no offer - he never agreed"
    expect_eq21 A6  "st=applied by=s2/scheduler o1=none a=false/false" "an unlinked admin accepts for the receiver and applies: no offer"
    expect_eq21 A7  "st=applied by=s2/s3 o1=primary/s3/app a=true/false upd=scheduler" "the receiver accepts, an unlinked admin applies: his offer; the day is updated by the scheduler"
    expect_eq21 A8  "st=applied by=s2/s1 o1=primary/s1/app a=true/false" "a give to the scheduler (s1), who accepts as the receiver and applies: his own offer"
    expect_eq21 A9  "st=applied by=scheduler/scheduler o1=none a=false/false held=s4" "the receiver accepts, the scheduler moves the receiver to s4 and applies: s4 holds the day with no offer (he never agreed)"
    expect_eq21 A10 "st=applied by=s1/s3 o1=primary/s3/app o2=backup/s1/app a=true/true" "a trade from s1 with a return day and no return role: both offers, the return leg as backup"
    expect_eq21 A11 "st=applied by=scheduler/s3 o1=primary/s3/app o2=none a=true/false" "the scheduler proposes a two-way trade s2 to s3, s3 accepts and applies: s3's offer only (s2 never agreed to the return leg)"
    expect_eq21 M1  "st=applied by=s2/s4 o1=either/s4/app a=true/false" "s4 takes primary over his backup offer (seed-owned): merged to either and handed to him (app)"
    expect_eq21 M2  "st=applied by=s2/s4 o1=primary/scheduler/email-relay a=true/false" "s4 takes primary over his primary offer (seed-owned): the row is kept as it was"
    expect_eq21 M3  "st=applied by=s2/s4 o1=either/scheduler/email-relay a=true/false" "s4 takes backup over his either offer (seed-owned): the row is kept as it was"
    expect_eq21 R1  "st=applied by=s2/s5 o1=none a=false/false" "s5 is rules-only in the period (even with an offer there): no offer"
    expect_eq21 R2  "st=applied by=s2/s6 o1=none a=false/false" "s6 has no offer in the period (not started): no offer"
    expect_eq21 R3  "st=applied by=s2/s3 o1=none a=false/false" "a day outside every period: no offer"
    expect_eq21 R4  "st=applied by=s2/s5 o1=none a=false/false" "two periods hold the day - s5 rules-only in the earliest, submitted in the later: no offer (the earliest start wins)"
    expect_eq21 R5  "st=applied by=s2/s6 o1=primary/s6/app a=true/false" "two periods hold the day - s6 submitted in the earliest, rules-only in the later: his offer"
    expect_eq21 R6  "st=applied by=s2/s1 o1=none a=false/false" "a past day in a closed period, the scheduler accepting as the receiver and applying: no offer"
    expect_eq21 R7  "lock=f/t st=applied by=s2/s4 o1=none a=false/false" "a primary leg onto s4's No primary day: no offer (s4's offers lock taken)"
    expect_eq21 R8  "st=applied by=s2/s4 o1=backup/s4/app a=true/false" "a backup leg onto s4's No primary day: his backup offer"
  fi
  # 21b. leftovers, by the probe's identity (tagged), its windows (in_window) and the audit rows naming a day in them (audit_in_window) -
  # together apply-trade-offer.sh's leftover count
  LEFTOVER21_SQL="select ((select count(*) from auth.users where email like 'probe-tradeoffer-%@example.test') + (select count(*) from public.shift_trade_requests where detail like 'probe-tradeoffer%') + (select count(*) from public.call_periods where label like 'probe-tradeoffer%'))::int as tagged, ((select count(*) from public.schedule_days where day between '2031-05-01' and '2031-09-30' or day between '2020-06-01' and '2020-06-30') + (select count(*) from public.call_offers where day between '2031-05-01' and '2031-09-30' or day = '2029-12-31') + (select count(*) from public.availability where start_date <= '2031-09-30' and end_date >= '2031-05-01'))::int as in_window, (select count(*) from public.audit_log where action = 'trade.apply' and ((detail ->> 'day') between '2031-05-01' and '2031-09-30' or (detail ->> 'day') between '2020-06-01' and '2020-06-30'))::int as audit_in_window"
  r=$(q "$LEFTOVER21_SQL")
  rflat21=$(echo "$r" | tr -d ' \n')
  tagged21=$(echo "$rflat21" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  win21=$(echo "$rflat21" | grep -oE '"in_window":"?[0-9]+' | head -1 | tr -cd '0-9')
  aud21=$(echo "$rflat21" | grep -oE '"audit_in_window":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 21a ended: results = the sentinel (the probe wrote its fixtures); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first write in the windows); none = neither (a setup error or cut-off output - nobody can tell)
  end21=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end21=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end21=setup; fi
  if [ -z "$tagged21" ] || [ -z "$win21" ] || [ -z "$aud21" ]; then
    bad "trade offer probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  else
    if [ "$tagged21" = "0" ] && [ "$win21" = "0" ]; then
      ok "trade offer probe persisted nothing (leftover count 0: auth.users probe-tradeoffer-* / shift_trade_requests and call_periods probe-tradeoffer* / schedule_days, call_offers and availability rows in 2031-05..2031-09, 2020-06 or on 2029-12-31)"
    fi
    if [ "$tagged21" != "0" ]; then
      bad "trade offer probe LEFT ROWS BEHIND (tagged=$tagged21 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.shift_trade_requests where detail like 'probe-tradeoffer%';"
      echo "      delete from public.call_periods where label like 'probe-tradeoffer%';"
      echo "      delete from auth.users where email like 'probe-tradeoffer-%@example.test';   -- user_profiles rows cascade"
    fi
    if [ "$win21" != "0" ]; then
      if [ "$end21" = "results" ]; then
        bad "trade offer probe LEFT ROWS BEHIND (in_window=$win21 - schedule_days / call_offers / availability rows in the probe windows after a run that wrote its fixtures): the batch did not run as one transaction. Review them before removing anything (an untagged probe row and a real one look alike), then report:"
      elif [ "$end21" = "setup" ]; then
        echo "   21b: $win21 schedule_days / call_offers / availability row(s) sit in the probe windows - the probe stopped at a PROBE_SETUP raise before writing any row in its windows (21a), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   21b: $win21 schedule_days / call_offers / availability row(s) sit in the probe windows - the run reported neither PROBE_RESULTS nor PROBE_SETUP (21a), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.schedule_days where day between '2031-05-01' and '2031-09-30' or day between '2020-06-01' and '2020-06-30';"
      echo "      select * from public.call_offers where day between '2031-05-01' and '2031-09-30' or day = '2029-12-31';"
      echo "      select * from public.availability where start_date <= '2031-09-30' and end_date >= '2031-05-01';"
    fi
    if [ "$aud21" != "0" ]; then
      echo "   21b: $aud21 trade.apply audit row(s) name a day in the probe windows - the collision guard does not read audit_log, so they may predate this run (an earlier leak whose days were since removed); review them, never delete audit history blindly:"
      echo "      select * from public.audit_log where action = 'trade.apply' and ((detail ->> 'day') between '2031-05-01' and '2031-09-30' or (detail ->> 'day') between '2020-06-01' and '2020-06-30');"
    fi
  fi
else
  echo "   SKIP 21 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 22. phone push follow-ups (2026-10-20, revision z): replace_push_subscription + notification_preferences.shift_reminders_push - anon refused, rolled-back probe =="
# Section 22 (17 = the weekend pair claim, taken on its own branch; 21 = revision y's trade offers, the section above).
# sql/migrations/2026-10-20-push-followups.sql (report-first; applied 2026-10-22 04:33:15Z, revision z): replace_push_subscription (security
# definer, volatile - POST only; EXECUTE for authenticated, never anon) deletes the caller's own earlier row for the device - the row whose
# endpoint's first 16 hex of SHA-256 equal the flag's hash, never another account's row, never the endpoint being saved - then runs the
# unchanged save_push_subscription in the same transaction (no audit row for the replaced row); notification_preferences.shift_reminders_push
# (boolean not null default true) is the day-before reminder's phone switch. Section 19 re-runs the Prompt 30 probe, unchanged (the apply
# script read its 51 cases the same before and after the apply). 22a runs sql/probes/push-followups-probe.sql through the linked CLI (rolls itself
# back; 46 cases graded by name - its header lists each AFTER string - and the number of case lines it reports, whatever their names, must
# be exactly 46, so with the 46 graded names the set is exactly its header's). The function and the column exist since the apply, so the
# probe's PROBE_SETUP (replace_push_subscription is absent) is a FAIL - strict from the start: the record step added this section after the
# apply, with no flag; its partly-applied raise (the column absent), its collision guard (live rows already carry the probe identity) and
# its profile-rows check are FAILs too. 22b counts the probe's leftovers either way, by the probe's own identity, in three columns: tagged =
# rows only the probe writes, each with its DELETE - its auth users (probe-pushz-<uuid>@example.test; their profiles, a follower's prefs row
# and their push rows cascade) and push_subscriptions rows holding its endpoints (https://fcm.googleapis.com/fcm/send/probe-pushz-..., the
# fixed vector included); person = user_profiles / notification_preferences rows of person s9pushz - the collision guard's two person-id
# reads, which carry no tag of their own (a roster id is no tag); audit = push.% audit rows whose summary is 'probe pushz ...' (its display
# names). The collision guard refuses to start while such a person row exists, so after a run that wrote its fixtures (PROBE_RESULTS) a
# person row can only be the probe's - a FAIL. Every PROBE_SETUP raise of its setup block (the collision guard, the absent, the
# partly-applied and the profile-rows check) comes before its first write of person s9pushz (the user_profiles update), so after one they
# are rows this run never wrote - real rows, or an earlier run's leak (see any tagged rows); act()'s no-probe-user raise is caught by its
# case and lands in PROBE_RESULTS, so 22a too reads a PROBE_SETUP as the run's end only when no PROBE_RESULTS came back. After a run that
# reported neither (a setup error or cut-off output) nobody can tell. Those two are listed for review, never counted as a leftover and
# never given a DELETE. The guard never reads audit_log, and an account's audit rows outlive it, so an audit row may predate the run (an
# earlier leak whose users were since removed): listed for review, never a FAIL on its own - a leak of this run would leave its tagged
# rows behind too. 22c-22e (the review of the record step, 10/22 - the plan's anon checks) go over REST as anon, with or without the CLI,
# and write nothing: 22c POSTs rpc/replace_push_subscription with exactly its five keys - 401/403 = refused (anon holds no EXECUTE);
# a 404, a 200 or a 400 is a FAIL (a 200 or a 400 means anon reached the body, which would refuse it PS001 anyway). 22d reads that
# answer's body: the database's 42501 naming the function proves PostgREST's schema cache resolved the five keys - a 404 PGRST202 means
# it does not know them, and the live client then falls back to the plain save without a word (config.js saveReplacing), so the re-arm
# and Enable would leave the old rows again. 22e GETs notification_preferences?select=shift_reminders_push: 200 [] = PostgREST knows
# the column and anon reads no row; a row is a FAIL; a 400 42703 = the column unknown (the client's own probe then hides the third
# phone switch). The probe's N1 / F7 read the same privileges inside the database; only 22c-22e see PostgREST.
if linked; then
  # 22a. the graded probe
  PROBE22="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/push-followups-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE22" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: replace_push_subscription is absent'; then
    bad "push follow-ups probe: PROBE_SETUP - replace_push_subscription is absent (the function and the column exist since the 2026-10-22 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "push follow-ups probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (partly applied, a fixture collision or the profile rows - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "push follow-ups probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    # no trailing-whitespace trim (the review of the record step, 10/22): the ;END cut already drops everything the CLI adds after the
    # raised text, so a trim could only reach the last case's value (R7) - graded value for value like the other 45
    results22=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//')
    echo "$results22" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (no AFTER string carries < > & or a double quote, a wrong value may); the
    # graders then read a case in plain bash (no process per case - 46 of them)
    lines22=$(echo "$results22" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val22()   { CV22=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV22="${l#"$1="}"; return 0;; esac; done <<< "$lines22"; }
    expect_eq22()  { case_val22 "$1"; v="$CV22"; [ "$v" = "$2" ] && ok "push follow-ups probe $1: $3" || bad "push follow-ups probe $1: $3 (got '$v', expected '$2')"; }
    n22=$(echo "$lines22" | grep -c .)
    [ "$n22" = "46" ] && ok "push follow-ups probe: 46 cases reported (with the 46 graded below, exactly its header's P1-P3 H1 R1 R1s R1a K1 R2-R7 O1 O2 M1 M1s M2 M2s M2a B1-B4 C1-C6s N1-N3 F1-F7)" || bad "push follow-ups probe: $n22 cases reported, not the 46 of its header (P1-P3 H1 R1 R1s R1a K1 R2-R7 O1 O2 M1 M1s M2 M2s M2a B1-B4 C1-C6s N1-N3 F1-F7 - a case lost, doubled or added without a grade here)"
    expect_eq22 P1  "replace=definer/volatile path=yes args=p_endpoint text, p_p256dh text, p_auth text, p_label text, p_replaces text result=jsonb public_exec=f anon_exec=f auth_exec=t" "replace_push_subscription: security definer, volatile (POST only), search_path public, pg_temp, the five text arguments, jsonb; EXECUTE for authenticated, never PUBLIC or anon"
    expect_eq22 P2  "save=definer/volatile args=p_endpoint text, p_p256dh text, p_auth text, p_label text DEFAULT NULL::text anon_exec=f auth_exec=t" "save_push_subscription as Prompt 30 left it (the wrapper changes nothing in it)"
    expect_eq22 P3  "shift_reminders_push=boolean/not_null/true comment=yes" "notification_preferences.shift_reminders_push: boolean not null default true, with its comment"
    expect_eq22 H1  "ok action=added devices=1 audit=true replaced=1 ev=none e1=U1" "the fixed vector's hash, the client's reading (30f005d396c75892), replaces the vector's row - the function reads the client's hash"
    expect_eq22 R1  "ok action=added devices=1 audit=true replaced=1" "a re-arm: a new endpoint replaces the surgeon's own old row for the device"
    expect_eq22 R1s "e1=none e2=U1 u1=1" "... the old endpoint is gone, the new one his, one row in all"
    expect_eq22 R1a "save=3 delete=0 sums=probe pushz surgeon: phone notifications on (iPhone) batch_rows=3" "no audit row of any kind for a replaced row (D3): the saves' push.save rows only, every audit row the batch wrote counted"
    expect_eq22 K1  "keys=action,audit,devices,ok,replaced action=kept replaced=0" "the answer's keys are save's plus replaced; a well-formed hash that names no row replaces nothing"
    expect_eq22 R2  "ok action=kept devices=1 audit=false replaced=0 e2=U1" "the hash of the endpoint being saved deletes nothing (a plain save)"
    expect_eq22 R3  "ok action=added devices=2 audit=true" "a second device through the plain save"
    expect_eq22 R4  "ok action=kept devices=2 audit=false replaced=0 e3=U1" "a 17-character hash deletes nothing"
    expect_eq22 R5  "ok action=kept devices=2 audit=false replaced=0 e3=U1" "a 15-character hash deletes nothing"
    expect_eq22 R6  "ok action=kept devices=2 audit=false replaced=0 e3=U1" "a null hash deletes nothing"
    expect_eq22 R7  "ok action=kept devices=2 audit=false replaced=0 e3=U1" "an empty hash deletes nothing"
    expect_eq22 O1  "ok action=added devices=1 audit=true" "another account saves its own device"
    expect_eq22 O2  "ok action=added devices=3 audit=true replaced=0 e5=U2" "another account's row's hash replaces nothing - its row stays its own"
    expect_eq22 M1  "ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)" "a move without the held keys is refused (PS006)"
    expect_eq22 M1s "e5=U2 e6=U1 u2=1" "... and the refusal rolled the caller's own delete back"
    expect_eq22 M2  "ok action=moved devices=1 audit=true replaced=1" "with the held keys the endpoint moves, as save makes it, and the caller's old row goes"
    expect_eq22 M2s "e5=none e6=U2 u1=2 u2=1" "... the moved endpoint is the caller's, his old one gone"
    expect_eq22 M2a "sum=probe pushz viewer two: phone notifications on (Chrome) - moved from another account delete=0" "... with save's moved push.save row and no push.delete row"
    expect_eq22 B1  "ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved" "an endpoint off the push services is refused (PS003)"
    expect_eq22 B2  "ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)" "malformed keys are refused (PS004)"
    expect_eq22 B3  "ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)" "a label with markup is refused (PS005)"
    expect_eq22 B4  "e3=U1 e7=none u1=2" "... each refusal rolled its delete back"
    expect_eq22 C1  "ok devices=10" "ten devices on one account"
    expect_eq22 C2  "ok action=added devices=10 audit=true replaced=1" "at the cap, a re-arm that replaces one of the ten is no longer PS007 (the delete comes before the cap)"
    expect_eq22 C2s "e10=none e20=U3 u3=10" "... still ten rows"
    expect_eq22 C3  "ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)" "at the cap, a hash naming another account's row replaces nothing - PS007"
    expect_eq22 C3s "e2=U1 e21=none u3=10" "... the other account's row untouched"
    expect_eq22 C4  "ok action=moved devices=10 audit=true replaced=1" "a move onto a full account with its own row replaced first"
    expect_eq22 C4s "e2=U3 e11=none u1=1 u3=10" "... still ten rows"
    expect_eq22 C5  "ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)" "a move onto a full account with no row of its own replaced - PS007"
    expect_eq22 C5s "e3=U1 u3=10" "... nothing moved"
    expect_eq22 C6  "ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)" "its own row deleted, then the held endpoint with other keys - PS006"
    expect_eq22 C6s "e3=U1 e12=U3 u3=10" "... the delete rolled back"
    expect_eq22 N1  "ERR 42501 permission denied for function replace_push_subscription" "anon cannot execute replace_push_subscription"
    expect_eq22 N2  "ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account" "a session with no signed-in user is refused (PS001)"
    expect_eq22 N3  "e3=U1 e21=none" "... neither wrote or deleted anything"
    expect_eq22 F1  "shift_reminders_push=true shift_reminders_email=true trade_updates_push=true schedule_updates_push=true" "a new prefs row naming no push key reads the reminder switch on (D10)"
    expect_eq22 F2  "updated=1 shift_reminders_push=false shift_reminders_email=true" "a surgeon turns the reminder's phone switch off through prefs_own (the e-mail switch apart - D12)"
    expect_eq22 F3  "shift_reminders_push=false shift_reminders_email=false" "an upsert naming the e-mail switch only (the pre-z client's save) keeps the stored phone switch"
    expect_eq22 F4  "ok shift_reminders_push=true" "a follower's own row (keyed by profile_id) reads it on (D13)"
    expect_eq22 F5  "updated=1 shift_reminders_push=false" "a follower turns it off on her own row"
    expect_eq22 F6  "updated=0" "a follower cannot change a surgeon's switch"
    expect_eq22 F7  "rows=0" "anon reads no prefs row through the column"
  fi
  # 22b. leftovers, by the probe's own identity: tagged (its users and endpoints), person (rows of person s9pushz) and audit (push.% rows
  # with its display names)
  LEFTOVER22_SQL="select ((select count(*) from auth.users where email like 'probe-pushz-%@example.test') + (select count(*) from public.push_subscriptions where endpoint like 'https://fcm.googleapis.com/fcm/send/probe-pushz-%'))::int as tagged, ((select count(*) from public.user_profiles where person_id = 's9pushz') + (select count(*) from public.notification_preferences where person_id = 's9pushz'))::int as person, (select count(*) from public.audit_log where action like 'push.%' and detail ->> 'summary' like 'probe pushz %')::int as audit"
  r=$(q "$LEFTOVER22_SQL")
  rflat22=$(echo "$r" | tr -d ' \n')
  tagged22=$(echo "$rflat22" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  per22=$(echo "$rflat22" | grep -oE '"person":"?[0-9]+' | head -1 | tr -cd '0-9')
  aud22=$(echo "$rflat22" | grep -oE '"audit":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 22a ended: results = the sentinel (the probe wrote its fixtures); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first write of person s9pushz); none = neither (a setup error or cut-off output - nobody can tell)
  end22=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end22=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end22=setup; fi
  if [ -z "$tagged22" ] || [ -z "$per22" ] || [ -z "$aud22" ]; then
    bad "push follow-ups probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  else
    if [ "$tagged22" = "0" ] && [ "$per22" = "0" ]; then
      ok "push follow-ups probe persisted nothing (leftover count 0: auth.users probe-pushz-* / push_subscriptions with a probe-pushz- endpoint / user_profiles and notification_preferences rows of person s9pushz)"
    fi
    if [ "$tagged22" != "0" ]; then
      bad "push follow-ups probe LEFT ROWS BEHIND (tagged=$tagged22 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.push_subscriptions where endpoint like 'https://fcm.googleapis.com/fcm/send/probe-pushz-%';"
      echo "      delete from auth.users where email like 'probe-pushz-%@example.test';   -- profiles, a follower's prefs row and their push rows cascade"
    fi
    if [ "$per22" != "0" ]; then
      if [ "$end22" = "results" ]; then
        bad "push follow-ups probe LEFT ROWS BEHIND (person=$per22 - user_profiles / notification_preferences rows of person s9pushz after a run that wrote its fixtures): the batch did not run as one transaction. Review them before removing anything (a roster id is no tag of its own), then report:"
      elif [ "$end22" = "setup" ]; then
        echo "   22b: $per22 user_profiles / notification_preferences row(s) of person s9pushz - the probe stopped at a PROBE_SETUP raise before writing any row of s9pushz (22a), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   22b: $per22 user_profiles / notification_preferences row(s) of person s9pushz - the run reported neither PROBE_RESULTS nor PROBE_SETUP (22a), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select id, role, person_id, display_name from public.user_profiles where person_id = 's9pushz';"
      echo "      select * from public.notification_preferences where person_id = 's9pushz';"
    fi
    if [ "$aud22" != "0" ]; then
      echo "   22b: $aud22 push.% audit row(s) carry a 'probe pushz' summary - the collision guard does not read audit_log and an account's audit rows outlive it, so they may predate this run (an earlier leak whose users were since removed); review them, never delete audit history blindly:"
      echo "      select * from public.audit_log where action like 'push.%' and detail ->> 'summary' like 'probe pushz %';"
    fi
  fi
else
  echo "   SKIP 22a/22b (supabase CLI not linked at $WORKDIR)"
fi
# 22c. anon may not execute replace_push_subscription (POST with exactly its five keys; the endpoint travels in the body, never in a URL)
line=$(curl -s -o $T/vr22c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/replace_push_subscription" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_endpoint":"https://fcm.googleapis.com/fcm/send/verify-rls","p_p256dh":"BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","p_auth":"AAAAAAAAAAAAAAAAAAAAAA","p_label":null,"p_replaces":"0000000000000000"}')
echo "   22c anon rpc replace_push_subscription: $line  body: $(head -c 160 $T/vr22c.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc replace_push_subscription refused ($line - the function exists, execute revoked from anon)";;
  "HTTP 404") bad "anon rpc replace_push_subscription: HTTP 404 (the function exists since the 2026-10-22 apply - or the schema cache is stale)";;
  *) bad "anon rpc replace_push_subscription: $line (expected 401/403; anything else - a 200 or a 400 included - means anon reached the body)";;
esac
# 22d. PostgREST knows the five keys: the refusal is the database's 42501 for the function (the call got past the schema cache)
if grep -q '"code": *"42501"' $T/vr22c.json 2>/dev/null && grep -qF 'permission denied for function replace_push_subscription' $T/vr22c.json 2>/dev/null; then
  ok "PostgREST knows replace_push_subscription's five keys (the anon call reached the database, which refused it 42501): the live client's re-arm and Enable save through the wrapper"
elif grep -q 'PGRST202' $T/vr22c.json 2>/dev/null; then
  bad "anon rpc replace_push_subscription: PGRST202 - PostgREST's schema cache does not know the function or its five keys (they exist since the 2026-10-22 apply): the live client falls back to the plain save without a word"
else
  bad "anon rpc replace_push_subscription: no 42501 for the function in the answer ($line: $(head -c 160 $T/vr22c.json)) - the call never reached the database through the five keys"
fi
# 22e. PostgREST knows notification_preferences.shift_reminders_push (anon reads it: 200 with no row - prefs_own gives anon nothing).
#     SEC's proposal 5 (12/6, not applied yet): once anon holds no SELECT on the table, 401 with 42501 for the table - a PASS, as in 19e.
line=$(curl -s -o $T/vr22e.json -w 'HTTP %{http_code}' "$URL/rest/v1/notification_preferences?select=shift_reminders_push&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON")
body22e=$(tr -d ' \r\n' < $T/vr22e.json)
echo "   22e anon GET notification_preferences (shift_reminders_push): $line  body: $(head -c 160 $T/vr22e.json)"
case "$line" in
  "HTTP 200") if [ "$body22e" = "[]" ]; then ok "PostgREST knows notification_preferences.shift_reminders_push (anon 200 [] - no row for anon): the client's own probe reads it, so the third phone switch shows"; else bad "anon GET notification_preferences: HTTP 200 WITH ROWS - anon must never read a prefs row (got $(head -c 120 $T/vr22e.json))"; fi;;
  "HTTP 400") if grep -q '42703' $T/vr22e.json; then
                bad "anon GET notification_preferences shift_reminders_push: HTTP 400 42703 (the column exists since the 2026-10-22 apply - or the schema cache is stale; the client hides the third phone switch)"
              else bad "anon GET notification_preferences shift_reminders_push: HTTP 400 without 42703 ($(head -c 160 $T/vr22e.json))"; fi;;
  "HTTP 401"|"HTTP 403") if grep -q '42501' $T/vr22e.json && grep -q 'permission denied for table notification_preferences' $T/vr22e.json; then ok "PostgREST knows notification_preferences.shift_reminders_push and anon is refused the table ($line 42501 - a missing column would answer 400 42703 first): the client's own probe reads it, so the third phone switch shows"; else bad "anon GET notification_preferences shift_reminders_push: $line without 42501 for the table ($(head -c 160 $T/vr22e.json))"; fi;;
  *) bad "anon GET notification_preferences shift_reminders_push: $line (expected 200 [], or 401 / 403 with 42501 for the table)";;
esac

echo "== 23. East reset backstop (2026-10-21, revision aa): east_vacation_reset_stale keeps a person's reviews when the cache holds no range of his - rolled-back probe =="
# Section 23 (17 = the weekend pair claim, taken on its own branch; 22 = revision z's push follow-ups, the section above).
# sql/migrations/2026-10-21-east-reset-backstop.sql (report-first; applied 2026-10-22 04:50:53Z, revision aa): east_vacation_reset_stale(p_from)
# (security definer, volatile; EXECUTE for authenticated and the service role, never anon - unchanged) is revision x's body plus the backstop:
# an East person with reviews ending on or after p_from but no merged cached range of his ending then (silvis_east_ranges()) keeps every
# review - none deleted, none returned - with ONE eastvac.reset.kept audit row; everyone else is reset exactly as before. Nothing here goes
# over REST: aa changes no grant, and section 20 already asks anon (20b, refused 401/403) and a surgeon (20e, EV001) for the reset; 20f
# re-runs revision x's probe, unchanged (the apply script read its 56 cases the same before and after the apply). 23a runs
# sql/probes/east-reset-backstop-probe.sql through the linked CLI (rolls itself back; 15 cases graded by name - its header lists each AFTER
# string - and the number of case lines it reports, whatever their names, must be exactly 15, so with the 15 graded names the set is exactly
# its header's). The backstop exists since the apply, so the probe's PROBE_SETUP (east_vacation_reset_stale has no backstop) is a FAIL -
# strict from the start: the record step added this section after the apply, with no flag; its other raises (the collision guard, revision x
# absent, no East person on the roster, the profile row) are FAILs too. 23b counts the probe's leftovers either way, by the probe's own
# identity - docs/SCHEMA-REVIEW.md's leftover count, term for term, in two columns: tagged = rows only the probe writes, each with its
# DELETE - its auth users (probe-eastreset32-<uuid>@example.test; their profiles cascade), its east_feed rows (data.probe eastreset32) and
# its reviews (decided_by probe-eastreset32); audit = eastvac.review / eastvac.reset.kept audit rows whose start / from lies in 2032-01 ..
# 2032-06 - the reset writes them with the run's actor and no tag of the probe's. The collision guard refuses to start while such an audit
# row exists, so after a run that wrote its fixtures (PROBE_RESULTS) an audit row of the window can only be the probe's - a FAIL. Every
# PROBE_SETUP raise of the probe sits in its setup block, before its first call of the reset (the only writer of those audit rows), and the
# probe raises none anywhere else, so after one they are rows this run never wrote - real rows, or an earlier run's leak (see any tagged
# rows); a PROBE_SETUP counts as the run's end only when no PROBE_RESULTS came back. After a run that reported neither (a setup error or
# cut-off output) nobody can tell. Those two are listed for review, never counted as a leftover and never given a DELETE (audit history is
# reviewed, never deleted blindly).
if linked; then
  # 23a. the graded probe
  PROBE23="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/east-reset-backstop-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE23" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: east_vacation_reset_stale has no backstop'; then
    bad "East reset backstop probe: PROBE_SETUP - east_vacation_reset_stale has no backstop (the backstop exists since the 2026-10-22 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "East reset backstop probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (revision x absent, a fixture collision, the roster or the profile row - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "East reset backstop probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    # no trailing-whitespace trim (section 22's reader): the ;END cut already drops everything the CLI adds after the raised text, so a
    # trim could only reach the last case's value (B9 - the cases come sorted by name) - graded value for value like the other 14
    results23=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//')
    echo "$results23" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (no AFTER string carries < > & or a double quote, a wrong value may); the
    # graders then read a case in plain bash (no process per case)
    lines23=$(echo "$results23" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val23()   { CV23=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV23="${l#"$1="}"; return 0;; esac; done <<< "$lines23"; }
    expect_eq23()  { case_val23 "$1"; v="$CV23"; [ "$v" = "$2" ] && ok "East reset backstop probe $1: $3" || bad "East reset backstop probe $1: $3 (got '$v', expected '$2')"; }
    n23=$(echo "$lines23" | grep -c .)
    [ "$n23" = "15" ] && ok "East reset backstop probe: 15 cases reported (with the 15 graded below, exactly its header's B1-B15)" || bad "East reset backstop probe: $n23 cases reported, not the 15 of its header (B1-B15 - a case lost, doubled or added without a grade here)"
    expect_eq23 B1  "reset=definer/volatile path=yes result=TABLE(person_id text, start_date date, end_date date, decision text, reason text) exec=authenticated,service_role public=no backstop=yes" "east_vacation_reset_stale: security definer, volatile, search_path public, pg_temp, its five result columns; EXECUTE for authenticated and the service role, never anon or PUBLIC; the backstop in its body"
    expect_eq23 B2  "anon=EV001 null=EV002 kept_rows=0" "each refused call (an anon role claim, no p_from) raises EV001 / EV002 and leaves no kept row"
    expect_eq23 B3  "n=0 reviews=E 01-12..01-13 away,E 02-02..02-03 away,E 02-09..02-10 home,E 03-01..03-02 away" "the service role over a cache holding no range of E ending on or after p_from: nothing deleted or returned, every review kept"
    expect_eq23 B4  "kept_rows=1 review_rows=0 actor=cron name=east-feed-refresh (cron) kept=3 from=2032-01-19 reviews=02-02..02-03/away,02-09..02-10/home,03-01..03-02/away keys=from,kept,person_id,reviews,summary pid=E sum=East vacation reviews of E kept: the cache holds no East vacation of his ending on or after 2032-01-19, so his 3 review(s) ending then were not reset (a blocked or emptied Davenport read looks the same)" "... ONE eastvac.reset.kept row as the cron job - his three reviews in scope (dates and decisions), its five keys, his person_id, its summary"
    expect_eq23 B5  "n=0 kept_rows=1 actor=self name=probe admin" "the scheduler keeps them too - his kept row carries his own id and display name"
    expect_eq23 B6  "n=0 kept_rows=1 actor=cron name=no signed-in user (SQL)" "a session with no signed-in user keeps them - its kept row names it"
    expect_eq23 B7  "n=0 kept_rows=0" "no review of his ends on or after a later p_from: nothing kept, no audit row"
    expect_eq23 B8  "n=3 02-02..02-03/away/removed,02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 review_rows=3" "a cached range of his ending ON p_from holds him: the normal reset, revision x's rows"
    expect_eq23 B9  "n=0 kept_rows=1" "a cached range ending the day before p_from does not hold him: kept"
    expect_eq23 B10 "n=0 kept_rows=1" "a forecast row's range never holds him: kept"
    expect_eq23 B11 "n=2 02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 state=02-02..02-03/away" "a range of his shows again with a kept review's exact dates: the normal reset, and that range's kept decision is back"
    expect_eq23 B12 "review_rows=2 actor=cron name=east-feed-refresh (cron) keys=decision,end,person_id,reason,removed,start,summary,was was=home,away" "... its eastvac.review rows in revision x's shape, unchanged"
    expect_eq23 B13 "kept=E 01-12..01-13 away,E 02-02..02-03 away" "the reviews left: the one ending before p_from and the re-added range's"
    expect_eq23 B14 "time_off=same east_feed=same other_audit=0" "the resets wrote no vacation, changed no live east_feed row and wrote no other audit row"
    expect_eq23 B15 "n=2 02-02..02-03/away/removed,03-01..03-02/away/removed kept_rows=0 review_rows=2" "a cached range of his reviewed home holds him too: the normal reset keeps that exact review"
  fi
  # 23b. leftovers, by the probe's own identity: tagged (its users, its east_feed rows, its reviews) and audit (the window's eastvac.review /
  # eastvac.reset.kept rows) - together docs/SCHEMA-REVIEW.md's leftover count
  LEFTOVER23_SQL="select ((select count(*) from auth.users where email like 'probe-eastreset32-%@example.test') + (select count(*) from public.east_feed where data->>'probe' = 'eastreset32') + (select count(*) from public.east_vacation_reviews where decided_by = 'probe-eastreset32'))::int as tagged, (select count(*) from public.audit_log where action in ('eastvac.review', 'eastvac.reset.kept') and coalesce(detail->>'start', detail->>'from', '') between '2032-01-01' and '2032-06-30')::int as audit"
  r=$(q "$LEFTOVER23_SQL")
  rflat23=$(echo "$r" | tr -d ' \n')
  tagged23=$(echo "$rflat23" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  aud23=$(echo "$rflat23" | grep -oE '"audit":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 23a ended: results = the sentinel (the probe wrote its fixtures); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first call of the reset); none = neither (a setup error or cut-off output - nobody can tell)
  end23=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end23=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end23=setup; fi
  if [ -z "$tagged23" ] || [ -z "$aud23" ]; then
    bad "East reset backstop probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  else
    if [ "$tagged23" = "0" ] && [ "$aud23" = "0" ]; then
      ok "East reset backstop probe persisted nothing (leftover count 0: auth.users probe-eastreset32-* / east_feed data.probe eastreset32 / east_vacation_reviews decided_by probe-eastreset32 / eastvac.review and eastvac.reset.kept audit rows of 2032-01 .. 2032-06)"
    fi
    if [ "$tagged23" != "0" ]; then
      bad "East reset backstop probe LEFT ROWS BEHIND (tagged=$tagged23 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.east_feed where data->>'probe' = 'eastreset32';"
      echo "      delete from public.east_vacation_reviews where decided_by = 'probe-eastreset32';"
      echo "      delete from auth.users where email like 'probe-eastreset32-%@example.test';   -- user_profiles rows cascade"
    fi
    if [ "$aud23" != "0" ]; then
      if [ "$end23" = "results" ]; then
        bad "East reset backstop probe LEFT ROWS BEHIND (audit=$aud23 - eastvac.review / eastvac.reset.kept audit rows of 2032-01 .. 2032-06 after a run that wrote its fixtures): the batch did not run as one transaction. Review them before removing anything (the reset writes them with no tag of the probe's - audit history is never deleted blindly), then report:"
      elif [ "$end23" = "setup" ]; then
        echo "   23b: $aud23 eastvac.review / eastvac.reset.kept audit row(s) of 2032-01 .. 2032-06 - the probe stopped at a PROBE_SETUP raise before its first call of the reset (23a), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   23b: $aud23 eastvac.review / eastvac.reset.kept audit row(s) of 2032-01 .. 2032-06 - the run reported neither PROBE_RESULTS nor PROBE_SETUP (23a), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.audit_log where action in ('eastvac.review', 'eastvac.reset.kept') and coalesce(detail->>'start', detail->>'from', '') between '2032-01-01' and '2032-06-30';"
    fi
  fi
else
  echo "   SKIP 23 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 24. locked trades (2026-10-25, revision ab): apply_trade moves a locked slot once the trade is accepted; an account with no roster link applies nothing - rolled-back probe =="
# Section 24 (17 = the weekend pair claim, taken on its own branch; 23 = revision aa's East reset backstop, the section above).
# sql/migrations/2026-10-25-locked-trade.sql (report-first; applied 2026-10-26 03:50:31Z, revision ab): apply_trade(uuid) (security definer;
# EXECUTE for authenticated, never anon - unchanged) is revision y's body with check (c) - the lock refusal for every caller but the scheduler -
# gone and its party test NULL-safe (a signed-in non-scheduler with no roster link is refused TRADE_FORBIDDEN; a server session passes as
# before). Nothing here goes over REST: ab changes no grant, section 6 asks a surgeon over REST (6b) and the anon side never had EXECUTE.
# Section 5's D and section 21's A4 read the post-ab values since this record step. 24a runs sql/probes/locked-trade-probe.sql through the
# linked CLI (rolls itself back; 18 cases graded by name - its header lists each AFTER string - and the number of case lines it reports,
# whatever their names, must be exactly 18, so with the 18 graded names the set is exactly its header's). The change exists since the apply,
# so the probe's PROBE_SETUP (apply_trade still refuses a member on a locked slot) is a FAIL - strict from the start: the record step added
# this section after the apply, with no flag; its other raises (the collision guard, revision y absent, the profile rows) are FAILs too.
# 24b counts the probe's leftovers either way, by the probe's own identity - docs/SCHEMA-REVIEW.md's leftover count, term for term, in two
# columns: tagged = rows only the probe writes, each with its DELETE - its auth users (probe-lockedtrade-<uuid>@example.test; their profiles
# cascade), its trades (detail probe-lockedtrade ...) and its vacation (note probe-lockedtrade); window = schedule_days rows and trade.apply
# audit rows of 2032-03 / 2020-08 - a traded day's source reads trade, not the probe's, and apply_trade writes the audit row with the run's
# actor. The collision guard refuses to start while such a row exists, so after a run that wrote its fixtures (PROBE_RESULTS) a window row
# can only be the probe's - a FAIL. Every PROBE_SETUP the probe can end on sits in its setup block, before its first schedule row (act()'s
# raise inside a case is caught and graded as that case's value), so after one they are rows this run never wrote - real rows, or an earlier run's leak (see any tagged rows); a
# PROBE_SETUP counts as the run's end only when no PROBE_RESULTS came back. After a run that reported neither (a setup error or cut-off
# output) nobody can tell. Those two are listed for review, never counted as a leftover and never given a DELETE (schedule rows and audit
# history are reviewed, never deleted blindly).
if linked; then
  # 24a. the graded probe
  PROBE24="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/locked-trade-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE24" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: apply_trade still refuses a member on a locked slot'; then
    bad "locked trade probe: PROBE_SETUP - apply_trade still refuses a member on a locked slot (revision ab removed that refusal at the 2026-10-26 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "locked trade probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (revision y absent, a fixture collision or the profile rows - ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "locked trade probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    # no trailing-whitespace trim (section 22's reader): the ;END cut already drops everything the CLI adds after the raised text, so a
    # trim could only reach the last case's value (P1 - the cases come sorted by name) - graded value for value like the other 17
    results24=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//')
    echo "$results24" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE (no AFTER string carries < > & or a double quote, a wrong value may); the
    # graders then read a case in plain bash (no process per case)
    lines24=$(echo "$results24" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val24()   { CV24=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV24="${l#"$1="}"; return 0;; esac; done <<< "$lines24"; }
    expect_eq24()  { case_val24 "$1"; v="$CV24"; [ "$v" = "$2" ] && ok "locked trade probe $1: $3" || bad "locked trade probe $1: $3 (got '$v', expected '$2')"; }
    n24=$(echo "$lines24" | grep -c .)
    [ "$n24" = "18" ] && ok "locked trade probe: 18 cases reported (with the 18 graded below, exactly its header's P1 L1-L7 N1-N8 C1 A1)" || bad "locked trade probe: $n24 cases reported, not the 18 of its header (P1 L1-L7 N1-N8 C1 A1 - a case lost, doubled or added without a grade here)"
    expect_eq24 P1  "definer=t lock_check=f null_safe=t loop=t anon=f auth=t" "apply_trade: security definer, no lock refusal, the NULL-safe party test, revision y's offer loop; EXECUTE for authenticated, never anon"
    expect_eq24 L1  "st=applied p=s3 pl=f src=trade" "a give of a locked primary: the receiver accepts and applies it - the lock clears, the day reads trade"
    expect_eq24 L2  "st=applied 1=s3/f 2=s2/f" "a trade with both legs locked: the proposer applies it - both locks clear"
    expect_eq24 L3  "st=applied b=s3 bl=f src=trade" "a give of a locked backup: the receiver applies it"
    expect_eq24 L4  "st=applied p=s3/f b=s4/t" "the day's other role keeps its lock"
    expect_eq24 L5  "st=applied 1=s3/f 2=s2/f" "only the return leg locked: the receiver applies it"
    expect_eq24 L6  "st=applied p=s3 pl=f src=trade" "the scheduler applies a locked slot, as before"
    expect_eq24 L7  "st=applied p=s3/f src=trade" "a server session (no signed-in user) applies an accepted locked give - it passes the party test as before"
    expect_eq24 N1  "ERR TRADE_INELIGIBLE: Acton is on vacation on 2032-03-15" "on a locked slot the receiver's vacation still refuses"
    expect_eq24 N2  "ERR TRADE_INELIGIBLE: Acton already holds backup on 2032-03-16" "... and so does his holding the other role"
    expect_eq24 N3  "TRADE_PAST 2020-08-11" "... and a past day"
    expect_eq24 N4  "ERR TRADE_NOT_ACCEPTED: status is pending" "... and a trade not accepted yet"
    expect_eq24 N5  "ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade" "... and a surgeon who is no party"
    expect_eq24 N6  "ERR TRADE_STALE: 2032-03-19 primary is no longer held by s2" "... and a slot the giver no longer holds"
    expect_eq24 N7  "ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade" "a viewer with no roster link applies nothing (the NULL-safe party test)"
    expect_eq24 N8  "ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade" "the office coordinator (no roster link) applies nothing"
    expect_eq24 C1  "ERR CL007 CLAIM_LOCKED: 2032-03-22 primary is locked, ask the scheduler to assign it" "a locked OPEN slot stays the scheduler's to assign (claim_open_slot, unchanged)"
    expect_eq24 A1  "actor=s3/Acton summary=Trade applied: Acton takes Primary Mon Mar 1 (from Burchett, one-way)" "the receiver's apply writes its trade.apply audit row with his own id and roster name"
  fi
  # 24b. leftovers, by the probe's own identity: tagged (its users, its trades, its vacation) and window (the schedule_days rows and the
  # trade.apply audit rows of its two windows) - together docs/SCHEMA-REVIEW.md's leftover count
  LEFTOVER24_SQL="select ((select count(*) from auth.users where email like 'probe-lockedtrade-%@example.test') + (select count(*) from public.shift_trade_requests where detail like 'probe-lockedtrade%') + (select count(*) from public.time_off where note = 'probe-lockedtrade'))::int as tagged, ((select count(*) from public.schedule_days where day between '2032-03-01' and '2032-03-31' or day between '2020-08-01' and '2020-08-31') + (select count(*) from public.audit_log where action = 'trade.apply' and ((detail ->> 'day') between '2032-03-01' and '2032-03-31' or (detail ->> 'day') between '2020-08-01' and '2020-08-31')))::int as win"
  r=$(q "$LEFTOVER24_SQL")
  rflat24=$(echo "$r" | tr -d ' \n')
  tagged24=$(echo "$rflat24" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  win24=$(echo "$rflat24" | grep -oE '"win":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 24a ended: results = the sentinel (the probe wrote its fixtures); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first schedule row); none = neither (a setup error or cut-off output - nobody can tell)
  end24=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end24=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end24=setup; fi
  if [ -z "$tagged24" ] || [ -z "$win24" ]; then
    bad "locked trade probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  else
    if [ "$tagged24" = "0" ] && [ "$win24" = "0" ]; then
      ok "locked trade probe persisted nothing (leftover count 0: auth.users probe-lockedtrade-* / trades and the vacation tagged probe-lockedtrade / schedule_days and trade.apply audit rows of 2032-03 and 2020-08)"
    fi
    if [ "$tagged24" != "0" ]; then
      bad "locked trade probe LEFT ROWS BEHIND (tagged=$tagged24 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.shift_trade_requests where detail like 'probe-lockedtrade%';"
      echo "      delete from public.time_off where note = 'probe-lockedtrade';"
      echo "      delete from auth.users where email like 'probe-lockedtrade-%@example.test';   -- user_profiles rows cascade"
    fi
    if [ "$win24" != "0" ]; then
      if [ "$end24" = "results" ]; then
        bad "locked trade probe LEFT ROWS BEHIND (window=$win24 - schedule_days / trade.apply audit rows of 2032-03 or 2020-08 after a run that wrote its fixtures): the batch did not run as one transaction. Review them before removing anything (a traded day and the audit row carry no tag of the probe's), then report:"
      elif [ "$end24" = "setup" ]; then
        echo "   24b: $win24 schedule_days / trade.apply audit row(s) of 2032-03 or 2020-08 - the probe stopped at a PROBE_SETUP raise before its first schedule row (24a), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   24b: $win24 schedule_days / trade.apply audit row(s) of 2032-03 or 2020-08 - the run reported neither PROBE_RESULTS nor PROBE_SETUP (24a), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.schedule_days where day between '2032-03-01' and '2032-03-31' or day between '2020-08-01' and '2020-08-31';"
      echo "      select * from public.audit_log where action = 'trade.apply' and ((detail ->> 'day') between '2032-03-01' and '2032-03-31' or (detail ->> 'day') between '2020-08-01' and '2020-08-31');"
    fi
  fi
else
  echo "   SKIP 24 (supabase CLI not linked at $WORKDIR)"
fi

echo "== 25. APP shifts and APP vacations (2026-11-17, revision ac - Prompt 35): typed app_call_days + app_time_off + save_app_days / save_app_vacations / app_call_names / silvis_app_shift_types - anon refused, rolled-back probe =="
# Section 25 (17 = the weekend pair claim, taken on its own branch; 24 = revision ab's locked trades, the section above).
# sql/migrations/2026-11-17-app-shifts.sql (report-first; applied 2026-11-18 03:04:10Z, revision ac): app_call_days typed (shift_type, the
# key day + shift_type + profile_id; read policy, grants and cascade as Prompt 29 left them); app_time_off (the APPs' vacations - read by
# every signed-in role through app_time_off_read, never anon: no anon policy AND anon's table privileges revoked, so an anon request is
# refused 401 / 403 - a 200 is a FAIL even with Content-Range */0, it would mean the revoke did not take); save_app_days re-created with
# typed JSON lists and save_app_vacations (security definer, the only write paths; AP001-AP010 APP_DAY_* and AV001-AV008 APP_VACATION_*
# refuse before any write) - EXECUTE for authenticated, never anon; silvis_app_shift_types (internal - EXECUTE for the service role only).
# 25a-25e go over REST as anon and write nothing (each is refused before a row or a body is used): 401/403 = the object exists and anon
# holds no privilege; a 404 is a FAIL (25b: PGRST202 - the schema cache does not know the three keys, the gate before the Prompt 35 client
# push), and so is 25c's 400 (the date-list signature answering a typed list - revision ac rolled back). 25f (only with SILVIS_SURGEON_JWT)
# reads app_time_off as a surgeon and sends an empty save_app_vacations (refused AV001 at the first check). 25g runs
# sql/probes/app-shifts-probe.sql through the linked CLI (rolls itself back - its edit of the blob's shift types and holiday included; 135
# cases graded by name - its header lists each AFTER string - and the number of case lines it reports, whatever their names, must be exactly
# 135). The tables and the functions exist since the apply, so the probe's PROBE_SETUP (app_call_days.shift_type is absent), a 404 and 25c's
# 400 are FAILs - strict since the record step, which dropped the flag for the run right after the apply (before the apply they passed as
# the not-applied picture); the probe's other raises (partly applied, no blob row, the collision guard) are FAILs too. 25h counts the
# probe's leftovers either way, by the probe's own identity, in two columns: tagged = rows only the probe writes - its auth users
# (probe-appshifts-<uuid>@example.test; profiles, shifts and vacations cascade), its appdays.save / appvac.save audit rows (summaries
# 'probe shifts ...') and the probe's shift types or holiday left in the live blob; in_window = app_call_days rows in 2031-03, in 7031-03 or on 2020-06-01
# and app_time_off rows touching 2031-03 or 2020-06 (read through query_to_xml, guarded by to_regclass: before the apply - or after a
# rollback - the shift_type column and app_time_off do not exist). The collision guard refuses to start while an in_window row exists, so
# after a run that ran its cases (PROBE_RESULTS) such rows can only be the probe's - a FAIL; after a PROBE_SETUP (every one sits in the
# setup block, before the first window row) they are rows this run never wrote - listed for review, never counted, never given a DELETE.
# 25a. anon may not read app_time_off (revoked: a refusal, never 200 + [])
line=$(curl -s -o $T/vr25a.json -w 'HTTP %{http_code}' "$URL/rest/v1/app_time_off?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Prefer: count=exact")
echo "   25a anon GET app_time_off: $line  body: $(head -c 160 $T/vr25a.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon read of app_time_off refused ($line - the table exists, anon holds no privilege)";;
  "HTTP 404") bad "anon GET app_time_off: HTTP 404 (the table exists since the 2026-11-18 apply - or the schema cache is stale)";;
  "HTTP 200") bad "anon read of app_time_off: HTTP 200 - anon's privileges are revoked, so a refusal (401 / 403) is expected, not an answer (an APP vacation must never reach anon)";;
  *) bad "anon GET app_time_off: $line (expected 401/403)";;
esac
# 25b. anon may not execute save_app_vacations; PostgREST must know its three keys before the Prompt 35 client is pushed
line=$(curl -s -o $T/vr25b.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_app_vacations" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_profile":null,"p_add":[],"p_remove":[]}')
echo "   25b anon rpc save_app_vacations: $line  body: $(head -c 160 $T/vr25b.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc save_app_vacations refused ($line): PostgREST knows the three keys - the Prompt 35 client may be pushed";;
  "HTTP 404") bad "anon rpc save_app_vacations: HTTP 404 (PGRST202: the schema cache does not know the function or its three keys, which exist since the 2026-11-18 apply) - do NOT push the Prompt 35 client";;
  *) bad "anon rpc save_app_vacations: $line (expected 401/403; anything else - a 200 included - means anon reached the body)";;
esac
# 25c. anon may not execute save_app_days with a typed list (the same four keys as 18c; the list carries a {day, type} item)
line=$(curl -s -o $T/vr25c.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_app_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_profile":null,"p_add":[{"day":"2031-03-31","type":"inbox"}],"p_clear":[],"p_replace":null}')
echo "   25c anon rpc save_app_days (a typed list): $line  body: $(head -c 160 $T/vr25c.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc save_app_days with a typed list refused ($line)";;
  "HTTP 404") bad "anon rpc save_app_days with a typed list: HTTP 404 (PGRST202: the schema cache does not know the typed signature, which exists since the 2026-11-18 apply) - do NOT push the Prompt 35 client";;
  "HTTP 400") bad "anon rpc save_app_days with a typed list: HTTP 400 (the typed signature exists since the 2026-11-18 apply - a 22P02 here is the date-list signature answering, a rollback: ask Claude Code) ($(head -c 160 $T/vr25c.json))";;
  *) bad "anon rpc save_app_days with a typed list: $line (expected 401/403)";;
esac
# 25d. anon may not execute silvis_app_shift_types (internal: EXECUTE for the service role only)
line=$(curl -s -o $T/vr25d.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/silvis_app_shift_types" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"p_data":{}}')
echo "   25d anon rpc silvis_app_shift_types: $line  body: $(head -c 160 $T/vr25d.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon rpc silvis_app_shift_types refused ($line - internal, the service role only)";;
  "HTTP 404") bad "anon rpc silvis_app_shift_types: HTTP 404 (the function exists since the 2026-11-18 apply - or the schema cache is stale)";;
  *) bad "anon rpc silvis_app_shift_types: $line (expected 401/403; anything else - a 200 included - means anon read the shift types through it)";;
esac
# 25e. anon may not write app_time_off directly (no privilege; the zero uuid names no profile, so even an acceptance could not land)
line=$(curl -s -o $T/vr25e.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/app_time_off" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"profile_id":"00000000-0000-0000-0000-000000000000","start_date":"2031-03-31","end_date":"2031-03-31","source":"app"}')
echo "   25e anon POST app_time_off: $line  body: $(head -c 160 $T/vr25e.json)"
case "$line" in
  "HTTP 401"|"HTTP 403") ok "anon insert into app_time_off refused ($line)";;
  "HTTP 404") bad "anon POST app_time_off: HTTP 404 (the table exists since the 2026-11-18 apply - or the schema cache is stale)";;
  *) if grep -q '42501' $T/vr25e.json; then ok "anon insert into app_time_off refused (42501)"; else bad "anon POST app_time_off: $line (expected 401/403 or 42501)"; fi;;
esac
# 25f. as a surgeon (read-only): app_time_off answers 200; an empty save_app_vacations is refused at the first check, AV001
if [ -n "${SILVIS_SURGEON_JWT:-}" ]; then
  line=$(curl -s -o $T/vr25f.json -w 'HTTP %{http_code}' "$URL/rest/v1/app_time_off?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT")
  echo "   25f surgeon GET app_time_off: $line"
  case "$line" in
    "HTTP 200") ok "a surgeon reads app_time_off (every signed-in role sees the APP vacations)";;
    "HTTP 404") bad "surgeon GET app_time_off: HTTP 404 (the table exists since the 2026-11-18 apply - or the schema cache is stale)";;
    *) bad "surgeon GET app_time_off: $line (expected 200)";;
  esac
  line=$(curl -s -o $T/vr25g.json -w 'HTTP %{http_code}' -X POST "$URL/rest/v1/rpc/save_app_vacations" -H "apikey: $ANON" -H "Authorization: Bearer $SILVIS_SURGEON_JWT" -H "Content-Type: application/json" -d '{"p_profile":null,"p_add":[],"p_remove":[]}')
  echo "   25f surgeon rpc save_app_vacations (empty lists): $line  body: $(head -c 160 $T/vr25g.json)"
  case "$line" in
    "HTTP 400") if grep -q 'AV001' $T/vr25g.json; then ok "a surgeon's save_app_vacations is refused AV001 (only an APP, the scheduler or the office)"; else bad "surgeon rpc save_app_vacations: HTTP 400 without AV001 ($(head -c 160 $T/vr25g.json))"; fi;;
    "HTTP 404") bad "surgeon rpc save_app_vacations: HTTP 404 (the function exists since the 2026-11-18 apply - or the schema cache is stale)";;
    *) bad "surgeon rpc save_app_vacations: $line (expected 400 AV001)";;
  esac
else
  echo "   SKIP 25f (set SILVIS_SURGEON_JWT=<a surgeon-role user's access token> in the environment)"
fi
if linked; then
  # 25g. the graded probe
  PROBE25="$(cd sql/probes && (pwd -W 2>/dev/null || pwd))/app-shifts-probe.sql"
  out=$(supabase db query --linked --workdir "$WORKDIR" -f "$PROBE25" 2>&1 | grep -v 'new version\|recommend updating\|Using workdir\|Initialising' | tr -d '\n')
  if ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: app_call_days.shift_type is absent'; then
    bad "APP shifts probe: PROBE_SETUP - app_call_days.shift_type is absent (the column exists since the 2026-11-18 apply)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then
    bad "APP shifts probe: $(echo "$out" | grep -oE 'PROBE_SETUP: [^"\\]*' | head -1 | head -c 300) (partly applied, no blob row or a fixture collision - 25h lists window rows; ask Claude Code)"
  elif ! echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then
    bad "APP shifts probe reported no sentinel-terminated PROBE_RESULTS (setup error or truncated output: $(echo "$out" | head -c 400))"
  else
    # no trailing-whitespace trim (section 22's reader): the ;END cut already drops everything the CLI adds after the raised text
    results25=$(echo "$out" | grep -oE 'PROBE_RESULTS .*' | head -1 | sed 's/^PROBE_RESULTS //; s/;END.*$//')
    echo "$results25" | tr ';' '\n' | sed 's/^/   /'
    # one case per line, the CLI's JSON escapes decoded ONCE: an HTML character (> for '>', <, &) and the backslashes (an escaped double
    # quote); the graders then read a case in plain bash (no process per case - 135 of them)
    lines25=$(echo "$results25" | tr ';' '\n' | sed 's/\\u003e/>/g; s/\\u003c/</g; s/\\u0026/\&/g; s/\\//g')
    case_val25()   { CV25=""; local l; while IFS= read -r l; do case "$l" in "$1="*) CV25="${l#"$1="}"; return 0;; esac; done <<< "$lines25"; }
    expect_eq25()  { case_val25 "$1"; v="$CV25"; [ "$v" = "$2" ] && ok "APP shifts probe $1: $3" || bad "APP shifts probe $1: $3 (got '$v', expected '$2')"; }
    expect_err25() { case_val25 "$1"; v="$CV25"; case "$v" in "ERR $2 "*"$3"*) ok "APP shifts probe $1: $4";; *) bad "APP shifts probe $1: $4 (got '$v', expected ERR $2 ... $3)";; esac; }
    # expect_dt25 <case> <head> <tail> <words>: the exact text with the run's Central date (M/D) between head and tail
    expect_dt25()  { case_val25 "$1"; v="$CV25"; case "$v" in "$2"[0-9]*/[0-9]*"$3") ok "APP shifts probe $1: $4";; *) bad "APP shifts probe $1: $4 (got '$v', expected $2<M/D>$3)";; esac; }
    n25=$(echo "$lines25" | grep -c .)
    [ "$n25" = "135" ] && ok "APP shifts probe: 135 cases reported (with the 135 graded below, exactly its header's)" || bad "APP shifts probe: $n25 cases reported, not the 135 of its header (a case lost, doubled or added without a grade here)"
    expect_eq25  P1   "table=yes rls=yes pk=day,shift_type,profile_id shape=app_call_days_shift_type_shape fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no" "postgres: app_call_days - RLS, key, shape check, cascade, policy, privileges"
    expect_eq25  P2   "table=yes rls=yes pk=id range=app_time_off_range fk=cascade policies=app_time_off_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no" "postgres: app_time_off - RLS, key, range check, cascade, policy, privileges"
    expect_eq25  P3   "save=definer/volatile vac=definer/volatile names=definer/stable types=invoker/immutable paths=4 old_save=no save_anon=no save_auth=yes vac_anon=no vac_auth=yes names_anon=no names_auth=yes types_anon=no types_auth=no types_service=yes" "postgres: the four functions - security, volatility, search_path, grants; the old save_app_days signature is gone"
    expect_eq25  P4   "inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f | probe-night Probe night 1020-420 d=1,2,3,4,5 h=f n=2 r=f | probe-day Probe day 360-360 d=0,6 h=t n=1 r=f | probe-long Probe long 720-1200 d=1,2,3,4,5 h=f n=1 r=f | probe-old Probe old 420-1020 d=1,2,3,4,5 h=f n=1 r=t" "postgres: silvis_app_shift_types over the blob the probe set (junk entries skipped, a string perDay read as 1)"
    expect_eq25  P5   "absent=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f null=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f notlist=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f empty=none" "postgres: the default - no key, a null blob, a key that is not a list, an empty list"
    expect_eq25  A1   "ok added=2 removed=0 kept=0 source=app 3/3=inbox:one/app 3/4=inbox:one/app by=self" "U1 sad(null, inbox 3/3 + 3/4)"
    expect_eq25  A2   "audit=1 actor=self name=probe shifts one sums=probe shifts one: inbox 3/3, 3/4" "its audit row (read as postgres)"
    expect_eq25  A3   "ok added=0 kept=2 audit=false audit_rows=1" "U1 the same two again (idempotent)"
    expect_eq25  A4   "ok removed=1 3/4=none sums=probe shifts one: inbox 3/3, 3/4 | probe shifts one: removed inbox 3/4" "U1 clears inbox 3/4"
    expect_eq25  A5   "ok removed=0 absent=1 audit=false" "U1 clears inbox 3/5 (nobody holds it)"
    expect_eq25  A6   "ERR AP004 APP_DAY_BAD_DAY: 3/5 inbox is both added and removed in one save - nothing was saved" "U1 adds and clears inbox 3/5 in one call"
    expect_eq25  A7   "ERR AP004 APP_DAY_BAD_DAY: a shift in the list is not a day and a shift type - nothing was saved" "U1 sends a bare day string (no type)"
    expect_eq25  A8   "ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved" "U1 sends 2031-02-30"
    expect_eq25  A9   "ERR AP004 APP_DAY_BAD_DAY: at most 400 shifts in one save - nothing was saved" "U1 sends 401 shifts"
    expect_dt25  A10  "ERR AP006 APP_DAY_PAST: 6/1 is before today (" ") in Central time - a past day stays as it was" "U1 adds inbox 2020-06-01 (a past day)"
    expect_eq25  A11  "ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own shifts - ask the scheduler" "U1 sad(U2, inbox 3/5)"
    expect_eq25  A12  "ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a shift" "U1 sad(U1, inbox 3/5, null, U2) - a change"
    expect_err25 A13  42501 "permission denied for table app_call_days" "U1 direct insert into app_call_days"
    expect_eq25  A14  "ERR AP008 APP_DAY_NO_SHIFT: 3/1 is a Saturday (Inbox does not run that day) - nothing was saved" "U1 adds inbox Saturday 3/1"
    expect_eq25  A15  "ERR AP008 APP_DAY_NO_SHIFT: 3/12 is a holiday (Inbox does not run on holidays) - nothing was saved" "U1 adds inbox Wednesday 3/12 (the probe's holiday)"
    expect_eq25  A16  "ERR AP008 APP_DAY_NO_SHIFT: there is no nosuch shift type - nothing was saved" "U1 adds a type the blob does not list"
    expect_eq25  A17  "ERR AP008 APP_DAY_NO_SHIFT: the probe-old shift is retired - nothing was saved" "U1 adds the retired probe-old 3/5 (and inbox 3/6 with it)"
    expect_eq25  A17s "3/6=none" "state of 3/6 after A17 (all or nothing)"
    expect_eq25  A18  "ok added=1 3/3=inbox:one/app+probe-night:one/app" "U1 adds probe-night 3/3 (5p-7a; its inbox 7a-5p only touches it at 5p)"
    expect_eq25  A19  "ERR AP009 APP_DAY_OVERLAP: 3/3 probe-long overlaps 3/3 inbox, 3/3 probe-long overlaps 3/3 probe-night - one APP holds one shift at a time (nothing was saved)" "U1 adds probe-long 3/3 (12p-8p) over both"
    expect_eq25  A20  "ERR AP009 APP_DAY_OVERLAP: 3/7 probe-night overlaps 3/8 probe-day - one APP holds one shift at a time (nothing was saved)" "U1 adds probe-night Fri 3/7 (to 7a Sat) and probe-day Sat 3/8 (from 6a) in one call"
    expect_eq25  A21  "ok added=1 3/15=probe-day:one/app" "U1 adds probe-day Sat 3/15 (a probe holiday; the type runs on holidays)"
    expect_eq25  A22  "ERR AP009 APP_DAY_OVERLAP: 3/14 probe-night overlaps 3/15 probe-day - one APP holds one shift at a time (nothing was saved)" "U1 adds probe-night Fri 3/14 (to 7a Sat) - over the kept probe-day 3/15 (from 6a)"
    expect_eq25  A23  "rows=3" "U1 reads the window"
    expect_eq25  A24  "names=1 self=yes" "U1 app_call_names()"
    expect_err25 A25  42501 "permission denied for function silvis_app_shift_types" "U1 calls silvis_app_shift_types (internal)"
    expect_eq25  A26  "ok added=1 removed=0 kept=0 source=app vac=3/17-3/21:one/app" "U1 svac(null, 3/17-3/21)"
    expect_eq25  A27  "vaudit=1 actor=self name=probe shifts one sums=probe shifts one: vacation 3/17-3/21" "its audit row (read as postgres)"
    expect_eq25  A28  "ok added=0 kept=1 audit=false" "U1 the same vacation again (idempotent)"
    expect_eq25  A29  "ERR AP010 APP_DAY_VACATION: 3/18 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)" "U1 adds inbox 3/18 (inside its vacation)"
    expect_eq25  A30  "ERR AP010 APP_DAY_VACATION: 3/16 probe-day is on probe shifts one's vacation - change the vacation first (nothing was saved)" "U1 adds probe-day Sun 3/16 (6a to 6a Mon 3/17 - into the vacation)"
    expect_eq25  A31  "ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)" "U1 svac 3/3 over its own inbox and probe-night 3/3"
    expect_eq25  A32  "ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 probe-night - remove the shift first (nothing was saved)" "U1 svac 3/4-3/5 (its probe-night 3/3 runs to 7a 3/4)"
    expect_eq25  A33  "ERR AV008 APP_VACATION_OVERLAP: probe shifts one is already away 3/17-3/21 - change that vacation instead (nothing was saved)" "U1 svac 3/20-3/25 (touches its 3/17-3/21)"
    expect_eq25  A34  "ERR AV004 APP_VACATION_BAD_RANGE: 3/25-3/24 ends before it starts - nothing was saved" "U1 svac 3/25-3/24"
    expect_eq25  A35  "ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/26 and 3/26-3/28 overlap - nothing was saved" "U1 svac 3/24-3/26 and 3/26-3/28 in one call"
    expect_eq25  A36  "ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/24 is longer than a year - nothing was saved" "U1 svac 2031-03-24 to 2032-03-24 (366 days)"
    expect_eq25  A37  "ERR AV002 APP_VACATION_NOT_YOURS: an APP enters, changes or removes only their own vacations - ask the scheduler or the office" "U1 svac(U2, 3/24-3/26)"
    expect_err25 A38  42501 "permission denied for table app_time_off" "U1 direct insert into app_time_off"
    expect_eq25  A39  "ok added=1 removed=1 vac=3/17-3/22:one/app sums=probe shifts one: vacation 3/17-3/21 | probe shifts one: vacation 3/17-3/22, removed vacation 3/17-3/21" "U1 changes 3/17-3/21 to 3/17-3/22 (remove + add, one call)"
    expect_eq25  A40  "ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts one's - reload Time off (nothing was saved)" "U1 removes an id that does not exist"
    expect_eq25  A41  "ERR AV004 APP_VACATION_BAD_RANGE: a vacation in the list is not a first and a last day - nothing was saved" "U1 sends a vacation that is a bare string"
    expect_eq25  A42  "vrows=1" "U1 reads the APP vacations of the window"
    expect_eq25  A43  "ERR AV004 APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved" "U1 svac 2031-02-30"
    expect_err25 A44  42501 'new row violates row-level security policy for table "user_profiles"' "U1 (an APP) renames itself"
    expect_eq25  A45  "updated=1" "U1 sets its own display_name to the same value"
    expect_eq25  B1   "ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved" "U2 adds inbox 3/3 (U1 holds it; perDay 1)"
    expect_eq25  B1s  "3/3=inbox:one/app+probe-night:one/app" "state of 3/3 after B1"
    expect_eq25  B2   "ok added=1 3/3=inbox:one/app+probe-night:one/app+probe-night:two/app" "U2 adds probe-night 3/3 (U1 holds 1 of 2)"
    expect_eq25  B3   "ERR AP002 APP_DAY_NOT_YOURS: 3/3 inbox is probe shifts one's shift - only that APP or the scheduler can remove it (nothing was saved)" "U2 clears U1's inbox 3/3"
    expect_eq25  B4   "ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved" "U2 adds inbox 3/10, 3/3, 3/11"
    expect_eq25  B4s  "3/10=none" "state of 3/10 after B4 (all or nothing)"
    expect_eq25  B5   "ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts two's - reload Time off (nothing was saved)" "U2 removes U1's vacation by its id"
    expect_eq25  B6   "ok added=1 source=app vac=3/17-3/22:one/app+3/27-3/28:two/app" "U2 svac(null, 3/27-3/28)"
    expect_eq25  B7   "vrows=2" "U2 reads the APP vacations of the window"
    expect_eq25  B8   "names=2" "U2 app_call_names()"
    expect_eq25  S1   "ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift" "US sad(null, inbox 3/10)"
    expect_eq25  S2   "ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation" "US svac(U1, 3/24-3/26)"
    expect_eq25  S3   "rows=4" "US reads the window"
    expect_eq25  S4   "vrows=2" "US reads the APP vacations of the window"
    expect_eq25  S5   "names=2 one=probe shifts one two=probe shifts two three=-" "US app_call_names()"
    expect_err25 S6   42501 "permission denied for table app_time_off" "US direct insert into app_time_off"
    expect_eq25  C1   "ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift" "UC sad(U1, inbox 3/10) - shifts are not the office's"
    expect_eq25  C2   "ok added=1 source=office vac=3/17-3/22:one/app+3/24-3/26:two/office+3/27-3/28:two/app" "UC svac(U2, 3/24-3/26)"
    expect_eq25  C3   "actor=self name=probe shifts office sums=probe shifts two: vacation 3/24-3/26" "its audit row (read as postgres)"
    expect_eq25  C4   "ok removed=1 source=office vac=3/17-3/22:one/app+3/27-3/28:two/app" "UC removes it again"
    expect_eq25  C5   "ERR AV001 APP_VACATION_NOT_ALLOWED: name the APP (pick one in Time off)" "UC svac(null, 3/24-3/26)"
    expect_eq25  C6   "ERR AV003 APP_VACATION_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)" "UC svac(UV - not an APP, 3/24-3/26)"
    expect_eq25  C7   "names=3 one=app two=app three=app" "UC app_call_names() - every APP, U3 holding nothing included"
    expect_eq25  C8   "rows=4 vrows=2" "UC reads the window and the vacations"
    expect_eq25  C9   "ok added=1 source=office" "UC svac(U3, 3/29-3/30) - U3 holds no shift yet"
    expect_eq25  S7   "names=3 one=probe shifts one two=probe shifts two three=probe shifts three" "US app_call_names() - U3 holds only a vacation (the vacation clause names it)"
    expect_eq25  T1   "ERR AP005 APP_DAY_TAKEN: 3/3 probe-night already has probe shifts one and probe shifts two (2 a day) - nothing was saved" "U3 adds probe-night 3/3 (U1 and U2 hold both of its 2)"
    expect_eq25  T2   "ok added=1 3/6=inbox:three/app" "U3 adds inbox 3/6"
    expect_eq25  V1   "ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift" "UV sad(null, inbox 3/10)"
    expect_eq25  V2   "ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation" "UV svac(null, 3/24-3/26)"
    expect_eq25  V3   "rows=5 vrows=3" "UV reads the window and the vacations"
    expect_eq25  D1   "ok added=1 source=scheduler 3/10=inbox:two/scheduler by=admin" "UA sad(U2, inbox 3/10)"
    expect_eq25  D2   "actor=s1 name=probe shifts admin sums=probe shifts two: inbox 3/10" "its audit row (read as postgres)"
    expect_eq25  D3   "ok removed=1 3/10=none" "UA clears it"
    expect_eq25  D4   "ok added=1 6/1=inbox:one/scheduler" "UA sad(U1, inbox 2020-06-01) - a past day (the scheduler is exempt)"
    expect_eq25  D5   "ok removed=1 6/1=none" "UA clears it"
    expect_eq25  D6   "ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved" "UA sad(U2, inbox 3/3) - U1 holds it"
    expect_eq25  D7   "ok added=1 replaced=1 3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app last=probe shifts two: inbox 3/3 (was probe shifts one)" "UA's change: sad(U2, inbox 3/3, null, U1)"
    expect_eq25  D8   "ERR AP007 APP_DAY_STALE: 3/3 inbox is no longer probe shifts one's shift - reload the calendar (nothing was saved)" "UA's change again from U1 - U1 no longer holds it"
    expect_eq25  D9   "ERR AP007 APP_DAY_STALE: 3/3 inbox is probe shifts two's shift - reload the calendar (nothing was saved)" "UA clears U1's inbox 3/3 - U2 holds it now"
    expect_eq25  D10  "ERR AP003 APP_DAY_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)" "UA sad(UV, inbox 3/11) - not an APP"
    expect_eq25  D11  "ERR AP003 APP_DAY_NOT_APP: that account is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)" "UA sad(<a random uuid>, inbox 3/11)"
    expect_eq25  D12  "ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)" "UA sad(null, inbox 3/11)"
    expect_eq25  D13  "ERR AP004 APP_DAY_BAD_DAY: a change takes a shift over from another APP - name the shift and that APP (nothing was saved)" "UA's change naming the same APP twice: sad(U2, inbox 3/11, null, U2)"
    expect_eq25  D14  "ok added=1 source=scheduler vac=6/1-6/5:one/scheduler+3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office" "UA svac(U1, 2020-06-01 to 2020-06-05) - a past vacation (no past check on an add)"
    expect_eq25  D15  "ERR AV005 APP_VACATION_ON_SHIFT: probe shifts two holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)" "UA svac(U2, 3/3) over U2's inbox and probe-night 3/3"
    expect_eq25  D16  "ERR AP010 APP_DAY_VACATION: 3/19 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)" "UA sad(U1, inbox 3/19) - inside U1's vacation"
    expect_eq25  D17  "names=3 one=app two=app three=app" "UA app_call_names()"
    expect_eq25  D18  "updated=1 is_app=false" "UA sets is_app = false on U3"
    expect_eq25  D19  "ERR AP007 APP_DAY_STALE: 3/3 probe-night is already probe shifts two's shift - reload the calendar (nothing was saved)" "UA's change of probe-night 3/3 from U1 to U2 - U2 holds it already (perDay 2)"
    expect_eq25  D19s "3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app" "state of 3/3 after D19 (U1's row stays)"
    expect_dt25  F1   "ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is " " in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)" "U1 removes its 2020-06-01 to 06-05 vacation"
    expect_dt25  G1   "ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is " " in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)" "UC removes U1's 2020-06-01 to 06-05 vacation"
    expect_eq25  H1   "ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift" "U3 sad(null, inbox 3/13)"
    expect_eq25  H2   "ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation" "U3 svac(null, 3/24-3/26)"
    expect_eq25  H3   "3/6=inbox:three/app" "U3 reads 3/6 (its shift stays)"
    expect_eq25  E1   "names=3 one=app two=app three=former" "UA app_call_names()"
    expect_eq25  E2   "ok removed=1 vac=3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office" "UA removes U1's started vacation (the scheduler is exempt)"
    expect_eq25  E3   "ok removed=1 3/6=none" "UA clears the former APP's inbox 3/6 (AP003 binds adds only)"
    expect_eq25  E4   "ERR AV003 APP_VACATION_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)" "UA svac(U3, 3/24-3/26) - a former APP"
    expect_eq25  E5   "ERR AP003 APP_DAY_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)" "UA sad(U3, inbox 3/13) - a former APP"
    expect_err25 E6   23514 'new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"' "UA sets is_app = true on US (a surgeon)"
    expect_err25 E7   23514 'new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"' "UA sets is_app = true on UC (the coordinator)"
    expect_eq25  W1   "inserted 3/27=probe-gone:one/scheduler" "postgres writes U1 a row of a type the blob does not list (probe-gone, Thu 3/27)"
    expect_eq25  W2   "ERR AP009 APP_DAY_OVERLAP: 3/27 inbox overlaps 3/27 probe-gone - one APP holds one shift at a time (nothing was saved)" "U1 adds inbox 3/27 (the unlisted row counts as its whole day)"
    expect_eq25  W3   "ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/27 probe-gone - remove the shift first (nothing was saved)" "U1 svac 3/27 over it"
    expect_eq25  W4   "ok added=1 source=app" "U1 svac 3/28 (the whole day ends at midnight - touching, not overlapping)"
    expect_eq25  W5   "ok added=1 source=app" "U1 svac(null, 7031-03-03 to 7031-03-05) - a far-future typo (the minutes are bigint)"
    expect_eq25  W6   "ok added=1 3/31=inbox:one/app" "U1 adds inbox Mon 3/31 (AP010 reads the 7031 vacation)"
    expect_eq25  W7   "ERR AP010 APP_DAY_VACATION: 3/4 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)" "U1 adds inbox Fri 7031-03-04 (inside that vacation)"
    expect_eq25  W8   "ok added=1 3/10=inbox:one/app" "U1 adds inbox Thu 7031-03-10 (AP009 places it against U1's other shifts)"
    expect_eq25  W9   "ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/10 inbox - remove the shift first (nothing was saved)" "U1 svac 7031-03-10 over it"
    expect_err25 N1   42501 "permission denied for table app_call_days" "anon: select count(*) from app_call_days"
    expect_err25 N2   42501 "permission denied for table app_time_off" "anon: select count(*) from app_time_off"
    expect_err25 N3   42501 "permission denied for function app_call_names" "anon: app_call_names()"
    expect_err25 N4   42501 "permission denied for function save_app_days" "anon: sad(U2, inbox 3/13)"
    expect_err25 N5   42501 "permission denied for function save_app_vacations" "anon: svac(U2, 3/24-3/26)"
    expect_err25 N6   42501 "permission denied for function silvis_app_shift_types" "anon: silvis_app_shift_types('{}')"
    expect_eq25  N7   "ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift" "postgres, no signed-in user: sad(U2, inbox 3/13)"
    expect_eq25  N8   "ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation" "postgres, no signed-in user: svac(U2, 3/24-3/26)"
    expect_eq25  N9   "names=0" "postgres, no signed-in user: app_call_names()"
    expect_eq25  X1   "before=2/1 after=0/0 audit_kept=yes" "postgres deletes U2's auth user (U2 holds inbox and probe-night 3/3 and the vacation 3/27-3/28)"
    expect_err25 I1   42501 'new row violates row-level security policy for table "user_profiles"' "postgres deletes UV's profile; UV self-inserts with is_app = true"
    expect_eq25  I2   "ok is_app=false" "UV self-inserts (viewer, no is_app key)"
  fi
  # 25h. leftovers, by the probe's identity only (see the section comment)
  LEFTOVER25_SQL="select ((select count(*) from auth.users where email like 'probe-appshifts-%@example.test') + (select count(*) from public.audit_log where action in ('appdays.save', 'appvac.save') and detail->>'summary' like 'probe shifts %') + (select count(*) from public.call_schedule_data where id = 'main' and (data::text like '%probe-night%' or data::text like '%probe holiday%')))::int as tagged, (case when to_regclass('public.app_time_off') is null then 0 else (xpath('/row/n/text()', query_to_xml('select (select count(*) from public.app_call_days where day between ''2031-03-01'' and ''2031-03-31'' or day between ''7031-03-01'' and ''7031-03-31'' or day = ''2020-06-01'') + (select count(*) from public.app_time_off where (start_date <= ''2031-03-31'' and end_date >= ''2031-03-01'') or (start_date <= ''2020-06-30'' and end_date >= ''2020-06-01'')) as n', false, true, '')))[1]::text::int end) as in_window"
  r=$(q "$LEFTOVER25_SQL")
  rflat25=$(echo "$r" | tr -d ' \n')
  tagged25=$(echo "$rflat25" | grep -oE '"tagged":"?[0-9]+' | head -1 | tr -cd '0-9')
  win25=$(echo "$rflat25" | grep -oE '"in_window":"?[0-9]+' | head -1 | tr -cd '0-9')
  # how 25g ended: results = the sentinel (the probe ran its cases); setup = a PROBE_SETUP raise and no PROBE_RESULTS at all (its setup
  # block stopped before its first window row); none = neither (a setup error or cut-off output - nobody can tell)
  end25=none
  if echo "$out" | grep -q 'PROBE_RESULTS .*;END'; then end25=results
  elif ! echo "$out" | grep -q 'PROBE_RESULTS' && echo "$out" | grep -q 'PROBE_SETUP: '; then end25=setup; fi
  if [ -z "$tagged25" ] || [ -z "$win25" ]; then
    bad "APP shifts probe leftover count could not be read: $(echo "$r" | tr -d '\n' | head -c 200)"
  else
    if [ "$tagged25" = "0" ] && [ "$win25" = "0" ]; then
      ok "APP shifts probe persisted nothing (leftover count 0: auth.users probe-appshifts-* / audit_log appdays.save + appvac.save 'probe shifts ...' / no probe shift type or holiday in the blob / app_call_days in 2031-03, in 7031-03 or on 2020-06-01, app_time_off touching 2031-03 or 2020-06)"
    fi
    if [ "$tagged25" != "0" ]; then
      bad "APP shifts probe LEFT ROWS BEHIND (tagged=$tagged25 - rows only the probe writes): the batch did not run as one transaction. Clean up NOW, then report:"
      echo "      delete from public.audit_log where action in ('appdays.save', 'appvac.save') and detail->>'summary' like 'probe shifts %';"
      echo "      delete from auth.users where email like 'probe-appshifts-%@example.test';   -- profiles, their shifts and vacations cascade"
      echo "      select data #> '{groupRules,appShiftTypes}', data #> '{holidays,units,2031}' from public.call_schedule_data where id = 'main';   -- a probe type (probe-night ...) or the probe holiday there: ask Claude Code for the exact edit"
    fi
    if [ "$win25" != "0" ]; then
      if [ "$end25" = "results" ]; then
        bad "APP shifts probe LEFT ROWS BEHIND (in_window=$win25 - app_call_days / app_time_off rows in the probe window after a run that ran its cases): the batch did not run as one transaction. Review them before removing anything (an untagged probe row and a real APP shift or vacation look alike), then report:"
      elif [ "$end25" = "setup" ]; then
        echo "   25h: $win25 app_call_days / app_time_off row(s) sit in the probe window - the probe stopped at a PROBE_SETUP raise before writing any row in its window (25g), so this run wrote none of them (real rows, or an earlier run's leak: see any tagged rows above); review them before removing anything:"
      else
        echo "   25h: $win25 app_call_days / app_time_off row(s) sit in the probe window - the run reported neither PROBE_RESULTS nor PROBE_SETUP (25g), so whether the probe wrote them is unknown; review them before removing anything:"
      fi
      echo "      select * from public.app_call_days where day between '2031-03-01' and '2031-03-31' or day between '7031-03-01' and '7031-03-31' or day = '2020-06-01';"
      echo "      select * from public.app_time_off where (start_date <= '2031-03-31' and end_date >= '2031-03-01') or (start_date <= '2020-06-30' and end_date >= '2020-06-01');"
    fi
  fi
else
  echo "   SKIP 25g/25h (supabase CLI not linked at $WORKDIR)"
fi

echo
echo "RESULT: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

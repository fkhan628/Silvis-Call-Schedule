-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-03 (revision ad): the day cover (Faraz 12/3, Prompt 43: "Fierce is on call next week but he
-- is having someone cover the days and he will be on at night - can we make a way to do that in the app?").
-- REPORT-FIRST, NOT APPLIED (CLAUDE.md: it touches published schedule rows' table, a trigger every schedule write passes, the vacation
-- trigger and the call pay guard). Nothing in the repo applies it: Faraz runs his apply script (kept outside the repo) and pastes the
-- log back.
--
-- The decisions (Faraz 12/3): who covers the day part is one of the six - a roster id, checked like any primary pick, never a free-text
-- name. Counting: half each - the day counts 0.5 to the primary and 0.5 to the day cover, in Totals and in call pay. Hours: 7a-5p by
-- default, editable on each day; the primary keeps the rest of the 07:00 -> 07:00 shift. The scheduler sets a cover in the app's day
-- editor; nothing else sets one (Generate, the seed importer, a trade, a claim and the command-line tools never do).
--
-- The choice (least new machinery): three nullable columns on schedule_days, not a new table. A cover is a fact of the day's row - it
-- is read with the row (the calendar, the public page, every export), written with the row under the row's compare-and-swap version,
-- and cleared with the row's primary; a second table would need its own read policy, its own write path and a join in every reader.
-- schedule_days is anon-readable by design: the three columns hold a roster id and two clock times - no name, no contact data, no reason.
--
-- What changes:
--   (1) schedule_days gains day_cover_id text, day_cover_start time, day_cover_end time - all three null (no cover; every row today)
--       or all three set;
--   (2) three checks on the table:
--       schedule_days_day_cover_shape   - the three columns are all null or all set; the id is not empty; the day part lies inside the
--                                         calendar day: it starts at 07:00 or later (the shift's handoff), ends after it starts and
--                                         before midnight, both on a whole minute (the app's clock reads HH:MM);
--       schedule_days_day_cover_primary - a cover stands only beside a ROSTER primary: primary_id is set, external_cover is not, and
--                                         the cover is not the primary;
--       schedule_days_day_cover_backup  - the cover is not the day's backup;
--   (3) ONE new trigger function schedule_days_day_cover_guard() (plpgsql, security invoker, search_path pinned; it reads NEW and OLD
--       only) and its trigger schedule_days_day_cover_guard_trg BEFORE INSERT OR UPDATE on schedule_days, for every writer (the app's
--       row writes, apply_trade, claim_open_slot, the importer, the SQL editor):
--         - a cover goes with the primary it was arranged for: an UPDATE that moves primary_id on a row that has a cover CLEARS the
--           three columns, unless the same write changes the cover itself (a new cover id or new hours stand and are checked). A
--           write that only re-states the cover it found is not a change - the app sends such a change as two writes (the new primary
--           with the cover cleared, then the cover; helpers.js dayCoverWriteSteps);
--         - then, a row whose cover is its backup is refused: DAY_COVER_BACKUP (P0001) - before the check constraint, so the caller
--           reads the words (a trade or a claim that would make the cover the day's backup fails whole inside its function);
--   (4) time_off_no_call_conflict() is re-created: a vacation is also refused over a day the person COVERS (listed as "(day cover)").
--       The day BEFORE the range stays a primary-only block: a day cover ends the same day, by midnight. The message is byte for byte
--       today's when no cover day is involved; with one it says who changes a cover (the scheduler - a cover is not traded);
--   (5) call_pay_logs_guard() is re-created: PY002 also lets the day's COVER log a call-in (he holds half the primary day and is paid
--       half of it); every other line is the 2026-09-27 body byte for byte;
--   (6) three column comments, and a PostgREST schema-cache reload at the end.
-- No policy, grant, index, row or other function changes: schedule_days keeps its read and write policies (the scheduler writes rows;
-- a surgeon reaches the table only through apply_trade / claim_open_slot, which name no cover column), apply_trade and claim_open_slot
-- are untouched (the guard answers for them), the vacation guard (time_off_vacation_guard) is untouched and still fires after the
-- on-call trigger. sql/schema.sql mirrors every statement below (header revision ad, "report-first, NOT yet applied" until the record
-- step); test/schema.test.js pins it.
--
-- The refusals a caller can meet:
--   P0001 DAY_COVER_BACKUP: <id> is the day cover on <day> - a day cover is never also the backup (clear the cover or pick another backup)
--   23514 schedule_days_day_cover_shape / _primary / _backup (a check constraint; the app words each - index-source.html writeFailToast)
--   P0001 ON_CALL_CONFLICT: <id> is on call <MM/DD (primary | backup | day cover), ...>; <advice> before entering this vacation
--         advice = "trade those shifts" (no cover day - today's message), "ask the scheduler to change the day cover" (cover days
--         only), "trade those shifts (a day cover is changed by the scheduler)" (both)
--   PY002 PAY_NOT_PRIMARY (unchanged words): the person is neither the primary nor the day cover of the day
--
-- Who it binds. The guard and the checks: every writer, the scheduler and the service role included (the scheduler's remedy is to set
-- the cover again after a change of primary - the app's day editor says so before the save). The vacation refusal: everyone, like the
-- rest of time_off_no_call_conflict (the scheduler's remedy is to change the schedule first). PY002: every caller, as before.
--
-- Blast radius. Every schedule_days write now passes one more BEFORE trigger (it reads no table) and three more checks; a row without
-- a cover - every row there is until the scheduler sets one - behaves exactly as today, and so do apply_trade, claim_open_slot, the
-- importer and the tools. The live client that does not know the columns keeps working: it reads the rows it always read (three more
-- keys it ignores) and its writes name none of the three, so they leave a cover as they found it - except a write that moves the
-- primary of a covered day, which clears the cover here; such a day exists only once the Prompt 43 client has set one. The push and
-- the apply can go in either order: the Prompt 43 client enables its Day cover field only once the rows it reads carry day_cover_id,
-- and names the columns in a write only when a day has, or just lost, a cover. The edge functions (the calendar feeds, the daily
-- reminder, the office digest, the notices) read the columns they name and are unchanged: until their own ship they show a covered day
-- as its primary's whole day. The Davenport app reads schedule_days' holders only; its card counts a split day whole.
--
-- Apply live (Faraz, one command, from a clean checkout of the commit the script pins; the CLI dir linked to bzhsroegtagqhutbnsrp):
--   bash <run folder>/apply-day-cover.sh --dry-run      then      bash <run folder>/apply-day-cover.sh   (the script lives OUTSIDE the repo)
--   supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-12-03-day-cover.sql   (what it runs)
-- The CLI's -f runs the file as ONE implicit transaction; a failure anywhere changes nothing.
-- Order: 1. pre-check sql/probes/day-cover-precheck.sql (read-only; the gate row must read cols=0 checks=0 guard_fn=no guard_trg=no
-- vac_fn=old pay_fn=old, and the two bodies this file replaces must be the ones it was written from - whitespace aside); 2. the probe
-- BEFORE (PROBE_SETUP: schedule_days.day_cover_id is absent); 3. this file; 4. the gate after (cols=3 checks=3 guard_fn=yes
-- guard_trg=yes vac_fn=new pay_fn=new, the three bodies this file's, the facts row covered=0); 5. the probe AFTER (every case as its
-- header lists) and its leftovers (0 0 0); 6. the record step in docs/SCHEMA-REVIEW.md "2026-12-03 - the day cover"; 7. the client push
-- on Faraz's go (before or after this file - either order).
-- Re-running: idempotent (add column if not exists, drop constraint if exists + add, create or replace, drop trigger if exists +
-- create); the apply script refuses to re-run it anyway (its gate).
-- Rolling back (every cover is lost - export them first: select day, primary_id, day_cover_id, day_cover_start, day_cover_end from
-- public.schedule_days where day_cover_id is not null order by day;), in this order - the two functions FIRST, or every vacation
-- entry and call-in fails on the missing column:
--   re-create public.call_pay_logs_guard() from sql/migrations/2026-09-27-call-pay.sql (its body as applied) and
--   public.time_off_no_call_conflict() as sql/schema.sql held it before revision ad (git show 4719382:sql/schema.sql);
--   drop trigger if exists schedule_days_day_cover_guard_trg on public.schedule_days;
--   drop function if exists public.schedule_days_day_cover_guard();
--   alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;
--   alter table public.schedule_days drop constraint if exists schedule_days_day_cover_primary;
--   alter table public.schedule_days drop constraint if exists schedule_days_day_cover_shape;
--   alter table public.schedule_days drop column if exists day_cover_end, drop column if exists day_cover_start, drop column if exists day_cover_id;
--   notify pgrst, 'reload schema';
-- (the apply script's folder carries these as one file, rollback-day-cover.sql, with the two bodies written out). A rollback after the
-- client push only switches the feature off: the client reads rows without day_cover_id as "not there yet" - its Day cover field off, every
-- day whole again.
-- ============================================================================

-- (1) the three columns: all null = no cover (every row today)
alter table public.schedule_days add column if not exists day_cover_id    text;
alter table public.schedule_days add column if not exists day_cover_start time;
alter table public.schedule_days add column if not exists day_cover_end   time;

-- (2) the checks
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_shape;
alter table public.schedule_days add constraint schedule_days_day_cover_shape
  check ((day_cover_id is null and day_cover_start is null and day_cover_end is null)
      or (day_cover_id is not null and day_cover_id <> '' and day_cover_start is not null and day_cover_end is not null
          and day_cover_start >= time '07:00' and day_cover_start < day_cover_end and day_cover_end < time '24:00'
          and extract(second from day_cover_start) = 0 and extract(second from day_cover_end) = 0));
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_primary;
alter table public.schedule_days add constraint schedule_days_day_cover_primary
  check (day_cover_id is null or (primary_id is not null and external_cover is null and day_cover_id <> primary_id));
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;
alter table public.schedule_days add constraint schedule_days_day_cover_backup
  check (day_cover_id is null or backup_id is null or day_cover_id <> backup_id);

-- (3) the guard: a cover goes with the primary it was arranged for, and is never the day's backup
create or replace function public.schedule_days_day_cover_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  -- A write that moves the primary and leaves the cover as it found it: the cover is cleared. A write that changes the cover
  -- in the same statement (another id, other hours, or nulls) is the caller's own word and stands - the checks read it next.
  if tg_op = 'UPDATE'
     and old.day_cover_id is not null
     and new.primary_id is distinct from old.primary_id
     and new.day_cover_id is not distinct from old.day_cover_id
     and new.day_cover_start is not distinct from old.day_cover_start
     and new.day_cover_end is not distinct from old.day_cover_end then
    new.day_cover_id := null;
    new.day_cover_start := null;
    new.day_cover_end := null;
  end if;
  if new.day_cover_id is not null and new.backup_id is not null and new.day_cover_id = new.backup_id then
    raise exception 'DAY_COVER_BACKUP: % is the day cover on % - a day cover is never also the backup (clear the cover or pick another backup)', new.day_cover_id, new.day
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists schedule_days_day_cover_guard_trg on public.schedule_days;
create trigger schedule_days_day_cover_guard_trg
  before insert or update on public.schedule_days
  for each row execute function public.schedule_days_day_cover_guard();

-- (4) the vacation trigger: a day the person covers blocks the vacation too
create or replace function public.time_off_no_call_conflict() returns trigger
language plpgsql as $$
declare
  conflicts text;
  covers    integer;
  total     integer;
begin
  -- The range itself blocks both roles and (revision ad) a day the person covers. The day BEFORE the range blocks
  -- PRIMARY only: that shift ends 07:00 on the first vacation day (trailing edge, groupRules.dayBeforeRules) - a day
  -- cover ends the same day, by midnight.
  select string_agg(to_char(day, 'MM/DD') || ' (' || case when primary_id = new.person_id then 'primary' when backup_id = new.person_id then 'backup' else 'day cover' end || ')', ', ' order by day),
         count(*) filter (where primary_id is distinct from new.person_id and backup_id is distinct from new.person_id),
         count(*)
    into conflicts, covers, total
    from public.schedule_days
   where (day between new.start_date and new.end_date
          and (primary_id = new.person_id or backup_id = new.person_id or day_cover_id = new.person_id))
      or (day = new.start_date - 1 and primary_id = new.person_id);
  if conflicts is not null then
    raise exception 'ON_CALL_CONFLICT: % is on call %; % before entering this vacation', new.person_id, conflicts,
      case when covers = 0 then 'trade those shifts'
           when covers = total then 'ask the scheduler to change the day cover'
           else 'trade those shifts (a day cover is changed by the scheduler)' end
      using errcode = 'P0001';
  end if;
  return new;
end $$;

-- (5) the call pay guard: the day's cover logs his own call-ins (he holds half the primary day)
create or replace function public.call_pay_logs_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  today_c date := (now() at time zone 'America/Chicago')::date;
  others  numeric;
begin
  if public.silvis_is_coord() then
    raise exception 'PAY_READ_ONLY: the office reads call pay and writes none - a call-in is logged by the surgeon or the scheduler' using errcode = 'PY004';
  end if;
  if not public.silvis_pay_enabled(new.person_id) then
    raise exception 'PAY_STIPEND_OFF: % is not paid by the call stipend - no call-in is logged for him (switched off in Setup > Pay rates)', new.person_id using errcode = 'PY005';
  end if;
  if new.day > today_c then
    raise exception 'PAY_FUTURE: % is after today (%) in Central time - a call-in is logged once it happened', new.day, today_c using errcode = 'PY001';
  end if;
  -- revision ad: the day's cover holds half the primary day - his call-ins are logged like the primary's
  if not exists (select 1 from public.schedule_days d where d.day = new.day and (d.primary_id = new.person_id or d.day_cover_id = new.person_id)) then
    raise exception 'PAY_NOT_PRIMARY: % is not the primary on % - call pay is logged for the primary only', new.person_id, new.day using errcode = 'PY002';
  end if;
  -- one writer per person and day at a time: two concurrent call-ins cannot both pass the 24 h sum (read-then-write)
  perform pg_advisory_xact_lock(hashtext('call_pay:' || new.person_id || ':' || new.day::text));
  select coalesce(sum(l.hours), 0) into others
    from public.call_pay_logs l
   where l.person_id = new.person_id and l.day = new.day and l.id is distinct from new.id;
  if others + new.hours > 24 then
    raise exception 'PAY_HOURS_OVER: % already has % h logged on % - one call day holds at most 24 h', new.person_id, others, new.day using errcode = 'PY003';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(public.silvis_person_id(), auth.uid()::text, new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- (6) what the columns hold, and the API's schema cache
comment on column public.schedule_days.day_cover_id is 'Revision ad (Prompt 43, Faraz 12/3): the roster id of the surgeon who takes the DAY part of this day''s primary shift (null = no cover). Never the day''s primary or backup, and cleared when the primary changes (schedule_days_day_cover_guard). The day counts half to each of the two.';
comment on column public.schedule_days.day_cover_start is 'Revision ad: when the day cover starts, on the day''s own clock (07:00 or later - null without a cover).';
comment on column public.schedule_days.day_cover_end is 'Revision ad: when the day cover ends, the same day, after it starts and before midnight (null without a cover). The primary keeps the rest of the 07:00 to 07:00 shift.';

notify pgrst, 'reload schema';
-- applied 2026-12-04 14:34:24Z by hand (Claude Code through the linked CLI in agent mode - AI_AGENT set - on the instruction Faraz gave in chat that day, "you can do the apply"; repo HEAD 4dc864d on p43, the commit pushed to main that day; the pins of apply-day-cover.sh from 4dc864d - the three graded files and the rollback file, all matched; Claude Code ran the script with --dry-run only (20261204T143143Z: its steps 0-2, nothing applied), so its APPLY question was not used - the script was never run to it and was not changed, and the instruction in chat stood in for it; steps 3-6 were then run by hand, one at a time - the supabase db query command lines of the script typed by hand, its constants, row readers and probe grader lifted unchanged (its lines 108-146 and 294-413), the stop tests of steps 3-5 and the REST read of step 6 restated with the same expected values; the migration call ran 14:34:20Z - 14:34:24Z, exit 0); the body above this line is the applied file, sha256 de0363ad379e06ce7409891b18e3201f637ba2ff6d7f6ee89abcf5f15b704b83 - its header is the text as it ran (its "REPORT-FIRST, NOT APPLIED", "Faraz runs his apply script (kept outside the repo) and pastes the log back" and "NOT yet applied" predate the apply and the record step); test/schema.test.js pins the body by that sha256 and this line whole; the record is docs/SCHEMA-REVIEW.md "2026-12-03 - the day cover (revision ad)"

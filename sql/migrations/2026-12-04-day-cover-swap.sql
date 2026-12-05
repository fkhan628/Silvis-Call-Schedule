-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-04 (revision ae): the day cover, round 2 (Faraz 12/4, Prompt 44). Next week Philip covers
-- the day time (7a-5p) of three of Fierce's primary days and gets the stipend; Fierce covers the nights. On two of those days Philip is
-- also the day's backup, and Faraz's answer for them: "Fierce" backs up the day part. So:
--   (a) a day cover MAY be the day's backup - the two trade places for the day part: inside the cover's hours the cover is on primary
--       call and the primary backs him up; the rest of the 07:00 -> 07:00 shift the primary is primary and the cover backs him up;
--   (b) pay (Faraz 12/4: "Philip just gets stipend", "Fierce if called in"): the day cover is paid the whole stipend and nothing else,
--       so he logs no call-in - the day's call-ins are the primary's again, as before revision ad.
-- REPORT-FIRST, NOT APPLIED (CLAUDE.md: it changes the checks and the trigger every schedule write passes, and the call pay guard).
-- Nothing in the repo applies it: Faraz's go in chat, then the steps at the end of this header.
--
-- What changes:
--   (1) drop the check schedule_days_day_cover_backup (the cover is not the backup) - the other two checks stay as they are;
--   (2) schedule_days_day_cover_guard() is re-created without its DAY_COVER_BACKUP refusal; its other half - a write that moves the
--       primary and leaves the cover as it found it clears the cover - is revision ad's, byte for byte. The trigger is untouched;
--   (3) call_pay_logs_guard() is re-created as sql/migrations/2026-09-27-call-pay.sql applied it (the day's primary only), byte for
--       byte: the cover logs no call-in now (revision ad let him);
--   (4) the comment on day_cover_id, and a PostgREST schema-cache reload.
-- No column, policy, grant, index, row or other function changes. time_off_no_call_conflict() is revision ad's (a vacation over a day
-- the person covers is refused); apply_trade and claim_open_slot are untouched (a trade or a claim that would make a day's cover its
-- backup is refused in the app - rules.js holds-day-cover - and a primary they move still clears the cover through the guard).
--
-- Who it binds. (1) + (2): every writer of schedule_days - a row whose cover is its backup is now accepted (the scheduler's swap, set
-- in the app's day editor). (3): every caller of call_pay_logs - a call-in by the day's cover is refused PY002 as by anyone but the
-- primary. Before the apply (12/4 23:40Z read) no row has a cover that is its backup and no call-in was logged by a cover: the only
-- cover on file is 2026-12-10 (a future day - no call-in can be logged on it yet).
--
-- Blast radius. Nothing on file changes. A write that names the cover as the backup, refused today with DAY_COVER_BACKUP, passes. A
-- call-in by a day's cover, accepted today, is refused - none exists. THE ORDER: THIS APPLY FIRST, then the client push. The live
-- client of 2026.12.04a is safe against the applied database: it never makes a swap (its day editor never offers one) and a cover's
-- call-in from it is refused PY002 with its own words; its pay screens read the half-each rule until the Prompt 44 client is
-- pushed. The Prompt 44 client offers the swap as soon as it is live: against a database before this apply its save would be
-- refused only at the write - after the day editor's notices went out - and retried. Once a swap is on file, a page still on
-- 2026.12.04a or older reads that day without its cover: its day editor refuses to save the day, and its other writes of it (an
-- accepted Generate that replaces held slots, the holiday plan's accept, an Undo or a restore - the scheduler's own) send the
-- three cover columns as nulls. So every open page is refreshed to the new build (client_versions.main.min_version raised to it)
-- before the swaps are entered.
--
-- Apply live (one transaction; the Supabase SQL editor, the linked CLI or the Supabase connector's apply):
--   1. pre-check (read-only): sql/probes/day-cover-swap-precheck.sql - its gate row must read
--        backup_check=yes guard_refuses_backup=yes pay_cover=yes swap_rows=0 cover_logs=0 guard_md5=f6637e818e9915fe13439917c940ea43 pay_md5=816d0f821c4c52537f1f7c4f487e1181
--   2. this file;
--   3. the same pre-check after it - the gate row reads backup_check=no guard_refuses_backup=no pay_cover=no swap_rows=0 cover_logs=0 guard_md5=71ebac72d462f83ed953c1c57ef424d9 pay_md5=13f0229854235c27e4a8712beb0b9711;
--   4. the probe sql/probes/day-cover-swap-probe.sql (writes nothing - it ends in its own PROBE_RESULTS exception) - every case as its
--      header lists;
--   5. the record step in docs/SCHEMA-REVIEW.md "2026-12-04 - the day cover swap (revision ae)".
-- Re-running: idempotent (drop constraint if exists, create or replace).
-- Rolling back (only before a swap is saved - a row whose cover is its backup would fail the check):
--   alter table public.schedule_days add constraint schedule_days_day_cover_backup check (day_cover_id is null or backup_id is null or day_cover_id <> backup_id);
--   re-create schedule_days_day_cover_guard() and call_pay_logs_guard() from sql/migrations/2026-12-03-day-cover.sql (revision ad);
--   notify pgrst, 'reload schema';
--   After a rollback the Prompt 44 client offers the swap again and the database refuses it only at the write (after the editor's
--   notices), so no swap is set until this file is applied again.
-- ============================================================================

-- (1) the cover may be the day's backup
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;

-- (2) the guard: a cover goes with the primary it was arranged for (revision ad's), and no refusal of the backup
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
  -- revision ae (Faraz 12/4): the cover may be the day's backup - the two trade places for the day part (no refusal here any more)
  return new;
end $$;

-- (3) the call pay guard: the day's primary only (the 2026-09-27 body) - a day cover is paid the stipend and logs no call-in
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
  if not exists (select 1 from public.schedule_days d where d.day = new.day and d.primary_id = new.person_id) then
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

-- (4) what day_cover_id holds now, and the API's schema cache
comment on column public.schedule_days.day_cover_id is 'Revision ad (Prompt 43, Faraz 12/3) and ae (Prompt 44, 12/4): the roster id of the surgeon who takes the DAY part of this day''s primary shift (null = no cover). Never the day''s primary - when he is also its backup the two trade places for the day part (the primary backs him up in his hours). Cleared when the primary changes (schedule_days_day_cover_guard).';

notify pgrst, 'reload schema';
-- applied 2026-12-05 01:15:58Z by Claude Code through the Supabase connector (its SQL tool, execute_sql - the file's statements as ONE batch, so ONE transaction: checked first, a set_config(..., true) - local to its transaction - was still read by a later statement of the same batch), on Faraz's go in chat (12/4 19:14 CST, "Go ahead" - the plan it answered listed the apply, the push, the swaps and this record); repo HEAD 59d2291 on feat/day-cover-swap (committed 01:12:35Z, pushed to main after the apply - 01:33:33Z, live as 2026.12.04b); no apply script (revision ae has none - its steps are this header's); the call ran 01:15:42Z - 01:15:58Z; the pre-check read the BEFORE gate row above right before it and the AFTER gate row right after it, and the probe read all 13 cases as listed, leftovers 0 0 0; the body above this line is the file as committed at 59d2291, sha256 60668db98eae54471d065d1e6cb79826830da4866697d3b80ed1ad87cd570009 - its header is the text as it ran (its "REPORT-FIRST, NOT APPLIED" and "Nothing in the repo applies it" predate the apply and the record step); test/schema.test.js pins the body by that sha256 and this line whole; the record is docs/SCHEMA-REVIEW.md "2026-12-04 - the day cover swap (revision ae)"

-- ============================================================================
-- Silvis Call Schedule - day cover swap PROBE (2026-12-04, Faraz 12/4 - Prompt 44: a day cover may be the day's backup - the two trade
-- places for the day part - and the cover is paid the stipend only; sql/migrations/2026-12-04-day-cover-swap.sql, revision ae,
-- REPORT-FIRST; APPLIED 2026-12-05 01:15:58Z). Proves on the LIVE database, WITHOUT PERSISTING ANYTHING, that a row whose cover is its backup is accepted,
-- that the cover still goes with its primary, and that a call-in is the primary's alone again.
--
-- The mechanism of sql/probes/day-cover-probe.sql: run the whole file as ONE batch (the Management API / the linked CLI run it in a
-- single implicit transaction; no BEGIN/COMMIT here on purpose). Every case records its observation in a temp table and the LAST
-- statement raises an exception whose message carries the results ('PROBE_RESULTS P01=...;END'), so every row a case wrote rolls back.
-- BEFORE the migration the first block raises 'PROBE_SETUP: revision ae is not applied ...' (nothing else runs).
-- As run: the migration was applied 2026-12-05 01:15:58Z (schema.sql revision ae) - by Claude Code through the Supabase connector, on
-- Faraz's go in chat the evening of 12/4. Right after it and the pre-check, this file ran as ONE batch through the same connector and
-- read all 13 cases below as listed - in its PROBE_RESULTS exception, so nothing it wrote stayed; leftovers 0 0 0 where its fixtures
-- go (schedule_days, time_off, call_pay_logs). The record step turned this header APPLIED.
--
-- Fixtures: schedule_days rows on FAR-FUTURE days in 2031-04 and one PAST day, 2020-07-02; the setup refuses to run when schedule_days,
-- time_off or call_pay_logs already hold anything there. Four ids on no roster: probe-sw-a (the primary), probe-sw-b (a backup),
-- probe-sw-c (the day cover), probe-sw-d (someone else); rows carry source 'probe-swap', vacations and call-ins a note 'probe-swap'.
-- Everything runs as postgres with no signed-in user (request.jwt.claims '{}'). A check's refusal reads 'ERR 23514 <constraint>', any
-- other error 'ERR <SQLSTATE> <message>'; a state reads 'primary=<id|open> backup=<id|open> cover=<id HH:MM-HH:MM|none>'.
-- SWAP = primary a, backup c, cover c 07:00-17:00; COVERED = primary a, backup b, cover c 07:00-17:00.
--
-- Cases (AFTER the migration):
--   P01 the apply's picture                                   backup_check=no guard_refuses_backup=no pay_cover=no
--   S01 insert 4/01 SWAP                                       primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 07:00-17:00
--   S02 4/02 COVERED, the backup becomes the cover             primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 07:00-17:00
--   S03 4/03 SWAP, the primary moves to d (a trade's write)    primary=probe-sw-d backup=probe-sw-c cover=none
--   S04 4/04 SWAP, the backup moves to d                       primary=probe-sw-a backup=probe-sw-d cover=probe-sw-c 07:00-17:00
--   S05 4/05 SWAP, the cover is cleared (three nulls)          primary=probe-sw-a backup=probe-sw-c cover=none
--   S06 insert 4/06, the cover is the primary                  ERR 23514 schedule_days_day_cover_primary
--   S07 4/07 SWAP, the hours change to 08:00-16:00             primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 08:00-16:00
--   V01 c enters a vacation over 4/01 (the swap day)           ERR P0001 ON_CALL_CONFLICT: probe-sw-c is on call 04/01 (backup), trade those shifts before entering this vacation
--   Y01 a logs a 1.5 h call-in on 2020-07-02 (the primary)     ok
--   Y02 c logs one (the day cover)                             ERR PY002 PAY_NOT_PRIMARY: probe-sw-c is not the primary on 2020-07-02 - call pay is logged for the primary only
--   Y03 b logs one (the backup)                                ERR PY002 PAY_NOT_PRIMARY: probe-sw-b is not the primary on 2020-07-02 - call pay is logged for the primary only
--   Y04 2020-07-02 made a SWAP (backup c), then c logs         ERR PY002 PAY_NOT_PRIMARY: probe-sw-c is not the primary on 2020-07-02 - call pay is logged for the primary only
-- ============================================================================

create temp table probe_results (k text, v text);

-- ---------- setup: revision ae is applied, and nothing live sits where the fixtures go
do $$
begin
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.schedule_days'::regclass and c.conname = 'schedule_days_day_cover_backup') then
    raise exception 'PROBE_SETUP: revision ae is not applied (schedule_days_day_cover_backup still exists) - sql/migrations/2026-12-04-day-cover-swap.sql';
  end if;
  if exists (select 1 from public.schedule_days where day between '2031-04-01' and '2031-04-30' or day between '2020-07-01' and '2020-07-31')
     or exists (select 1 from public.time_off where start_date <= '2031-04-30' and end_date >= '2031-04-01')
     or exists (select 1 from public.call_pay_logs where day between '2020-07-01' and '2020-07-31') then
    raise exception 'PROBE_SETUP: live rows already sit in 2031-04 or 2020-07 (schedule_days / time_off / call_pay_logs) - the probe fixtures would collide';
  end if;
  perform set_config('request.jwt.claims', '{}', true);
end $$;

-- ---------- helpers (temporary; they go with the transaction)
create or replace function pg_temp.sw_state(p_day date) returns text language sql as $$
  select coalesce((select 'primary=' || coalesce(s.primary_id, 'open') || ' backup=' || coalesce(s.backup_id, 'open') || ' cover='
                          || coalesce(s.day_cover_id || ' ' || to_char(s.day_cover_start, 'HH24:MI') || '-' || to_char(s.day_cover_end, 'HH24:MI'), 'none')
                     from public.schedule_days s where s.day = p_day), 'no row');
$$;
create or replace function pg_temp.sw_try(p_key text, p_sql text, p_day date) returns void language plpgsql as $$
declare cn text;
begin
  begin
    execute p_sql;
    insert into probe_results values (p_key, case when p_day is null then 'ok' else pg_temp.sw_state(p_day) end);
  exception
    when check_violation then
      get stacked diagnostics cn = constraint_name;
      insert into probe_results values (p_key, 'ERR 23514 ' || coalesce(nullif(cn, ''), '(unnamed)'));
    when others then
      insert into probe_results values (p_key, 'ERR ' || sqlstate || ' ' || replace(sqlerrm, ';', ','));
  end;
end $$;
create or replace function pg_temp.sw_day(p_day date, p_backup text) returns void language sql as $$
  insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end)
  values (p_day, 'probe-sw-a', p_backup, 'probe-swap', 'probe-sw-c', '07:00', '17:00');
$$;

-- P01: the apply's picture
do $$ begin
  insert into probe_results values ('P01',
    'backup_check=' || case when exists (select 1 from pg_constraint c where c.conrelid = 'public.schedule_days'::regclass and c.conname = 'schedule_days_day_cover_backup') then 'yes' else 'no' end
    || ' guard_refuses_backup=' || case when pg_get_functiondef(to_regprocedure('public.schedule_days_day_cover_guard()')) like '%DAY_COVER_BACKUP%' then 'yes' else 'no' end
    || ' pay_cover=' || case when pg_get_functiondef(to_regprocedure('public.call_pay_logs_guard()')) like '%d.day_cover_id = new.person_id%' then 'yes' else 'no' end);
end $$;

-- S01-S07: the swap is a row like any other; the cover still goes with its primary
do $$ begin
  perform pg_temp.sw_try('S01', $q$select pg_temp.sw_day('2031-04-01', 'probe-sw-c')$q$, '2031-04-01');
  perform pg_temp.sw_day('2031-04-02', 'probe-sw-b');
  perform pg_temp.sw_try('S02', $q$update public.schedule_days set backup_id = 'probe-sw-c' where day = '2031-04-02'$q$, '2031-04-02');
  perform pg_temp.sw_day('2031-04-03'::date + i, 'probe-sw-c') from generate_series(0, 2) as g(i);
  perform pg_temp.sw_try('S03', $q$update public.schedule_days set primary_id = 'probe-sw-d' where day = '2031-04-03'$q$, '2031-04-03');
  perform pg_temp.sw_try('S04', $q$update public.schedule_days set backup_id = 'probe-sw-d' where day = '2031-04-04'$q$, '2031-04-04');
  perform pg_temp.sw_try('S05', $q$update public.schedule_days set day_cover_id = null, day_cover_start = null, day_cover_end = null where day = '2031-04-05'$q$, '2031-04-05');
  perform pg_temp.sw_try('S06', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-04-06', 'probe-sw-a', 'probe-sw-b', 'probe-swap', 'probe-sw-a', '07:00', '17:00')$q$, '2031-04-06');
  perform pg_temp.sw_day('2031-04-07', 'probe-sw-c');
  perform pg_temp.sw_try('S07', $q$update public.schedule_days set day_cover_start = '08:00', day_cover_end = '16:00' where day = '2031-04-07'$q$, '2031-04-07');
end $$;

-- V01: a vacation over a swap day (the on-call trigger, revision ad's, unchanged)
do $$ begin
  perform pg_temp.sw_try('V01', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-sw-c', '2031-04-01', '2031-04-01', 'probe-swap V01')$q$, null);
end $$;

-- Y01-Y04: a call-in is the day's primary's alone
do $$ begin
  perform pg_temp.sw_day('2020-07-02', 'probe-sw-b');
  perform pg_temp.sw_try('Y01', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-07-02', 'probe-sw-a', 1.5, 'probe-swap Y01')$q$, null);
  perform pg_temp.sw_try('Y02', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-07-02', 'probe-sw-c', 1, 'probe-swap Y02')$q$, null);
  perform pg_temp.sw_try('Y03', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-07-02', 'probe-sw-b', 1, 'probe-swap Y03')$q$, null);
  update public.schedule_days set backup_id = 'probe-sw-c' where day = '2020-07-02';
  perform pg_temp.sw_try('Y04', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-07-02', 'probe-sw-c', 1, 'probe-swap Y04')$q$, null);
end $$;

-- the results, as the message of an exception (everything above rolls back)
do $$ begin
  raise exception 'PROBE_RESULTS %;END', (select string_agg(k || '=' || v, ' | ' order by k) from probe_results);
end $$;

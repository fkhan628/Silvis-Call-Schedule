-- ============================================================================
-- Silvis Call Schedule - day cover PROBE (2026-12-03, Faraz 12/3 - Prompt 43: one of the six takes the day part of a primary day, the
-- primary keeps the night; sql/migrations/2026-12-03-day-cover.sql, revision ad, REPORT-FIRST; APPLIED 2026-12-04 14:34:24Z). Proves the three columns'
-- checks, the trigger schedule_days_day_cover_guard, the vacation trigger's day-cover refusal and the call pay guard's day-cover pass
-- on the LIVE database WITHOUT PERSISTING ANYTHING.
--
-- Same mechanism as the other probes: run the whole file as ONE batch through the linked Supabase CLI (the Management API runs it in
-- a single implicit transaction; there is no BEGIN/COMMIT here on purpose). Every case records its observation in a temp table and
-- the LAST statement raises an exception whose message carries the results ('PROBE_RESULTS A01=...;END' - the ';END' sentinel marks
-- where the CLI's own suffix begins), so the fixtures and every row a case wrote roll back. After every run the pre-check's row 5
-- (sql/probes/day-cover-precheck.sql) counts leftovers (must be 0 0 0).
--
--   supabase db query --linked --workdir <dir> -f <abs>/sql/probes/day-cover-probe.sql
--
-- BEFORE the migration the first block raises 'PROBE_SETUP: schedule_days.day_cover_id is absent ...' (nothing else runs). AFTER it
-- every case below must read as listed.
-- As run: the migration was applied 2026-12-04 14:34:24Z (schema.sql revision ad) - by hand by Claude Code on Faraz's instruction in
-- chat that day; Claude Code ran his apply script with --dry-run only and its steps 3-6 by hand, so its APPLY question was not used
-- (his instruction stood in for it). The probe read PROBE_SETUP (schedule_days.day_cover_id is absent) before it and all 43 cases
-- below as listed after it, leftovers 0 0 0 (the apply script's steps 2 and 5). This header was kept byte for byte as reviewed until
-- the apply (the script pinned the file's sha256); the record step turned it APPLIED.
--
-- Fixtures: schedule_days rows on FAR-FUTURE days in 2031-03 and one PAST day, 2020-06-02 (a call-in is logged only for a day that
-- has happened); no live day is touched - the setup refuses to run when schedule_days, time_off or call_pay_logs already hold
-- anything in 2031-03 or 2020-06. The holders are four ids that are on no roster - probe-dc-a (the primary), probe-dc-b (the backup),
-- probe-dc-c (the day cover), probe-dc-d (someone else); the rows carry source 'probe-daycover', the vacations and call-ins a note
-- starting 'probe-daycover'. Everything runs as postgres with no signed-in user (request.jwt.claims '{}'): the checks and the three
-- triggers bind every writer, so this is every writer's picture - the scheduler's row writes, apply_trade and claim_open_slot (plain
-- UPDATEs of primary_id / backup_id: cases G01, G04, G10 and C02 are their shapes), the importer and the SQL editor. The vacation
-- guard (at least 2 around) lets a session with no signed-in user through, so the V cases meet the on-call trigger alone.
-- A check constraint's refusal is recorded as 'ERR 23514 <constraint name>'; any other error as 'ERR <SQLSTATE> <message>' (';' in a
-- message becomes ','). A state reads 'primary=<id|open> backup=<id|open> cover=<id HH:MM-HH:MM|none>'.
-- Below: a / b / c / d = probe-dc-a / -b / -c / -d; COVERED = a day with primary a, backup b and cover c 07:00-17:00.
--
-- Cases (AFTER the migration):
--   P01 the apply's picture                                       cols=3 checks=3 guard_trg=yes guard_definer=f
--   A01 insert 3/03 COVERED                                       primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00
--   A02 insert 3/04, the cover id without hours                   ERR 23514 schedule_days_day_cover_shape
--   A03 insert 3/04, hours without a cover id                     ERR 23514 schedule_days_day_cover_shape
--   A04 insert 3/04, cover 06:59-17:00 (before the handoff)       ERR 23514 schedule_days_day_cover_shape
--   A05 insert 3/04, cover 17:00-17:00 (no length)                ERR 23514 schedule_days_day_cover_shape
--   A06 insert 3/04, cover 17:00-09:00 (ends before it starts)    ERR 23514 schedule_days_day_cover_shape
--   A07 insert 3/04, cover 07:00:30-17:00 (not a whole minute)    ERR 23514 schedule_days_day_cover_shape
--   A08 insert 3/04, cover 07:00-24:00 (midnight itself)          ERR 23514 schedule_days_day_cover_shape
--   A09 insert 3/04, an empty cover id                            ERR 23514 schedule_days_day_cover_shape
--   A10 insert 3/04, cover 07:00-23:59 (the widest day part)      primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-23:59
--   A11 insert 3/05, cover 12:30-13:15, no backup                 primary=probe-dc-a backup=open cover=probe-dc-c 12:30-13:15
--   B01 insert 3/06, a cover on an OPEN day                       ERR 23514 schedule_days_day_cover_primary
--   B02 insert 3/06, the cover is the primary                     ERR 23514 schedule_days_day_cover_primary
--   B03 insert 3/06, a cover beside an outside cover (no primary) ERR 23514 schedule_days_day_cover_primary
--   B04 insert 3/06, a cover, a primary AND an outside cover      ERR 23514 schedule_days_day_cover_primary
--   C01 insert 3/06, the cover is the backup                      ERR P0001 DAY_COVER_BACKUP: probe-dc-c is the day cover on 2031-03-06 - a day cover is never also the backup (clear the cover or pick another backup)
--   C02 update 3/03: the backup becomes the cover (a trade's or a claim's write)
--                                                                 ERR P0001 DAY_COVER_BACKUP: probe-dc-c is the day cover on 2031-03-03 - a day cover is never also the backup (clear the cover or pick another backup)
--   C03 3/03 after C02's refusal                                  primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00
--   G01 3/10 COVERED, the primary moves to d (a trade's write)    primary=probe-dc-d backup=probe-dc-b cover=none
--   G02 3/11 COVERED, the primary moves to d and the SAME write names a new cover (a)
--                                                                 primary=probe-dc-d backup=probe-dc-b cover=probe-dc-a 07:00-17:00
--   G03 3/12 COVERED, the primary moves to d and the same write re-states the cover it found
--                                                                 primary=probe-dc-d backup=probe-dc-b cover=none      (not a change: the app sends two writes)
--   G04 3/13 COVERED, the cover himself becomes the primary       primary=probe-dc-c backup=probe-dc-b cover=none      (he holds the whole day)
--   G05 3/14 COVERED, the day is opened (primary null)            primary=open backup=probe-dc-b cover=none
--   G06 3/15 COVERED, the backup moves to d                       primary=probe-dc-a backup=probe-dc-d cover=probe-dc-c 07:00-17:00
--   G07 3/16 COVERED, the hours change to 08:00-15:30             primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 08:00-15:30
--   G08 3/17 COVERED, a note and the version change               primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00
--   G09 3/18 COVERED, the primary moves to d and the same write changes the end to 18:00
--                                                                 primary=probe-dc-d backup=probe-dc-b cover=probe-dc-c 07:00-18:00
--   G10 3/19 COVERED, the primary moves to d and the cover becomes the backup in one write
--                                                                 primary=probe-dc-d backup=probe-dc-c cover=none      (cleared first, so no DAY_COVER_BACKUP)
--   G11 3/20 COVERED, an upsert (insert .. on conflict (day) do update) moves the primary to d
--                                                                 primary=probe-dc-d backup=probe-dc-b cover=none
--   G12 3/21 COVERED, the cover is cleared by hand (three nulls)  primary=probe-dc-a backup=probe-dc-b cover=none
--   V01 c enters a vacation 3/24-3/25 (he covers 3/24)            ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), ask the scheduler to change the day cover before entering this vacation
--   V02 c enters 3/25 (the day AFTER the day he covers)           ok      (the day before a vacation blocks the primary only)
--   V03 a enters 3/25 (he is primary 3/24, the day before)        ERR P0001 ON_CALL_CONFLICT: probe-dc-a is on call 03/24 (primary), trade those shifts before entering this vacation
--   V04 c enters 3/24-3/26 (cover 3/24, backup 3/26)              ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), 03/26 (backup), trade those shifts (a day cover is changed by the scheduler) before entering this vacation
--   V05 b enters 3/24 (he is backup that day)                     ERR P0001 ON_CALL_CONFLICT: probe-dc-b is on call 03/24 (backup), trade those shifts before entering this vacation
--   V06 c's V02 vacation is widened to 3/24-3/25 (an update)      ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), ask the scheduler to change the day cover before entering this vacation
--   V07 d enters 3/24-3/26 (he holds nothing there)               ok
--   Y01 c logs a 2 h call-in on 2020-06-02 (he covers it)         ok
--   Y02 a logs a 1.5 h call-in the same day (the primary)         ok
--   Y03 b logs one (the backup)                                   ERR PY002 PAY_NOT_PRIMARY: probe-dc-b is not the primary on 2020-06-02 - call pay is logged for the primary only
--   Y04 the day's primary moves to d (the cover is cleared), then c logs again
--                                                                 ERR PY002 PAY_NOT_PRIMARY: probe-dc-c is not the primary on 2020-06-02 - call pay is logged for the primary only
--   Y05 c's Y01 call-in after Y04                                 rows=1      (a call-in already logged stays on record; the pay model counts it for nobody)
-- ============================================================================

create temp table probe_results (k text, v text);

-- ---------- setup: the migration is applied, and nothing live sits where the fixtures go
do $$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.schedule_days'::regclass and a.attname = 'day_cover_id' and a.attnum > 0 and not a.attisdropped) then
    raise exception 'PROBE_SETUP: schedule_days.day_cover_id is absent - sql/migrations/2026-12-03-day-cover.sql is not applied';
  end if;
  if exists (select 1 from public.schedule_days where day between '2031-03-01' and '2031-03-31' or day between '2020-06-01' and '2020-06-30')
     or exists (select 1 from public.time_off where start_date <= '2031-03-31' and end_date >= '2031-03-01')
     or exists (select 1 from public.call_pay_logs where day between '2020-06-01' and '2020-06-30') then
    raise exception 'PROBE_SETUP: live rows already sit in 2031-03 or 2020-06 (schedule_days / time_off / call_pay_logs) - the probe fixtures would collide';
  end if;
  if exists (select 1 from public.schedule_days where primary_id like 'probe-dc-%' or backup_id like 'probe-dc-%' or day_cover_id like 'probe-dc-%')
     or exists (select 1 from public.time_off where person_id like 'probe-dc-%')
     or exists (select 1 from public.call_pay_logs where person_id like 'probe-dc-%') then
    raise exception 'PROBE_SETUP: rows of an earlier probe run are still there (probe-dc-* ids) - clean them up first';
  end if;
  perform set_config('request.jwt.claims', '{}', true);
end $$;

-- ---------- helpers (temporary; they go with the transaction)
create or replace function pg_temp.dc_state(p_day date) returns text language sql as $$
  select coalesce((select 'primary=' || coalesce(s.primary_id, 'open') || ' backup=' || coalesce(s.backup_id, 'open') || ' cover='
                          || coalesce(s.day_cover_id || ' ' || to_char(s.day_cover_start, 'HH24:MI') || '-' || to_char(s.day_cover_end, 'HH24:MI'), 'none')
                     from public.schedule_days s where s.day = p_day), 'no row');
$$;
-- run one statement and record what happened: 'ok' (p_day null) or the day's state after it, else the refusal
create or replace function pg_temp.dc_try(p_key text, p_sql text, p_day date) returns void language plpgsql as $$
declare cn text;
begin
  begin
    execute p_sql;
    insert into probe_results values (p_key, case when p_day is null then 'ok' else pg_temp.dc_state(p_day) end);
  exception
    when check_violation then
      get stacked diagnostics cn = constraint_name;
      insert into probe_results values (p_key, 'ERR 23514 ' || coalesce(nullif(cn, ''), '(unnamed)'));
    when others then
      insert into probe_results values (p_key, 'ERR ' || sqlstate || ' ' || replace(sqlerrm, ';', ','));
  end;
end $$;
-- a COVERED fixture day: primary a, backup b, cover c 07:00-17:00
create or replace function pg_temp.dc_covered(p_day date) returns void language sql as $$
  insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end)
  values (p_day, 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '07:00', '17:00');
$$;

-- P01: the apply's picture
do $$ declare n_cols int; n_checks int; trg boolean; def boolean; begin
  begin
    select count(*) into n_cols from pg_attribute a
     where a.attrelid = 'public.schedule_days'::regclass and a.attnum > 0 and not a.attisdropped and a.attname in ('day_cover_id', 'day_cover_start', 'day_cover_end');
    select count(*) into n_checks from pg_constraint c
     where c.conrelid = 'public.schedule_days'::regclass and c.contype = 'c'
       and c.conname in ('schedule_days_day_cover_shape', 'schedule_days_day_cover_primary', 'schedule_days_day_cover_backup');
    select exists (select 1 from pg_trigger t where t.tgrelid = 'public.schedule_days'::regclass and t.tgname = 'schedule_days_day_cover_guard_trg' and not t.tgisinternal) into trg;
    select p.prosecdef into def from pg_proc p where p.oid = to_regprocedure('public.schedule_days_day_cover_guard()');
    insert into probe_results values ('P01', 'cols=' || n_cols || ' checks=' || n_checks || ' guard_trg=' || case when trg then 'yes' else 'no' end
      || ' guard_definer=' || case when def is null then 'none' when def then 't' else 'f' end);
  exception when others then insert into probe_results values ('P01', 'ERR ' || sqlstate || ' ' || replace(sqlerrm, ';', ',')); end;
end $$;

-- A01-A11: the shape of a cover (inserts)
do $$ begin
  perform pg_temp.dc_try('A01', $q$select pg_temp.dc_covered('2031-03-03')$q$, '2031-03-03');
  perform pg_temp.dc_try('A02', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c')$q$, '2031-03-04');
  perform pg_temp.dc_try('A03', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', '07:00', '17:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A04', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '06:59', '17:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A05', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '17:00', '17:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A06', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '17:00', '09:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A07', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '07:00:30', '17:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A08', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '07:00', '24:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A09', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', '', '07:00', '17:00')$q$, '2031-03-04');
  perform pg_temp.dc_try('A10', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-04', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '07:00', '23:59')$q$, '2031-03-04');
  perform pg_temp.dc_try('A11', $q$insert into public.schedule_days (day, primary_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-05', 'probe-dc-a', 'probe-daycover', 'probe-dc-c', '12:30', '13:15')$q$, '2031-03-05');
end $$;

-- B01-B04: a cover stands only beside a roster primary, and is not the primary
do $$ begin
  perform pg_temp.dc_try('B01', $q$insert into public.schedule_days (day, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-06', 'probe-dc-b', 'probe-daycover', 'probe-dc-c', '07:00', '17:00')$q$, '2031-03-06');
  perform pg_temp.dc_try('B02', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-06', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'probe-dc-a', '07:00', '17:00')$q$, '2031-03-06');
  perform pg_temp.dc_try('B03', $q$insert into public.schedule_days (day, backup_id, source, external_cover, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-06', 'probe-dc-b', 'probe-daycover', 'Probe Outside', 'probe-dc-c', '07:00', '17:00')$q$, '2031-03-06');
  perform pg_temp.dc_try('B04', $q$insert into public.schedule_days (day, primary_id, backup_id, source, external_cover, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-06', 'probe-dc-a', 'probe-dc-b', 'probe-daycover', 'Probe Outside', 'probe-dc-c', '07:00', '17:00')$q$, '2031-03-06');
end $$;

-- C01-C03: the cover is never the backup (the guard's own words, before the check)
do $$ begin
  perform pg_temp.dc_try('C01', $q$insert into public.schedule_days (day, primary_id, backup_id, source, day_cover_id, day_cover_start, day_cover_end) values ('2031-03-06', 'probe-dc-a', 'probe-dc-c', 'probe-daycover', 'probe-dc-c', '07:00', '17:00')$q$, '2031-03-06');
  perform pg_temp.dc_try('C02', $q$update public.schedule_days set backup_id = 'probe-dc-c' where day = '2031-03-03'$q$, '2031-03-03');
  insert into probe_results values ('C03', pg_temp.dc_state('2031-03-03'));
end $$;

-- G01-G12: the cover goes with the primary it was arranged for
do $$ begin
  perform pg_temp.dc_covered('2031-03-10'::date + i) from generate_series(0, 11) as g(i);
  perform pg_temp.dc_try('G01', $q$update public.schedule_days set primary_id = 'probe-dc-d' where day = '2031-03-10'$q$, '2031-03-10');
  perform pg_temp.dc_try('G02', $q$update public.schedule_days set primary_id = 'probe-dc-d', day_cover_id = 'probe-dc-a' where day = '2031-03-11'$q$, '2031-03-11');
  perform pg_temp.dc_try('G03', $q$update public.schedule_days set primary_id = 'probe-dc-d', day_cover_id = 'probe-dc-c', day_cover_start = '07:00', day_cover_end = '17:00' where day = '2031-03-12'$q$, '2031-03-12');
  perform pg_temp.dc_try('G04', $q$update public.schedule_days set primary_id = 'probe-dc-c' where day = '2031-03-13'$q$, '2031-03-13');
  perform pg_temp.dc_try('G05', $q$update public.schedule_days set primary_id = null where day = '2031-03-14'$q$, '2031-03-14');
  perform pg_temp.dc_try('G06', $q$update public.schedule_days set backup_id = 'probe-dc-d' where day = '2031-03-15'$q$, '2031-03-15');
  perform pg_temp.dc_try('G07', $q$update public.schedule_days set day_cover_start = '08:00', day_cover_end = '15:30' where day = '2031-03-16'$q$, '2031-03-16');
  perform pg_temp.dc_try('G08', $q$update public.schedule_days set note = 'probe-daycover note', version = version + 1 where day = '2031-03-17'$q$, '2031-03-17');
  perform pg_temp.dc_try('G09', $q$update public.schedule_days set primary_id = 'probe-dc-d', day_cover_end = '18:00' where day = '2031-03-18'$q$, '2031-03-18');
  perform pg_temp.dc_try('G10', $q$update public.schedule_days set primary_id = 'probe-dc-d', backup_id = 'probe-dc-c' where day = '2031-03-19'$q$, '2031-03-19');
  perform pg_temp.dc_try('G11', $q$insert into public.schedule_days (day, primary_id, backup_id, source) values ('2031-03-20', 'probe-dc-d', 'probe-dc-b', 'probe-daycover') on conflict (day) do update set primary_id = excluded.primary_id, backup_id = excluded.backup_id, source = excluded.source$q$, '2031-03-20');
  perform pg_temp.dc_try('G12', $q$update public.schedule_days set day_cover_id = null, day_cover_start = null, day_cover_end = null where day = '2031-03-21'$q$, '2031-03-21');
end $$;

-- V01-V07: a vacation over a day the person covers (the on-call trigger; the day before stays a primary-only block)
do $$ begin
  perform pg_temp.dc_covered('2031-03-24');
  insert into public.schedule_days (day, primary_id, backup_id, source) values ('2031-03-26', 'probe-dc-a', 'probe-dc-c', 'probe-daycover');
  perform pg_temp.dc_try('V01', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-c', '2031-03-24', '2031-03-25', 'probe-daycover V01')$q$, null);
  perform pg_temp.dc_try('V02', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-c', '2031-03-25', '2031-03-25', 'probe-daycover V02')$q$, null);
  perform pg_temp.dc_try('V03', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-a', '2031-03-25', '2031-03-25', 'probe-daycover V03')$q$, null);
  perform pg_temp.dc_try('V04', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-c', '2031-03-24', '2031-03-26', 'probe-daycover V04')$q$, null);
  perform pg_temp.dc_try('V05', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-b', '2031-03-24', '2031-03-24', 'probe-daycover V05')$q$, null);
  perform pg_temp.dc_try('V06', $q$update public.time_off set start_date = '2031-03-24' where person_id = 'probe-dc-c' and note = 'probe-daycover V02'$q$, null);
  perform pg_temp.dc_try('V07', $q$insert into public.time_off (person_id, start_date, end_date, note) values ('probe-dc-d', '2031-03-24', '2031-03-26', 'probe-daycover V07')$q$, null);
end $$;

-- Y01-Y05: the day's cover logs his own call-ins; nobody else but the primary does
do $$ begin
  perform pg_temp.dc_covered('2020-06-02');
  perform pg_temp.dc_try('Y01', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-06-02', 'probe-dc-c', 2, 'probe-daycover Y01')$q$, null);
  perform pg_temp.dc_try('Y02', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-06-02', 'probe-dc-a', 1.5, 'probe-daycover Y02')$q$, null);
  perform pg_temp.dc_try('Y03', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-06-02', 'probe-dc-b', 1, 'probe-daycover Y03')$q$, null);
  update public.schedule_days set primary_id = 'probe-dc-d' where day = '2020-06-02';
  perform pg_temp.dc_try('Y04', $q$insert into public.call_pay_logs (day, person_id, hours, note) values ('2020-06-02', 'probe-dc-c', 1, 'probe-daycover Y04')$q$, null);
  insert into probe_results values ('Y05', 'rows=' || (select count(*) from public.call_pay_logs where day = '2020-06-02' and person_id = 'probe-dc-c'));
end $$;

-- ---------- report + ROLL BACK EVERYTHING (this raise aborts the batch's transaction)
do $$ declare msg text; begin
  select string_agg(k || '=' || v, ';' order by k) into msg from probe_results;
  raise exception 'PROBE_RESULTS %;END', coalesce(msg, '(no results)');
end $$;

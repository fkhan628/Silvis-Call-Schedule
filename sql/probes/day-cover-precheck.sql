-- ============================================================================
-- Silvis Call Schedule - day cover PRE-CHECK (2026-12-03, revision ad; sql/migrations/2026-12-03-day-cover.sql, REPORT-FIRST;
-- APPLIED 2026-12-04 14:34:24Z). READ-ONLY: one SELECT, nothing is written, locked or changed. Run it BEFORE the apply and again right after it (Faraz's
-- apply script, kept outside the repo, does both): row 1 is the gate, row 2 the bodies and row 3 the triggers the script compares,
-- row 4 the facts for the record (never a stop before the apply; right after it covered must read 0) and row 5 must read 0 three
-- times - before the apply and after every probe run.
-- As run (2026-12-04, by Claude Code on Faraz's instruction in chat - before the apply through the apply script's --dry-run and once
-- more by hand, after it by hand): before the apply row 1 read cols=0 checks=0 guard_fn=no guard_trg=no vac_fn=old pay_fn=old and row 2 the two
-- recorded bodies, exact and whitespace-normalised; right after it (applied 14:34:24Z) row 1 read cols=3 checks=3 guard_fn=yes
-- guard_trg=yes vac_fn=new pay_fn=new and row 2 the migration file's three bodies (all six md5); row 3 schedule_days=(none) before and
-- schedule_days=schedule_days_day_cover_guard_trg after, time_off's two triggers both times; row 4 the same both times - rows=203
-- covered=0 covered_from_today=0 outside_cover=1 (its vacation and call-in counts stay in the apply log); row 5 0 0 0 before, after
-- and after the probe - docs/SCHEMA-REVIEW.md "2026-12-03 - the day cover (revision ad)" quotes them. This header was kept byte for
-- byte as reviewed until the apply (the apply script pinned its sha256); the record step turned it APPLIED.
--
--   supabase db query --linked --workdir <dir> -o json -f <abs>/sql/probes/day-cover-precheck.sql
--
-- It reads the three columns through to_jsonb(row), so the SAME statement runs before the apply (the columns are absent) and after it.
-- Columns: ord, section, role, detail - ordered by ord, role (catalog facts, roster ids, dates, clock times and counts only: no name,
-- no email, no note):
--   1 objects    cols=<0-3> checks=<0-3> guard_fn=<yes|no> guard_trg=<yes|no> vac_fn=<old|new|none> pay_fn=<old|new|none> - the apply
--                gate: cols = how many of day_cover_id / day_cover_start / day_cover_end schedule_days has; checks = how many of its
--                check constraints are named schedule_days_day_cover_*; vac_fn / pay_fn = whether time_off_no_call_conflict() and
--                call_pay_logs_guard() read day_cover_id (new) or not (old). Before the apply it reads cols=0 checks=0 guard_fn=no
--                guard_trg=no vac_fn=old pay_fn=old, after it cols=3 checks=3 guard_fn=yes guard_trg=yes vac_fn=new pay_fn=new
--   2 bodies     guard=<md5|none> vac=<md5|none> pay=<md5|none> guard_ws=<md5|none> vac_ws=<md5|none> pay_ws=<md5|none> - md5 of each
--                body as the database holds it, then the same with every run of whitespace read as one space and the ends trimmed
--                (_ws). After the apply the first three read the migration file's bodies exactly (the apply script derives them
--                from the file and compares). Before it the script compares vac_ws and pay_ws with the bodies the migration
--                replaces (time_off_no_call_conflict has stood since 2026-09-22 and may have been pasted with other line endings;
--                a body that differs in more than whitespace stops the apply - the new body would silently drop the difference)
--   3 triggers   schedule_days=<its triggers in firing (name) order, or (none)> time_off=<the same for time_off> (before the apply
--                schedule_days has none; after it schedule_days_day_cover_guard_trg; time_off's two are unchanged)
--   4 facts      one summary row (role '') rows=<n> covered=<n> covered_from_today=<n> (schedule_days rows, those with a day cover,
--                and those today or later in Central time) outside_cover=<n> (rows with an external cover - a day cover never stands
--                beside one) vacations=<n> call_ins=<n>, then one row per covered day, role = <day>, detail primary=<roster id>
--                backup=<roster id|open> cover=<roster id> hours=<HH:MM-HH:MM> locked=<yes|no> (the primary's lock)
--   5 leftovers  schedule_days=<n> time_off=<n> call_pay_logs=<n> - what a run of sql/probes/day-cover-probe.sql left behind (its
--                fixtures carry the ids probe-dc-a .. probe-dc-d): 0 0 0 before the apply and after every probe run, else the
--                probe did not roll back - stop and clean up
-- ============================================================================
with objects as (
  select 1 as ord, 'objects'::text as section, ''::text as role,
         'cols=' || (select count(*) from pg_attribute a
                      where a.attrelid = 'public.schedule_days'::regclass and a.attnum > 0 and not a.attisdropped
                        and a.attname in ('day_cover_id', 'day_cover_start', 'day_cover_end'))
      || ' checks=' || (select count(*) from pg_constraint c
                         where c.conrelid = 'public.schedule_days'::regclass and c.contype = 'c' and c.conname like 'schedule\_days\_day\_cover\_%')
      || ' guard_fn=' || case when to_regprocedure('public.schedule_days_day_cover_guard()') is null then 'no' else 'yes' end
      || ' guard_trg=' || case when exists (select 1 from pg_trigger t where t.tgrelid = 'public.schedule_days'::regclass
                                             and t.tgname = 'schedule_days_day_cover_guard_trg' and not t.tgisinternal) then 'yes' else 'no' end
      || ' vac_fn=' || coalesce((select case when p.prosrc like '%day_cover_id%' then 'new' else 'old' end
                                   from pg_proc p where p.oid = to_regprocedure('public.time_off_no_call_conflict()')), 'none')
      || ' pay_fn=' || coalesce((select case when p.prosrc like '%day_cover_id%' then 'new' else 'old' end
                                   from pg_proc p where p.oid = to_regprocedure('public.call_pay_logs_guard()')), 'none') as detail
),
bodies as (
  select 2 as ord, 'bodies'::text as section, ''::text as role,
         'guard=' || coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.schedule_days_day_cover_guard()')), 'none')
      || ' vac=' || coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.time_off_no_call_conflict()')), 'none')
      || ' pay=' || coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.call_pay_logs_guard()')), 'none')
      || ' guard_ws=' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.schedule_days_day_cover_guard()')), 'none')
      || ' vac_ws=' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.time_off_no_call_conflict()')), 'none')
      || ' pay_ws=' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.call_pay_logs_guard()')), 'none') as detail
),
triggers as (
  select 3 as ord, 'triggers'::text as section, ''::text as role,
         'schedule_days=' || coalesce((select string_agg(t.tgname::text, ',' order by t.tgname) from pg_trigger t
                                        where t.tgrelid = 'public.schedule_days'::regclass and not t.tgisinternal), '(none)')
      || ' time_off=' || coalesce((select string_agg(t.tgname::text, ',' order by t.tgname) from pg_trigger t
                                    where t.tgrelid = 'public.time_off'::regclass and not t.tgisinternal), '(none)') as detail
),
days as (
  select d.day, d.primary_id, d.backup_id, d.primary_locked, d.external_cover,
         to_jsonb(d) ->> 'day_cover_id' as cover_id,
         left(to_jsonb(d) ->> 'day_cover_start', 5) as cover_start,
         left(to_jsonb(d) ->> 'day_cover_end', 5) as cover_end
    from public.schedule_days d
),
facts_sum as (
  select 4 as ord, 'facts'::text as section, ''::text as role,
         'rows=' || (select count(*) from days)
      || ' covered=' || (select count(*) from days where cover_id is not null)
      || ' covered_from_today=' || (select count(*) from days where cover_id is not null and day >= (now() at time zone 'America/Chicago')::date)
      || ' outside_cover=' || (select count(*) from days where external_cover is not null)
      || ' vacations=' || (select count(*) from public.time_off)
      || ' call_ins=' || (select count(*) from public.call_pay_logs) as detail
),
facts_rows as (
  select 4 as ord, 'facts'::text as section, x.day::text as role,
         'primary=' || coalesce(x.primary_id, 'open') || ' backup=' || coalesce(x.backup_id, 'open') || ' cover=' || x.cover_id
      || ' hours=' || coalesce(x.cover_start, '?') || '-' || coalesce(x.cover_end, '?')
      || ' locked=' || case when x.primary_locked then 'yes' else 'no' end as detail
    from days x
   where x.cover_id is not null
),
leftovers as (
  select 5 as ord, 'leftovers'::text as section, ''::text as role,
         'schedule_days=' || (select count(*) from days
                               where primary_id like 'probe-dc-%' or backup_id like 'probe-dc-%' or cover_id like 'probe-dc-%')
      || ' time_off=' || (select count(*) from public.time_off o where o.person_id like 'probe-dc-%')
      || ' call_pay_logs=' || (select count(*) from public.call_pay_logs l where l.person_id like 'probe-dc-%') as detail
)
select ord, section, role, detail from objects
union all select ord, section, role, detail from bodies
union all select ord, section, role, detail from triggers
union all select ord, section, role, detail from facts_sum
union all select ord, section, role, detail from facts_rows
union all select ord, section, role, detail from leftovers
order by ord, role;

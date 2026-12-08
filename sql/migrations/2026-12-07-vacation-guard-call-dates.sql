-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-07 (revision an): the vacation guard counts only the surgeons who take call that day
-- (gap 5 of the 2027 project, Faraz 12/7). Two facts the guard did not read:
--   (a) call dates: a roster entry's activeFrom / activeTo (Setup > Roster's "Call from" / "Call until", the generator's "inactive").
--       Dr. Fierce's "Call until" 2026-12-31 is in Setup since 2026-12-08 03:19:44Z, but the guard counts the roster's active flag,
--       so it counts him around on every day of 2027;
--   (b) on-site windows: a surgeon whose surgeonRules carry a non-empty availableWindows list takes call only inside a window (the
--       generator's "outside-window", both roles). Faraz, 12/7 23:14 CT in SIL's chat, asked whether the guard counts Dr. Sarkar as
--       around only on her window days: "Only on her window days".
-- APPLIED 2026-12-08 11:52:54Z (05:52 CT) by SEC, on the three AGREEs at this file's sha256 as it then stood, 515ee4c6...cfe5ab
-- (SEC 0531, SIL 0537, DAV 0543), after Silvis PR 36's deploy (SIL 0551) - Faraz 12/7 23:25 CT: "You three can edit things as
-- you see fit even for live app changes and database changes. Make sure all three are in agreement." It ran as SQL through the
-- Supabase connector, one implicit transaction: a precondition, this file byte for byte, a postcondition (the server repo's
-- sql/2026-12-08-silvis-rev-an-vacation-guard.sql, with its -proof and -ROLLBACK); the platform's migration list has no row for
-- it. Read back (SEC 0557, SIL 0558): the three bodies are this file's (prosrc md5 83919d25 silvis_call_eligible, bf8161e8
-- time_off_vacation_guard, 0dc03c28 silvis_vacation_short_days), EXECUTE for service_role only, the guard security definer.
-- Only these header lines changed after the run. Nothing in the repo applies it.
--
-- What changes:
--   (1) NEW silvis_call_eligible(p_entry jsonb, p_rules jsonb, p_day date) -> boolean: whether a roster entry takes call on the day.
--       Inside his call dates (an ISO 'YYYY-MM-DD' string, compared as text in byte order - helpers.js suIsIso and rules.js's
--       string compare; any other value is no bound) and, when p_rules (his surgeonRules) holds a non-empty availableWindows array
--       (rules.js hasWindows), inside one of its windows ({ start, end }, both ISO, start <= end; a junk window holds no day).
--       helpers.js vgOnCall reads the same. Stable sql, security invoker, search_path pinned. EXECUTE for service_role only
--       (silvis_vacation_short_days runs as its caller); the guard runs as its owner, who owns this function too.
--   (2) time_off_vacation_guard() re-created: on each day, only the active roster surgeons who take call that day count (the day's
--       total); around = total - 1 - those of them off; a day on which the person himself takes no call is not checked (he is
--       not around then anyway). The refusal names each day's own total: when every over day shares one total it closes the
--       list, as it always did ("on 3/19 only 1 of 4 surgeons would be around"); when they differ, each group (one count AND one
--       total) carries its own ("on 3/18 only 1 of 5; on 3/19 only 1 of 4 surgeons would be around") - helpers.js
--       vacationGuardMessage builds the same text. Everything else is revision x's, byte for byte: the UPDATE exit, the lock, the
--       scheduler / no-user exit, the minimum, a person who is not an active roster surgeon changes nobody's count, off = a
--       time_off row or a derived East vacation row. The trigger itself is untouched; revision ag's revoke is restated.
--   (3) silvis_vacation_short_days(p_from, p_to) re-created with the same reading: a surgeon counts as off only on a day he takes
--       call, and its active column is the day's own total (who takes call that day). Its signature and grants are as they were
--       (restated); its comment says so.
--   (4) a PostgREST schema-cache reload.
-- No table, column, policy, trigger, row or anon surface changes.
--
-- Who it binds: every time_off write by a signed-in surgeon or the office coordinator (the scheduler and a no-user session pass, as
-- before). Blast radius: from 2027-01-01 Dr. Fierce is not counted; Dr. Sarkar is counted only on her window days (none entered
-- yet for 2027), so a 2027 day counts Khan, Burchett, Acton and Philip, plus Sarkar on a window day - with the minimum of 2, a
-- vacation that leaves fewer than 2 of those around is refused (it counted six before). In December 2026 Sarkar is counted on
-- 12/14-12/17 only. Rows already on file are not re-checked; silvis_vacation_short_days lists the days already under the minimum
-- by this reading. The client (helpers.js vacationGuard, same PR) reads the same; either order is safe: the new reading counts no
-- more surgeons around on a day it checks than the old one, and a refusal from the database is shown in its own words.
--
-- Apply live (one transaction; the Supabase connector's apply, the SQL editor or the linked CLI):
--   1. SEC's proof against the live database, rolled back (its probe ends in its own exception);
--   2. this file's body (below the closing rule);
--   3. the read-back: pg_get_functiondef of the three functions against this file, the grants (has_function_privilege for anon,
--      authenticated and service_role), select * from public.silvis_vacation_short_days(current_date, null);
--   4. the record step: docs/SCHEMA-REVIEW.md "2026-12-07 - the vacation guard counts call dates and windows (revision an)" reads
--      APPLIED with the platform's migration, its md5 and sha256; schema.sql's header line reads applied.
-- Re-running: idempotent (create or replace; the revokes and grants restate what they set).
-- Rolling back (one transaction): re-create time_off_vacation_guard() and silvis_vacation_short_days() from
--   sql/migrations/2026-10-14-east-vacations.sql (revision x) with their grants and comment, revoke execute on function
--   public.time_off_vacation_guard() from public, anon, authenticated; then drop function public.silvis_call_eligible(jsonb, jsonb,
--   date); notify pgrst, 'reload schema';
-- ============================================================================

-- (1) who takes call on a day: the call dates and, with on-site windows, the windows (helpers.js vgOnCall reads the same)
create or replace function public.silvis_call_eligible(p_entry jsonb, p_rules jsonb, p_day date) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
  select case
    when p_day is null then false
    when jsonb_typeof(p_entry -> 'activeFrom') = 'string' and (p_entry ->> 'activeFrom') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         and to_char(p_day, 'YYYY-MM-DD') < ((p_entry ->> 'activeFrom') collate "C") then false
    when jsonb_typeof(p_entry -> 'activeTo') = 'string' and (p_entry ->> 'activeTo') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         and to_char(p_day, 'YYYY-MM-DD') > ((p_entry ->> 'activeTo') collate "C") then false
    when jsonb_typeof(p_rules -> 'availableWindows') is distinct from 'array' then true
    when jsonb_array_length(p_rules -> 'availableWindows') = 0 then true
    else exists (select 1
                   from jsonb_array_elements(p_rules -> 'availableWindows') as w(x)
                  where jsonb_typeof(w.x) = 'object'
                    and jsonb_typeof(w.x -> 'start') = 'string' and (w.x ->> 'start') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    and jsonb_typeof(w.x -> 'end') = 'string' and (w.x ->> 'end') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    and ((w.x ->> 'start') collate "C") <= ((w.x ->> 'end') collate "C")
                    and to_char(p_day, 'YYYY-MM-DD') >= ((w.x ->> 'start') collate "C")
                    and to_char(p_day, 'YYYY-MM-DD') <= ((w.x ->> 'end') collate "C"))
  end
$$;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from public;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from anon;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from authenticated;
grant execute on function public.silvis_call_eligible(jsonb, jsonb, date) to service_role;
comment on function public.silvis_call_eligible(jsonb, jsonb, date) is 'Revision an (gap 5, Faraz 12/7): whether a roster entry takes call on p_day - inside its call dates (activeFrom / activeTo, ISO strings compared as text; anything else is no bound) and, when p_rules (its surgeonRules) holds a non-empty availableWindows array, inside one of its windows (start and end ISO, start <= end). The vacation guard and silvis_vacation_short_days count only those who take call that day; helpers.js vgOnCall reads the same. EXECUTE for the service role only.';

-- (2) the guard: a day counts only the active surgeons who take call on it
create or replace function public.time_off_vacation_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  blob        jsonb;
  min_around  int := 2;
  m           numeric;
  active      text[];
  o_start     date;
  o_end       date;
  ex_old      uuid;
  over_txt    text;
begin
  -- an edit that takes the person off no new day (same person, the range kept or narrowed, a note) is never checked
  if tg_op = 'UPDATE' then
    if new.person_id = old.person_id then
      if new.start_date >= old.start_date and new.end_date <= old.end_date then
        return new;
      end if;
      o_start := old.start_date;
      o_end := old.end_date;
    end if;
    ex_old := old.id;
  end if;
  -- one vacation write at a time: two concurrent entries cannot both pass the count (read-then-write)
  perform pg_advisory_xact_lock(hashtext('time_off:vacation_guard'));
  -- the scheduler may enter one anyway (the client asks him first); so may a session with no signed-in user (the SQL editor,
  -- the linked CLI, service_role - the scheduler's own tools)
  if auth.uid() is null or public.silvis_is_sched() then
    return new;
  end if;
  select c.data into blob from public.call_schedule_data c where c.id = 'main';
  -- the minimum: groupRules.vacations.minSurgeonsAround, a whole number 0-99; absent / junk -> 2 (helpers.js VACATION_GUARD_DEFAULTS)
  if jsonb_typeof(blob #> '{groupRules,vacations,minSurgeonsAround}') = 'number' then
    m := (blob #>> '{groupRules,vacations,minSurgeonsAround}')::numeric;
    if m = trunc(m) and m >= 0 and m <= 99 then
      min_around := m::int;
    end if;
  end if;
  -- the ACTIVE roster (active is not false, not an outside surgeon) in roster order; the East people and their ranges are
  -- silvis_derived_vacations()'s (Prompt 31 Part A, revision x)
  select coalesce(array_agg(x.id order by x.ord), '{}')
    into active
    from (select e.r->>'id' as id, e.ord
            from jsonb_array_elements(case when jsonb_typeof(blob->'roster') = 'array' then blob->'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
           where jsonb_typeof(e.r) = 'object' and coalesce(e.r->>'id', '') <> ''
             and coalesce(e.r->'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r->>'type', '') <> 'external') x;
  -- a person who is not an active roster surgeon changes nobody's count
  if not (new.person_id = any(active)) then
    return new;
  end if;
  -- per checked day: who of the active roster takes call that day (revision an: his call dates and, with on-site windows, his
  -- windows - silvis_call_eligible), who of them is off WITHOUT this row, then the days this row takes the person off on which
  -- he takes call and how many stay around; off = a time_off row (inline: earlier rows of a multi-row insert count) or a derived
  -- East vacation row (away / unreviewed, the merged range, a 'home' review only when it is exactly that range)
  with days as (
    select g::date as day
      from generate_series(new.start_date::timestamp, new.end_date::timestamp, interval '1 day') as g
     where o_start is null or g::date not between o_start and o_end
  ),
  east_off as materialized (
    select dv.person_id, dv.start_date, dv.end_date from public.silvis_derived_vacations() dv
  ),
  on_call as materialized (
    select d.day, e.r->>'id' as id
      from days d
      cross join jsonb_array_elements(case when jsonb_typeof(blob->'roster') = 'array' then blob->'roster' else '[]'::jsonb end) as e(r)
     where jsonb_typeof(e.r) = 'object' and coalesce(e.r->>'id', '') <> ''
       and coalesce(e.r->'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r->>'type', '') <> 'external'
       and public.silvis_call_eligible(e.r, blob #> array['surgeonRules', e.r->>'id'], d.day)
  ),
  off_before as (
    select c.day, c.id
      from on_call c
     where exists (select 1 from public.time_off t
                    where t.person_id = c.id and t.id <> new.id and t.id is distinct from ex_old
                      and c.day between t.start_date and t.end_date)
        or exists (select 1 from east_off eo
                    where eo.person_id = c.id and c.day between eo.start_date and eo.end_date)
  ),
  per_day as (
    select d.day,
           (select count(*) from on_call c where c.day = d.day)::int as total,
           (select count(*) from on_call c where c.day = d.day)::int - 1 - (select count(*) from off_before o where o.day = d.day)::int as around
      from days d
     where exists (select 1 from on_call c where c.day = d.day and c.id = new.person_id)
       and not exists (select 1 from off_before o where o.day = d.day and o.id = new.person_id)
  ),
  short_days as (
    select day, around, total from per_day where around < min_around
  ),
  runs as (
    select around, total, min(day) as s, max(day) as e, count(*) as n
      from (select day, around, total, day - (row_number() over (partition by around, total order by day))::int as grp from short_days) x
     group by around, total, grp
  ),
  by_count as (
    select around, total, min(s) as first_day,
           string_agg(case when n = 1 then to_char(s, 'FMMM/FMDD')
                           when n = 2 then to_char(s, 'FMMM/FMDD') || ', ' || to_char(e, 'FMMM/FMDD')
                           else to_char(s, 'FMMM/FMDD') || '-' || to_char(e, 'FMMM/FMDD') end, ', ' order by s) as txt
      from runs
     group by around, total
  )
  -- one total among the over days closes the list ("... only 1 of 4 surgeons"); different totals ride with their groups
  select case when count(distinct total) > 1
              then string_agg(txt || ' only ' || around || ' of ' || total, '; on ' order by first_day)
              else string_agg(txt || ' only ' || around, '; on ' order by first_day) || ' of ' || min(total) end
    into over_txt from by_count;
  if over_txt is not null then
    raise exception 'VACATION_TOO_FEW_AROUND: on % surgeons would be around (minimum %) - pick other dates or ask the scheduler',
      over_txt, min_around using errcode = 'VG001';
  end if;
  return new;
end $$;
revoke execute on function public.time_off_vacation_guard() from public, anon, authenticated;

-- (3) the days already under the minimum, by the same reading
create or replace function public.silvis_vacation_short_days(p_from date, p_to date) returns table (day date, around int, active int, minimum int, off_ids text[], derived_only_ids text[])
language sql stable security invoker set search_path = public, pg_temp as $$
  with blob as (
    select c.data from public.call_schedule_data c where c.id = 'main'
  ),
  min_n as (
    select coalesce((select case when jsonb_typeof(b.data #> '{groupRules,vacations,minSurgeonsAround}') = 'number'
                                 then case when (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric between 0 and 99
                                            and (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric = trunc((b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric)
                                           then (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric::int end end
                       from blob b), 2) as n
  ),
  roster as (
    select e.r ->> 'id' as id, e.ord, e.r as entry, b.data #> array['surgeonRules', e.r ->> 'id'] as rules
      from blob b
      cross join lateral jsonb_array_elements(case when jsonb_typeof(b.data -> 'roster') = 'array' then b.data -> 'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
     where jsonb_typeof(e.r) = 'object' and coalesce(e.r ->> 'id', '') <> ''
       and coalesce(e.r -> 'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r ->> 'type', '') <> 'external'
  ),
  sources as (
    select t.person_id as id, t.start_date as s, t.end_date as e, false as derived from public.time_off t
    union all
    select dv.person_id, dv.start_date, dv.end_date, true from public.silvis_derived_vacations() dv
  ),
  off_days as (
    select g::date as d, x.id, x.derived
      from sources x
      cross join lateral generate_series(greatest(x.s, coalesce(p_from, '-infinity'::date))::timestamp,
                                         least(x.e, coalesce(p_to, 'infinity'::date))::timestamp, interval '1 day') as g
     where x.id in (select a.id from roster a)
  ),
  off_people as (
    select o.d, o.id, bool_and(o.derived) as derived_only, (select min(a.ord) from roster a where a.id = o.id) as ord
      from off_days o
     where exists (select 1 from roster a where a.id = o.id and public.silvis_call_eligible(a.entry, a.rules, o.d))
     group by o.d, o.id
  ),
  on_call_n as (
    select x.d, (select count(*)::int from roster a where public.silvis_call_eligible(a.entry, a.rules, x.d)) as n
      from (select distinct p.d from off_people p) x
  )
  select p.d, t.n - count(*)::int, t.n, (select n from min_n),
         array_agg(p.id order by p.ord, p.id),
         coalesce(array_agg(p.id order by p.ord, p.id) filter (where p.derived_only), '{}'::text[])
    from off_people p
    join on_call_n t on t.d = p.d
   group by p.d, t.n
  having t.n - count(*)::int < (select n from min_n)
   order by p.d;
$$;
revoke all on function public.silvis_vacation_short_days(date, date) from public;
revoke all on function public.silvis_vacation_short_days(date, date) from anon;
revoke all on function public.silvis_vacation_short_days(date, date) from authenticated;
grant execute on function public.silvis_vacation_short_days(date, date) to service_role;
comment on function public.silvis_vacation_short_days(date, date) is 'Prompt 31 Part A (revision x): the ONE SQL definition of the days under the vacation minimum (critic A12) - by the guard''s reading (the active roster surgeons who take call that day - since revision an, gap 5, 12/7: silvis_call_eligible, their call dates and on-site windows; groupRules.vacations.minSurgeonsAround; off = a time_off row or a silvis_derived_vacations row), one row per day in [p_from, p_to] (a null bound is open) with someone on call off and fewer than the minimum around; active = the day''s own total. The server refresh''s east.refresh audit and sql/probes/vacation-short-days.sql read it. EXECUTE for the service role only.';

-- (4) PostgREST: the schema cache
notify pgrst, 'reload schema';

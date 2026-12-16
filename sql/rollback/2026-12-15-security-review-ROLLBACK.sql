-- ============================================================================
-- Silvis Call Schedule - ROLLBACK of revision ao (sql/migrations/2026-12-15-security-review.sql): puts back the five policies
-- and trade_update_guard() exactly as they were live on 2026-12-15 (read from the catalog that day; the guard's
-- pg_get_functiondef sha256 e3fcef64ef05ba83ea7cc463364ade93d813e291366af5047f90198424f7a23c), drops the two note triggers,
-- silvis_note_guard() and silvis_scheduler_person_ids(), and reloads PostgREST's schema cache. One transaction.
-- Run it only after revision ao was applied. A page of revision ao's PR keeps working after it: schedulerIdsLoud falls back to
-- the table read when the function answers 404.
-- ============================================================================

drop policy if exists notif_insert on public.notifications;
create policy notif_insert on public.notifications for insert to authenticated
  with check (public.silvis_is_sched() or (public.silvis_person_id() is not null) or public.silvis_is_coord());

drop policy if exists user_profiles_read on public.user_profiles;
create policy user_profiles_read on public.user_profiles for select to authenticated
  using ((id = auth.uid()) or public.silvis_is_sched() or (role = any (array['admin'::text, 'scheduler'::text])));
drop function if exists public.silvis_scheduler_person_ids();

drop policy if exists trade_read on public.shift_trade_requests;
create policy trade_read on public.shift_trade_requests for select to authenticated using (true);

CREATE OR REPLACE FUNCTION public.trade_update_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  me      text := public.silvis_person_id();
  today_c date := (now() at time zone 'America/Chicago')::date;
begin
  -- (2026-10-18, revision y) the consent stamps are this trigger's alone, for EVERY caller (a client's value is overwritten), and
  -- run before the scheduler's return: moving into accepted stamps accepted_by - the to surgeon's own id when he accepts himself,
  -- else 'scheduler'; a change of the legs (the scheduler only - a member is refused below) re-stamps both, as the insert guard
  -- does, since an agreement to the old legs is not one to the new; every other update keeps both as they were.
  if new.from_surgeon_id is distinct from old.from_surgeon_id or new.to_surgeon_id is distinct from old.to_surgeon_id
     or new.day is distinct from old.day or new.role is distinct from old.role
     or new.return_day is distinct from old.return_day or new.return_role is distinct from old.return_role then
    new.proposed_by := case when me is not null and me = new.from_surgeon_id then me else 'scheduler' end;
    new.accepted_by := case when new.status = 'accepted' then (case when me is not null and me = new.to_surgeon_id then me else 'scheduler' end) end;
  elsif new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.proposed_by := old.proposed_by;
    new.accepted_by := case when me is not null and me = new.to_surgeon_id then me else 'scheduler' end;
  else
    new.proposed_by := old.proposed_by;
    new.accepted_by := old.accepted_by;
  end if;
  if public.silvis_is_sched() then return new; end if;
  if new.from_surgeon_id <> old.from_surgeon_id or new.to_surgeon_id <> old.to_surgeon_id
     or new.day <> old.day or new.role <> old.role
     or new.return_day is distinct from old.return_day or new.return_role is distinct from old.return_role
     or new.kind is distinct from old.kind then
    raise exception 'TRADE_IMMUTABLE: only the scheduler may change the legs of a trade' using errcode = 'P0001';
  end if;
  if current_setting('silvis.apply_trade', true) = '1' and old.status = 'accepted' and new.status = 'applied' then
    return new;   -- set only inside public.apply_trade()
  end if;
  if old.status <> 'pending' then
    raise exception 'TRADE_NOT_PENDING: this trade is already %', old.status using errcode = 'P0001';
  end if;
  if me = old.to_surgeon_id and new.status in ('accepted', 'declined') then
    if new.status = 'accepted' and (old.day < today_c or (old.return_day is not null and old.return_day < today_c)) then
      raise exception 'TRADE_PAST: % is before today (%) in Central time; past days are changed by the scheduler only',
        case when old.day < today_c then old.day else old.return_day end, today_c using errcode = 'P0001';
    end if;
    return new;
  end if;
  if me = old.from_surgeon_id and new.status = 'cancelled' then return new; end if;
  raise exception 'TRADE_FORBIDDEN: % may not set status % on this trade', coalesce(me, 'anon'), new.status using errcode = 'P0001';
end $function$;

drop trigger if exists time_off_note_guard on public.time_off;
drop trigger if exists availability_note_guard on public.availability;
drop function if exists public.silvis_note_guard();

drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check ((id = auth.uid()) and (role = (select p.role from public.user_profiles p where (p.id = auth.uid())))
    and (not (person_id is distinct from (select p.person_id from public.user_profiles p where (p.id = auth.uid()))))
    and (not (email is distinct from (select p.email from public.user_profiles p where (p.id = auth.uid()))))
    and (not (follows is distinct from (select p.follows from public.user_profiles p where (p.id = auth.uid()))))
    and (not (is_app is distinct from (select p.is_app from public.user_profiles p where (p.id = auth.uid()))))
    and ((not is_app) or (not (display_name is distinct from (select p.display_name from public.user_profiles p where (p.id = auth.uid()))))));

notify pgrst, 'reload schema';

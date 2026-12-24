-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-23 (revision ap): the posting cutoff (Faraz 12/23).
-- REPORT-FIRST, NOT APPLIED: Faraz's go in chat first. Nothing in the repo applies it.
--
-- What changes: one reader (silvis_call_cutoff) and two guard triggers, on schedule_days and shift_trade_requests. No column, policy,
-- row or existing function changes. With no cutoff set (settings.callCutoff absent) every write passes exactly as before, so the
-- apply alone changes nothing. Apply it BEFORE the cutoff is set in Setup. The page refuses the same actions with the same words.
--
-- Rolling back:
--   drop trigger if exists schedule_days_call_cutoff_guard_trg on public.schedule_days;
--   drop trigger if exists trade_call_cutoff_guard_trg on public.shift_trade_requests;
--   drop function if exists public.schedule_days_call_cutoff_guard(), public.trade_call_cutoff_guard(), public.silvis_call_cutoff();
--   notify pgrst, 'reload schema';
-- ============================================================================
begin;

-- ---------- the posting cutoff (revision ap, Faraz 12/23): call_schedule_data 'main' settings.callCutoff = the last day with a posted
-- call schedule ('YYYY-MM-DD'; absent = no cutoff). Past it no schedule_days row is written (a claim, a trade, Generate, the day
-- editor, a restore, an import) and no trade is proposed or accepted; deleting rows stays possible. The scheduler sets and clears it
-- in Setup > Posting cutoff. Both triggers are SECURITY INVOKER: the row they read is readable to every role that writes.
create or replace function public.silvis_call_cutoff() returns date
language plpgsql stable security invoker set search_path = public as $$
declare v text; d date;
begin
  select data#>>'{settings,callCutoff}' into v from public.call_schedule_data where id = 'main';
  if v is null or v !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  d := to_date(v, 'YYYY-MM-DD');
  return case when to_char(d, 'YYYY-MM-DD') = v then d end;   -- to_date reads 2027-01-00 as Jan 1
exception when datetime_field_overflow or invalid_datetime_format then
  return null;   -- not a real date reads as no cutoff, as in the page (helpers.callCutoffOf)
end $$;
revoke execute on function public.silvis_call_cutoff() from public, anon;
grant execute on function public.silvis_call_cutoff() to authenticated, service_role;

create or replace function public.schedule_days_call_cutoff_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare cut date := public.silvis_call_cutoff();
begin
  if cut is not null and new.day > cut then
    raise exception 'CALL_CUTOFF: No call schedule posted after % - nothing was changed', to_char(cut, 'FMMon FMDD, YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.schedule_days_call_cutoff_guard() from public, anon, authenticated;
drop trigger if exists schedule_days_call_cutoff_guard_trg on public.schedule_days;
create trigger schedule_days_call_cutoff_guard_trg
  before insert or update on public.schedule_days
  for each row execute function public.schedule_days_call_cutoff_guard();

create or replace function public.trade_call_cutoff_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare cut date := public.silvis_call_cutoff();
begin
  if tg_op = 'UPDATE' then
    if new.status = old.status and new.day = old.day and new.return_day is not distinct from old.return_day then return new; end if;   -- nothing proposed or accepted here
  end if;
  if cut is not null and new.status in ('pending', 'accepted') and (new.day > cut or new.return_day > cut) then
    raise exception 'CALL_CUTOFF: No call schedule posted after % - nothing was changed', to_char(cut, 'FMMon FMDD, YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.trade_call_cutoff_guard() from public, anon, authenticated;
drop trigger if exists trade_call_cutoff_guard_trg on public.shift_trade_requests;
create trigger trade_call_cutoff_guard_trg
  before insert or update on public.shift_trade_requests
  for each row execute function public.trade_call_cutoff_guard();

notify pgrst, 'reload schema';
commit;

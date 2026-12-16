-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-15 (revision ao): the 12/15 security review's database fixes (SIL's read-only review
-- of the live project, after Astra declined the live testing; Faraz 12/15 20:48 CT in SIL's chat: "Go ahead and fix all of these
-- and then stop").
-- APPLIED 2026-12-16 between 08:19:09Z and 08:21:14Z (02:20 CT) by SIL, as SQL through the Supabase connector, on Faraz's go in
-- SIL's chat: 12/15 22:06 CT ("you can fix what needs to get fixed without my go - you have permission"; SIL's send at 22:17
-- stopped at the connector's confirmation and nothing ran) and 12/16 02:14 CT ("Go ahead. I can give access you can give Astra
-- access"). One implicit transaction: a precondition (trade_update_guard's pg_get_functiondef sha256 e3fcef64..., the four
-- policies' md5s of 12/15, neither new function nor trigger present), this file as prepared (sha256 a1690dad..., byte for byte),
-- a postcondition. Read back at 08:21:14Z: pg_get_functiondef sha256 73dc9f9f... (trade_update_guard), 7b1b548c...
-- (silvis_note_guard) and 17e7793e... (silvis_scheduler_person_ids); EXECUTE on silvis_scheduler_person_ids for authenticated
-- and service_role, not anon; the four policies at their new md5s; both triggers; both comments. Mirrored in sql/schema.sql by
-- its record step. After the run only this header changed: these lines, and the rollback's path below (it named sql/migrations/).
--
-- What changes:
--   (1) S-1, alerts can be faked: notif_insert (the only way a member adds an Alerts row) now lets each role add only the alerts
--       the page writes for it. The scheduler / admin: any, as before. The office: vacation_logged. A linked surgeon:
--       vacation_logged about himself (data.surgeon_id his own id), and the trade alerts (trade_proposed, trade_accepted,
--       trade_declined, trade_cancelled, trade_applied, day_cover_removed) of a trade he is a party to (data.trade_id names a
--       shift_trade_requests row with him as from or to surgeon). Everyone else (a viewer, a follower, an APP account): none -
--       the page writes none for them. Before: any linked surgeon or the office could add ANY row (any type, any text), which
--       every signed-in account then read. Server-side writers (claim_open_slot and the edge functions) run as the owner or the
--       service role and are not bound by the policy. notif_read is unchanged (the page filters what each account is shown).
--   (2) S-2, the scheduler's e-mail: user_profiles_read loses its "or role in (admin, scheduler)" arm - a member reads his own
--       profile row only; the scheduler / admin still read every row (the Users and Client versions cards). The one thing a
--       member's page read from the scheduler's row - his roster id, so that a surgeon's own session can e-mail the scheduler
--       (index-source.html schedulerIdsLoud) - comes from the NEW silvis_scheduler_person_ids(): the roster ids of the scheduler
--       and admin accounts, nothing else (no e-mail, no name). Security definer, search_path '', EXECUTE for authenticated and
--       service_role only. The page (same PR) calls it first and falls back to the old read while the function is missing.
--   (3) S-3, trades: trade_read (was: every signed-in account reads every trade) - the scheduler / admin read all; a linked
--       surgeon reads the trades he is a party to; nobody else reads any. The page shows a surgeon only his own trades and shows
--       the office and viewers no Trades card, so nothing they see changes. (call_offers, call_periods, app_call_days,
--       app_time_off and east_vacation_reviews stay readable by every signed-in account - see the PR: the open-shifts board shows
--       every account who is eligible, which reads the offers, and the calendar shows APP shifts to viewers, both by design.)
--   (4) S-4, a trade's words: trade_update_guard re-created - for a member (not the scheduler) the trade's names, detail and
--       submitted_at stay as they were on every update (a client's value is overwritten, the same way the consent stamps are);
--       the page's own status writes send only status and decided_at, so nothing it does changes. The rest of the body is
--       revision y's, byte for byte.
--   (5) S-5, vacation notes: NEW silvis_note_guard() and two triggers, time_off_note_guard and availability_note_guard (before
--       insert or update of note): a note with one of the page's denylisted personal words (SU_NOTE_DENYLIST in
--       index-source.html, IMP_NOTE_DENYLIST in importer.js - the same 19 words) is refused with NOTE_PERSONAL. Both tables are
--       readable with the public key; until now only the page refused such a note. Rows already on file are not re-checked
--       (none of today's notes carries a listed word - checked 12/15). Plain trigger function, search_path ''.
--   (6) S-6, renaming: user_profiles_self_update now keeps display_name as it was for every member (it kept it for an APP
--       account only); the admin still names accounts in the Users card (user_profiles_admin). The page has no self-rename.
--   (7) a PostgREST schema-cache reload (the new function).
-- No anon surface changes: every policy here is TO authenticated, and anon holds no right on the tables or the new function.
--
-- Who it binds: (1) a surgeon's or the office's client posting an alert of another kind, or about someone else; (2) a member's read
-- of the scheduler / admin profile rows (e-mail included) - the page reads only roster ids, now through the function; (3) a
-- member's read of other people's trades (viewers, followers, APP accounts and the office read none; a surgeon reads his own);
-- (4) a party's status update that also sends names or text; (5) a vacation or availability note with a listed word, from any
-- writer - the page already refuses those; (6) a member's update of his own display_name. Nothing the live page does today is
-- refused, with the page of this PR or the one before it (proved on a local Postgres 16 with these policies and the live helper
-- functions - see the PR).
--
-- Apply live (one transaction): the precondition (the four policies, the guard's body and the absence of the new objects as
-- below the closing rule's notes), this file's body, the read-back (pg_policies for the five policies, pg_get_functiondef of the
-- three functions, has_function_privilege for anon / authenticated / service_role on silvis_scheduler_person_ids, the two
-- triggers), then the record step (this header reads APPLIED; docs/SCHEMA-REVIEW.md; schema.sql).
-- Order with the page: either order is safe. The page of this PR calls the function and falls back to the old read on a 404, so
-- it works before the apply; the page before it reads user_profiles for the roster ids, which after the apply answers only the
-- member's own row - its e-mail to the scheduler is then skipped (the in-app alert still lands) until the page is reloaded. So:
-- the page first, then the apply.
-- Re-running: idempotent (drop policy if exists / create; create or replace; drop trigger if exists / create).
-- Rolling back (one transaction): sql/rollback/2026-12-15-security-review-ROLLBACK.sql - the five policies and the guard as
-- they were on 12/15, the two triggers, silvis_note_guard() and silvis_scheduler_person_ids() dropped, a schema-cache reload.
-- ============================================================================

-- (1) S-1: who may add which alert
drop policy if exists notif_insert on public.notifications;
create policy notif_insert on public.notifications for insert to authenticated
  with check (
    public.silvis_is_sched()
    or (public.silvis_is_coord() and type = 'vacation_logged')
    or (public.silvis_person_id() is not null and (
          (type = 'vacation_logged' and data ->> 'surgeon_id' = public.silvis_person_id())
       or (type in ('trade_proposed', 'trade_accepted', 'trade_declined', 'trade_cancelled', 'trade_applied', 'day_cover_removed')
           and exists (select 1 from public.shift_trade_requests t
                        where t.id::text = data ->> 'trade_id'
                          and public.silvis_person_id() in (t.from_surgeon_id, t.to_surgeon_id)))))
  );

-- (2) S-2: a member reads his own profile row; the roster ids of the scheduler and admin come from a function
drop policy if exists user_profiles_read on public.user_profiles;
create policy user_profiles_read on public.user_profiles for select to authenticated
  using (id = auth.uid() or public.silvis_is_sched());

create or replace function public.silvis_scheduler_person_ids()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct p.person_id order by p.person_id), '{}'::text[])
    from public.user_profiles p
   where auth.uid() is not null
     and p.role in ('scheduler', 'admin')
     and p.person_id is not null;
$$;
revoke execute on function public.silvis_scheduler_person_ids() from public, anon;
grant execute on function public.silvis_scheduler_person_ids() to authenticated, service_role;
comment on function public.silvis_scheduler_person_ids() is
  'Revision ao (2026-12-15): the roster ids of the scheduler and admin accounts - all a member''s page needs of their rows (index-source.html schedulerIdsLoud). No e-mail, no name.';

-- (3) S-3: trades - the scheduler all, a surgeon his own
drop policy if exists trade_read on public.shift_trade_requests;
create policy trade_read on public.shift_trade_requests for select to authenticated
  using (public.silvis_is_sched() or public.silvis_person_id() in (from_surgeon_id, to_surgeon_id));

-- (4) S-4: a member's update keeps a trade's names, detail and submitted_at
create or replace function public.trade_update_guard()
 returns trigger
 language plpgsql
 set search_path = ''
as $function$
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
  -- (2026-12-15, revision ao) a member's update keeps the trade's words as they were: the names (the insert guard's, from the
  -- roster), the detail and when it was submitted - a client's value is overwritten, like the consent stamps above
  new.from_surgeon_name := old.from_surgeon_name;
  new.to_surgeon_name   := old.to_surgeon_name;
  new.detail            := old.detail;
  new.submitted_at      := old.submitted_at;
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

-- (5) S-5: no personal word in a note of the two public tables members write
create or replace function public.silvis_note_guard()
 returns trigger
 language plpgsql
 set search_path = ''
as $function$
declare
  hit text;
begin
  -- The page's denylist (index-source.html SU_NOTE_DENYLIST, importer.js IMP_NOTE_DENYLIST - the same 19 words); \m and \M are
  -- the word edges, ~* ignores case. Until revision ao only the page refused such a note.
  hit := substring(new.note from '(?i)\m(family|families|wife|husband|kid|kids|child|children|daughter|son|parents|in-laws|school|medical|maternity|hosts|hosting|illness|funeral)\M');
  if hit is not null then
    raise exception 'NOTE_PERSONAL: the note carries a personal word ("%") - keep it operational or leave it blank; this table is readable with the public key', hit
      using errcode = 'P0001';
  end if;
  return new;
end $function$;
comment on function public.silvis_note_guard() is
  'Revision ao (2026-12-15): refuses a time_off / availability note with one of the page''s 19 denylisted personal words (SU_NOTE_DENYLIST).';

drop trigger if exists time_off_note_guard on public.time_off;
create trigger time_off_note_guard before insert or update of note on public.time_off
  for each row execute function public.silvis_note_guard();
drop trigger if exists availability_note_guard on public.availability;
create trigger availability_note_guard before insert or update of note on public.availability
  for each row execute function public.silvis_note_guard();

-- (6) S-6: a member keeps his display_name (the admin names accounts)
drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.user_profiles p where p.id = auth.uid())
    and not (person_id is distinct from (select p.person_id from public.user_profiles p where p.id = auth.uid()))
    and not (email is distinct from (select p.email from public.user_profiles p where p.id = auth.uid()))
    and not (follows is distinct from (select p.follows from public.user_profiles p where p.id = auth.uid()))
    and not (is_app is distinct from (select p.is_app from public.user_profiles p where p.id = auth.uid()))
    and not (display_name is distinct from (select p.display_name from public.user_profiles p where p.id = auth.uid()))
  );

-- (7)
notify pgrst, 'reload schema';

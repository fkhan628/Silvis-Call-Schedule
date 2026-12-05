-- ============================================================================
-- Silvis Call Schedule - day cover swap PRE-CHECK (2026-12-04, Faraz 12/4 - Prompt 44; sql/migrations/2026-12-04-day-cover-swap.sql,
-- revision ae, REPORT-FIRST; APPLIED 2026-12-05 01:15:58Z). Read-only: one row, run before the migration and again after it.
-- As run (the evening of 12/4, by Claude Code through the Supabase connector on Faraz's go in chat): right before the migration the row
-- read the before line below and right after it (applied 01:15:58Z) the after line, each to the byte - the md5s too, so the bodies the
-- migration replaced were revision ad's and the ones it left are its own. The record step turned this header APPLIED.
--
--   before:  backup_check=yes guard_refuses_backup=yes pay_cover=yes swap_rows=0 cover_logs=0 guard_md5=f6637e818e9915fe13439917c940ea43 pay_md5=816d0f821c4c52537f1f7c4f487e1181
--   after:   backup_check=no guard_refuses_backup=no pay_cover=no swap_rows=0 cover_logs=0 guard_md5=71ebac72d462f83ed953c1c57ef424d9 pay_md5=13f0229854235c27e4a8712beb0b9711
--
-- backup_check         the check schedule_days_day_cover_backup exists (revision ad) - ae drops it
-- guard_refuses_backup schedule_days_day_cover_guard() carries the DAY_COVER_BACKUP refusal (revision ad) - ae re-creates it without
-- pay_cover            call_pay_logs_guard() lets the day's cover log a call-in (revision ad) - ae puts the 9/27 body back
-- swap_rows            rows whose cover is their backup (none can exist before ae; after it, the scheduler's swaps)
-- cover_logs           call-ins logged by the cover of their day (0 before: none is on file; after ae no cover can log one)
-- guard_md5, pay_md5   md5 of the two function bodies (pg_proc.prosrc): before, the bodies revision ad applied (its file's,
--                      to the byte); after, revision ae's (its guard; its pay guard = sql/migrations/2026-09-27-call-pay.sql's)
-- A function that is not there reads "missing". Stop if the before row differs: something else changed the objects this file
-- replaces. If cover_logs is not 0 (a call-in logged by a cover from a page on the live build before the apply): stop and list
-- them - select l.day, l.person_id, l.hours from public.call_pay_logs l join public.schedule_days d on d.day = l.day where
-- d.day_cover_id = l.person_id; - after ae they stay on file, not counted, each deletable by its owner (My pay lists it apart):
-- Faraz decides whether they are deleted, or the call-in logged again by the primary, before the apply goes on.
-- ============================================================================
select 'backup_check=' || case when exists (select 1 from pg_constraint c where c.conrelid = 'public.schedule_days'::regclass and c.conname = 'schedule_days_day_cover_backup') then 'yes' else 'no' end
    || ' guard_refuses_backup=' || case when to_regprocedure('public.schedule_days_day_cover_guard()') is null then 'missing' when pg_get_functiondef(to_regprocedure('public.schedule_days_day_cover_guard()')) like '%DAY_COVER_BACKUP%' then 'yes' else 'no' end
    || ' pay_cover=' || case when to_regprocedure('public.call_pay_logs_guard()') is null then 'missing' when pg_get_functiondef(to_regprocedure('public.call_pay_logs_guard()')) like '%d.day_cover_id = new.person_id%' then 'yes' else 'no' end
    || ' swap_rows=' || (select count(*) from public.schedule_days where day_cover_id is not null and day_cover_id = backup_id)
    || ' cover_logs=' || (select count(*) from public.call_pay_logs l join public.schedule_days d on d.day = l.day where d.day_cover_id = l.person_id)
    || ' guard_md5=' || coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.schedule_days_day_cover_guard()')), 'missing')
    || ' pay_md5=' || coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.call_pay_logs_guard()')), 'missing')
    as gate;

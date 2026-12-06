-- ============================================================================
-- Silvis Call Schedule - search_path PROOF for revision af (sql/migrations/2026-12-06-function-search-path.sql, APPLIED 2026-12-06
-- 06:12:46Z). SEC's proof, run before and after the apply on 2026-12-06 (SEC's notes 0012 and 0015) and posted verbatim in SEC 0033.
-- Here it is reformatted, with three changes from the run copy: the step comments are SEC 0033's (the run copy had none), the
-- indentation is this repo's, and the final message's dash is ASCII (the run copy used an em dash).
--
-- It WRITES NOTHING. Every step runs in its own sub-block (an exception handler is a savepoint), and the block always ends in
-- RAISE EXCEPTION 'PROOF (rolled back) - ...', so the whole transaction rolls back. It prints codes and counts only.
-- It fires each of the six functions on a branch that refuses and on one that passes:
-- - offer_status over the newest period, for every roster id;
-- - call_offers_guard: a past day refused (OF001); a no-op update passes and stamps updated_at;
-- - call_offers_delete_guard: the scheduler's delete passes; with no role, the oldest offer (a closed period) is refused (OF003);
-- - time_off_no_call_conflict: a vacation over a future primary day is refused (ON_CALL_CONFLICT);
-- - trade_insert_guard, the server path: the names are stamped from the roster; a give with a return leg is refused, and so is a
--   trade with one surgeon;
-- - trade_update_guard: with no role, a decided trade is refused; the scheduler's no-op update passes.
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool. It acts as the scheduler (the oldest scheduler or
-- admin profile) through request.jwt.claims, and as no role with the claims emptied.
--
-- Before and after the apply it answered the same line (SEC diffed them):
--   offer_status: 4 submitted, 1 rules_only, 1 not_started | offer on a past day: OF001 OFFER_PAST | offer update (scheduler): 1 row,
--   1 stamped now | offer delete (scheduler): 1 row | offer delete (no role): OF003 OFFER_FROZEN | vacation over a primary day: P0001
--   ON_CALL_CONFLICT | trade insert (server): names t/t, proposed_by scheduler, accepted_by null | give with a return leg: P0001
--   TRADE_INELIGIBLE | one-surgeon trade: P0001 TRADE_INELIGIBLE | trade update (no role): P0001 TRADE_NOT_PENDING | trade update
--   (scheduler): 1 row
-- The counts depend on the live rows at the time (the newest period, the offers, the trades), so a later run reads its own numbers.
-- What must hold is that the codes are the same before and after a change to the six.
-- ============================================================================
DO $proof$
DECLARE
  sched uuid; r text := ''; n int; ok1 boolean; ok2 boolean; pb text; ab text; d date; per uuid;
  p1 text; p2 text; a int; b int; c int;
  today_c date := (now() at time zone 'America/Chicago')::date;
BEGIN
  SELECT id INTO sched FROM public.user_profiles WHERE role IN ('scheduler', 'admin') ORDER BY created_at LIMIT 1;
  SELECT x->>'id' INTO p1 FROM public.call_schedule_data s, jsonb_array_elements(s.data->'roster') WITH ORDINALITY AS e(x, i) WHERE s.id = 'main' ORDER BY i LIMIT 1;
  SELECT x->>'id' INTO p2 FROM public.call_schedule_data s, jsonb_array_elements(s.data->'roster') WITH ORDINALITY AS e(x, i) WHERE s.id = 'main' ORDER BY i OFFSET 1 LIMIT 1;

  -- 1. offer_status over the newest period x every roster id
  SELECT id INTO per FROM public.call_periods ORDER BY start_day DESC LIMIT 1;
  SELECT count(*) FILTER (WHERE st = 'submitted'), count(*) FILTER (WHERE st = 'rules_only'), count(*) FILTER (WHERE st = 'not_started')
    INTO a, b, c
    FROM (SELECT public.offer_status(per, x->>'id') AS st FROM public.call_schedule_data s, jsonb_array_elements(s.data->'roster') x WHERE s.id = 'main') q;
  r := r || format('offer_status: %s submitted, %s rules_only, %s not_started | ', a, b, c);

  -- 2. call_offers_guard, as the scheduler: a past day refused; a no-op update passes and stamps updated_at
  PERFORM set_config('request.jwt.claims', json_build_object('sub', sched, 'role', 'authenticated')::text, true);
  BEGIN
    INSERT INTO public.call_offers (person_id, day, role_pref, entered_by) VALUES (p1, today_c - 1, 'either', 'proof');
    r := r || 'offer on a past day: ACCEPTED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('offer on a past day: %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  BEGIN
    UPDATE public.call_offers SET note = note WHERE id = (SELECT id FROM public.call_offers WHERE day >= today_c ORDER BY day, id LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT;
    SELECT count(*) INTO a FROM public.call_offers WHERE updated_at = now();
    r := r || format('offer update (scheduler): %s row, %s stamped now | ', n, a);
  EXCEPTION WHEN OTHERS THEN r := r || format('offer update (scheduler): %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;

  -- 3. call_offers_delete_guard: the scheduler's delete passes; with no role, the oldest offer (a closed period) is refused
  BEGIN
    DELETE FROM public.call_offers WHERE id = (SELECT id FROM public.call_offers ORDER BY day DESC, id LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('offer delete (scheduler): %s row | ', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('offer delete (scheduler): %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  BEGIN
    DELETE FROM public.call_offers WHERE id = (SELECT id FROM public.call_offers ORDER BY day, id LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('offer delete (no role): %s row | ', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('offer delete (no role): %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;

  -- 4. time_off_no_call_conflict: a vacation over a future primary day is refused (it fires before the vacation guard)
  SELECT day, primary_id INTO d, p2 FROM public.schedule_days WHERE day > today_c + 7 AND primary_id IS NOT NULL ORDER BY day LIMIT 1;
  BEGIN
    INSERT INTO public.time_off (person_id, start_date, end_date, created_by) VALUES (p2, d, d, 'proof');
    r := r || 'vacation over a primary day: ACCEPTED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('vacation over a primary day: %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  SELECT x->>'id' INTO p2 FROM public.call_schedule_data s, jsonb_array_elements(s.data->'roster') WITH ORDINALITY AS e(x, i) WHERE s.id = 'main' ORDER BY i OFFSET 1 LIMIT 1;

  -- 5. trade_insert_guard, with no role (the server path): stamped from the roster; a give with a return leg and a
  --    trade with one surgeon refused
  BEGIN
    INSERT INTO public.shift_trade_requests (from_surgeon_id, to_surgeon_id, day, role, status, kind)
      VALUES (p1, p2, today_c + 60, 'primary', 'pending', 'give')
      RETURNING from_surgeon_name IS NOT NULL AND from_surgeon_name <> '', to_surgeon_name IS NOT NULL AND to_surgeon_name <> '', proposed_by, coalesce(accepted_by, 'null')
      INTO ok1, ok2, pb, ab;
    r := r || format('trade insert (server): names %s/%s, proposed_by %s, accepted_by %s | ', ok1, ok2, pb, ab);
  EXCEPTION WHEN OTHERS THEN r := r || format('trade insert (server): %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  BEGIN
    INSERT INTO public.shift_trade_requests (from_surgeon_id, to_surgeon_id, day, role, status, kind, return_day, return_role)
      VALUES (p1, p2, today_c + 60, 'primary', 'pending', 'give', today_c + 61, 'primary');
    r := r || 'give with a return leg: ACCEPTED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('give with a return leg: %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  BEGIN
    INSERT INTO public.shift_trade_requests (from_surgeon_id, to_surgeon_id, day, role, status, kind) VALUES (p1, p1, today_c + 60, 'primary', 'pending', 'give');
    r := r || 'one-surgeon trade: ACCEPTED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('one-surgeon trade: %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;

  -- 6. trade_update_guard: with no role, a decided trade is refused; as the scheduler, the same no-op update passes
  BEGIN
    UPDATE public.shift_trade_requests SET detail = detail WHERE id = (SELECT id FROM public.shift_trade_requests WHERE status <> 'pending' ORDER BY submitted_at DESC NULLS LAST, id LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('trade update (no role): %s row | ', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('trade update (no role): %s %s | ', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', sched, 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE public.shift_trade_requests SET detail = detail WHERE id = (SELECT id FROM public.shift_trade_requests WHERE status <> 'pending' ORDER BY submitted_at DESC NULLS LAST, id LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('trade update (scheduler): %s row', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('trade update (scheduler): %s %s', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;

  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;

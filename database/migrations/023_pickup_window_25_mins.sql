BEGIN;

UPDATE public.no_show_policy
SET pickup_window_minutes = 25,
    grace_period_minutes = 5
WHERE policy_id = 1;

COMMIT;

BEGIN;

ALTER TABLE public.no_show_policy
    ADD COLUMN IF NOT EXISTS policy_version integer DEFAULT 1 NOT NULL;

ALTER TABLE public.no_show_policy
    DROP CONSTRAINT IF EXISTS no_show_policy_version_check;

ALTER TABLE public.no_show_policy
    ADD CONSTRAINT no_show_policy_version_check CHECK (policy_version > 0);

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS no_show_ack_at timestamp without time zone;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS no_show_policy_version integer;

COMMIT;

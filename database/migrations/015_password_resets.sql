BEGIN;

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    reset_id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users (user_id) ON DELETE CASCADE,
    token_hash character varying(64) NOT NULL UNIQUE,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx
    ON public.password_reset_tokens (user_id, created_at DESC);

COMMIT;

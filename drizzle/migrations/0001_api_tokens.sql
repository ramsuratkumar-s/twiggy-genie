ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_user_id_fkey;

CREATE TABLE public.api_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);
CREATE INDEX api_tokens_user_id_idx ON public.api_tokens (user_id);
GRANT ALL ON public.api_tokens TO service_role;
ALTER TABLE public.api_tokens ENABLE ROW LEVEL SECURITY;
-- Repair migration for projects where the public tables were created by a role
-- without Supabase's default grants, or where product-alignment columns were
-- skipped. Safe to run more than once.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON ALL TABLES IN SCHEMA public
  TO authenticated, service_role;

GRANT SELECT
  ON ALL TABLES IN SCHEMA public
  TO anon;

GRANT USAGE, SELECT
  ON ALL SEQUENCES IN SCHEMA public
  TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;

ALTER TABLE public.interview_sessions
  ADD COLUMN IF NOT EXISTS guest_token_hash TEXT;

ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS dimensions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS improvements TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS model_version TEXT;
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS interview_type TEXT;

CREATE TABLE IF NOT EXISTS public.evaluation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  run_number INTEGER NOT NULL,
  dimensions JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_score NUMERIC(3, 2) CHECK (overall_score >= 1 AND overall_score <= 5),
  model_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (session_id, run_number)
);

ALTER TABLE public.evaluation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own evaluation runs" ON public.evaluation_runs;
CREATE POLICY "Users can select own evaluation runs"
  ON public.evaluation_runs FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own evaluation runs" ON public.evaluation_runs;
CREATE POLICY "Users can insert own evaluation runs"
  ON public.evaluation_runs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own evaluation runs" ON public.evaluation_runs;
CREATE POLICY "Users can delete own evaluation runs"
  ON public.evaluation_runs FOR DELETE TO authenticated
  USING (user_id = auth.uid());

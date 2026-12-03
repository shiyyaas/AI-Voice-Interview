-- Product alignment: canonical 1-5 feedback, evidence, consistency runs,
-- guest access proof, and privacy scrubbing.

-- Profiles ------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS target_role TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS experience_level TEXT;

-- Guest access proof --------------------------------------------------------
ALTER TABLE public.interview_sessions ADD COLUMN IF NOT EXISTS guest_token_hash TEXT;

-- Canonical feedback --------------------------------------------------------
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS dimensions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS improvements TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS model_version TEXT;
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS interview_type TEXT;

-- One feedback row per session. Keep the newest row deterministically.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY session_id
      ORDER BY created_at DESC NULLS LAST, id DESC
    ) AS row_number
  FROM public.interview_feedback
)
DELETE FROM public.interview_feedback AS feedback
USING ranked
WHERE feedback.id = ranked.id
  AND ranked.row_number > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_interview_feedback_session_unique
  ON public.interview_feedback(session_id);

-- Consistency study ---------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_evaluation_runs_session_id
  ON public.evaluation_runs(session_id);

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

-- Privacy: remove retained recording URLs -----------------------------------
UPDATE public.interview_sessions
SET metadata = metadata - 'recordingUrl' - 'stereoRecordingUrl'
WHERE metadata ? 'recordingUrl' OR metadata ? 'stereoRecordingUrl';

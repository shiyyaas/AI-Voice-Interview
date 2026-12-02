-- A Vapi call id identifies exactly one interview session. Without this, two
-- sessions sharing a call id make the end-of-call webhook lookup return multiple
-- rows, so the real transcript is never stored.
--
-- If this fails on existing data, resolve duplicates (clear vapi_call_id on all
-- but the intended session) before re-running.

CREATE UNIQUE INDEX IF NOT EXISTS interview_sessions_vapi_call_id_unique
    ON public.interview_sessions (vapi_call_id)
    WHERE vapi_call_id IS NOT NULL;

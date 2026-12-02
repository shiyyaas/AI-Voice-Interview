-- Guest sessions are written only by trusted server routes that use the service
-- role key. Exposing guest rows to the anon role lets any visitor read or modify
-- every other guest's transcript, so remove those policies.
--
-- Authenticated policies (user_id = auth.uid()) remain in place.

DROP POLICY IF EXISTS "Guests can view public configs or guest configs" ON public.interview_configs;
DROP POLICY IF EXISTS "Guests can insert configs where user_id is null" ON public.interview_configs;

DROP POLICY IF EXISTS "Guests can select sessions where user_id is null" ON public.interview_sessions;
DROP POLICY IF EXISTS "Guests can insert sessions where user_id is null" ON public.interview_sessions;
DROP POLICY IF EXISTS "Guests can update sessions where user_id is null" ON public.interview_sessions;

DROP POLICY IF EXISTS "Guests can select feedback where user_id is null" ON public.interview_feedback;
DROP POLICY IF EXISTS "Guests can insert feedback where user_id is null" ON public.interview_feedback;

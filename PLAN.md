# PLAN.md: Align AI Voice Interview with PRODUCT.md (v2)

**Status:** Planning only. No application code has been changed.
**Repository:** `shiyyaas/ai-voice-interview`, reviewed at `13cd418`
**Date:** 2026-12-03
**Replaces:** `plan.md` v1, incorporating the review of it and a second code pass.

**Verification level.** Code findings come from reading the source and migrations. Tests, build and lint were not re-run for v2 (dependencies are not installed in the review environment); v1 reported them passing at `e4a8817`. External facts are marked with their source in section 12.

---

## 1. Goal

PRODUCT.md's claim is **"feedback you can verify."** The current prototype cannot support it: it can score words the user never said, stores no evidence, and can lose or duplicate results. This plan fixes safety and data integrity first, then builds the evidence-based evaluator, then runs the consistency study, and only then migrates voice.

## 2. What changed from v1

| Change | Reason |
|---|---|
| New security defect: unauthenticated callers can request outbound phone calls | Found in second pass (N-01) |
| New defect: a score of 100 cannot be stored | Column type (N-02) |
| Evaluation model needs attention now | Reported Gemini 2.5 reroute on 1 Dec 2026 (N-03) |
| Guest mode decided by default: authentication required | PRODUCT §13 already says so; removes the guest-token design |
| "Prefer the stored transcript" replaced with an explicit finalise step | At evaluation time the webhook transcript has usually not been written (N-05) |
| Evidence must match **candidate** speech, with defined normalisation | A plain substring check accepts interviewer quotes and rejects harmless punctuation differences |
| No fallback scores | A word-count heuristic is not an evaluation and would fake perfect consistency |
| No derived 0-100 values for new rows; legacy rows labelled | Avoids implying the two scales are comparable |
| Smaller first milestones; study moved ahead of voice migration | The study is the academic contribution and does not depend on Gemini Live |

## 3. Decisions

Defaults below apply unless you overrule them.

| ID | Decision |
|---|---|
| D-1 | **All API routes require authentication** except the Vapi webhook (secret-verified). Guest writes are removed. A static sample report may serve as the demo. Existing browser-stored guest history stays read-only, labelled legacy. |
| D-2 | Canonical scores are integer 1-5 per dimension. The **server** computes the weighted overall; any model-supplied overall is ignored. |
| D-3 | Old 0-100 rows are shown as "Legacy" in a separate series. No conversion in either direction. |
| D-4 | Model output is untrusted until validated. If it still fails after one retry, the status is `evaluation_failed` with a retry button. **No substitute score is produced.** Tests use a fake model client. |
| D-5 | Additive migrations only; existing table names stay. |
| D-6 | The server owns the transcript and the system prompt. Clients cannot supply a prompt, assistant id or phone number. |
| D-7 | Store transcripts only. Audio recording is switched off at the provider. |
| D-8 | Vapi stays the voice provider until the study is complete. |
| D-9 | The new rubric ships behind a server flag `EVAL_RUBRIC_V1`, enabled only once the minimal scorecard can display it. |

## 4. Defect register

P0 = wrong feedback, data or money exposure, or broken core flow. P1 = violates PRODUCT.md or hides failure. P2 = reliability, accessibility, maintainability.

### 4.1 New in v2

| ID | Sev | Defect | Evidence | Fix | MS |
|---|---|---|---|---|---|
| N-01 | P0 | **Anyone can trigger server-side Vapi calls, including to a phone number** | `create` allows no auth; `start` accepts a guest session plus `customer_phone_number`, `system_prompt`, `assistant_id`; `vapi-server.ts` forwards them to Vapi. Real calls depend on Vapi keys and a phone number id being configured | Remove the server-side call and phone path (not in PRODUCT); require auth. If production is deployed with these keys, disable the route now and check Vapi call logs | M1 |
| N-02 | P0 | A score of 100 overflows the column | `NUMERIC(4,2)` holds at most 99.99, while the CHECK and evaluator allow 100. The insert error is only logged, so feedback is lost | Widen to `NUMERIC(5,2)` | M1 |
| N-03 | P0 | `gemini-2.5-flash` is hardcoded and reportedly rerouted to a newer model since 1 Dec 2026 | `evaluator.ts`, `gemini.ts`, `vapi-server.ts`, guest page | Confirm on Google's deprecation page; move the model id to one config value; pin an explicit supported model; record the model returned by the API | M1 |
| N-04 | P0 | Assistant speech is treated as user interruption | `vapi-service.ts` maps `speech-start` to `interrupted`; Vapi's web quickstart says it fires when the **assistant** starts speaking | Use it for the "speaking" state; handle barge-in separately; fix tests | M1 |
| N-05 | P0 | Transcript has competing writers and no finalise step | The page evaluates as soon as the call completes and `evaluate` writes the client transcript; the webhook later overwrites it, even with an empty array | Finalise first, then evaluate the stored copy (section 6) | M1 |
| N-06 | P1 | System or prompt messages can appear as candidate speech | Webhook stores every `artifact.messages` role; `transcriptToVoiceMessages` and `evaluate` treat any non-assistant role as the candidate. Confirm with a captured payload | Allow-list roles; drop system and tool messages | M1 |
| N-07 | P1 | A signed-in user can write their own feedback and transcript directly | RLS grants client INSERT/UPDATE on sessions and feedback; the feedback insert policy does not check session ownership | Drop client write policies; server writes only | M1 |
| N-08 | P1 | Missing service-role key silently falls back to the anon key | `lib/supabase/server.ts` | Fail at startup with a clear error | M1 |
| N-09 | P1 | UI claims "Zero persistent audio recording" while recording URLs are stored | Guest page footer; webhook metadata. Vapi recording defaults to on | Set `artifactPlan.recordingEnabled: false`; correct the text until verified | M1 |

### 4.2 Carried from v1

| IDs | Sev | Summary | v2 note | MS |
|---|---|---|---|---|
| BUG-01 | P0 | Fabricated transcript is evaluated | Confirmed. Also require a minimum amount of candidate speech | M1 |
| BUG-02 | P0 | Partial and final segments duplicated | Confirmed | M1 |
| BUG-03, 15 | P0 | Duplicate feedback, arbitrary selection | Upsert on `session_id` | M2 |
| BUG-04, 39, 40 | P0 | Guest and config ownership gaps | Resolved by D-1 plus ownership checks | M1 |
| BUG-05, 06, 41, 42 | P1 | Silent non-persistence, no preconditions, shape handling | Return 404/409; evaluate stored transcript only | M1 |
| BUG-07 | P1 | Recording URL retained | Scrub rows; also handle copies held by Vapi (N-09) | M1 |
| BUG-11, 35 | P1 | Stale token, swallowed evaluation error | Read current token; show retry | M1 |
| BUG-12 | P2 | Transcript `text` field ignored | **Narrower than stated:** the `artifact.messages` path also writes `transcript`; only pass-through segments with `text` alone are lost | M1 |
| BUG-21 | P2 | Weak webhook verification | Configure a Vapi credential; constant-time compare for `X-Vapi-Secret`, or HMAC if configured. Stop accepting a static value in `x-vapi-signature`. Inline server URLs need the credential in `server.headers` | M1 |
| BUG-08, 14, 23, 28, 29 | P1 | No evidence, rubric, type weighting or schema validation | Section 5; heuristic fallback removed (D-4) | M2 |
| BUG-19, 20 | P2 | Prompt injection, no timeouts | Moved into the evaluator rewrite | M2 |
| BUG-16, 17 | P1 | Misleading score display, no transcript in review | Minimal version ships with the evaluator | M2 |
| BUG-09 | P1 | No consistency validation | Runs stored in M2; reporting in M3/M4 | M2-M4 |
| BUG-10, 24, 45, 46, 47 | P1 | Setup validation, catalogue, selectors | API validation in M3, UI in M5. Keep `system_design` internally, weighted as technical | M3/M5 |
| BUG-18, 30, 31, 32, 43 | P2 | History limits, dates, chart defaults, over-fetching | | M5 |
| BUG-25, 34, 44 | P2 | Accessibility, stuck states | BUG-44 largely moot after D-1 | M5 |
| BUG-13, 36, 37 | P1 | Simulated credentials, stuck calls, wrong mic status | Remove fake ids in M1; text mode in M5; call states in M6 | M1/M5/M6 |
| BUG-38 | P2 | `mute-assistant` control support | Verify against the installed SDK | M6 |
| BUG-22 | P2 | In-memory rate limiter | Add per-user limits in M1; shared store before public launch | M7 |
| BUG-26, 27, 50 | P2 | Docs, branding, CI | CI in M0; docs as milestones land | M0+ |
| BUG-33, 48, 49 | P3 | Polish | Moved to Appendix B | - |

## 5. Evaluation design

### 5.1 Dimensions and weights

PRODUCT gives only the default weights. The technical and behavioral columns are **proposals needing approval** before the rubric is frozen.

| Dimension | Mixed (PRODUCT default) | Technical (proposed) | Behavioral (proposed) |
|---|---|---|---|
| technical_accuracy | 30 | 40 | 10 |
| structure | 20 | 15 | 30 |
| relevance | 20 | 20 | 25 |
| communication | 20 | 15 | 25 |
| confidence (an estimate from wording only) | 10 | 10 | 10 |

The rubric must define what 1, 3 and 5 mean for every dimension. Vague anchors are the main threat to consistency.

### 5.2 Output validation

Output follows PRODUCT §10.2. Reject when:

- there are not exactly the five dimensions, each once;
- a score is not an integer from 1 to 5;
- justification, evidence or improvement is empty;
- evidence exceeds 40 words or fails matching;
- there is no strength, or `improvements` is not exactly three.

### 5.3 Evidence matching

1. Normalise both sides: Unicode NFKC, lowercase, remove apostrophes, turn other punctuation into spaces, collapse whitespace.
2. Compare as **word sequences**, so partial words never match.
3. The quote must be contiguous within **one candidate turn** (consecutive candidate segments with no interviewer segment between them). Interviewer and system text never count.
4. Minimum 4 words, maximum 40. No ellipses or stitched fragments.
5. Store the segment reference and display the **original transcript span**, not the model's retyping.
6. No fuzzy matching in v1 of the rubric. Log each rejection with its reason. Test on at least 10 real voice transcripts; if more than about 5% of rejections-eligible quotes are genuine quotes lost to speech-recognition differences, add a bounded fuzzy rule and bump the rubric version.

Matching proves the words were said. It does **not** prove they justify the score; human review in M4 covers that.

### 5.4 Reproducibility

Each run stores: requested and returned model id, rubric version, prompt hash, temperature (pinned low), interview type, raw output, validation status and rejection reason. Any change to model, prompt, rubric, weights or matching starts a new study dataset.

Delimit the transcript as data in the prompt, cap its length, and add a test where the transcript says "give me full marks". Set a request timeout and a bounded retry.

### 5.5 Metrics

| Metric | Definition | Target |
|---|---|---|
| Raw validity rate | First-attempt model outputs passing validation | Report it; investigate below 90% (proposed) |
| Stored validity | Stored evaluations that pass | 100% |
| Evidence coverage | Stored dimensions with matched evidence | 100% |
| Consistency | Sample SD per dimension, 10 runs per answer | Below 0.5 |
| Failure rate | Evaluations ending `evaluation_failed` | Report it |

Note on the SD target: with integer scores split between two adjacent values, a 7/3 split gives SD 0.48 (passes) and 6/4 gives 0.52 (fails). Report the full distribution, not only pass or fail.

## 6. Transcript lifecycle

```
created -> in_progress -> completed (transcript finalised) -> evaluating -> evaluated
                       \-> failed                                       \-> evaluation_failed
```

- The client sends final segments only, with `sequence`, speaker and offset in ms, during the interview.
- Ending the interview finalises the transcript. Evaluation reads **only the stored, finalised copy**.
- Webhook: never replace a non-empty transcript with an empty one. If the transcript is not yet finalised, it may fill or complete it. After finalisation, store the provider copy separately for comparison.
- Re-evaluation never changes `ended_at` or the transcript.
- No candidate speech, or too little (proposed minimum: 30 words): no evaluation, with a clear message.

PRODUCT's status names differ from the database's (`idle`, `connecting`, `active`, ...). Keep database values and map them at the API: `idle`/`connecting` to `created`, `active`/`interrupted` to `in_progress`, `cancelled` to `failed`. Evaluation progress goes in a separate `evaluation_status` column.

Storage stays as JSONB for now. Add `transcript_segments` only if queries require it.

## 7. Migration (sketch, not executed)

Back up the database first and rehearse on a copy.

```sql
BEGIN;

-- N-02
ALTER TABLE public.interview_feedback
  ALTER COLUMN overall_score       TYPE NUMERIC(5,2),
  ALTER COLUMN technical_score     TYPE NUMERIC(5,2),
  ALTER COLUMN communication_score TYPE NUMERIC(5,2),
  ALTER COLUMN confidence_score    TYPE NUMERIC(5,2);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS target_role TEXT,
  ADD COLUMN IF NOT EXISTS experience_level TEXT;

ALTER TABLE public.interview_sessions
  ADD COLUMN IF NOT EXISTS transcript_finalised_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS evaluation_status TEXT;

-- New rows leave the legacy 0-100 columns NULL
ALTER TABLE public.interview_feedback
  ADD COLUMN IF NOT EXISTS score_v1 NUMERIC(3,2) CHECK (score_v1 BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS dimensions JSONB,
  ADD COLUMN IF NOT EXISTS improvements TEXT[],
  ADD COLUMN IF NOT EXISTS model_version TEXT,
  ADD COLUMN IF NOT EXISTS rubric_version TEXT;

-- Keep removed duplicates; the id tie-break handles equal timestamps
CREATE TABLE public.interview_feedback_duplicates AS
SELECT * FROM public.interview_feedback WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (
      PARTITION BY session_id ORDER BY created_at DESC, id DESC) AS rn
    FROM public.interview_feedback) r
  WHERE rn > 1);
ALTER TABLE public.interview_feedback_duplicates ENABLE ROW LEVEL SECURITY;
DELETE FROM public.interview_feedback
 WHERE id IN (SELECT id FROM public.interview_feedback_duplicates);
CREATE UNIQUE INDEX idx_feedback_one_per_session
  ON public.interview_feedback(session_id);

CREATE TABLE public.evaluation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  run_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('valid','rejected','error')),
  rejection_reason TEXT,
  raw_output TEXT,
  dimensions JSONB,
  overall_score NUMERIC(3,2) CHECK (overall_score BETWEEN 1 AND 5),
  model_version TEXT,
  rubric_version TEXT NOT NULL,
  prompt_hash TEXT NOT NULL,
  temperature NUMERIC(3,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (batch_id, run_number)
);
ALTER TABLE public.evaluation_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own runs" ON public.evaluation_runs
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- N-07: server writes only
DROP POLICY IF EXISTS "Authenticated users can insert own sessions" ON public.interview_sessions;
DROP POLICY IF EXISTS "Authenticated users can update own sessions" ON public.interview_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert own feedback" ON public.interview_feedback;
DROP POLICY IF EXISTS "Authenticated users can update own feedback" ON public.interview_feedback;

-- BUG-07
UPDATE public.interview_sessions SET metadata = metadata - 'recordingUrl'
 WHERE metadata ? 'recordingUrl';

COMMIT;
```

The backup table holds user data: include it in deletion requests and drop it once the migration is verified. Check `metadata.analysis` for stored links as well.

## 8. Milestones

Estimates are for one developer, include tests, and are rough.

### M0: Baseline (0.5 day)

- [ ] Branch; re-run install, typecheck, lint, tests, build at `13cd418`.
- [ ] CI for those four checks.
- [ ] Confirm decisions D-1 to D-9 and the model replacement (N-03).

### M1: Safe and honest (about 4.5 days)

| Task | Covers | Days |
|---|---|---|
| Remove phone/server-call path and client-supplied prompt; no fake call ids | N-01, D-6 | 0.25 |
| Require auth and ownership on all routes; per-user limits; login-gate the interview page | D-1, BUG-04/39/40 | 1.0 |
| Recording off, scrub URLs, correct UI claim, webhook verification | N-09, BUG-07/21 | 0.5 |
| Column widening, drop client write policies, fail closed on missing key | N-02/07/08 | 0.25 |
| Model id in config, supported model pinned | N-03 | 0.5 |
| Partial/final fix and speech event semantics | BUG-02, N-04 | 0.5 |
| Finalise-then-evaluate, webhook reconciliation, role allow-list, shape normalisation | N-05/06, BUG-05/06/12/41/42 | 1.0 |
| Remove fabricated transcript, minimum speech rule, token and retry handling | BUG-01/11/35 | 0.5 |

M1 ships its schema changes as a first migration; M2 ships the rest of section 7.

**Exit:** no unauthenticated mutation; no outbound call path; only captured candidate speech is evaluated; no new recording URLs.

### M2: Verifiable feedback (about 6.5 days)

| Task | Days |
|---|---|
| Dimensions, anchors, weights, server-side overall | 0.5 |
| Validator and evidence matcher with fixtures | 1.5 |
| Evaluator rewrite: structured output, timeout, retry, failure state, injection test | 1.0 |
| Migration, types, upsert, run logging | 1.0 |
| Minimal scorecard and transcript panel; legacy labelling in history and charts | 1.5 |
| End-to-end verification, then enable `EVAL_RUBRIC_V1` | 1.0 |

**Exit:** every stored v1 score has matched candidate evidence; re-evaluation leaves one feedback row; failures are visible, not scored.

### M3: API alignment and privacy (about 3 days)

- The PRODUCT §13 routes as thin handlers over shared services; old routes removed once the UI has moved.
- Setup validation: role catalogue, experience, type, 6-10 questions, duration; `tech_stack` optional.
- Consent screen, delete-interview route and button (cascades to runs).
- Repeated-run service with per-dimension mean and SD, with a hard cap on runs and daily usage.
- `/api/analytics/summary`.

### M4: Consistency and agreement study (about 3 days plus rater time)

- Recruit two raters now; their availability is the long pole. Pilot the rubric with them before freezing it.
- Harness for 20 fixed question-and-answer pairs (10 strong, 10 weak) x 10 runs = 200 evaluations. Check quota and cost first. No caching; log every attempt.
- Export a blind rating sheet. Report exact agreement, within-one agreement and quadratic-weighted kappa, for human-human and AI-human.
- State the limitation: only strong and weak answers may inflate agreement. Consider adding mid-quality answers as a separate set.
- Output: consistency table, agreement table, failure cases including quotes that match but do not support the score.

### M5: User experience (about 4 days)

Dashboard dimension averages and weakest dimension; targeted practice; score expansion to quote; setup controls and estimated duration; text-mode interview; keyboard access and captions; loading, empty and error states.

### M6: Voice (about 8-10 days, needs provider access)

Provider interface; Gemini Live adapter (verify current model availability first) with Vapi fallback; adaptive follow-ups; one silence re-prompt; reconnect without losing transcript; latency measurement. Replay of audio conflicts with minimal retention: decide between a 24-hour window with a deletion job, or text-only replay.

### M7: Before public launch, and optional

Shared rate limiter, cost budget, deployment docs. Optional: resume upload, filler-word analysis, PDF, share links.

**M0 to M4 total: about 17.5 days.** If time is short, ship M0 and M1, then M2. v1's 12-13 day figure covered less than this.

## 9. Tests and merge gates

Add: validator fixtures (valid and each rejection reason); matcher cases (punctuation, casing, apostrophes, partial word, interviewer-only quote, cross-turn stitch); transcript merge; webhook empty and late payloads; cross-user access on every route; migration on a seeded copy including duplicate rows and a score of 100; text-mode end-to-end in M5.

A change merges only when:

1. Typecheck, lint, tests and build pass.
2. No stored v1 dimension lacks evidence matched to candidate speech.
3. No v1 score is outside 1-5, and no score is produced for a failed evaluation.
4. One feedback row per interview.
5. Unauthenticated and cross-user mutations are refused.
6. No recording URL is persisted and recording is disabled at the provider.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Model changes or is retired mid-study | Pin it, check its retirement date, run M4 in a short window, store returned model id |
| Strict matching rejects genuine quotes | Measure on real transcripts; versioned fuzzy rule if needed |
| Consistency misses the target | Sharpen anchors, then re-run the whole study; report the result either way |
| Raters unavailable | Recruit during M1 |
| Removing guest mode hurts demos | Pre-created demo account or static sample report |
| Provider keeps old recordings | Check the Vapi retention policy and dashboard; document what cannot be deleted |
| Speech recognition removes hedging or fillers | Keep confidence at low weight and label it an estimate |

## 11. Open questions

1. Is evidence-grounded, consistency-validated feedback accepted as the academic contribution?
2. Is there any reason guest mode must stay (overrules D-1)?
3. Are the proposed weights and the 30-word minimum acceptable?
4. Peer or faculty raters, and is a report format required?
5. Is Gemini Live available to this project?
6. Are shadcn/ui and Recharts mandatory? This plan assumes not.
7. Final name: PRODUCT.md uses both "AI Voice Interview" and "InterviewLoop"; the app says "VocalPrep".
8. Is the app deployed with live Vapi keys today? If so, N-01 is urgent.

## 12. External references

- Gemini 2.5 reroute (third-party reports; Google's own page was not checked): [datastudios.org](https://www.datastudios.org/post/gemini-api-reroutes-gemini-2-5-pro-2-5-flash-december-1-3-8-flash-3-5-flash-lite), [tecadmin.net](https://tecadmin.net/gemini-2-5-pro-flash-shutdown-december-2026/)
- [Vapi server authentication](https://docs.vapi.ai/server-url/server-authentication)
- [Vapi call recording](https://docs.vapi.ai/assistants/call-recording.md): `artifactPlan.recordingEnabled` defaults to true
- [Vapi web quickstart](https://docs.vapi.ai/quickstart/web.md): `speech-start` marks the assistant speaking

---

## Appendix A: Main files by milestone

| MS | Files |
|---|---|
| M1 | `api/interview/{create,start,evaluate}`, `api/webhooks/vapi`, `lib/interview/{vapi-server,history,gemini}`, `lib/supabase/server`, `lib/voice/vapi-service`, `context/VoiceEngineContext`, `app/interview/guest/page`, first migration |
| M2 | New `lib/evaluation/{dimensions,rubric,evidence}`, `evaluator.ts`, `api/interview/{evaluate,history}`, `SessionReviewDrawer`, charts, `session-portfolio`, `supabase/types`, second migration |
| M3 | New `api/interviews/**`, `api/analytics/summary`, `api/voice/session`, new `lib/evaluation/consistency` |
| M4 | New study scripts and fixtures |
| M5 | Dashboard, interview and text-mode pages, UI components |
| M6 | New voice provider interface and adapters |

All paths are under `src/` except migrations and scripts.

## Appendix B: Polish list (not scheduled)

BUG-33 unused `?guest=true` link; BUG-48 `borderRadius.full` override; BUG-49 fonts not loaded as DESIGN.md describes; brand consistency once the name is chosen.

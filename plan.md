# Implementation Plan: Align AI Voice Interview with PRODUCT.md

**Status:** Planning only. No application code has been changed.
**Repository:** `shiyyaas/AI-Voice-Interview`
**Baseline commit:** `e4a8817` (shallow clone, single visible commit)
**Plan date:** 2026-12-03

---

## 1. Executive summary

The repository is a working "Phase 1" prototype of a Vapi-based voice mock-interview app branded **VocalPrep**. It builds, type-checks, lints, and passes all 55 unit tests. However, it predates `PRODUCT.md`, and the product specification now describes a different, larger product: **InterviewLoop**, whose core claim is **evidence-grounded, consistency-validated feedback**.

The gap is not cosmetic:

| Area | Current codebase | PRODUCT.md |
|---|---|---|
| Evaluation | One pass, 0-100 scores, no evidence | Repeated runs, 1-5 scores per dimension, verbatim evidence quote, guardrails, weights |
| Data model | `interview_configs`, `interview_sessions`, `interview_feedback` | `profiles`, `interviews`, `transcript_segments`, `feedback`, `evaluation_runs` |
| API | `/api/interview/create`, `/start`, `/evaluate`, `/history` | `/api/interviews*`, `/api/analytics/summary`, `/api/voice/session` |
| Voice | Vapi is the primary transport | Gemini Live API primary, Vapi fallback |
| Review UX | Scorecard and Markdown export | Transcript beside feedback, evidence expansion, replay, captions, text fallback |
| Brand | VocalPrep | InterviewLoop |

There are also **real defects that make today's feedback untrustworthy**: duplicate transcript segments, evaluation of a fabricated placeholder transcript, duplicate feedback rows, silent persistence failures, a guest-session authorization gap, and indefinite retention of Vapi recording URLs.

**Recommended completable slice for this engagement:** Phase 0 (baseline), Phase 1 (P0/P1 defects), Phase 2 (evaluation core), Phase 3 (data model and API alignment), and the evidence/transcript parts of Phase 4. Gemini Live migration and the human-consistency study are planned but require external credentials and human raters, so they are explicitly staged after this slice.

---

## 2. How this analysis was produced

### 2.1 Documents and code reviewed

- `PRODUCT.md` - product requirements v1.0 (author: shiyas ps, December 2026)
- `README.md` - current Vapi-based architecture and limitations
- `DESIGN.md` - Duolingo-inspired visual style reference (not a product spec)
- `.env.example` - required environment variables
- `supabase/migrations/20250101000000_phase1_baseline.sql`
- `supabase/migrations/20250102000000_harden_guest_rls.sql`
- Every file under `src/` (pages, routes, contexts, components, libs, tests)
- `package.json`, `tsconfig.json`, `vitest.config.ts`, `.eslintrc.json`, `next.config.js`, `tailwind.config.js`

### 2.2 Commands run and results

| Command | Result |
|---|---|
| `npm install --no-audit --no-fund` | Succeeded (435 packages). Two postinstall scripts were blocked: `esbuild@0.21.5` and `protobufjs@7.6.6`. Build still works. |
| `npx tsc --noEmit` | Passed with no errors. |
| `npx vitest run` | 14 test files, 55 tests, all passed. |
| `npm run build` | Passed. Routes generated: `/`, `/dashboard`, `/interview/guest`, `/login`, five API routes. |
| `npm run lint` | Passed: no ESLint warnings or errors. |
| `git status --short` | Clean before this plan was added. |
| Runtime | Node `v24.22.3`, npm `12.2.2`. Next.js 14.2.15. |

### 2.3 What is already healthy

- Strict TypeScript and a working production build.
- Unit coverage across routes, evaluator, rate limiter, auth, microphone, Vapi service, and portfolio export.
- Row Level Security enabled on all four existing tables.
- Service-role key used only in server modules.
- Rate limiting on create/start/evaluate/history.
- Deterministic fallbacks when Gemini is not configured.
- Both authenticated and guest flows exist.
- No secrets committed; `.env` is ignored.

### 2.4 What this means

The codebase is a solid prototype foundation. The work is mainly **product alignment and correctness hardening**, not a greenfield rewrite. That is why an additive, phased plan is safer than a big-bang replacement.

---

## 3. Current architecture snapshot

### 3.1 Stack actually present

| Layer | Current implementation | PRODUCT.md expectation | Match |
|---|---|---|---|
| Frontend | Next.js 14 App Router, React 18, TypeScript, Tailwind 3 | Same | Yes |
| UI components | Custom components in `src/components/ui` | shadcn/ui | No |
| Backend | Next.js route handlers | Next.js API routes / server actions | Yes |
| Database | Supabase Postgres | Supabase Postgres | Yes |
| Auth | Supabase Auth (email/password) + guest mode | Supabase Auth | Partial |
| File storage | Not used; Vapi recording URL stored in JSON metadata | Supabase Storage | No |
| Voice | Vapi Web SDK + server call creation | Gemini Live API, Vapi fallback | No |
| Evaluation | Gemini 2.5 Flash, JSON mime type, no schema | Gemini Flash-class structured output | Partial |
| Charts | Hand-built SVG components | Recharts | No |
| Deployment | Next.js on any Node host; no `vercel.json` | Vercel + Supabase | Partial |

### 3.2 Runtime flow (as built)

1. `/interview/guest` loads a blueprint and calls `POST /api/interview/create`.
2. `create` synthesizes an interviewer prompt with Gemini, inserts an `interview_configs` row, and inserts an `interview_sessions` row.
3. The browser calls `VapiVoiceService.start()` with the generated system prompt as an assistant override.
4. When Vapi reports a call id, `VoiceEngineContext` calls `POST /api/interview/start` to link the call id to the session.
5. Transcript events stream into the UI from Vapi `message` events.
6. `POST /api/webhooks/vapi` stores the end-of-call transcript, duration, and recording URL.
7. On `connectionState === 'completed'`, the guest page calls `POST /api/interview/evaluate`.
8. `evaluate` scores the transcript with Gemini (or a heuristic fallback), updates the session, and inserts `interview_feedback`.
9. The drawer renders a 0-100 scorecard and exports Markdown.

### 3.3 Current API surface

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/interview/create` | Create config + session, generate prompt |
| POST | `/api/interview/start` | Start server-side Vapi call or link browser call |
| POST | `/api/interview/evaluate` | Score transcript, persist feedback |
| GET | `/api/interview/history` | Authenticated session history |
| POST | `/api/webhooks/vapi` | Vapi end-of-call report |

### 3.4 Current data model

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id`, `email`, `full_name`, `avatar_url` | Missing PRODUCT `target_role` and `experience_level` |
| `interview_configs` | `role_title`, `industry`, `experience_level`, `technical_stack`, `interview_type`, `system_prompt`, `duration_minutes` | Role/type metadata lives here, not on the interview |
| `interview_sessions` | `user_id`, `config_id`, `session_status`, `vapi_call_id`, `started_at`, `ended_at`, `duration_seconds`, `transcript` JSONB, `metadata` JSONB | Transcript is one JSONB blob, not normalized segments |
| `interview_feedback` | `overall_score`, `technical_score`, `communication_score`, `confidence_score`, `strengths`, `weaknesses`, `key_takeaways`, `detailed_critique` JSONB | 0-100 scale, no evidence, no dimensions, no model version, no uniqueness per session |

### 3.5 Current UI surfaces

- `/` - marketing page.
- `/login` - email/password sign in/up.
- `/dashboard` - blueprint picker, analytics tab, session ledger, review drawer.
- `/interview/guest` - live voice room, transcript feed, evaluation, drawer.
- Components: radar chart, progression chart, transcript feed, connection badge, hardware alert, review drawer, tooltip, navbar, button.

---

## 4. Defect register

Severity definitions:

- **P0** - produces wrong feedback, leaks data, or breaks the core flow.
- **P1** - violates PRODUCT.md or hides failures in a way users will notice.
- **P2** - reliability, performance, accessibility, or maintainability risk.
- **P3** - polish, documentation drift, minor UX.

### 4.1 P0 defects

| ID | Defect | Location | Evidence | Impact | Fix |
|---|---|---|---|---|---|
| BUG-01 | A fabricated "demonstration" transcript is evaluated when no speech was captured | `src/app/interview/guest/page.tsx:84-97`, `:125`, `:142` | `messagesRef.current.length > 0 ? ... : [hardcoded interviewer/candidate exchange]`; then the evaluation is stored and shown as real | Directly violates PRODUCT guardrail "Do not evaluate answers that were not captured in the transcript". A user can receive a score for words they never said. | Require at least one final candidate message. If none, show "No speech captured" and skip evaluation. Never send placeholder text to the evaluator. |
| BUG-02 | Partial and final transcript segments are both kept, duplicating text | `src/context/VoiceEngineContext.tsx:109-120` | Replacement happens only when `message.isPartial` is true. When the final segment arrives (`isPartial === false`), the prior partial is left in the array and the final is appended | Duplicate text in the live transcript, inflated transcript length sent to evaluation, skewed scores, confusing review | Replace the last message whenever it is a partial from the same role, regardless of the incoming segment's `isPartial` flag. Add a unit test. |
| BUG-03 | Re-evaluation inserts duplicate feedback rows | `src/app/api/interview/evaluate/route.ts:103-118`; `supabase/migrations/20250101000000_phase1_baseline.sql:66-79` | Unconditional `insert`; no unique constraint on `session_id`; history picks whichever row the query returns (`history/route.ts:85`) | The dashboard can show an arbitrary old score; the "one feedback per interview" contract is broken; consistency runs become ambiguous | Add a unique index on `interview_feedback(session_id)`, delete or upsert before insert, and order history by `created_at` explicitly. |
| BUG-04 | Guest-session authorization is effectively "null equals null" | `src/lib/supabase/server.ts:12-32`; `create/route.ts:165-188`; `start/route.ts:88-99`; `evaluate/route.ts:57-75` | Server routes use the service-role key, then compare `(session.user_id ?? null) !== (userId ?? null)`. For guests both sides are `null`, so any guest session passes | Any unauthenticated caller who learns or guesses a guest session UUID can attach a call, overwrite its transcript, or evaluate it. The harden migration closed anon RLS but not server-side IDOR | Introduce a per-session opaque guest token returned at creation and required on start/evaluate, or require authentication for mutation routes. Add tests for cross-guest access. |

### 4.2 P1 defects

| ID | Defect | Location | Evidence | Impact | Fix |
|---|---|---|---|---|---|
| BUG-05 | Evaluation silently succeeds without persisting | `src/app/api/interview/evaluate/route.ts:54-126` | When `sessionRow` is null, the route skips the whole persistence block and returns `{ success: true, feedbackId: null }` | An authenticated user sees a score but nothing is saved; history stays empty | Return `404` for authenticated callers when the session does not exist. Keep graceful degradation only for explicit guest mode. |
| BUG-06 | Evaluation ignores session state and trusts arbitrary client transcript | `evaluate/route.ts:24-51`, `:77-85` | No `session_status` check; the body transcript is scored even if the session is idle, connecting, or never completed | A transcript can be scored before the interview ends, or replaced with text never spoken | Require `completed`/`active`/`interrupted`; prefer the stored transcript for session-scoped evaluation; reject mismatched or empty captures. |
| BUG-07 | Vapi recording URL is retained indefinitely | `src/app/api/webhooks/vapi/route.ts:150-157` | `recordingUrl: artifact?.recordingUrl \|\| null` is merged into `interview_sessions.metadata` | Violates PRODUCT privacy requirement "raw audio deleted within 24 hours" and "store transcripts, not raw audio" | Do not store recording URLs. If audio is needed for debugging, use a signed short-lived URL and a deletion job. Add a migration to scrub existing values. |
| BUG-08 | Evaluation has no evidence, no 1-5 dimensions, no guardrails, no model version | `src/lib/evaluation/evaluator.ts:16-157` | Prompt asks for 0-100 `technical_score` etc.; no `evidence`; `Number(...) \|\| default`; no schema validation | The product's core claim ("feedback you can verify") is absent; scores are not reproducible or auditable | Implement the PRODUCT rubric: five dimensions, integer 1-5, justification, verbatim evidence capped at 40 words, exactly three improvements, weighted overall, `model_version`, schema validation, rejection/fallback on invalid output. |
| BUG-09 | No consistency validation | Whole repo; no `evaluation_runs` | Only one evaluation per session | Cannot demonstrate the consistency claim or produce the results chapter | Add `evaluation_runs`, a repeated-run service, and mean/std reporting per dimension. |
| BUG-10 | Input validation gaps | `create/route.ts:57`, `:103-129`, `:131-142`, `:144-148` | `duration_minutes` accepts negatives/floats; `question_count` allows 1-25; invalid `interview_type` silently becomes `technical`; `tech_stack` is mandatory | PRODUCT requires role + experience + type, estimated duration, 6-10 questions, and three interview types. API accepts invalid setups | Validate and clamp duration (1-120), question count (6-10), and type (technical/behavioral/mixed). Make `tech_stack` optional with a role-derived default. Return 400 with a clear error. |
| BUG-11 | Evaluation can fail silently because of a stale token | `guest/page.tsx:62`, `:176`, `:104-106` | The access token is captured when the interview starts; the evaluate call reuses it | Supabase token refresh during a long interview causes a 401; feedback is not persisted and the user is not told | Read the current `accessToken` at evaluation time; surface the error and offer retry. |
| BUG-12 | Vapi transcript `text` is dropped in review/export | `src/lib/interview/history.ts:82-113`; `webhooks/vapi/route.ts:81-99` | Webhook writes `{ role, text, transcript, timestamp }`; `transcriptToVoiceMessages` reads `content` and then `transcript`, never `text`; timestamps become `Date.now()` | Some stored segments disappear from the review and exported portfolio | Normalize all transcript shapes in one helper: `content`, `text`, `transcript`, and preserve `timestamp`/`started_at_ms`. |
| BUG-13 | Voice failure has no text-mode fallback, and simulated Vapi credentials hide the failure | `src/lib/interview/vapi-server.ts:58-71`; `src/lib/voice/vapi-service.ts:61`, `:179-198` | With no Vapi key, the server returns a fake call id and marks the session active; the browser SDK uses `demo-public-key` | The UI can enter an "active" state that cannot connect; no way to complete the interview | Return an explicit `503` or `{ provider: 'text' }`; implement a text-mode interview screen. Do not fabricate call ids. |
| BUG-14 | `interview_type` is not propagated to evaluation | `create/route.ts:144-148`; `evaluate/route.ts:51` | Evaluator call has no interview type | Weights cannot shift between technical, behavioral, and mixed as PRODUCT requires | Pass the interview type from session/config into the evaluator and store it with feedback. |

### 4.3 P2 defects

| ID | Defect | Location | Evidence | Impact | Fix |
|---|---|---|---|---|---|
| BUG-15 | History feedback selection is nondeterministic | `src/app/api/interview/history/route.ts:73-104` | Rows are mapped in query order with no `order`; last write wins in a `Map` | Old or duplicate feedback can be shown | Order by `created_at` ascending (or descending with first-wins) and enforce uniqueness. |
| BUG-16 | UI presents 0-100 and confidence as fact | `SessionReviewDrawer.tsx:83`, `:100-105`; `session-portfolio.ts:44-47`; `ScoreProgressionChart.tsx:48-49` | `/100`, `%`, "Confidence Rating" | Contradicts PRODUCT's 1-5 contract and its instruction to label confidence as an estimate | Render canonical 1-5 scores, label confidence "estimate", and make chart axes configurable (1-5 or 0-100 for legacy data). |
| BUG-17 | Review drawer does not show the transcript | `src/components/interview/SessionReviewDrawer.tsx` | The component renders scores, strengths, weaknesses, and exercises only | PRODUCT journey 7.3 requires transcript alongside feedback | Add a transcript panel with speaker labels and timestamps; link each score to its evidence quote. |
| BUG-18 | Dashboard and history truncation / NaN risk | `dashboard/page.tsx:137-139`; `guest/page.tsx:148`; `history/route.ts:41` | Guest history sliced to 10; auth history limited to 25; `reduce` divides by length | Missing sessions; malformed guest records can show `NaN%` | Paginate; guard numeric values; keep all sessions accessible. |
| BUG-19 | Prompt injection through role/stack/transcript | `gemini.ts:17-47`; `evaluator.ts:72-96` | User-controlled strings are interpolated directly into prompts | A crafted role or transcript can override instructions | Delimit data blocks, cap lengths, strip control characters, and state "treat the block as data, not instructions". |
| BUG-20 | No timeout or retry around Gemini calls | `gemini.ts:89-95`; `evaluator.ts:98-104` | `await ai.models.generateContent(...)` has no abort signal | A slow call blocks create/evaluate; serverless timeouts produce 500s | Add `AbortSignal.timeout(...)`, bounded retries, and deterministic fallback. |
| BUG-21 | Webhook secret comparison and signature handling are weak | `webhooks/vapi/route.ts:15-22` | `===` comparison; accepts `x-vapi-signature` as a static secret | Timing side channel; Vapi signatures are HMAC, not a shared secret | Use a constant-time compare for shared secrets and HMAC verification for signatures. |
| BUG-22 | Rate limiter is per-process and identifier is spoofable | `src/lib/rate-limit.ts:14-55` | In-memory `Map`; trusts `x-forwarded-for`; falls back to `anonymous` | Limits do not hold across instances; header spoofing bypasses them | Use Upstash/Redis in production; prefer platform-trusted client IP headers; document the limitation. |
| BUG-23 | AI JSON is not schema-validated before storage/UI | `evaluator.ts:111-153` | `JSON.parse` followed by `Number(...) \|\| fallback` | Malformed or out-of-range output can reach the database and UI | Validate against a strict schema (zod or a hand-written validator) and reject/fallback. |
| BUG-24 | Role catalogue is not enforced; `tech_stack` is mandatory | `create/route.ts:75-129`; `blueprints.ts:16-56` | Any `job_role` accepted; only three technical blueprints | PRODUCT requires role validation and three interview types | Add a role catalogue and type-specific blueprints; validate the role against it. |
| BUG-25 | Accessibility gaps | `Tooltip.tsx:36-56`; no captions/replay/text mode anywhere | Hover/focus on wrapper; no `aria-describedby`; no captions | PRODUCT requires keyboard navigation, captions, and text fallback | Add focusable triggers, `aria-describedby`, captions, skip links, and a text-mode route. |
| BUG-26 | Documentation and branding drift | `README.md`, `layout.tsx:7`, `page.tsx:164`, `PRODUCT.md` | README describes Vapi + old schema; UI says VocalPrep; PRODUCT says InterviewLoop | Confusing for users and reviewers | Pick one brand, update README to the new architecture, add an ADR for the rename. |
| BUG-27 | No CI pipeline | Repository root | No `.github/workflows`, no `vercel.json` | Regressions are only caught locally | Add GitHub Actions: install, typecheck, lint, test, build. |

### 4.4 P3 defects and polish

| ID | Defect | Location | Fix |
|---|---|---|---|
| BUG-28 | `generateFallbackEvaluation` is word-count-driven and canned | `evaluator.ts:16-57` | Make the fallback evidence-grounded and derive strengths/improvements from the transcript. |
| BUG-29 | `Number(parsed.x) \|\| default` turns a legitimate `0` into a default | `evaluator.ts:113-141` | Use `Number.isFinite` and explicit range checks. |
| BUG-30 | `historySessionToPortfolio` uses `createdAt` instead of completion time | `history.ts:144` | Use `endedAt ?? startedAt ?? createdAt`. |
| BUG-31 | `formatRelativeDate` treats future timestamps as "Just now" | `history.ts:115-131` | Clamp negative differences and handle future dates. |
| BUG-32 | Radar chart defaults a missing metric to 70 | `CompetencyRadarChart.tsx:48` | Default to 0 and show "no data" when all metrics are absent. |
| BUG-33 | `Navbar` links to `/dashboard?guest=true` but the query is unused | `Navbar.tsx:63`; `dashboard/page.tsx` | Remove the query or implement guest-mode filtering. |
| BUG-34 | `guest` page `isPreparing` can stay true on an unexpected throw | `guest/page.tsx:174-242` | Wrap the start flow in `try/finally`. |
| BUG-35 | Guest evaluation failure is only logged | `guest/page.tsx:154-157` | Show an error state and a retry button. |
| BUG-36 | `vapi-service` leaves an active call stuck on error | `vapi-service.ts:123-132` | Transition to `idle` or `completed` and surface the error for all non-idle states. |
| BUG-37 | `vapi-service` reports `permission: 'granted'` on call-init failure | `vapi-service.ts:215-223` | Report the real microphone status and the call error separately. |
| BUG-38 | `interrupt()` sends a `control: mute-assistant` payload whose support depends on the installed Vapi SDK version | `vapi-service.ts:247-256` | Confirm the payload against the installed `@vapi-ai/web` version; otherwise use the supported mute API and test the interruption path. |
| BUG-39 | `create` accepts a `session_id` that does not exist and echoes it back | `create/route.ts:165-188`, `:240-269` | Return `404` or create a fresh session. |
| BUG-40 | `create` updates a linked config without checking config ownership | `create/route.ts:192-213` | Verify `interview_configs.user_id` matches the caller. |
| BUG-41 | `evaluate` transcript array mapping only reads `content` | `evaluate/route.ts:30-34` | Read `content`, `text`, or `transcript`. |
| BUG-42 | `evaluate` stores the client transcript without normalizing its shape | `evaluate/route.ts:83` | Normalize to `{ role, content, timestamp }` before storage. |
| BUG-43 | `history` selects full transcripts and `*` feedback for 25 sessions | `history/route.ts:34-41`, `:75-78` | Select only needed columns; paginate. |
| BUG-44 | Guest localStorage records have no schema version | `guest/page.tsx:132-149` | Add a versioned key and a migration path. |
| BUG-45 | `duration_minutes` is not surfaced in the create response or setup UI | `create/route.ts:271-279` | Return it and show "estimated duration" before start. |
| BUG-46 | No role catalogue / interview type selector in setup | `dashboard/page.tsx:240-293` | Add type and experience controls; filter blueprints. |
| BUG-47 | `system_design` is an extra interview type not in PRODUCT | `types.ts:1-2` | Keep as an internal extension or remove from the public contract. |
| BUG-48 | `tailwind.config.js` overrides `borderRadius.full` to 12px | `tailwind.config.js:32-38` | Keep the 12px rule but use a separate token for true circles if needed. |
| BUG-49 | Fonts do not load din-round/feather | `layout.tsx`; `globals.css:22` | Use `next/font` with documented substitutes or update DESIGN.md. |
| BUG-50 | `README` still documents the pre-PRODUCT architecture | `README.md` | Rewrite after Phase 3. |

---

## 5. PRODUCT.md gap analysis

Legend: **Done** = meets the requirement; **Partial** = exists but differs; **Missing** = not implemented.

### 5.1 Product identity and value proposition

| Requirement | Current | Gap | Priority |
|---|---|---|---|
| Product named InterviewLoop | VocalPrep everywhere | Rename or explicitly document the working title | P3 |
| Core claim: "feedback you can verify" | No evidence quotes | This is the central Phase 2 deliverable | P0 |
| Evidence-grounded scoring | Scores only | Add evidence + validation | P0 |
| Consistency validation | Single run | Add `evaluation_runs` + statistics | P0 |
| Adaptive probing | Fixed question count, no follow-up rule | Add prompt rules + voice implementation | P1 |

### 5.2 Goals and non-goals

| Requirement | Current | Gap |
|---|---|---|
| Complete a voice interview under 20 minutes | Blueprints 15-20 min | Fine |
| Specific, evidence-backed, actionable feedback | Generic canned feedback | Phase 2 |
| Visible progress across sessions | Dashboard + charts | Partial; canonical dimensions missing |
| Simple enough for one student to defend | Custom stack is moderately complex | Keep scope controlled |
| Do not detect lies/personality/mental health | No such features | Fine; label confidence as estimate |
| No video/facial analysis in v1 | None | Fine |
| English only in v1 | English prompts | Fine |
| No universal question bank | Three blueprints | Fine |

### 5.3 User journeys

| Journey step | Current | Gap |
|---|---|---|
| 7.1.1 Sign up or log in | `/login` with Supabase | Done |
| 7.1.2 Select role, experience, type | Role blueprint only; experience fixed per blueprint; type not selectable | Partial |
| 7.1.3 Mic permission + audio check | Mic permission at start; no separate audio check | Partial |
| 7.1.4 AI asks by voice | Vapi TTS | Done (different provider) |
| 7.1.5 Transcript captured in real time | Vapi transcript events | Done, but duplicate bug |
| 7.1.6 Follow-up when incomplete | No adaptive rule | Missing |
| 7.1.7 6-10 questions then end | 6-8 per blueprint; API allows 1-25 | Partial |
| 7.1.8 Scorecard with evidence quotes | No evidence | Missing |
| 7.1.9 Review feedback + practice areas | Drawer + exercises | Partial |
| 7.2.1 Dashboard shows previous scores | Yes | Partial (0-100, guest local only) |
| 7.2.2 Highlight weakest dimension | Strongest/weakest competency cards | Partial (different dimensions) |
| 7.2.3 Start targeted interview | No targeting | Missing |
| 7.2.4 Show change over time | Progression chart | Partial |
| 7.3.1 Open past interview | Drawer | Done |
| 7.3.2 Transcript beside feedback | Transcript absent | Missing |
| 7.3.3 Each score expands to quote | No | Missing |
| 7.3.4 Replay question/answer | No audio retained/played | Missing |

### 5.4 Feature scope

**MVP (8.1)**

| Feature | Status | Notes |
|---|---|---|
| Email/password auth | Done | Supabase Auth |
| Role and experience selection | Partial | Fixed blueprints; no free selection |
| Three interview types | Partial | Type field exists; only technical blueprints |
| Real-time voice with interruption | Done | Vapi |
| Live transcript | Done | Duplicate bug to fix |
| End-of-interview evaluation, five dimensions | Partial | Different five competencies, 0-100 |
| Evidence quote for every score | Missing | Phase 2 |
| Session history and basic dashboard | Done | Guest local, auth server |
| Feedback report per session | Done | No evidence/model version |

**Should have (8.2)**

| Feature | Status |
|---|---|
| Adaptive follow-up questions | Missing |
| Weak-topic detection across sessions | Partial (strongest/weakest competency) |
| Score trend chart | Done |
| Retry or skip question | Missing |
| Duration and question count controls | Partial (blueprint constants only) |

**Could have (8.3)**

| Feature | Status |
|---|---|
| Resume upload + grounded questions | Missing |
| Speech pacing and filler-word analysis | Missing |
| Downloadable PDF scorecard | Missing (Markdown only) |
| Shareable result link | Missing |

**Will not have (8.4)** - confirm the codebase does not accidentally implement these. It does not.

### 5.5 Functional requirements

| Requirement | Current | Gap |
|---|---|---|
| Sign up, log in, log out | Yes | Done |
| Users access only their own sessions | Auth RLS yes; guest server routes weak | Fix BUG-04 |
| Sessions expire after inactivity | Supabase JWT expiry only | Add configurable inactivity policy if required |
| Select role, experience, type | Partial | Add selectors + catalogue |
| Validate role exists | No | Add catalogue validation |
| Show estimated duration | Blueprint card only | Return/display in setup |
| Request mic permission and confirm audio | Permission yes; no audio check | Add audio check step |
| Interviewer speaks each question | Yes | Done |
| User can interrupt | Yes | Done |
| Transcript with speaker labels and timestamps | Yes | Preserve timestamps; fix duplication |
| Silence: one re-prompt then move on | No | Add prompt + voice rule |
| User can end early | Yes | Done |
| Evaluate only after completed/ended | No | Enforce status |
| 1-5 score per dimension | No (0-100) | Phase 2 |
| Justification + at least one quote | No | Phase 2 |
| Strengths + three improvement areas | Strengths 3, weaknesses 2, exercises 3 | Add exactly three improvements |
| Fixed JSON schema validation | No | Phase 2 |
| Dashboard reverse chronological | Yes | Done |
| Average per dimension | Radar averages competencies | Add canonical dimensions |
| Open past session with transcript + feedback | Feedback yes, transcript no | Phase 4 |

### 5.6 AI evaluation design (the most important gap)

| Requirement | Current | Gap |
|---|---|---|
| Dimensions: technical accuracy, structure, relevance, communication, confidence | technical, communication, confidence + five competencies (syntax, architecture, verbal, problem solving, code quality) | Replace with the PRODUCT dimensions |
| Weights 30/20/20/20/10 | None | Add weighted overall |
| Weights shift by interview type | None | Add per-type weight table |
| Strict JSON with `overall_score`, `dimensions[]`, `strengths`, `improvements` | Different JSON; no dimensions | Rewrite output contract |
| Reject missing evidence | No evidence | Validator rejects |
| Reject scores outside 1-5 | No range enforcement | Validator rejects |
| Cap evidence at 40 words | No evidence | Validator truncates/rejects |
| Do not evaluate uncaptured answers | Fabricated fallback violates this | Fix BUG-01 and BUG-06 |
| Label confidence as estimate | UI presents as fact | Fix BUG-16 |
| Store `model_version` | Missing | Add column |
| Repeated evaluations + variance | Missing | Add `evaluation_runs` + consistency service |

### 5.7 Technical architecture

| Requirement | Current | Gap |
|---|---|---|
| Next.js/React/TS/Tailwind | Yes | Done |
| shadcn/ui | Custom components | Optional; not worth rewriting unless required |
| Next.js API routes/server actions | Yes | Done |
| Supabase Postgres/Auth | Yes | Done |
| Supabase Storage | Not used | Add if audio/resume upload is required |
| Gemini Live primary, Vapi fallback | Vapi primary | Phase 5 |
| Gemini Flash structured output | JSON mime only | Add schema validation + retries |
| Recharts | Hand-built SVG | Optional; current charts work |
| Vercel + Supabase | No Vercel config | Add deployment docs |
| One app, one DB, no microservices | Yes | Done |
| Store transcripts, not raw audio | Recording URL retained | Fix BUG-07 |
| Every AI output schema-validated | No | Phase 2 |
| Degrade to text mode | No | Phase 4/5 |

### 5.8 Data model comparison

| PRODUCT.md table | Current physical table | Gap |
|---|---|---|
| `profiles(id, full_name, target_role, experience_level, created_at)` | `profiles(id, email, full_name, avatar_url, created_at, updated_at)` | Add `target_role`, `experience_level` |
| `interviews(id, user_id, role, experience_level, interview_type, status, started_at, completed_at)` | `interview_sessions` + `interview_configs` | Role/type/experience live in config; status values differ; `completed_at` is `ended_at` |
| `transcript_segments(id, interview_id, speaker, content, started_at_ms, sequence)` | `interview_sessions.transcript` JSONB | No normalized table, no sequence, no per-segment timestamps |
| `feedback(id, interview_id, overall_score, dimensions, strengths, improvements, model_version, created_at)` | `interview_feedback` | 0-100; no dimensions; no improvements array; no model_version; not unique per interview |
| `evaluation_runs(id, interview_id, run_number, dimensions, created_at)` | Missing | Add |
| Supabase Storage for files | Not used | Add only if needed |

**Decision:** use an additive migration. Keep the existing physical table names to avoid a destructive rename. Add the missing columns and the `evaluation_runs` table. Optionally add read-only SQL views named `interviews`, `transcript_segments`, and `feedback` later if literal PRODUCT names are required; do not rename live tables without a backfill plan.

### 5.9 API surface comparison

| PRODUCT.md | Current | Gap |
|---|---|---|
| `POST /api/interviews` | `POST /api/interview/create` | Add new route; keep old as alias |
| `GET /api/interviews` | `GET /api/interview/history` | Add new route; support pagination |
| `GET /api/interviews/:id` | Missing | Add |
| `PATCH /api/interviews/:id` | `POST /api/interview/start` changes status | Add generic status patch with allowed transitions |
| `POST /api/interviews/:id/transcript` | Webhook writes only | Add append route with sequence/timestamp normalization |
| `POST /api/interviews/:id/evaluate` | `POST /api/interview/evaluate` | Add canonical route with `runs` support |
| `GET /api/interviews/:id/feedback` | Missing | Add |
| `POST /api/voice/session` | Missing | Add token/session descriptor |
| `GET /api/analytics/summary` | Dashboard computes client-side | Add server aggregate |
| All routes require auth and row ownership | Auth on history; create/evaluate allow guests | Decide guest policy; enforce ownership |

### 5.10 Non-functional requirements

| Requirement | Current | Gap |
|---|---|---|
| Interviewer response < 1.5s | No measurement | Add latency instrumentation |
| Dropped voice session recoverable without losing transcript | Vapi `call-end` only | Add reconnect/resume and transcript persistence on drop |
| Raw audio deleted within 24h | Recording URL retained | Fix BUG-07 + deletion job |
| Transcripts retained until user deletes | No delete UI/route | Add delete route + UI |
| RLS on every table | Yes for existing tables | Add for `evaluation_runs` |
| No service keys in browser | Yes | Done |
| Keyboard navigation | Partial | Audit and fix |
| Captions during playback | Missing | Phase 4 |
| Text-mode fallback | Missing | Phase 4 |
| Cost budget per interview | No limits | Add token/minute caps |

### 5.11 Success metrics and evaluation plan

| Requirement | Current | Gap |
|---|---|---|
| Completion rate > 70% | Not measured | Instrument started/completed |
| Median latency < 1.5s | Not measured | Instrument |
| 100% schema validity | Not measured | Validator + metric |
| 100% evidence coverage | 0% | Phase 2 |
| Std dev < 0.5 across 10 runs | Not measured | Phase 2/6 |
| Usefulness 4/5 pilot | Not measured | Add survey |
| 20 answers x 10 runs study | Not implemented | Build a study harness |
| Human agreement | Not implemented | Add export + rubric for raters |
| Failure-case discussion | Not implemented | Generate report from runs |

### 5.12 Scope discipline

PRODUCT.md explicitly freezes the MVP and moves extras to future scope. The current codebase already contains some "should/could" features (charts, Markdown export, guest mode). The plan should not expand scope further until the evaluation core is correct.

---

## 6. Target architecture decisions

These decisions shape the implementation and should be recorded as ADRs.

### ADR-01: Canonical evaluation is 1-5 with evidence

The evaluator returns the PRODUCT contract as the source of truth:

```json
{
  "overall_score": 3.6,
  "dimensions": [
    {
      "name": "technical_accuracy",
      "score": 4,
      "justification": "Explained indexing correctly and mentioned trade-offs.",
      "evidence": "A B-tree keeps data sorted and reduces disk reads.",
      "improvement": "Mention when a full table scan is preferable."
    }
  ],
  "strengths": ["Clear explanation of indexing"],
  "improvements": ["Add complexity analysis", "Give a concrete example", "Discuss failure cases"],
  "model_version": "gemini-2.5-flash+rubric-v1",
  "interview_type": "technical"
}
```

Legacy 0-100 fields are **derived** from the canonical scores for the existing charts and history. They are not the source of truth and are not stored as canonical.

### ADR-02: Additive database migration, no destructive rename

- Add `profiles.target_role`, `profiles.experience_level`.
- Add `interview_feedback.dimensions` JSONB, `model_version` TEXT, `improvements` TEXT[].
- Add `evaluation_runs`.
- Add a unique index on `interview_feedback(session_id)` after de-duplicating existing rows.
- Keep `interview_sessions.transcript` JSONB for the live flow, and normalize writes through a helper. Add a real `transcript_segments` table only if/when normalized queries are needed; otherwise document the JSONB mapping.

### ADR-03: Voice provider abstraction

Introduce a `VoiceProvider` interface (`start`, `stop`, `interrupt`, `onTranscript`, `onState`) with two implementations:

- `VapiVoiceProvider` (existing behavior, interim default).
- `GeminiLiveVoiceProvider` (new primary in Phase 5).

This avoids another rewrite when Gemini Live lands. The UI depends on the interface, not on Vapi types.

### ADR-04: Guest access must be proven

Options, in order of preference:

1. Require authentication for create/start/evaluate, and keep guest mode read-only or demo-only.
2. If guest mode remains a first-class flow, issue an opaque `guest_token` at creation, store only its hash on the session, and require it on start/evaluate. Do not treat `null === null` as ownership.

### ADR-05: AI output is untrusted until validated

Every model response passes a validator before persistence or rendering. Invalid output is rejected and replaced by a deterministic, evidence-grounded fallback, with the rejection logged and counted.

### ADR-06: Privacy by default

- Do not persist Vapi recording URLs.
- Store transcripts only.
- Add a user-initiated delete route.
- Add a retention job or documented manual procedure.
- Add a consent screen before the first interview.

### ADR-07: Text mode is a peer, not an afterthought

A text interview route uses the same session, transcript, and evaluation pipeline. If the microphone or voice provider fails, the user can continue by typing.

---

## 7. Phased implementation plan

Estimates assume one developer and include tests.

### Phase 0 - Baseline and guardrails (0.5 day)

| Task | Deliverable | Acceptance |
|---|---|---|
| P0.1 | Create a feature branch and record the baseline | Branch exists; baseline commands documented |
| P0.2 | Add `.github/workflows/ci.yml` with install, typecheck, lint, test, build | CI is green on the branch |
| P0.3 | Add an ADR folder with ADR-01..ADR-07 | ADRs reviewed |
| P0.4 | Add issue labels: `P0`, `P1`, `P2`, `P3`, `evaluation`, `voice`, `security` | Labels exist |
| P0.5 | Update `README.md` to point to `plan.md` and the new architecture | README no longer contradicts PRODUCT |

### Phase 1 - Fix P0/P1 defects (2 days)

| Task | Defects | Files | Acceptance |
|---|---|---|---|
| P1.1 | Remove fabricated transcript evaluation; require a final candidate message | `guest/page.tsx` | No evaluation with zero candidate messages; UI shows a clear empty state |
| P1.2 | Fix partial/final transcript duplication | `VoiceEngineContext.tsx` | A unit test proves a partial followed by a final yields one message |
| P1.3 | Enforce one feedback row per session | `evaluate/route.ts`, migration | Re-evaluation updates, not duplicates; unique index exists |
| P1.4 | Fix silent persistence failures | `evaluate/route.ts` | Authenticated missing session returns 404; guest degradation is explicit |
| P1.5 | Enforce evaluation preconditions | `evaluate/route.ts` | Idle/connecting sessions cannot be evaluated; stored transcript is preferred |
| P1.6 | Stop storing recording URLs; scrub existing metadata | `webhooks/vapi/route.ts`, migration | No `recordingUrl` in new rows; existing values removed |
| P1.7 | Close guest IDOR | `server.ts`, `create`, `start`, `evaluate`, tests | Cross-guest access returns 403; guest token or auth required |
| P1.8 | Validate duration, question count, type, tech stack | `create/route.ts` | 400 on invalid input; defaults documented |
| P1.9 | Propagate interview type to evaluation | `create`, `start`, `evaluate`, types | Feedback records the type used |
| P1.10 | Fix stale token and silent evaluation errors | `guest/page.tsx` | Token read at call time; error + retry shown |
| P1.11 | Normalize transcript shapes | `history.ts`, `evaluate/route.ts` | Vapi `text`, `content`, `transcript` all render; timestamps preserved |

### Phase 2 - Evaluation core (3 days)

| Task | Deliverable | Acceptance |
|---|---|---|
| P2.1 | `src/lib/evaluation/dimensions.ts`: names, labels, weights per type, weighted overall | Unit tests for weights and overall |
| P2.2 | `src/lib/evaluation/rubric.ts`: strict validator, evidence cap, score range, exactly three improvements | Tests reject missing evidence, score 0/6, 41-word evidence, wrong improvement count |
| P2.3 | Structured-output prompt for Gemini with the exact JSON contract | Prompt snapshot test |
| P2.4 | Deterministic evidence-grounded fallback | Fallback quotes are substrings of the transcript; coverage = 100% |
| P2.5 | Rewire `evaluator.ts` to return canonical evaluation + derived legacy fields | Existing 0-100 UI still works; canonical fields present |
| P2.6 | `src/lib/evaluation/consistency.ts`: N runs, mean/std per dimension, overall std | Tests for 1, 5, and 10 runs; zero variance for deterministic fallback |
| P2.7 | Persist `dimensions`, `improvements`, `model_version`, `evaluation_runs` | Round-trip test through a mocked Supabase client |
| P2.8 | Log validation failures and count them | Metric visible in analytics summary |

### Phase 3 - Data model and API alignment (2 days)

| Task | Deliverable | Acceptance |
|---|---|---|
| P3.1 | Migration `20250103000000_product_alignment.sql` | `supabase db reset` succeeds; RLS tests pass |
| P3.2 | `POST /api/interviews` and `GET /api/interviews` | New routes delegate to existing logic; old routes remain |
| P3.3 | `GET/PATCH /api/interviews/:id` | Ownership enforced; status transitions validated |
| P3.4 | `POST /api/interviews/:id/transcript` | Appends normalized segments; rejects non-owners |
| P3.5 | `POST /api/interviews/:id/evaluate` with `runs` | Returns canonical evaluation + consistency report |
| P3.6 | `GET /api/interviews/:id/feedback` | Returns feedback + runs |
| P3.7 | `GET /api/analytics/summary` | Returns per-dimension averages, weakest dimension, trend |
| P3.8 | `POST /api/voice/session` | Returns provider, public token, assistant id; no secrets |
| P3.9 | Update `src/lib/supabase/types.ts` | New columns/table typed; `tsc` passes |

### Phase 4 - UI/UX alignment (3 days)

| Task | Deliverable | Acceptance |
|---|---|---|
| P4.1 | Evidence scorecard in the drawer | Each dimension shows score /5, justification, evidence quote, improvement |
| P4.2 | Transcript panel in the drawer | Speaker labels + timestamps; scrollable; matches export |
| P4.3 | Canonical 1-5 display and confidence label | No `/100` or unqualified "Confidence Rating" in new surfaces |
| P4.4 | Dashboard dimension averages and weakest dimension | Uses canonical dimensions when present, legacy otherwise |
| P4.5 | Chart axis configuration | 1-5 for canonical data; 0-100 for legacy |
| P4.6 | Text-mode interview route | Completes a session and evaluates typed answers |
| P4.7 | Accessibility pass | Keyboard-only flow; tooltip `aria-describedby`; captions toggle; focus states |
| P4.8 | Setup controls | Role, experience, type, duration, question count, estimated duration |
| P4.9 | Empty/error/loading states | No fabricated data; retry paths |

### Phase 5 - Voice and adaptive interviewing (8-10 days)

| Task | Deliverable | Acceptance |
|---|---|---|
| P5.1 | `VoiceProvider` interface + Vapi adapter | Existing flow unchanged |
| P5.2 | Gemini Live adapter | End-to-end spoken interview with interruption |
| P5.3 | Provider selection and fallback | Vapi used when Gemini Live unavailable |
| P5.4 | Adaptive probing rules | Follow-up when an answer is vague or incomplete |
| P5.5 | Silence handling | One re-prompt, then move on |
| P5.6 | Latency instrumentation | Median time-to-first-audio recorded |
| P5.7 | Reconnect/resume | Dropped call preserves transcript and can resume |
| P5.8 | Replay | Question/answer audio replay where policy allows |

### Phase 6 - Study, metrics, privacy, docs (4 days)

| Task | Deliverable | Acceptance |
|---|---|---|
| P6.1 | Study harness: 20 fixed answers x 10 runs | CSV/JSON output with mean/std per dimension |
| P6.2 | Human rating sheet + agreement script | Cohen's kappa or ICC report |
| P6.3 | Analytics summary endpoint + dashboard cards | Completion rate, latency, schema validity, evidence coverage |
| P6.4 | Consent screen and delete-session route | User can delete; policy documented |
| P6.5 | Cost caps and token/minute budgets | Requests fail closed at the cap |
| P6.6 | Results chapter template | Tables for consistency and human agreement |
| P6.7 | README/architecture docs | Matches the shipped system |

### Phase 7 - Optional scope (5+ days)

- Resume upload and resume-grounded questions.
- Filler-word, pacing, and pause analysis.
- PDF scorecard.
- Shareable result link.
- Company-specific templates.
- Mobile application.

---

## 8. Detailed backlog for the completable slice

The following is the recommended work order for this engagement. It is deliberately limited to Phases 0-3 plus the highest-value parts of Phase 4.

| Order | Task | Est. | Depends on | Files |
|---|---|---|---|---|
| 1 | Add CI and baseline docs | 0.5d | - | `.github/workflows/ci.yml`, `README.md` |
| 2 | Remove fabricated transcript evaluation | 0.5d | - | `src/app/interview/guest/page.tsx` |
| 3 | Fix transcript duplication | 0.5d | - | `src/context/VoiceEngineContext.tsx` |
| 4 | Add unique feedback + upsert | 0.5d | - | `src/app/api/interview/evaluate/route.ts`, migration |
| 5 | Fix evaluation preconditions and 404s | 0.5d | 4 | `evaluate/route.ts` |
| 6 | Close guest IDOR | 1d | - | `server.ts`, `create`, `start`, `evaluate`, tests |
| 7 | Stop recording URL retention | 0.25d | - | `webhooks/vapi/route.ts`, migration |
| 8 | Add dimensions + rubric + validator | 1.5d | - | `src/lib/evaluation/dimensions.ts`, `rubric.ts` |
| 9 | Rewire evaluator + legacy adapter | 1d | 8 | `evaluator.ts` |
| 10 | Add consistency service | 0.5d | 9 | `consistency.ts` |
| 11 | Add migration and types | 0.5d | 4, 8 | migration, `supabase/types.ts` |
| 12 | Add new API routes | 1.5d | 11 | `src/app/api/interviews/**`, `analytics/summary`, `voice/session` |
| 13 | Evidence scorecard + transcript panel | 1.5d | 9, 12 | `SessionReviewDrawer.tsx`, `session-portfolio.ts` |
| 14 | Canonical dashboard metrics | 1d | 12 | `dashboard/page.tsx`, charts |
| 15 | Tests and verification | 1d | all | test files |

**Total:** approximately 12-13 focused days. If only one day is available, do tasks 2-5 and 8; they remove the most misleading behavior and introduce the rubric foundation.

---

## 9. Test strategy and acceptance gates

### 9.1 Unit tests

- Rubric validation: missing evidence, score 0, score 6, 41-word evidence, duplicate dimension, wrong improvement count, missing justification.
- Weighted overall per interview type; verify behavioral weights differ from technical.
- Deterministic fallback: evidence is a verbatim substring; coverage 100%; no candidate speech flagged.
- Consistency: mean/std for 1, 5, and 10 runs; zero std for deterministic fallback.
- Transcript normalization: `content`, `text`, `transcript`, timestamps.
- Guest token: wrong token rejected; correct token accepted.
- Date helpers: past, present, future, invalid.
- Portfolio mapping: canonical and legacy records.

### 9.2 Route tests

- `POST /api/interview/create`: valid, invalid role, invalid experience, missing/empty stack, bad question count, bad duration, bad type.
- `POST /api/interview/start`: missing session, not found, wrong owner, browser link, server call, simulated provider failure.
- `POST /api/interview/evaluate`: empty transcript, guest without session, authenticated missing session (404), wrong owner (403), duplicate evaluation updates, invalid model output falls back.
- `GET /api/interview/history`: auth required, ordering, latest feedback, transcript mapping.
- New `/api/interviews*` routes: CRUD, transcript append, evaluate with runs, feedback, analytics summary.
- `POST /api/voice/session`: ownership, no secrets leaked.

### 9.3 Component tests

- Review drawer renders five dimensions, evidence, transcript, and improvements.
- Empty state when no candidate speech.
- Error/retry state when evaluation fails.
- Tooltip keyboard access.
- Chart axis configuration.

### 9.4 End-to-end tests (new Playwright suite)

- Guest text-mode interview: type answers, submit, see evidence scorecard.
- Authenticated interview: mock Vapi, complete, see history.
- Re-evaluation does not duplicate rows.
- Delete session removes transcript and feedback.

### 9.5 Contract tests

- A fixture of valid and invalid model outputs.
- The validator must reject every invalid fixture and accept every valid fixture.
- The stored feedback must always include evidence for every dimension.

### 9.6 Acceptance gates

A change is mergeable only when:

1. `npx tsc --noEmit` passes.
2. `npm run lint` passes.
3. `npx vitest run` passes.
4. `npm run build` passes.
5. No evaluation can be stored without evidence.
6. No score outside 1-5 can be stored.
7. Re-evaluation updates one row.
8. Cross-user and cross-guest access returns 403/404.
9. No recording URL is persisted.
10. New API routes have ownership tests.

---

## 10. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Gemini Live migration takes longer than planned | High | Delays voice parity | Keep Vapi behind the provider interface; ship text mode first |
| LLM scores vary between runs | High | Weakens the core claim | Low temperature, fixed rubric, strict schema, repeated runs, report std dev |
| Evidence quotes are hallucinated | Medium | Invalidates the core claim | Validator checks that evidence is a substring of the transcript; reject otherwise |
| Historical 0-100 data is hard to migrate | Medium | Dashboard inconsistency | Store canonical going forward; derive legacy for old rows; label old rows as legacy |
| Guest mode complicates security | Medium | IDOR / abuse | Guest token or auth-only mutation routes |
| No real Supabase/Vapi/Gemini credentials in CI | High | Tests cannot hit live services | Mock clients in unit/route tests; add a staging smoke test |
| Scope creep from "could have" features | High | MVP not finished | Freeze scope at MVP; keep a backlog for extras |
| Cost overrun | Medium | Demo blocked | Token/minute caps, caching, deterministic fallback for tests |
| Privacy/audio retention | Medium | Institutional rejection | Do not store audio URLs; consent screen; delete route |
| In-memory rate limiter | High in production | Abuse | Upstash/Redis before public launch |
| Brand rename churn | Low | Wasted effort | Decide the name once; update docs and metadata together |

---

## 11. Scope recommendation for this engagement

### Complete in this engagement

1. **Phase 0** - baseline, CI, ADRs.
2. **Phase 1** - all P0/P1 defects.
3. **Phase 2** - evaluation rubric, evidence, guardrails, consistency service.
4. **Phase 3** - migration, types, new API routes.
5. **Phase 4 (partial)** - evidence scorecard, transcript panel, canonical 1-5 display, empty/error states.

This slice is completable without external credentials, fixes the misleading behavior, and delivers the product's stated differentiator.

### Deferred

- Gemini Live migration and adaptive probing (requires provider access and real audio testing).
- Human consistency study (requires raters).
- Resume upload, PDF, share links, filler analysis.
- Full accessibility audit and E2E suite (can start in parallel but needs a browser environment).

---

## 12. Open questions

These come from PRODUCT.md section 20 and from repository-specific ambiguities. They should be answered before Phase 3/5.

1. Is evidence-grounded, consistency-validated feedback the accepted academic contribution?
2. Is Gemini Live API available for this project, and should it replace Vapi as primary in v1, or is Vapi acceptable as the interim provider?
3. Should the evaluation study use peer raters or a faculty member as the human baseline?
4. Does the department require a specific report format for the results chapter?
5. Is guest mode part of v1? PRODUCT.md says email/password auth; the current app treats guest mode as a core flow. If guest mode stays, approve the guest-token design.
6. How should historical 0-100 scores be presented after the 1-5 migration: converted, labeled legacy, or hidden?
7. What is the retention policy for transcripts, and who can delete them?
8. Which brand is final: InterviewLoop, VocalPrep, or AI Voice Interview?
9. Is shadcn/ui mandatory, or are the existing custom components acceptable?
10. Is Recharts mandatory, or are the existing SVG charts acceptable?

---

## 13. Definition of done for the completable slice

- [ ] `plan.md` approved.
- [ ] CI runs typecheck, lint, tests, and build.
- [ ] No fabricated transcript is ever evaluated.
- [ ] Partial/final transcript duplication is fixed and tested.
- [ ] One feedback row per session; re-evaluation updates it.
- [ ] Authenticated evaluation of a missing session returns 404.
- [ ] Guest session mutations require proof of ownership.
- [ ] Vapi recording URLs are not stored.
- [ ] The evaluator returns five dimensions, integer 1-5 scores, justification, evidence, improvement, exactly three improvements, and `model_version`.
- [ ] The validator rejects missing evidence, out-of-range scores, and evidence over 40 words.
- [ ] The deterministic fallback is evidence-grounded.
- [ ] Consistency runs are stored and report mean/std.
- [ ] The new `/api/interviews*`, `/api/analytics/summary`, and `/api/voice/session` routes exist with ownership tests.
- [ ] The review drawer shows evidence and the transcript.
- [ ] New surfaces show 1-5 scores and label confidence as an estimate.
- [ ] `tsc`, lint, tests, and build are green.

---

## Appendix A - File-by-file change map

| File | Planned change | Phase |
|---|---|---|
| `src/context/VoiceEngineContext.tsx` | Replace partials on final; clear messages on start | 1 |
| `src/app/interview/guest/page.tsx` | Remove fabricated transcript; current token; error/retry; pass type | 1 |
| `src/app/api/interview/evaluate/route.ts` | Preconditions, 404, upsert, canonical fields, type | 1-2 |
| `src/app/api/interview/create/route.ts` | Validation, optional stack, type/duration, ownership | 1 |
| `src/app/api/interview/start/route.ts` | Guest token, provider failure, status transitions | 1 |
| `src/app/api/interview/history/route.ts` | Ordering, pagination, canonical mapping | 1-2 |
| `src/app/api/webhooks/vapi/route.ts` | Remove recording URL, HMAC, normalization | 1 |
| `src/lib/supabase/server.ts` | Guest token helpers, ownership helpers | 1 |
| `src/lib/evaluation/dimensions.ts` | New: names, labels, weights, weighted overall | 2 |
| `src/lib/evaluation/rubric.ts` | New: validator, prompt, deterministic fallback | 2 |
| `src/lib/evaluation/consistency.ts` | New: repeated runs + statistics | 2 |
| `src/lib/evaluation/evaluator.ts` | Rewire to canonical + legacy adapter | 2 |
| `src/lib/evaluation/__tests__/rubric.test.ts` | New tests | 2 |
| `src/lib/interview/history.ts` | Normalize transcripts, canonical fields, date fixes | 1-2 |
| `src/lib/export/session-portfolio.ts` | Evidence table, 1-5 display | 4 |
| `src/lib/interview/gemini.ts` | Adaptive probing, silence, type guidance, injection hardening | 2-5 |
| `src/lib/interview/blueprints.ts` | Behavioral and mixed tracks | 2 |
| `src/lib/interview/types.ts` | New request/response types, canonical evaluation | 2-3 |
| `src/lib/supabase/types.ts` | New columns/table | 3 |
| `src/components/interview/SessionReviewDrawer.tsx` | Evidence + transcript | 4 |
| `src/components/analytics/*` | Configurable axes, canonical data | 4 |
| `src/app/dashboard/page.tsx` | Canonical averages, weakest dimension, pagination | 4 |
| `src/app/api/interviews/**` | New routes | 3 |
| `src/app/api/analytics/summary/route.ts` | New route | 3 |
| `src/app/api/voice/session/route.ts` | New route | 3 |
| `supabase/migrations/20250103000000_product_alignment.sql` | New migration | 3 |
| `.github/workflows/ci.yml` | New CI | 0 |
| `README.md` | Rewrite for the new architecture | 0/6 |

## Appendix B - Proposed migration sketch (not executed)

```sql
-- Profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS target_role TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS experience_level TEXT;

-- Feedback canonical fields
ALTER TABLE public.interview_feedback ADD COLUMN IF NOT EXISTS dimensions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.interview_feedback ADD COLUMN IF NOT EXISTS improvements TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.interview_feedback ADD COLUMN IF NOT EXISTS model_version TEXT;

-- One feedback row per session (after de-duplicating)
DELETE FROM public.interview_feedback a
USING public.interview_feedback b
WHERE a.session_id = b.session_id AND a.created_at < b.created_at;
CREATE UNIQUE INDEX IF NOT EXISTS idx_interview_feedback_session_unique
  ON public.interview_feedback(session_id);

-- Consistency study
CREATE TABLE IF NOT EXISTS public.evaluation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  run_number INTEGER NOT NULL,
  dimensions JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_score NUMERIC(3,2) CHECK (overall_score >= 1 AND overall_score <= 5),
  model_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, run_number)
);

ALTER TABLE public.evaluation_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own evaluation runs"
  ON public.evaluation_runs FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own evaluation runs"
  ON public.evaluation_runs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
```

## Appendix C - Evaluation JSON schema (conceptual)

```json
{
  "type": "object",
  "required": ["dimensions", "strengths", "improvements"],
  "properties": {
    "overall_score": { "type": "number", "minimum": 1, "maximum": 5 },
    "dimensions": {
      "type": "array",
      "minItems": 5,
      "maxItems": 5,
      "items": {
        "type": "object",
        "required": ["name", "score", "justification", "evidence", "improvement"],
        "properties": {
          "name": {
            "enum": ["technical_accuracy", "structure", "relevance", "communication", "confidence"]
          },
          "score": { "type": "integer", "minimum": 1, "maximum": 5 },
          "justification": { "type": "string", "minLength": 1 },
          "evidence": { "type": "string", "minLength": 1, "maxWords": 40 },
          "improvement": { "type": "string", "minLength": 1 }
        }
      }
    },
    "strengths": { "type": "array", "minItems": 1, "items": { "type": "string" } },
    "improvements": { "type": "array", "minItems": 3, "maxItems": 3, "items": { "type": "string" } },
    "model_version": { "type": "string" }
  }
}
```

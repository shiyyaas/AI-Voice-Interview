# InterviewLoop

InterviewLoop is a voice-first mock interview practice app. A candidate speaks with an AI
interviewer in real time, the transcript is scored on five dimensions, and every score is
backed by a verbatim quote from the transcript.

The product specification lives in [PRODUCT.md](./PRODUCT.md). The implementation plan and
defect register live in [PLAN.md](./PLAN.md). Architecture decisions are recorded in
[docs/adr](./docs/adr), with the current system overview in
[docs/architecture.md](./docs/architecture.md) and the study write-up template in
[docs/results-template.md](./docs/results-template.md).

## Stack

- **Next.js 14** (App Router) + TypeScript + Tailwind CSS
- **Vapi** Web SDK for real-time voice (interim provider; Gemini Live is staged)
- **Google Gemini** (`gemini-2.5-flash`) for prompt synthesis and structured evaluation
- **Supabase** (Postgres + Row Level Security) for profiles, interviews, and feedback

## Evaluation model

Feedback is canonical at 1-5 per dimension:

| Dimension | Weight (technical) |
| --- | --- |
| Technical accuracy | 30% |
| Structure | 20% |
| Relevance | 20% |
| Communication | 20% |
| Confidence | 10% |

Weights shift for behavioral and mixed interviews. Each dimension carries a justification,
a verbatim evidence quote (max 40 words), and one improvement. `overall_score` is the
weighted mean. Legacy 0-100 fields are derived for older charts and exports.

Model output is untrusted until validated. `src/lib/evaluation/rubric.ts` rejects missing
or ungrounded evidence, non-integer or out-of-range scores, duplicate dimensions, and an
improvement count other than three. Invalid output falls back to a deterministic,
evidence-grounded evaluator. Repeated runs are stored in `evaluation_runs` for consistency
reporting (mean and standard deviation).

## How it works

1. `POST /api/interviews` (or the legacy `POST /api/interview/create`) synthesizes a
   role-specific prompt, stores an interview config, and creates an interview session.
   Guest callers receive an opaque `guest_token`; only its SHA-256 hash is stored.
2. The guest page starts the Vapi WebRTC call and passes the generated system prompt as an
   assistant override.
3. When the call starts, the browser posts the Vapi call id to
   `POST /api/interview/start`, which links it to the session.
4. When the call ends, `POST /api/webhooks/vapi` stores the normalized transcript,
   duration, and metadata. Recording URLs are never stored.
5. `POST /api/interviews/:id/evaluate` (or the legacy `POST /api/interview/evaluate`)
   validates and persists canonical feedback. Re-evaluation updates one row.
6. The review drawer shows the evidence scorecard beside the transcript and exports a
   Markdown portfolio. `/interview/text` provides a typed fallback with the same pipeline.

Guest sessions use `user_id = NULL` and require the guest token for every mutation.
Authenticated sessions require a matching `auth.uid()`. `null === null` is never treated
as ownership.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

Then:

1. Create a Supabase project and run the files in `supabase/migrations/` in order
   (baseline, guest RLS hardening, product alignment, repair grants). The repair
   migration fixes table grants and adds any skipped product-alignment columns.
2. Create a Vapi assistant with a web call transport, and set its server URL to
   `<your-app-url>/api/webhooks/vapi` with an `x-vapi-secret` header matching
   `VAPI_WEBHOOK_SECRET`.
3. Add the Supabase and Vapi keys to `.env.local`. Guest interviews also need
   `SUPABASE_SERVICE_ROLE_KEY` on the server. Enable email/password auth in Supabase
   if you want accounts. Voice mode needs both `NEXT_PUBLIC_VAPI_PUBLIC_KEY` and
   `NEXT_PUBLIC_VAPI_ASSISTANT_ID`.

Without keys the app still renders and `/interview/text` still works. Prompt generation
and evaluation fall back to deterministic implementations; voice start returns an explicit
`503` with a text-mode hint instead of fabricating a call id.

## Scripts

```bash
npm run dev      # local development
npm run build    # production build (includes type checking)
npm run start    # serve the production build
npm test         # Vitest unit tests
npm run lint     # ESLint via next lint
npm run study    # 20 fixed answers x 10 runs -> study-output/
npm run agreement # Cohen's kappa / ICC against human ratings
npm run test:e2e  # Playwright smoke suite (Chromium)
```

## API routes

| Route | Purpose |
| --- | --- |
| `POST /api/interviews` | Create an interview (canonical) |
| `GET /api/interviews` | List the caller's interviews with pagination |
| `GET/PATCH /api/interviews/:id` | Fetch one interview; update status with validated transitions |
| `POST /api/interviews/:id/transcript` | Append normalized transcript segments |
| `POST /api/interviews/:id/evaluate` | Evaluate with optional repeated `runs` |
| `GET /api/interviews/:id/feedback` | Feedback plus evaluation runs |
| `DELETE /api/interviews/:id` | Delete a session, transcript, and feedback |
| `GET /api/interviews/:id/resume` | Saved transcript and resume descriptor |
| `POST /api/interviews/:id/telemetry` | Persist voice latency metrics |
| `POST /api/interviews/:id/share` | Create an expiring signed share link |
| `GET /api/analytics/summary` | Dimension averages, completion, schema validity, evidence coverage, latency |
| `GET /share/:token` | Public read-only scorecard |
| `POST /api/voice/session` | Provider descriptor and public token (no secrets) |
| `POST /api/interview/create` | Legacy alias for interview creation |
| `POST /api/interview/start` | Link a browser-started call or start a server call |
| `POST /api/interview/evaluate` | Legacy alias for evaluation |
| `GET /api/interview/history` | Legacy alias for listing interviews |
| `POST /api/webhooks/vapi` | Vapi end-of-call reports (HMAC or shared secret) |

## Notes and current limitations

- Guest history is stored in `localStorage` under a versioned key, with migration from the
  old `vocalprep_guest_sessions` key. Authenticated history comes from the API.
- Rate limiting is an in-memory fixed window and is per-process only. Use a shared store
  (Redis/Upstash) before running multiple instances.
- `POST /api/webhooks/vapi` returns `503` until `VAPI_WEBHOOK_SECRET` is set, `401` when
  the shared secret does not match, and verifies HMAC signatures when present.
- Migrations are written but not executed by the test suite; run them against Supabase.
- Voice and Gemini integration tests require real credentials and are out of scope for CI.
- `SHARE_TOKEN_SECRET` must be set before share links can be created. Rotate it to revoke
  existing links.
- Cost caps are configured with `MAX_TRANSCRIPT_CHARS`, `MAX_EVALUATION_RUNS`,
  `MAX_INTERVIEW_MINUTES`, `MAX_QUESTION_COUNT`, and `MAX_LLM_TOKENS_PER_SESSION`.
- Adaptive probing and silence handling are implemented for the text controller and the
  Vapi adapter; Gemini Live remains a future adapter behind the same `VoiceProvider` contract.

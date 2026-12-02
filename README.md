# AI Voice Interview

A voice-first mock interview practice app. The browser holds a real-time WebRTC
conversation with an AI interviewer, the transcript is scored, and the result is
exported as a Markdown portfolio.

## Stack

- **Next.js 14** (App Router) + TypeScript + Tailwind CSS
- **Vapi** Web SDK for real-time voice (speech-to-text, LLM turn taking, TTS)
- **Google Gemini** (`gemini-2.5-flash`) for prompt synthesis and transcript evaluation
- **Supabase** (Postgres + Row Level Security) for configs, sessions, and feedback

## How it works

1. `POST /api/interview/create` synthesizes a role-specific interviewer prompt with
   Gemini, stores an `interview_configs` row, and creates an `interview_sessions` row.
2. The guest page starts the Vapi WebRTC call in the browser and passes the generated
   system prompt as an assistant override.
3. When the call starts, the browser posts the Vapi call id to
   `POST /api/interview/start`, which links it to the interview session.
4. When the call ends, `POST /api/webhooks/vapi` (Vapi `end-of-call-report`) stores the
   transcript, duration, recording URL, and metadata on the session.
5. `POST /api/interview/evaluate` scores the transcript with Gemini (heuristic fallback
   when no key is configured) and writes an `interview_feedback` row.
6. The UI shows the scorecard and lets the user download the portfolio as Markdown.

Guest sessions use `user_id = NULL`. They are created and updated only by server routes
using the service role key; the anon role has no access to guest rows. Authenticated
users are isolated by `user_id = auth.uid()` and can sign in at `/login` to keep their
history across devices.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

Then:

1. Create a Supabase project and run both files in `supabase/migrations/` in the SQL
   editor (baseline schema, then the guest RLS hardening migration).
2. Create a Vapi assistant with a web call transport, and set its server URL to
   `<your-app-url>/api/webhooks/vapi` with an `x-vapi-secret` header matching
   `VAPI_WEBHOOK_SECRET`.
3. Add the Supabase and Vapi keys to `.env.local`. Enable email/password auth in
   Supabase if you want accounts; the app works in guest mode without it.

Without keys the app still renders, but calls and persistence will not work. Prompt
generation and evaluation fall back to deterministic/heuristic implementations.

## Scripts

```bash
npm run dev      # local development
npm run build    # production build (includes type checking)
npm run start    # serve the production build
npm test         # Vitest unit tests
npm run lint     # ESLint via next lint
```

## API routes

| Route | Purpose |
| --- | --- |
| `POST /api/interview/create` | Generate prompt, create config + session (optional bearer token) |
| `POST /api/interview/start` | Start a server-side Vapi call, or link a browser-started call via `vapi_call_id` |
| `POST /api/interview/evaluate` | Score a transcript and persist feedback (owner-checked) |
| `GET /api/interview/history` | Authenticated session history with feedback |
| `POST /api/webhooks/vapi` | Handle Vapi end-of-call reports |

## Notes and current limitations

- Guest history is stored in `localStorage` (full evaluation + transcript) and shown on
  the dashboard. Authenticated history comes from `GET /api/interview/history`.
- Create/start/evaluate/history routes use an in-memory fixed-window rate limiter. This
  is per-process only; use a shared store (for example Redis/Upstash) when running
  multiple instances.
- `POST /api/webhooks/vapi` returns `503` until `VAPI_WEBHOOK_SECRET` is set, and `401`
  when the header does not match.

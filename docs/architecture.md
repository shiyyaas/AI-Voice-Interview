# InterviewLoop Architecture

## Runtime shape

```mermaid
flowchart LR
  UI[Next.js app] --> API[Route handlers]
  API --> DB[(Supabase Postgres + RLS)]
  API --> Eval[Gemini evaluator]
  Eval --> Fallback[Deterministic fallback]
  UI --> Provider[VoiceProvider]
  Provider --> Vapi[Vapi adapter]
  Provider --> Text[Text fallback]
  UI --> Telemetry[Latency telemetry]
  Telemetry --> DB
  Share[Public share page] --> DB
```

## Voice provider abstraction

`src/lib/voice/provider.ts` defines the `VoiceProvider` contract:

- `start`, `stop`, `interrupt`, `resume`, `setMuted`, `reset`, `destroy`
- `kind: 'vapi' | 'text'`

`createVoiceProvider()` selects Vapi only when a non-placeholder public key exists.
Otherwise it returns `TextVoiceProvider`, which fails explicitly and points the candidate
to `/interview/text`. The Vapi adapter implements the same contract, so the context does
not depend on the vendor SDK.

## Adaptive probing and silence handling

`src/lib/interview/adaptive.ts` assesses an answer for brevity, vague language, and missing
evidence. A controller allows one probe per question and one silence re-prompt. The text
interview uses this controller directly. In voice mode, `SilenceMonitor` waits for speech,
prompts once, then nudges the assistant to move to the next question.

## Latency instrumentation

`LatencyTracker` records:

- `call_start`: time from start request to call start
- `first_audio`: time to first assistant audio
- `turn`: assistant speech-start to speech-end

The browser posts metrics to `POST /api/interviews/:id/telemetry`, which stores them in
`interview_sessions.metadata.latency`. `GET /api/analytics/summary` aggregates average,
median, and p95 latency.

## Cost caps

`src/lib/cost/caps.ts` fails closed on:

- transcript character cap
- evaluation run cap
- interview duration cap
- question count cap
- estimated token budget per session

The create and evaluate routes return `429` before calling the model when a cap is exceeded.
Limits are configurable through environment variables; defaults are intentionally generous
for the prototype.

## Sharing

`src/lib/share/share-token.ts` creates an HMAC-signed, expiring token containing only the
session id. `POST /api/interviews/:id/share` verifies ownership and returns a `/share/<token>`
URL. The public page fetches the completed session and feedback with the server client and
renders a read-only scorecard. Revoking sharing means rotating `SHARE_TOKEN_SECRET`.

## Study harness

`src/lib/study/harness.ts` runs 20 fixed answers through the evaluator 10 times each and
reports mean and standard deviation per dimension. `src/lib/study/agreement.ts` computes
Cohen's kappa and ICC(2,1) against a human rating CSV.

```bash
npm run study       # writes study-output/study-results.{json,csv}
npm run agreement   # reads study-output/human-ratings.csv
```

## Data and privacy

- Guest tokens are opaque; only SHA-256 hashes are stored.
- Recording URLs are not retained; the migration scrubs legacy values.
- Consent is recorded locally before an interview starts.
- Authenticated and guest sessions can be deleted; feedback cascades from the session.

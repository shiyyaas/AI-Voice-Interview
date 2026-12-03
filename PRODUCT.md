# AI Voice Interview System

**Working title:** Ai voice Interview
**Document type:** Product requirements and scope  
**Version:** 1.0   
**Author:** shiyas ps
**Last updated:** December 2026

---

## 1. Overview

InterviewLoop is a web application that helps candidates prepare for job interviews through realistic, voice-based mock interviews. A user selects a role and experience level, speaks with an AI interviewer in real time, and receives structured feedback on technical knowledge, communication, structure, and confidence.

The product is not another generic mock interview chatbot. Its core contribution is **evidence-grounded, consistency-validated feedback**: every score must be supported by a quote from the candidate's transcript, and the system measures whether repeated evaluations of the same answer produce stable results.

---

## 2. Problem

Candidates often lack access to realistic interview practice. Human mock interviews are expensive, scheduling-dependent, and hard to repeat. Existing AI interview tools generate feedback, but users cannot tell whether that feedback is reliable, specific, or grounded in what they actually said.

The gap is not the interview itself. The gap is **trustworthy feedback**.

---

## 3. Goals

- Let a user complete a realistic voice interview for a chosen role in under 20 minutes.
- Generate feedback that is specific, evidence-backed, and actionable.
- Demonstrate that feedback scores are consistent across repeated evaluations.
- Give users a visible record of progress across sessions.
- Keep the system simple enough for a single student to build and defend.

## 4. Non-goals

- Replacing human interviewers or making hiring decisions.
- Detecting lies, personality, mental health, or "culture fit."
- Supporting live video or facial analysis in version 1.
- Supporting more than English in version 1.
- Providing a question bank for every possible job role.

---

## 5. Target Users

| Persona | Description | Primary need |
|---|---|---|
| Final-year student | Preparing for campus placements | Affordable, repeatable technical and HR practice |
| Early-career professional | Switching jobs or returning after a break | Role-specific practice without scheduling a human |
| Career coach | Helps candidates prepare | A practice tool with measurable progress |

Primary user for version 1: a final-year student preparing for software engineering roles.

---

## 6. Value Proposition

Existing platforms such as Yoodli and Interviewer.AI already offer AI interview practice and instant feedback [47][46]. InterviewLoop differentiates on three points:

1. **Evidence-grounded scoring.** Every dimension score cites the transcript span that justified it.
2. **Consistency validation.** The same answer set is evaluated repeatedly, and variance is reported.
3. **Adaptive probing.** The interviewer asks a follow-up when an answer is vague, rather than moving to the next scripted question.

The product claim is not "AI interviews." The claim is "feedback you can verify."

---

## 7. Core User Journeys

### 7.1 First interview

1. User signs up or logs in.
2. User selects a role, experience level, and interview type.
3. User grants microphone permission and completes a short audio check.
4. AI interviewer asks the first question by voice.
5. User answers by voice; transcript is captured in real time.
6. Interviewer asks a follow-up if the answer is incomplete.
7. After 6 to 10 questions, the interview ends.
8. System generates a scorecard with evidence quotes.
9. User reviews feedback and recommended practice areas.

### 7.2 Repeat practice

1. User opens the dashboard and sees previous scores.
2. System highlights the weakest dimension from past sessions.
3. User starts a new interview targeted at that weakness.
4. After completion, the dashboard shows the change over time.

### 7.3 Review a past session

1. User opens a past interview.
2. User reads the transcript alongside the feedback.
3. Each score expands to show the supporting quote.
4. User can replay the question and their answer.

---

## 8. Feature Scope

### 8.1 MVP

- Email and password authentication.
- Role and experience-level selection.
- Three interview types: technical, behavioral, and mixed.
- Real-time voice interview with interruption support.
- Live transcript capture.
- End-of-interview evaluation with five dimensions.
- Evidence quote for every score.
- Session history and basic dashboard.
- Feedback report stored per session.

### 8.2 Should have

- Adaptive follow-up questions based on answer quality.
- Weak-topic detection across sessions.
- Score trend chart.
- Retry or skip question.
- Interview duration and question count controls.

### 8.3 Could have

- Resume upload and resume-grounded questions.
- Speech pacing and filler-word analysis.
- Downloadable PDF scorecard.
- Shareable result link.

### 8.4 Will not have in version 1

- Multilingual interviews.
- Video or facial analysis.
- Live human interviewer joining.
- Company-specific question banks.
- Mobile native apps.

---

## 9. Functional Requirements

### Authentication

- Users can sign up, log in, and log out.
- Users can only access their own sessions and transcripts.
- Sessions expire after a defined period of inactivity.

### Interview setup

- User must select a role, experience level, and interview type.
- System validates that the selected role exists in the role catalogue.
- System shows estimated duration before starting.

### Voice interview

- System requests microphone permission and confirms audio input.
- Interviewer speaks each question aloud.
- User can interrupt the interviewer.
- System captures a transcript with speaker labels and timestamps.
- System handles silence with one re-prompt, then moves on.
- User can end the interview early.

### Evaluation

- System evaluates only after the interview is completed or ended.
- Each dimension receives a score from 1 to 5.
- Each score includes a justification and at least one transcript quote.
- System returns a summary of strengths and three improvement areas.
- Evaluation output must validate against a fixed JSON schema.

### Dashboard

- User sees all past sessions in reverse chronological order.
- User sees average score per dimension.
- User can open any past session and view its transcript and feedback.

---

## 10. AI Evaluation Design

### 10.1 Dimensions

| Dimension | What it measures | Weight |
|---|---|---|
| Technical accuracy | Correctness and depth of domain answers | 30% |
| Structure | Logical flow and completeness | 20% |
| Relevance | Whether the answer addresses the question | 20% |
| Communication | Clarity, concision, and phrasing | 20% |
| Confidence | Hedging, uncertainty, and assertiveness | 10% |

Weights are configurable per interview type. Behavioral interviews shift weight toward structure and communication; technical interviews shift toward accuracy.

### 10.2 Output contract

The evaluation model must return strict JSON:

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
  "improvements": [
    "Add complexity analysis",
    "Give a concrete example",
    "Discuss failure cases"
  ]
}
```

### 10.3 Guardrails

- Reject any evaluation missing an evidence quote.
- Reject scores outside the 1 to 5 range.
- Cap evidence quotes at 40 words.
- Do not evaluate answers that were not captured in the transcript.
- Label confidence as an estimate, not a psychological assessment.

---

## 11. Technical Architecture

### Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| UI components | shadcn/ui |
| Backend | Next.js API routes and server actions |
| Database | Supabase Postgres |
| Auth | Supabase Auth |
| File storage | Supabase Storage |
| Voice | Gemini Live API, with Vapi as fallback |
| Evaluation | Gemini Flash-class model with structured output |
| Charts | Recharts |
| Deployment | Vercel and Supabase |

### Architecture flow

1. Browser captures microphone audio.
2. Audio streams to the voice layer over WebSocket.
3. Gemini Live API returns spoken interviewer turns.
4. Transcript segments are written to Supabase.
5. On interview end, the server sends the transcript to Gemini for evaluation.
6. Validated JSON feedback is stored and rendered on the dashboard.

### Design principles

- Keep one application and one database. No microservices.
- Store transcripts, not raw audio, after evaluation.
- Make every AI output schema-validated before it reaches the UI.
- Degrade gracefully: if voice fails, allow a text-mode interview.

---

## 12. Data Model

### profiles

| Column | Type | Notes |
|---|---|---|
| id | uuid | References auth.users |
| full_name | text | |
| target_role | text | |
| experience_level | text | |
| created_at | timestamptz | |

### interviews

| Column | Type | Notes |
|---|---|---|
| id | uuid | Primary key |
| user_id | uuid | Owner |
| role | text | |
| experience_level | text | |
| interview_type | text | technical, behavioral, mixed |
| status | text | created, in_progress, completed, failed |
| started_at | timestamptz | |
| completed_at | timestamptz | |

### transcript_segments

| Column | Type | Notes |
|---|---|---|
| id | uuid | Primary key |
| interview_id | uuid | Foreign key |
| speaker | text | interviewer or candidate |
| content | text | |
| started_at_ms | integer | Offset from interview start |
| sequence | integer | Ordering |

### feedback

| Column | Type | Notes |
|---|---|---|
| id | uuid | Primary key |
| interview_id | uuid | One per interview |
| overall_score | numeric | |
| dimensions | jsonb | Scores, evidence, improvements |
| strengths | text[] | |
| improvements | text[] | |
| model_version | text | For reproducibility |
| created_at | timestamptz | |

### evaluation_runs

| Column | Type | Notes |
|---|---|---|
| id | uuid | Primary key |
| interview_id | uuid | |
| run_number | integer | |
| dimensions | jsonb | Raw output |
| created_at | timestamptz | |

This table supports the consistency study.

---

## 13. API Surface

| Method | Route | Purpose |
|---|---|---|
| POST | /api/interviews | Create an interview |
| GET | /api/interviews | List the user's interviews |
| GET | /api/interviews/:id | Fetch one interview |
| PATCH | /api/interviews/:id | Update status |
| POST | /api/interviews/:id/transcript | Append transcript segments |
| POST | /api/interviews/:id/evaluate | Run evaluation |
| GET | /api/interviews/:id/feedback | Fetch feedback |
| POST | /api/voice/session | Create a voice session token |
| GET | /api/analytics/summary | Return aggregate scores |

All routes require authentication and enforce row-level ownership.

---

## 14. Non-Functional Requirements

- **Latency:** interviewer response should begin within 1.5 seconds of the candidate finishing.
- **Reliability:** a dropped voice session must be recoverable without losing the transcript.
- **Privacy:** raw audio deleted within 24 hours; transcripts retained until the user deletes them.
- **Security:** row-level security on every table; no service keys in the browser.
- **Accessibility:** full keyboard navigation, captions during voice playback, and a text-mode fallback.
- **Cost:** one interview must stay under a defined token and voice-minute budget.

---

## 15. Success Metrics

| Metric | Target |
|---|---|
| Interview completion rate | Above 70% of started sessions |
| Median voice response latency | Under 1.5 seconds |
| Feedback schema validity | 100% of stored evaluations |
| Evidence coverage | 100% of dimension scores include a quote |
| Score consistency | Standard deviation below 0.5 per dimension across 10 runs |
| User-reported usefulness | Average 4 out of 5 in a small pilot |

---

## 16. Evaluation Plan

This is the academic contribution and should be reported as a results chapter.

1. Create a fixed set of 20 answers: 10 strong, 10 weak.
2. Evaluate each answer 10 times through the system.
3. Report mean and standard deviation per dimension.
4. Have two peers independently score the same answers.
5. Compute agreement between AI scores and human scores.
6. Report cases where the AI was inconsistent or unsupported by evidence.

Expected output: a table of consistency results, a table of human agreement, and a discussion of failure cases.

---

## 17. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Voice latency feels unnatural | Poor demo experience | Use Live API or Vapi; test on real networks |
| LLM scores vary between runs | Weakens core claim | Low temperature, fixed rubric, structured output, repeated runs |
| Feedback is generic | Low perceived value | Require evidence quotes and role-specific rubrics |
| Scope creep | Project not finished | Freeze MVP; move extras to future scope |
| API cost overrun | Demo blocked | Set token and minute limits; cache evaluations |
| Privacy concerns | Institutional rejection | Consent screen, deletion policy, no audio retention |

---

## 18. Timeline

| Phase | Duration | Deliverable |
|---|---|---|
| Setup and auth | 2 weeks | Working login, database schema |
| Interview UI | 2 weeks | Setup, voice screen, transcript view |
| Voice integration | 3 weeks | End-to-end spoken interview |
| Evaluation engine | 2 weeks | Rubric, JSON schema, evidence quotes |
| Dashboard | 1 week | History, trends, session review |
| Testing and study | 2 weeks | Consistency results, bug fixes |
| Report and demo | 2 weeks | Documentation, viva preparation |

Total: approximately 14 weeks of focused work, with buffer for debugging.

---

## 19. Future Scope

- Multilingual interviews.
- Resume-grounded question generation.
- Speech pacing, filler-word, and pause analysis.
- Company-specific interview templates.
- Peer comparison and leaderboards.
- Mobile application.
- Human coach review layer.

---

## 20. Approval Questions

1. Is evidence-grounded, consistency-validated feedback an acceptable contribution?
2. Is Gemini Live API acceptable as the primary voice layer, with Vapi as fallback?
3. Should the evaluation study use peer raters or a faculty member as the human baseline?
4. Does the department require a specific report format for the results chapter?

---

## References

- Yoodli interview preparation: https://yoodli.ai/use-cases/interview-preparation [47]
- Interviewer.AI platform: https://interviewer.ai/ [46]
- Conversate, LLM-based interview feedback research: https://arxiv.org/html/2410.05570v1 [34]

import type { InterviewType } from '../interview/types';

export interface StudyAnswer {
  id: string;
  roleTitle: string;
  interviewType: InterviewType;
  transcriptText: string;
}

function transcript(question: string, answer: string): string {
  return `Interviewer: ${question}\nCandidate: ${answer}`;
}

export const STUDY_ANSWERS: StudyAnswer[] = [
  {
    id: 'answer-01',
    roleTitle: 'Frontend Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you improve a slow React dashboard?',
      'I would first measure the bottleneck with React Profiler and browser performance traces. Then I would split the dashboard into route-level chunks, memoize expensive selectors, and virtualize long lists. For data fetching I would cache server state and avoid request waterfalls. I would verify the result with a p75 interaction metric and a before-and-after bundle report. The trade-off is extra complexity, so I would only keep the optimizations that move the measured metric.'
    ),
  },
  {
    id: 'answer-02',
    roleTitle: 'Backend Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you make an API idempotent?',
      'I would require an idempotency key on write requests and store it with the response in a transaction. If the same key arrives again, the service returns the stored response instead of repeating the side effect. I would also set a retention window and handle concurrent duplicates with a unique constraint. The trade-off is extra storage and a small write latency increase, but it prevents duplicate charges and retries from creating inconsistent state.'
    ),
  },
  {
    id: 'answer-03',
    roleTitle: 'Data Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you debug a late-arriving data pipeline?',
      'I would check the ingestion watermark first, then compare event time with processing time. Next I would inspect queue depth, consumer lag, and retry counts. If a single partition is hot, I would add partitioning or increase parallelism. I would add a dead-letter path and an alert on freshness. The result should be a bounded delay and a clear recovery runbook. The trade-off is more operational overhead, but the pipeline becomes observable and recoverable.'
    ),
  },
  {
    id: 'answer-04',
    roleTitle: 'DevOps Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you roll out a risky deployment?',
      'I would use a canary release with a small traffic slice, health checks, and automatic rollback. First I would define success metrics such as error rate and p95 latency. Then I would increase traffic in stages while watching dashboards and logs. If the canary fails, the pipeline rolls back automatically. The trade-off is slower delivery, but the blast radius is much smaller and the team can learn from the canary data.'
    ),
  },
  {
    id: 'answer-05',
    roleTitle: 'Mobile Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you reduce mobile app startup time?',
      'I would measure cold start and warm start separately, then profile initialization work. I would defer non-critical SDKs, lazy-load feature modules, and move network calls off the critical path. I would also check for large assets and unnecessary database migrations. After each change I would compare p50 and p90 startup time on low-end devices. The trade-off is some added loading states, but the first screen becomes usable much sooner.'
    ),
  },
  {
    id: 'answer-06',
    roleTitle: 'Machine Learning Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you detect model drift in production?',
      'I would log input feature distributions and prediction distributions, then compare them with a training baseline using population stability or KL divergence. I would also track delayed labels and business metrics. When drift crosses a threshold, I would alert and trigger a review before retraining. The trade-off is extra storage and monitoring cost, but it catches silent degradation earlier than waiting for a quarterly review.'
    ),
  },
  {
    id: 'answer-07',
    roleTitle: 'Security Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you handle a leaked API key?',
      'I would revoke the key immediately, rotate it, and check audit logs for misuse. Then I would scope the replacement key to the minimum permissions and add secret scanning to CI. I would also review how the key was exposed and add a pre-commit check. The trade-off is a short service interruption, but containment matters more than convenience. The result is a smaller blast radius and a repeatable rotation process.'
    ),
  },
  {
    id: 'answer-08',
    roleTitle: 'Product Manager',
    interviewType: 'behavioral',
    transcriptText: transcript(
      'Tell me about a time you disagreed with engineering.',
      'On a payments project I wanted a faster launch, while engineering wanted to rewrite the retry layer first. I asked for the failure data and learned that duplicate charges were affecting a small but high-value segment. We agreed to ship the smaller user-facing change behind a flag while the retry fix ran in parallel. I communicated the trade-off to support and set a rollback plan. The result was a safe launch and no duplicate-charge incidents.'
    ),
  },
  {
    id: 'answer-09',
    roleTitle: 'Engineering Manager',
    interviewType: 'behavioral',
    transcriptText: transcript(
      'How do you handle a low performer?',
      'I start with a private conversation and specific examples, then ask what support is missing. We agree on measurable expectations and a short checkpoint cadence. I document the plan and involve HR when the situation requires it. If performance improves, I recognize it; if not, I follow the company process. The trade-off is time and emotional load, but clear expectations are fairer than vague criticism.'
    ),
  },
  {
    id: 'answer-10',
    roleTitle: 'Software Engineer',
    interviewType: 'behavioral',
    transcriptText: transcript(
      'Describe a production incident you owned.',
      'A cache misconfiguration caused elevated latency during a peak event. I joined the incident bridge, confirmed the blast radius, and rolled back the config within ten minutes. Then I added a guardrail test and a dashboard panel for cache hit rate. In the retro I owned the missing review step and changed the deploy checklist. The result was no repeat incident and a faster detection path for the next change.'
    ),
  },
  {
    id: 'answer-11',
    roleTitle: 'Frontend Engineer',
    interviewType: 'mixed',
    transcriptText: transcript(
      'How do you balance accessibility with a tight deadline?',
      'I treat keyboard access, labels, and contrast as part of the definition of done, not polish. On a tight deadline I would ship the core flow with semantic HTML, visible focus, and tested tab order, then schedule the remaining audit items. I would use automated checks plus a manual keyboard pass. The trade-off is a smaller first release, but it avoids excluding users and expensive rework later.'
    ),
  },
  {
    id: 'answer-12',
    roleTitle: 'Backend Engineer',
    interviewType: 'mixed',
    transcriptText: transcript(
      'How do you decide between a queue and synchronous calls?',
      'I use synchronous calls when the caller needs an immediate result and the dependency is fast and reliable. I use a queue when the work is slow, bursty, or should survive a downstream outage. For a queue I would define retries, idempotency, and a dead-letter path. The trade-off is eventual consistency and more operational surface, so I document the user-visible delay before choosing it.'
    ),
  },
  {
    id: 'answer-13',
    roleTitle: 'Data Scientist',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you evaluate a recommendation model?',
      'I would start with offline metrics such as recall at k and NDCG, but I would not stop there. I would run an online experiment with a guardrail on latency and diversity, and I would inspect segment-level results. I would also check for popularity bias and feedback loops. The trade-off is a longer experiment cycle, but it prevents optimizing a metric that does not improve the user experience.'
    ),
  },
  {
    id: 'answer-14',
    roleTitle: 'QA Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you test a payment flow?',
      'I would map the critical paths first: success, decline, timeout, retry, and refund. I would test idempotency, currency rounding, and webhook ordering. I would use contract tests for the payment provider and a small set of end-to-end tests in a sandbox. The trade-off is slower CI, so I would keep the end-to-end suite focused and push most coverage into faster integration tests.'
    ),
  },
  {
    id: 'answer-15',
    roleTitle: 'Platform Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you design a multi-tenant permissions system?',
      'I would model tenants, roles, and scopes explicitly, then enforce authorization at the service boundary rather than only in the UI. I would use deny-by-default checks and add audit logs for sensitive actions. For performance I would cache effective permissions with a short TTL and invalidate on role changes. The trade-off is cache complexity, but centralized policy is easier to test and safer than scattered checks.'
    ),
  },
  {
    id: 'answer-16',
    roleTitle: 'Software Engineer',
    interviewType: 'behavioral',
    transcriptText: transcript(
      'Tell me about a time you received difficult feedback.',
      'A reviewer told me my pull requests were too large to review well. I started splitting work into smaller changes with clear descriptions and tests. I asked for feedback on the first few and adjusted the size. The result was faster reviews and fewer review comments. The trade-off was more upfront planning, but the team gained a more predictable review cycle.'
    ),
  },
  {
    id: 'answer-17',
    roleTitle: 'Site Reliability Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How do you set an SLO?',
      'I start from the user journey and choose a measurable indicator such as availability or latency. I set a target that reflects user tolerance, then define an error budget and alerting burn rate. I review the SLO monthly with product and engineering. The trade-off is that a strict SLO can slow releases, but it makes reliability decisions explicit instead of reactive.'
    ),
  },
  {
    id: 'answer-18',
    roleTitle: 'Frontend Engineer',
    interviewType: 'behavioral',
    transcriptText: transcript(
      'How do you handle conflicting priorities?',
      'I ask both stakeholders to state the user impact and the deadline constraint. Then I propose a sequence with explicit trade-offs and share it in writing. If the conflict remains, I escalate with the data rather than choosing silently. The result is usually a smaller first scope and a clear owner for the deferred work. The trade-off is more communication, but it prevents hidden rework.'
    ),
  },
  {
    id: 'answer-19',
    roleTitle: 'Backend Engineer',
    interviewType: 'technical',
    transcriptText: transcript(
      'How would you add rate limiting to an API?',
      'I would choose a key such as user or IP, then apply a token bucket at the gateway with a per-route limit. I would return 429 with a retry-after header and add metrics for rejected requests. For distributed enforcement I would use Redis with atomic increments. The trade-off is an extra dependency and some latency, but it protects the service from abuse and noisy neighbors.'
    ),
  },
  {
    id: 'answer-20',
    roleTitle: 'Engineering Manager',
    interviewType: 'mixed',
    transcriptText: transcript(
      'How do you measure whether a team is healthy?',
      'I look at delivery outcomes, review latency, incident load, and whether people can take time off without heroics. I also use skip-level conversations and a short anonymous pulse survey. I compare trends rather than a single number. The trade-off is that qualitative signals take time, but they catch burnout and hidden blockers earlier than velocity charts alone.'
    ),
  },
];

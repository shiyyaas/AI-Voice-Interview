export interface EvaluationMetrics {
  evaluations: number;
  validationFailures: number;
  fallbacks: number;
  noCandidateSpeech: number;
}

const counters: EvaluationMetrics = {
  evaluations: 0,
  validationFailures: 0,
  fallbacks: 0,
  noCandidateSpeech: 0,
};

export function recordEvaluationAttempt(): void {
  counters.evaluations += 1;
}

export function recordValidationFailure(): void {
  counters.validationFailures += 1;
}

export function recordFallback(): void {
  counters.fallbacks += 1;
}

export function recordNoCandidateSpeech(): void {
  counters.noCandidateSpeech += 1;
}

export function getEvaluationMetrics(): EvaluationMetrics {
  return { ...counters };
}

export function resetEvaluationMetrics(): void {
  counters.evaluations = 0;
  counters.validationFailures = 0;
  counters.fallbacks = 0;
  counters.noCandidateSpeech = 0;
}

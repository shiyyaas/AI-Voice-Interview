export interface AnswerAssessment {
  needsProbe: boolean;
  reasons: Array<'too_brief' | 'vague' | 'missing_evidence'>;
  wordCount: number;
}

const VAGUE_PATTERN =
  /\b(stuff|things|something|somehow|various|etc\.?|a lot|kind of|sort of|basically|just|worked on|helped with|responsible for)\b/gi;
const EVIDENCE_PATTERN =
  /\b(because|so that|for example|trade-?off|first|then|finally|result|impact|latency|cost|test|measured|reduced|increased)\b|\d/i;

export function assessAnswer(answer: string): AnswerAssessment {
  const normalized = answer.trim();
  const wordCount = normalized ? normalized.split(/\s+/).filter(Boolean).length : 0;
  const reasons: AnswerAssessment['reasons'] = [];

  if (wordCount < 25) reasons.push('too_brief');
  const vagueMatches = normalized.match(VAGUE_PATTERN) ?? [];
  if (vagueMatches.length >= 2) reasons.push('vague');
  if (wordCount >= 25 && !EVIDENCE_PATTERN.test(normalized)) reasons.push('missing_evidence');

  return { needsProbe: reasons.length > 0, reasons, wordCount };
}

export function buildProbePrompt(question: string, assessment: AnswerAssessment): string {
  if (assessment.reasons.includes('too_brief')) {
    return `Can you make that more concrete? Walk me through your reasoning for "${question}" with a specific example, the trade-off you weighed, and the result.`;
  }
  if (assessment.reasons.includes('vague')) {
    return 'You used a few general phrases there. Can you give one specific example, name the technology or decision involved, and explain why you chose it?';
  }
  return 'What was the measurable result of that work, and what trade-off did you make along the way?';
}

export type AdaptiveAction =
  | { action: 'probe'; prompt: string; questionIndex: number }
  | { action: 'next'; prompt: string; questionIndex: number }
  | { action: 'complete'; questionIndex: number }
  | { action: 'reprompt'; prompt: string; questionIndex: number };

export interface AdaptiveInterviewState {
  questionIndex: number;
  probeUsed: boolean;
  silenceRetries: number;
}

export class AdaptiveInterviewController {
  private readonly questions: string[];
  private readonly maxProbesPerQuestion: number;
  private readonly maxSilenceRetries: number;
  private state: AdaptiveInterviewState = {
    questionIndex: 0,
    probeUsed: false,
    silenceRetries: 0,
  };

  constructor(
    questions: string[],
    options: { maxProbesPerQuestion?: number; maxSilenceRetries?: number } = {}
  ) {
    this.questions = questions;
    this.maxProbesPerQuestion = options.maxProbesPerQuestion ?? 1;
    this.maxSilenceRetries = options.maxSilenceRetries ?? 1;
  }

  public getState(): AdaptiveInterviewState {
    return { ...this.state };
  }

  public getCurrentQuestion(): string {
    return this.questions[this.state.questionIndex] ?? '';
  }

  public recordAnswer(answer: string): AdaptiveAction {
    const assessment = assessAnswer(answer);
    if (assessment.needsProbe && !this.state.probeUsed && this.maxProbesPerQuestion > 0) {
      this.state.probeUsed = true;
      return {
        action: 'probe',
        prompt: buildProbePrompt(this.getCurrentQuestion(), assessment),
        questionIndex: this.state.questionIndex,
      };
    }
    return this.advance();
  }

  public recordSilence(): AdaptiveAction {
    if (this.state.silenceRetries < this.maxSilenceRetries) {
      this.state.silenceRetries += 1;
      return {
        action: 'reprompt',
        prompt: `Take your time. Let me repeat the question: ${this.getCurrentQuestion()}`,
        questionIndex: this.state.questionIndex,
      };
    }
    return this.advance();
  }

  private advance(): AdaptiveAction {
    this.state.questionIndex += 1;
    this.state.probeUsed = false;
    this.state.silenceRetries = 0;
    if (this.state.questionIndex >= this.questions.length) {
      return { action: 'complete', questionIndex: this.state.questionIndex };
    }
    return {
      action: 'next',
      prompt: this.getCurrentQuestion(),
      questionIndex: this.state.questionIndex,
    };
  }
}

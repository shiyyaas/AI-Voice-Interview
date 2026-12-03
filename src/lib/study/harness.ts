import type { InterviewType } from '../interview/types';
import {
  generateDeterministicEvaluation,
  type CanonicalEvaluation,
} from '../evaluation/rubric';
import {
  summarizeEvaluationRuns,
  type ConsistencyReport,
} from '../evaluation/consistency';
import { DIMENSION_NAMES } from '../evaluation/dimensions';
import { STUDY_ANSWERS, type StudyAnswer } from './fixtures';

export interface StudyAnswerResult {
  id: string;
  roleTitle: string;
  interviewType: InterviewType;
  transcriptText: string;
  runs: number;
  schemaValidity: number;
  report: ConsistencyReport;
}

export interface StudyRunResult {
  generatedAt: string;
  runsPerAnswer: number;
  answerCount: number;
  answers: StudyAnswerResult[];
  summary: {
    meanOverall: number;
    meanStdDev: number;
    schemaValidity: number;
  };
}

export interface StudyOptions {
  runs?: number;
  answers?: StudyAnswer[];
  evaluate?: (
    transcriptText: string,
    roleTitle: string,
    interviewType: InterviewType
  ) => Promise<CanonicalEvaluation>;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function runStudy(options: StudyOptions = {}): Promise<StudyRunResult> {
  const runs = Math.max(1, Math.min(10, Math.floor(options.runs ?? 10)));
  const answers = options.answers ?? STUDY_ANSWERS;
  const evaluate =
    options.evaluate ??
    (async (transcriptText, roleTitle, interviewType) =>
      generateDeterministicEvaluation(transcriptText, roleTitle, interviewType));

  const results: StudyAnswerResult[] = [];
  for (const answer of answers) {
    const evaluations: CanonicalEvaluation[] = [];
    for (let run = 0; run < runs; run += 1) {
      evaluations.push(await evaluate(answer.transcriptText, answer.roleTitle, answer.interviewType));
    }
    results.push({
      id: answer.id,
      roleTitle: answer.roleTitle,
      interviewType: answer.interviewType,
      transcriptText: answer.transcriptText,
      runs,
      schemaValidity: evaluations.filter((evaluation) => evaluation.schema_valid).length / runs,
      report: summarizeEvaluationRuns(evaluations),
    });
  }

  const meanOverall =
    results.reduce((total, result) => total + result.report.overall.mean, 0) /
    Math.max(1, results.length);
  const meanStdDev =
    results.reduce((total, result) => total + result.report.overall.stdDev, 0) /
    Math.max(1, results.length);
  const schemaValidity =
    results.reduce((total, result) => total + result.schemaValidity, 0) /
    Math.max(1, results.length);

  return {
    generatedAt: new Date().toISOString(),
    runsPerAnswer: runs,
    answerCount: results.length,
    answers: results,
    summary: {
      meanOverall: round(meanOverall),
      meanStdDev: round(meanStdDev),
      schemaValidity: round(schemaValidity),
    },
  };
}

export function toStudyCsv(result: StudyRunResult): string {
  const lines = ['answer_id,role_title,interview_type,runs,dimension,mean,std_dev'];
  for (const answer of result.answers) {
    for (const dimension of DIMENSION_NAMES) {
      const stat = answer.report.perDimension[dimension];
      lines.push(
        [
          answer.id,
          `"${answer.roleTitle.replace(/"/g, '""')}"`,
          answer.interviewType,
          String(answer.runs),
          dimension,
          String(stat.mean),
          String(stat.stdDev),
        ].join(',')
      );
    }
    lines.push(
      [
        answer.id,
        `"${answer.roleTitle.replace(/"/g, '""')}"`,
        answer.interviewType,
        String(answer.runs),
        'overall',
        String(answer.report.overall.mean),
        String(answer.report.overall.stdDev),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

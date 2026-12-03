import type { StudyRunResult } from './harness';

export interface AgreementReport {
  answersCompared: number;
  cohenKappa: number;
  icc21: number;
  observedAgreement: number;
  meanHumanScore: number;
  meanModelScore: number;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function parseRatingCsv(csv: string): Record<string, number> {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return {};

  const header = lines[0].split(',').map((cell) => cell.trim().toLowerCase());
  const idIndex = header.indexOf('answer_id');
  const scoreIndex = header.indexOf('human_score');
  if (idIndex === -1 || scoreIndex === -1) {
    throw new Error('Rating CSV must include answer_id and human_score columns.');
  }

  const ratings: Record<string, number> = {};
  for (const line of lines.slice(1)) {
    const cells = line.split(',').map((cell) => cell.trim());
    const id = cells[idIndex];
    const rawScore = cells[scoreIndex];
    if (!id || !rawScore) continue;
    const score = Number(rawScore);
    if (!Number.isFinite(score)) continue;
    ratings[id] = Math.max(1, Math.min(5, score));
  }
  return ratings;
}

export function cohenKappa(
  pairs: Array<[number, number]>,
  categories: number[] = [1, 2, 3, 4, 5]
): number {
  if (pairs.length === 0) return 0;
  const total = pairs.length;
  const observed = pairs.filter(([a, b]) => a === b).length / total;
  const expected = categories.reduce((sum, category) => {
    const a = pairs.filter(([value]) => value === category).length / total;
    const b = pairs.filter(([, value]) => value === category).length / total;
    return sum + a * b;
  }, 0);
  if (expected >= 1) return 0;
  return round((observed - expected) / (1 - expected));
}

export function icc21(ratings: number[][]): number {
  const n = ratings.length;
  const k = ratings[0]?.length ?? 0;
  if (n < 2 || k < 2) return 0;

  const grandMean =
    ratings.reduce((total, row) => total + row.reduce((sum, value) => sum + value, 0), 0) /
    (n * k);
  const rowMeans = ratings.map(
    (row) => row.reduce((sum, value) => sum + value, 0) / k
  );
  const columnMeans = Array.from({ length: k }, (_, column) =>
    ratings.reduce((sum, row) => sum + row[column], 0) / n
  );

  const ssRows = k * rowMeans.reduce((sum, mean) => sum + (mean - grandMean) ** 2, 0);
  const ssColumns = n * columnMeans.reduce((sum, mean) => sum + (mean - grandMean) ** 2, 0);
  const ssTotal = ratings.reduce(
    (sum, row) =>
      sum + row.reduce((rowSum, value) => rowSum + (value - grandMean) ** 2, 0),
    0
  );
  const ssError = ssTotal - ssRows - ssColumns;
  const msRows = ssRows / (n - 1);
  const msColumns = ssColumns / (k - 1);
  const msError = ssError / ((n - 1) * (k - 1));
  const denominator = msRows + (k - 1) * msError + (k * (msColumns - msError)) / n;
  if (denominator === 0) return 0;
  return round((msRows - msError) / denominator);
}

export function buildAgreementReport(
  humanScores: Record<string, number>,
  study: StudyRunResult
): AgreementReport {
  const rows = study.answers
    .filter((answer) => Number.isFinite(humanScores[answer.id]))
    .map((answer) => ({
      human: Math.max(1, Math.min(5, Math.round(humanScores[answer.id]))),
      model: Math.max(1, Math.min(5, Math.round(answer.report.overall.mean))),
      modelContinuous: answer.report.overall.mean,
    }));

  if (rows.length === 0) {
    return {
      answersCompared: 0,
      cohenKappa: 0,
      icc21: 0,
      observedAgreement: 0,
      meanHumanScore: 0,
      meanModelScore: 0,
    };
  }

  const pairs = rows.map((row) => [row.human, row.model] as [number, number]);
  return {
    answersCompared: rows.length,
    cohenKappa: cohenKappa(pairs),
    icc21: icc21(rows.map((row) => [row.human, row.modelContinuous])),
    observedAgreement: round(
      rows.filter((row) => row.human === row.model).length / rows.length
    ),
    meanHumanScore: round(
      rows.reduce((sum, row) => sum + row.human, 0) / rows.length,
      2
    ),
    meanModelScore: round(
      rows.reduce((sum, row) => sum + row.modelContinuous, 0) / rows.length,
      2
    ),
  };
}

export function toAgreementMarkdown(report: AgreementReport): string {
  return `# Human Agreement Report

| Metric | Value |
| :--- | ---: |
| Answers compared | ${report.answersCompared} |
| Cohen's kappa (rounded scores) | ${report.cohenKappa.toFixed(3)} |
| ICC(2,1) (continuous model score) | ${report.icc21.toFixed(3)} |
| Observed agreement | ${(report.observedAgreement * 100).toFixed(1)}% |
| Mean human score | ${report.meanHumanScore.toFixed(2)} / 5 |
| Mean model score | ${report.meanModelScore.toFixed(2)} / 5 |

Kappa interpretation: below 0.20 slight, 0.21-0.40 fair, 0.41-0.60 moderate,
0.61-0.80 substantial, above 0.80 almost perfect.
`;
}

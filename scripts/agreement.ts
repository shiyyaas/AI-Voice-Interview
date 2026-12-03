import { readFile, writeFile } from 'node:fs/promises';
import {
  buildAgreementReport,
  parseRatingCsv,
  toAgreementMarkdown,
} from '../src/lib/study/agreement';
import type { StudyRunResult } from '../src/lib/study/harness';

async function main(): Promise<void> {
  const study = JSON.parse(
    await readFile('study-output/study-results.json', 'utf8')
  ) as StudyRunResult;

  let ratingsCsv: string;
  try {
    ratingsCsv = await readFile('study-output/human-ratings.csv', 'utf8');
  } catch {
    console.log(
      'No study-output/human-ratings.csv found. Copy study/human-ratings.template.csv, ' +
        'fill in human scores, and rerun npm run agreement.'
    );
    return;
  }

  const report = buildAgreementReport(parseRatingCsv(ratingsCsv), study);
  await writeFile('study-output/agreement-report.json', `${JSON.stringify(report, null, 2)}\n`);
  await writeFile('study-output/agreement-report.md', toAgreementMarkdown(report));
  console.log(toAgreementMarkdown(report));
}

void main();

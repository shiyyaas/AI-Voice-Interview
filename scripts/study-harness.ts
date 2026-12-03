import { mkdir, writeFile } from 'node:fs/promises';
import { runStudy, toStudyCsv } from '../src/lib/study/harness';

async function main(): Promise<void> {
  const runs = Number(process.env.STUDY_RUNS) || 10;
  const result = await runStudy({ runs });

  await mkdir('study-output', { recursive: true });
  await writeFile('study-output/study-results.json', `${JSON.stringify(result, null, 2)}\n`);
  await writeFile('study-output/study-results.csv', toStudyCsv(result));

  console.log(
    `Study complete: ${result.answerCount} answers x ${result.runsPerAnswer} runs; ` +
      `mean overall ${result.summary.meanOverall}/5, mean std ${result.summary.meanStdDev}, ` +
      `schema validity ${(result.summary.schemaValidity * 100).toFixed(1)}%.`
  );
}

void main();

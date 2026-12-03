import { test, expect } from '@playwright/test';

const evaluation = {
  overall_score: 80,
  technical_score: 82,
  communication_score: 78,
  confidence_score: 76,
  strengths: ['Clear measurement-first debugging', 'Explicit trade-off reasoning'],
  weaknesses: ['Add more detail on cache invalidation'],
  suggested_exercises: ['Practice a latency-debugging walkthrough'],
  key_takeaways: 'A structured answer grounded in measured evidence.',
  competency_scores: {
    syntaxAccuracy: 80,
    systemArchitecture: 82,
    verbalCommunication: 78,
    problemSolving: 84,
    codeQuality: 80,
  },
  canonical_overall_score: 4.0,
  dimensions: [
    { name: 'technical_accuracy', score: 4, justification: 'Measured before optimizing.', evidence: 'measured p95 latency with traces', improvement: 'Quantify the cache hit rate.' },
    { name: 'structure', score: 4, justification: 'Problem, action, result are clear.', evidence: 'First I measured p95 latency', improvement: 'State the trade-off earlier.' },
    { name: 'relevance', score: 4, justification: 'Directly answers the latency question.', evidence: 'database was the bottleneck', improvement: 'Tie the result back to user impact.' },
    { name: 'communication', score: 3, justification: 'Clear but includes filler.', evidence: 'Then I added a cache', improvement: 'Remove filler words.' },
    { name: 'confidence', score: 3, justification: 'Measured claims support confidence.', evidence: '40 percent reduction', improvement: 'State the result without hedging.' },
  ],
  improvements: ['Quantify the cache hit rate.', 'Remove filler words.', 'Tie the result back to user impact.'],
  model_version: 'e2e-fixture',
  interview_type: 'technical',
  schema_valid: true,
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'interviewloop_consent_v1',
      JSON.stringify({
        version: 1,
        acceptedAt: new Date().toISOString(),
        scopes: ['transcript_processing', 'evaluation', 'local_history'],
      })
    );
  });
});

test('home page renders the InterviewLoop product', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Ace your next tech interview/i })).toBeVisible();
  await expect(page.getByText('InterviewLoop', { exact: false }).first()).toBeVisible();
});

test('consent gate records consent and continues to the interview', async ({ page }) => {
  await page.goto('/consent?next=/interview/text');
  await page.getByRole('checkbox', { name: /I consent to transcript processing/i }).check();
  await page.getByRole('button', { name: 'Continue to interview' }).click();
  await expect(page).toHaveURL(/\/interview\/text/);
});

test('guest text interview completes and opens the evidence scorecard', async ({ page }) => {
  await page.route('**/api/interview/create', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        config_id: '22222222-3333-4444-8555-666666666666',
        session_id: '11111111-2222-4333-8444-555555555555',
        system_prompt: 'You are a backend interviewer.',
        guest_token: 'guest-token',
      }),
    });
  });
  await page.route('**/api/interview/evaluate', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, evaluation, consistency: null }),
    });
  });

  await page.goto('/interview/text?role=Backend%20Engineer&experience=mid&type=technical');
  await page.getByRole('button', { name: 'Start text interview' }).click();
  await expect(page.getByText('Question 1 of', { exact: false })).toBeVisible();

  for (let index = 0; index < 12; index += 1) {
    await page.getByLabel('Your answer').fill(
      'First I measured p95 latency with traces. The database was the bottleneck, so I added a cache. The result was a 40 percent reduction, and the trade-off was extra invalidation complexity.'
    );
    const finish = page.getByRole('button', { name: 'Finish and evaluate' });
    if (await finish.isVisible().catch(() => false)) {
      await finish.click();
      break;
    }
    await page.getByRole('button', { name: 'Submit answer' }).click();
  }

  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Evidence Scorecard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Delivery Metrics' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share result' })).toBeVisible();
});

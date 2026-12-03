import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionReviewDrawer } from '@/components/interview/SessionReviewDrawer';
import { generateDeterministicEvaluation } from '@/lib/evaluation/rubric';
import { canonicalToLegacyPayload } from '@/lib/evaluation/evaluator';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';

const canonical = generateDeterministicEvaluation(
  'Interviewer: How do you debug latency?\nCandidate: First I measured p95 latency with traces. Then I added a cache because the database was the bottleneck. The result was a 40 percent reduction, and the trade-off was extra invalidation complexity.',
  'Backend Engineer',
  'technical'
);

const data: PortfolioExportData = {
  sessionId: '11111111-2222-4333-8444-555555555555',
  roleTitle: 'Backend Engineer',
  candidateType: 'Guest Candidate',
  date: 'Just now',
  durationSeconds: 120,
  evaluation: canonicalToLegacyPayload(canonical, 'Backend Engineer'),
  transcript: [
    { id: '1', role: 'assistant', content: 'How do you debug latency?', timestamp: 1000 },
    {
      id: '2',
      role: 'user',
      content: 'Um, first I measured p95 latency with traces. Then I added a cache because the database was the bottleneck.',
      timestamp: 4000,
    },
  ],
};

describe('SessionReviewDrawer', () => {
  it('renders the evidence scorecard, delivery metrics, and transcript', () => {
    render(
      <SessionReviewDrawer
        isOpen
        onClose={vi.fn()}
        portfolioData={data}
        onCreateShareLink={async () => 'https://example.test/share/token'}
        onDelete={async () => undefined}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Evidence Scorecard')).toBeInTheDocument();
    expect(screen.getByText('Delivery Metrics')).toBeInTheDocument();
    expect(screen.getByText('Share result')).toBeInTheDocument();
    expect(screen.getByText('Delete session')).toBeInTheDocument();
    expect(screen.getAllByText(/database was the bottleneck/).length).toBeGreaterThan(0);
  });

  it('closes on Escape and renders nothing when closed', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <SessionReviewDrawer isOpen onClose={onClose} portfolioData={data} />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<SessionReviewDrawer isOpen={false} onClose={onClose} portfolioData={data} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

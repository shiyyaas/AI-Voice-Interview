import { describe, it, expect } from 'vitest';
import { LatencyTracker, summarizeLatency } from '@/lib/voice/latency';

describe('latency tracking', () => {
  it('measures a mark and records metrics', () => {
    const tracker = new LatencyTracker();
    tracker.mark('call_requested', 1000);
    const metric = tracker.measure('call_start', 'call_requested', 1450);
    expect(metric?.durationMs).toBe(450);
    expect(tracker.getMetrics()).toHaveLength(1);
  });

  it('returns null when a mark is missing', () => {
    expect(new LatencyTracker().measure('turn', 'missing')).toBeNull();
  });

  it('summarizes average, median, and p95', () => {
    const summary = summarizeLatency([
      { name: 'turn', durationMs: 100, recordedAt: '' },
      { name: 'turn', durationMs: 200, recordedAt: '' },
      { name: 'turn', durationMs: 300, recordedAt: '' },
      { name: 'turn', durationMs: 400, recordedAt: '' },
    ]);
    expect(summary.count).toBe(4);
    expect(summary.averageMs).toBe(250);
    expect(summary.medianMs).toBe(250);
    expect(summary.p95Ms).toBe(400);
  });

  it('returns zeroes for no samples', () => {
    expect(summarizeLatency([])).toEqual({ count: 0, averageMs: 0, medianMs: 0, p95Ms: 0 });
  });
});

export type LatencyMetricName = 'call_start' | 'first_audio' | 'turn';

export interface LatencyMetric {
  name: LatencyMetricName;
  durationMs: number;
  recordedAt: string;
}

export class LatencyTracker {
  private readonly marks = new Map<string, number>();
  private readonly metrics: LatencyMetric[] = [];

  public mark(name: string, at: number = Date.now()): void {
    this.marks.set(name, at);
  }

  public measure(name: LatencyMetricName, fromMark: string, at: number = Date.now()): LatencyMetric | null {
    const startedAt = this.marks.get(fromMark);
    if (typeof startedAt !== 'number') return null;
    return this.record(name, Math.max(0, at - startedAt), at);
  }

  public record(name: LatencyMetricName, durationMs: number, at: number = Date.now()): LatencyMetric {
    const metric: LatencyMetric = {
      name,
      durationMs: Math.max(0, Math.round(durationMs)),
      recordedAt: new Date(at).toISOString(),
    };
    this.metrics.push(metric);
    return metric;
  }

  public getMetrics(): LatencyMetric[] {
    return [...this.metrics];
  }

  public reset(): void {
    this.marks.clear();
    this.metrics.length = 0;
  }
}

export interface LatencySummary {
  count: number;
  averageMs: number;
  medianMs: number;
  p95Ms: number;
}

export function summarizeLatency(metrics: LatencyMetric[]): LatencySummary {
  if (metrics.length === 0) return { count: 0, averageMs: 0, medianMs: 0, p95Ms: 0 };
  const values = metrics.map((metric) => metric.durationMs).sort((a, b) => a - b);
  const sum = values.reduce((total, value) => total + value, 0);
  const medianIndex = Math.floor(values.length / 2);
  const median =
    values.length % 2 === 0
      ? (values[medianIndex - 1] + values[medianIndex]) / 2
      : values[medianIndex];
  const p95Index = Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1);

  return {
    count: values.length,
    averageMs: Math.round(sum / values.length),
    medianMs: Math.round(median),
    p95Ms: values[p95Index],
  };
}

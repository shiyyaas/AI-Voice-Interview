import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SilenceMonitor } from '@/lib/voice/silence';

describe('silence monitor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('prompts once, then advances', () => {
    const onPrompt = vi.fn();
    const onAdvance = vi.fn();
    const monitor = new SilenceMonitor({ silenceMs: 1000, retryMs: 500, onPrompt, onAdvance });

    monitor.start();
    vi.advanceTimersByTime(1000);
    expect(onPrompt).toHaveBeenCalledTimes(1);
    expect(onAdvance).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('resets the prompt window when speech is detected', () => {
    const onPrompt = vi.fn();
    const monitor = new SilenceMonitor({ silenceMs: 1000, retryMs: 500, onPrompt, onAdvance: vi.fn() });

    monitor.start();
    vi.advanceTimersByTime(800);
    monitor.markSpeech();
    vi.advanceTimersByTime(800);
    expect(onPrompt).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onPrompt).toHaveBeenCalledTimes(1);
  });

  it('does nothing after stop', () => {
    const onPrompt = vi.fn();
    const monitor = new SilenceMonitor({ silenceMs: 1000, retryMs: 500, onPrompt, onAdvance: vi.fn() });
    monitor.start();
    monitor.stop();
    vi.advanceTimersByTime(5000);
    expect(onPrompt).not.toHaveBeenCalled();
  });
});

export interface SilenceMonitorOptions {
  silenceMs?: number;
  retryMs?: number;
  onPrompt: () => void;
  onAdvance: () => void;
}

export class SilenceMonitor {
  private readonly silenceMs: number;
  private readonly retryMs: number;
  private readonly onPrompt: () => void;
  private readonly onAdvance: () => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private prompted = false;
  private running = false;

  constructor(options: SilenceMonitorOptions) {
    this.silenceMs = options.silenceMs ?? 12_000;
    this.retryMs = options.retryMs ?? 15_000;
    this.onPrompt = options.onPrompt;
    this.onAdvance = options.onAdvance;
  }

  public start(): void {
    this.running = true;
    this.prompted = false;
    this.schedule(this.silenceMs);
  }

  public markSpeech(): void {
    if (!this.running) return;
    this.prompted = false;
    this.schedule(this.silenceMs);
  }

  public stop(): void {
    this.running = false;
    this.prompted = false;
    this.clear();
  }

  private schedule(delayMs: number): void {
    this.clear();
    if (!this.running) return;
    this.timer = setTimeout(() => this.handleTimeout(), delayMs);
  }

  private handleTimeout(): void {
    this.timer = null;
    if (!this.running) return;

    if (!this.prompted) {
      this.prompted = true;
      this.onPrompt();
      this.schedule(this.retryMs);
      return;
    }

    this.running = false;
    this.onAdvance();
  }

  private clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

import type {
  MicrophoneStatus,
  VoiceConnectionState,
  VoiceEngineConfig,
} from './types';
import { VapiVoiceService, type VapiServiceCallbacks } from './vapi-service';

export type VoiceProviderKind = 'vapi' | 'text';

export interface VoiceProviderStartOptions {
  assistantId?: string;
  assistantOverrides?: Record<string, unknown>;
}

export interface VoiceProviderStartResult {
  success: boolean;
  microphoneStatus: MicrophoneStatus;
  error?: string;
}

export interface VoiceProvider {
  readonly kind: VoiceProviderKind;
  getState(): VoiceConnectionState;
  start(options?: VoiceProviderStartOptions): Promise<VoiceProviderStartResult>;
  stop(): Promise<void>;
  interrupt(): void;
  resume(): void;
  setMuted(muted: boolean): void;
  reset(): void;
  destroy(): void;
}

const TEXT_MICROPHONE_STATUS: MicrophoneStatus = {
  permission: 'unsupported',
  hasHardware: false,
  errorMessage: 'Voice provider is not configured.',
  activeDeviceId: null,
};

export class TextVoiceProvider implements VoiceProvider {
  public readonly kind = 'text' as const;
  private state: VoiceConnectionState = 'idle';

  public getState(): VoiceConnectionState {
    return this.state;
  }

  public async start(): Promise<VoiceProviderStartResult> {
    return {
      success: false,
      microphoneStatus: TEXT_MICROPHONE_STATUS,
      error: 'Voice provider is not configured. Continue in text mode at /interview/text.',
    };
  }

  public async stop(): Promise<void> {
    this.state = 'completed';
  }

  public interrupt(): void {}
  public resume(): void {}
  public setMuted(): void {}
  public reset(): void {
    this.state = 'idle';
  }
  public destroy(): void {
    this.state = 'idle';
  }
}

export function resolveVoiceProviderKind(
  config: VoiceEngineConfig = {},
  env: NodeJS.ProcessEnv = process.env
): VoiceProviderKind {
  if (config.provider === 'text') return 'text';
  const apiKey = config.apiKey || env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
  if (!apiKey || apiKey.includes('demo') || apiKey.includes('placeholder')) {
    return 'text';
  }
  return 'vapi';
}

export function createVoiceProvider(
  config: VoiceEngineConfig,
  callbacks: VapiServiceCallbacks
): VoiceProvider {
  if (resolveVoiceProviderKind(config) === 'text') {
    return new TextVoiceProvider();
  }
  return new VapiVoiceService(config, callbacks);
}

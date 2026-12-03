import { describe, it, expect, vi } from 'vitest';
import {
  createVoiceProvider,
  resolveVoiceProviderKind,
  TextVoiceProvider,
} from '@/lib/voice/provider';
import { VapiVoiceService } from '@/lib/voice/vapi-service';

const callbacks = { onStateChange: vi.fn() };

describe('voice provider selection', () => {
  it('falls back to text when no key is configured', () => {
    expect(resolveVoiceProviderKind({}, {} as NodeJS.ProcessEnv)).toBe('text');
  });

  it('rejects demo and placeholder keys', () => {
    expect(resolveVoiceProviderKind({ apiKey: 'demo-public-key' }, {} as NodeJS.ProcessEnv)).toBe('text');
    expect(resolveVoiceProviderKind({ apiKey: 'placeholder' }, {} as NodeJS.ProcessEnv)).toBe('text');
  });

  it('selects vapi for a real key', () => {
    expect(resolveVoiceProviderKind({ apiKey: 'real-key' }, {} as NodeJS.ProcessEnv)).toBe('vapi');
  });

  it('honours an explicit text preference', () => {
    expect(
      resolveVoiceProviderKind({ provider: 'text', apiKey: 'real-key' }, {} as NodeJS.ProcessEnv)
    ).toBe('text');
  });

  it('creates a vapi adapter or a failing text provider', () => {
    const vapi = createVoiceProvider({ apiKey: 'real-key' }, callbacks);
    expect(vapi).toBeInstanceOf(VapiVoiceService);
    expect(vapi.kind).toBe('vapi');

    const text = createVoiceProvider({}, callbacks);
    expect(text).toBeInstanceOf(TextVoiceProvider);
    expect(text.kind).toBe('text');
  });

  it('text provider fails closed with a text-mode hint', async () => {
    const provider = new TextVoiceProvider();
    const result = await provider.start();
    expect(result.success).toBe(false);
    expect(result.error).toContain('/interview/text');
  });
});

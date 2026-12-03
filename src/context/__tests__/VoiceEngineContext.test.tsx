import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { VoiceEngineProvider, useVoiceEngine } from '../VoiceEngineContext';
import { VapiVoiceService } from '@/lib/voice/vapi-service';

const mockStart = vi.fn().mockResolvedValue({ id: 'vapi-call-1' });
const mockSend = vi.fn();

vi.mock('@vapi-ai/web', () => ({
  default: vi.fn().mockImplementation(() => ({
    on: vi.fn(),
    start: mockStart,
    stop: vi.fn().mockResolvedValue(undefined),
    send: mockSend,
    removeAllListeners: vi.fn(),
  })),
}));

vi.mock('@/lib/voice/microphone', () => ({
  requestMicrophoneAccess: vi.fn().mockResolvedValue({
    granted: true,
    status: { permission: 'granted', hasHardware: true, errorMessage: null, activeDeviceId: 'mic-1' },
    stream: { getTracks: () => [{ stop: vi.fn() }] },
  }),
  releaseMediaStream: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({
  onReady,
}: {
  onReady: (start: (config?: { sessionId?: string }) => Promise<boolean>) => void;
}) {
  const { startSession } = useVoiceEngine();
  onReady(startSession);
  return React.createElement('div', null, 'probe');
}

describe('VoiceEngineProvider lifecycle', () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('keeps the same voice service across state changes', async () => {
    const destroySpy = vi.spyOn(VapiVoiceService.prototype, 'destroy');
    let start: ((config?: { sessionId?: string }) => Promise<boolean>) | null = null;

    await act(async () => {
      root.render(
        React.createElement(VoiceEngineProvider, { initialConfig: { apiKey: 'test-key' } } as any,
          React.createElement(Probe, { onReady: (fn) => { start = fn; } })
        )
      );
    });

    const destroyCallsAfterMount = destroySpy.mock.calls.length;

    await act(async () => {
      await start!({ sessionId: 'session-1' });
    });

    expect(destroySpy.mock.calls.length).toBe(destroyCallsAfterMount);
  });

  it('links the Vapi call id to the interview session', async () => {
    let start: ((config?: { sessionId?: string }) => Promise<boolean>) | null = null;

    await act(async () => {
      root.render(
        React.createElement(VoiceEngineProvider, { initialConfig: { apiKey: 'test-key' } } as any,
          React.createElement(Probe, { onReady: (fn) => { start = fn; } })
        )
      );
    });

    await act(async () => {
      await start!({ sessionId: 'session-42' });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/interview/start',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ session_id: 'session-42', vapi_call_id: 'vapi-call-1' }),
      })
    );
  });
});

'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import type {
  VoiceConnectionState,
  VoiceMessage,
  MicrophoneStatus,
  NetworkQuality,
  VoiceEngineConfig,
} from '@/lib/voice/types';
import { createVoiceProvider, type VoiceProvider } from '@/lib/voice/provider';
import type { LatencyMetric } from '@/lib/voice/latency';
import { mergeTranscriptMessage } from '@/lib/voice/messages';
import { requestMicrophoneAccess } from '@/lib/voice/microphone';

export interface VoiceEngineContextValue {
  connectionState: VoiceConnectionState;
  microphoneStatus: MicrophoneStatus;
  messages: VoiceMessage[];
  volume: number;
  networkQuality: NetworkQuality;
  isMuted: boolean;
  callId: string | null;
  latencyMetrics: LatencyMetric[];
  hydrateTranscript: (messages: VoiceMessage[]) => void;
  startSession: (config?: {
    assistantId?: string;
    assistantOverrides?: Record<string, unknown>;
    sessionId?: string;
    authToken?: string;
    guestToken?: string;
  }) => Promise<boolean>;
  endSession: () => Promise<void>;
  interruptSession: () => void;
  resumeSession: () => void;
  toggleMute: () => void;
  verifyMicrophone: () => Promise<MicrophoneStatus>;
  resetSession: () => void;
  error: Error | null;
}

const VoiceEngineContext = createContext<VoiceEngineContextValue | null>(null);

const DEFAULT_MIC_STATUS: MicrophoneStatus = {
  permission: 'prompt',
  hasHardware: true,
  errorMessage: null,
  activeDeviceId: null,
};

export interface VoiceEngineProviderProps {
  children: React.ReactNode;
  initialConfig?: VoiceEngineConfig;
}

export function VoiceEngineProvider({
  children,
  initialConfig = {},
}: VoiceEngineProviderProps) {
  const [connectionState, setConnectionState] = useState<VoiceConnectionState>('idle');
  const [microphoneStatus, setMicrophoneStatus] = useState<MicrophoneStatus>(DEFAULT_MIC_STATUS);
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [volume, setVolume] = useState<number>(0);
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality>('excellent');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [callId, setCallId] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [latencyMetrics, setLatencyMetrics] = useState<LatencyMetric[]>([]);

  const serviceRef = useRef<VoiceProvider | null>(null);
  const initialConfigRef = useRef<VoiceEngineConfig>(initialConfig);
  const activeSessionIdRef = useRef<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const guestTokenRef = useRef<string | null>(null);

  const linkCallToSession = useCallback((vapiCallId: string) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) return;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authTokenRef.current) {
      headers.Authorization = `Bearer ${authTokenRef.current}`;
    }

    void fetch('/api/interview/start', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        session_id: sessionId,
        vapi_call_id: vapiCallId,
        guest_token: guestTokenRef.current ?? undefined,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          console.warn('[VoiceEngine] Could not link call to session:', await res.text());
        }
      })
      .catch((err) => {
        console.warn('[VoiceEngine] Could not link call to session:', err);
      });
  }, []);

  // Config is only read when the service is constructed; keep it in a ref so the
  // service is not torn down on every provider render.
  const createService = useCallback(
    () =>
      createVoiceProvider(initialConfigRef.current, {
        onStateChange: (newState) => {
          setConnectionState(newState);
        },
        onMessage: (message) => {
          setMessages((prev) => mergeTranscriptMessage(prev, message));
        },
        onVolumeChange: (vol) => {
          setVolume(vol);
        },
        onError: (err) => {
          setError(err);
        },
        onNetworkQualityChange: (quality) => {
          setNetworkQuality(quality);
        },
        onCallEnd: () => {
          setVolume(0);
        },
        onCallId: (id) => {
          setCallId(id);
          linkCallToSession(id);
        },
        onLatency: (metric) => {
          setLatencyMetrics((prev) => [...prev, metric]);
        },
      }),
    [linkCallToSession]
  );

  // Initialize and tear down voice service instance
  useEffect(() => {
    const service = createService();
    serviceRef.current = service;

    return () => {
      service.destroy();
      serviceRef.current = null;
    };
  }, [createService]);

  const verifyMicrophone = useCallback(async (): Promise<MicrophoneStatus> => {
    const res = await requestMicrophoneAccess();
    setMicrophoneStatus(res.status);
    if (res.stream) {
      // Clean up test track right away
      res.stream.getTracks().forEach((t) => t.stop());
    }
    return res.status;
  }, []);

  const startSession = useCallback(
    async (config?: {
      assistantId?: string;
      assistantOverrides?: Record<string, unknown>;
      sessionId?: string;
      authToken?: string;
      guestToken?: string;
    }): Promise<boolean> => {
      setError(null);
      setCallId(null);
      setMessages([]);
      setLatencyMetrics([]);
      if (!serviceRef.current) return false;

      activeSessionIdRef.current = config?.sessionId ?? null;
      authTokenRef.current = config?.authToken ?? null;
      guestTokenRef.current = config?.guestToken ?? null;

      const result = await serviceRef.current.start({
        assistantId: config?.assistantId,
        assistantOverrides: config?.assistantOverrides,
      });
      setMicrophoneStatus(result.microphoneStatus);

      if (!result.success) {
        const message = result.error || result.microphoneStatus.errorMessage;
        if (message) setError(new Error(message));
        return false;
      }
      return true;
    },
    []
  );

  const hydrateTranscript = useCallback((nextMessages: VoiceMessage[]) => {
    setMessages(
      nextMessages.filter(
        (message) => message.role === 'assistant' || message.role === 'user'
      )
    );
  }, []);

  const endSession = useCallback(async () => {
    if (serviceRef.current) {
      await serviceRef.current.stop();
    }
  }, []);

  const interruptSession = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.interrupt();
    }
  }, []);

  const resumeSession = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.resume();
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      serviceRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const resetSession = useCallback(() => {
    serviceRef.current?.reset();
    activeSessionIdRef.current = null;
    authTokenRef.current = null;
    guestTokenRef.current = null;
    setConnectionState('idle');
    setMessages([]);
    setVolume(0);
    setCallId(null);
    setIsMuted(false);
    setError(null);
    setLatencyMetrics([]);
  }, []);

  const contextValue = useMemo<VoiceEngineContextValue>(
    () => ({
      connectionState,
      microphoneStatus,
      messages,
      volume,
      networkQuality,
      isMuted,
      callId,
      latencyMetrics,
      hydrateTranscript,
      startSession,
      endSession,
      interruptSession,
      resumeSession,
      toggleMute,
      verifyMicrophone,
      resetSession,
      error,
    }),
    [
      connectionState,
      microphoneStatus,
      messages,
      volume,
      networkQuality,
      isMuted,
      callId,
      latencyMetrics,
      hydrateTranscript,
      startSession,
      endSession,
      interruptSession,
      resumeSession,
      toggleMute,
      verifyMicrophone,
      resetSession,
      error,
    ]
  );

  return (
    <VoiceEngineContext.Provider value={contextValue}>
      {children}
    </VoiceEngineContext.Provider>
  );
}

export function useVoiceEngine(): VoiceEngineContextValue {
  const context = useContext(VoiceEngineContext);
  if (!context) {
    throw new Error('useVoiceEngine must be used within a VoiceEngineProvider');
  }
  return context;
}

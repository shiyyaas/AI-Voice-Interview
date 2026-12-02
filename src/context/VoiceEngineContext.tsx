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
import { VapiVoiceService } from '@/lib/voice/vapi-service';
import { requestMicrophoneAccess } from '@/lib/voice/microphone';

export interface VoiceEngineContextValue {
  connectionState: VoiceConnectionState;
  microphoneStatus: MicrophoneStatus;
  messages: VoiceMessage[];
  volume: number;
  networkQuality: NetworkQuality;
  isMuted: boolean;
  callId: string | null;
  startSession: (config?: {
    assistantId?: string;
    assistantOverrides?: Record<string, unknown>;
    sessionId?: string;
    authToken?: string;
    guestSessionToken?: string;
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

  const serviceRef = useRef<VapiVoiceService | null>(null);
  const initialConfigRef = useRef<VoiceEngineConfig>(initialConfig);
  const activeSessionIdRef = useRef<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const guestSessionTokenRef = useRef<string | null>(null);

  const linkCallToSession = useCallback((vapiCallId: string) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) return;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authTokenRef.current) {
      headers.Authorization = `Bearer ${authTokenRef.current}`;
    }
    if (guestSessionTokenRef.current) {
      headers['x-guest-session-token'] = guestSessionTokenRef.current;
    }

    void fetch('/api/interview/start', {
      method: 'POST',
      headers,
      body: JSON.stringify({ session_id: sessionId, vapi_call_id: vapiCallId }),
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
      new VapiVoiceService(initialConfigRef.current, {
        onStateChange: (newState) => {
          setConnectionState(newState);
        },
        onMessage: (message) => {
          setMessages((prev) => {
            if (message.isPartial) {
              // Replace previous partial message from same role if exists
              const last = prev[prev.length - 1];
              if (last && last.role === message.role && last.isPartial) {
                return [...prev.slice(0, -1), message];
              }
            }
            return [...prev, message];
          });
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
      guestSessionToken?: string;
    }): Promise<boolean> => {
      setError(null);
      setCallId(null);
      if (!serviceRef.current) return false;

      activeSessionIdRef.current = config?.sessionId ?? null;
      authTokenRef.current = config?.authToken ?? null;
      guestSessionTokenRef.current = config?.guestSessionToken ?? null;

      const result = await serviceRef.current.start({
        assistantId: config?.assistantId,
        assistantOverrides: config?.assistantOverrides,
      });
      setMicrophoneStatus(result.microphoneStatus);

      if (!result.success) {
        if (result.microphoneStatus.errorMessage) {
          setError(new Error(result.microphoneStatus.errorMessage));
        }
        return false;
      }
      return true;
    },
    []
  );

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
    setConnectionState('idle');
    setMessages([]);
    setVolume(0);
    setCallId(null);
    setIsMuted(false);
    setError(null);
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

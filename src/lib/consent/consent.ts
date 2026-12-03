export const CONSENT_STORAGE_KEY = 'interviewloop_consent_v1';
export const CONSENT_VERSION = 1;

export interface ConsentRecord {
  version: number;
  acceptedAt: string;
  scopes: string[];
}

export function hasConsent(storage?: Pick<Storage, 'getItem'>): boolean {
  if (typeof window === 'undefined' && !storage) return false;
  const target = storage ?? window.localStorage;
  try {
    const raw = target.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    return parsed.version === CONSENT_VERSION && Array.isArray(parsed.scopes);
  } catch {
    return false;
  }
}

export function recordConsent(
  scopes: string[] = ['transcript_processing', 'evaluation', 'local_history'],
  storage?: Pick<Storage, 'setItem'>
): ConsentRecord {
  const record: ConsentRecord = {
    version: CONSENT_VERSION,
    acceptedAt: new Date().toISOString(),
    scopes,
  };
  if (typeof window !== 'undefined' || storage) {
    const target = storage ?? window.localStorage;
    target.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
  }
  return record;
}

export function clearConsent(storage?: Pick<Storage, 'removeItem'>): void {
  if (typeof window === 'undefined' && !storage) return;
  const target = storage ?? window.localStorage;
  target.removeItem(CONSENT_STORAGE_KEY);
}

export function safeNextPath(raw: string | null, fallback = '/dashboard'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  return raw;
}

import type { StoredGuestSession } from './history';

export const GUEST_STORAGE_KEY = 'interviewloop_guest_sessions_v2';
export const LEGACY_GUEST_STORAGE_KEY = 'vocalprep_guest_sessions';
export const GUEST_STORAGE_SCHEMA_VERSION = 2;
export const GUEST_HISTORY_LIMIT = 50;

interface VersionedGuestRecord extends StoredGuestSession {
  schemaVersion?: number;
}

function parseRecords(raw: string | null): VersionedGuestRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadGuestSessions(): StoredGuestSession[] {
  if (typeof window === 'undefined') return [];

  const current = parseRecords(localStorage.getItem(GUEST_STORAGE_KEY));
  if (current.length > 0) return current;

  const legacy = parseRecords(localStorage.getItem(LEGACY_GUEST_STORAGE_KEY));
  if (legacy.length === 0) return [];

  const migrated = legacy.map((record) => ({
    ...record,
    schemaVersion: GUEST_STORAGE_SCHEMA_VERSION,
  }));
  localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(migrated));
  return migrated;
}

export function saveGuestSession(record: StoredGuestSession): void {
  if (typeof window === 'undefined') return;
  const existing = loadGuestSessions();
  const next = [
    { ...record, schemaVersion: GUEST_STORAGE_SCHEMA_VERSION },
    ...existing.filter((item) => item.sessionId !== record.sessionId),
  ].slice(0, GUEST_HISTORY_LIMIT);
  localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
}

export function removeGuestSession(sessionId: string): void {
  if (typeof window === 'undefined') return;
  const next = loadGuestSessions().filter((item) => item.sessionId !== sessionId);
  localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
}

export function clearGuestSessions(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(GUEST_STORAGE_KEY);
  localStorage.removeItem(LEGACY_GUEST_STORAGE_KEY);
}

import { describe, it, expect } from 'vitest';
import {
  CONSENT_STORAGE_KEY,
  clearConsent,
  hasConsent,
  recordConsent,
  safeNextPath,
} from '@/lib/consent/consent';

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    store,
  };
}

describe('consent', () => {
  it('records and reads consent', () => {
    const storage = memoryStorage();
    expect(hasConsent(storage)).toBe(false);
    recordConsent(['evaluation'], storage);
    expect(hasConsent(storage)).toBe(true);
    expect(storage.store.has(CONSENT_STORAGE_KEY)).toBe(true);
  });

  it('clears consent', () => {
    const storage = memoryStorage();
    recordConsent(undefined, storage);
    clearConsent(storage);
    expect(hasConsent(storage)).toBe(false);
  });

  it('rejects malformed records', () => {
    const storage = memoryStorage();
    storage.setItem(CONSENT_STORAGE_KEY, '{not-json');
    expect(hasConsent(storage)).toBe(false);
  });

  it('prevents open redirects', () => {
    expect(safeNextPath('https://evil.example')).toBe('/dashboard');
    expect(safeNextPath('//evil.example')).toBe('/dashboard');
    expect(safeNextPath('/interview/text?role=Backend')).toBe('/interview/text?role=Backend');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import * as supabaseServer from '@/lib/supabase/server';

function makeAuthClient(user: { id: string } | null, error: unknown = null) {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user }, error }),
    },
  };
}

describe('resolveRequestAuth', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('treats a missing header as a guest request without calling Supabase', async () => {
    const spy = vi.spyOn(supabaseServer, 'getSupabaseAnonClient');
    const req = new NextRequest('http://localhost/api/test');

    await expect(resolveRequestAuth(req)).resolves.toEqual({
      userId: null,
      token: null,
      invalidToken: false,
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns the user id for a valid bearer token', async () => {
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(
      makeAuthClient({ id: 'user-1' }) as never
    );
    const req = new NextRequest('http://localhost/api/test', {
      headers: { authorization: 'Bearer valid-token' },
    });

    await expect(resolveRequestAuth(req)).resolves.toEqual({
      userId: 'user-1',
      token: 'valid-token',
      invalidToken: false,
    });
  });

  it('marks a rejected token as invalid', async () => {
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(
      makeAuthClient(null, new Error('invalid JWT')) as never
    );
    const req = new NextRequest('http://localhost/api/test', {
      headers: { authorization: 'Bearer expired-token' },
    });

    await expect(resolveRequestAuth(req)).resolves.toEqual({
      userId: null,
      token: 'expired-token',
      invalidToken: true,
    });
  });

  it('rejects an empty bearer token', async () => {
    const req = new NextRequest('http://localhost/api/test', {
      headers: { authorization: 'Bearer   ' },
    });

    await expect(resolveRequestAuth(req)).resolves.toEqual({
      userId: null,
      token: null,
      invalidToken: true,
    });
  });
});

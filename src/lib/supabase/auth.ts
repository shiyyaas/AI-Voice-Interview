import type { NextRequest } from 'next/server';
import { getSupabaseAnonClient } from './server';

export interface RequestAuth {
  userId: string | null;
  token: string | null;
  invalidToken: boolean;
}

export async function resolveRequestAuth(req: NextRequest): Promise<RequestAuth> {
  const header = req.headers.get('authorization');
  if (!header) {
    return { userId: null, token: null, invalidToken: false };
  }

  if (!header.startsWith('Bearer ')) {
    return { userId: null, token: null, invalidToken: true };
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return { userId: null, token: null, invalidToken: true };
  }

  const client = getSupabaseAnonClient(token);
  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) {
    return { userId: null, token, invalidToken: true };
  }

  return { userId: data.user.id, token, invalidToken: false };
}

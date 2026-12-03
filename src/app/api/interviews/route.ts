import type { NextRequest } from 'next/server';
import { POST as createInterviewRoute } from '@/app/api/interview/create/route';
import { GET as historyRoute } from '@/app/api/interview/history/route';

export async function POST(req: NextRequest) {
  return createInterviewRoute(req);
}

export async function GET(req: NextRequest) {
  return historyRoute(req);
}

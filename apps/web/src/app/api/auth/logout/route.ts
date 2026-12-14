import { NextRequest, NextResponse } from 'next/server';
import { removeSession } from '@/lib/session';
import { sameOrigin, rejectedOrigin } from '@/lib/http';
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return rejectedOrigin();
  await removeSession();
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from 'next/server';
import { saveSession, removeSession } from '@/lib/session';
import { sameOrigin, rejectedOrigin } from '@/lib/http';
import { loginSchema } from '@aurex/contracts';
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return rejectedOrigin();
  if (process.env.AUTH_MODE !== 'local' || process.env.NODE_ENV === 'production')
    return NextResponse.json({ message: 'Use your organization sign-in.' }, { status: 403 });
  const input = loginSchema.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return NextResponse.json({ message: 'Enter a valid email and password.' }, { status: 400 });
  const response = await fetch(`${process.env.API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input.data),
    cache: 'no-store',
  });
  const body = await response.json();
  if (!response.ok)
    return NextResponse.json(
      { message: body.message ?? 'Sign-in failed.' },
      { status: response.status },
    );
  const identity = await fetch(`${process.env.API_URL}/api/v1/me`, {
    headers: { Authorization: `Bearer ${body.accessToken}` },
    cache: 'no-store',
  });
  if (!identity.ok)
    return NextResponse.json({ message: 'Account is unavailable.' }, { status: 401 });
  const user = await identity.json();
  await removeSession();
  await saveSession(body.accessToken, body.expiresIn, user.id);
  return NextResponse.json({ ok: true });
}

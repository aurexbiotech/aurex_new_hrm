import { NextRequest, NextResponse } from 'next/server';
import { saveSession, removeSession } from '@/lib/session';
import { sameOrigin, rejectedOrigin } from '@/lib/http';
import { loginSchema } from '@aurex/contracts';
import { passwordLoginEnabled } from '@aurex/domain';
import { apiFetch } from '@/lib/api-fetch';
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return rejectedOrigin();
  if (!passwordLoginEnabled(process.env))
    return NextResponse.json({ message: 'Use your organization sign-in.' }, { status: 403 });
  const isForm = /^(application\/x-www-form-urlencoded|multipart\/form-data)(;|$)/i.test(
    req.headers.get('content-type') ?? '',
  );
  const payload = isForm
    ? await req
        .formData()
        .then((form) => ({ email: form.get('email'), password: form.get('password') }))
        .catch(() => null)
    : await req.json().catch(() => null);
  const input = loginSchema.safeParse(payload);
  if (!input.success)
    return NextResponse.json({ message: 'Enter a valid email and password.' }, { status: 400 });
  const response = await apiFetch('auth/login', {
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
  const identity = await apiFetch('me', {
    headers: { Authorization: `Bearer ${body.accessToken}` },
    cache: 'no-store',
  });
  if (!identity.ok)
    return NextResponse.json({ message: 'Account is unavailable.' }, { status: 401 });
  const user = await identity.json();
  const landing =
    Array.isArray(user.permissions) && user.permissions.includes('director.read')
      ? '/director'
      : '/';
  await removeSession();
  await saveSession(body.accessToken, body.expiresIn, user.id);
  if (isForm) return NextResponse.redirect(new URL(landing, process.env.APP_ORIGIN), 303);
  return NextResponse.json({ ok: true, redirectTo: landing });
}

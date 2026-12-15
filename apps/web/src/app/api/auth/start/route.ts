import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { randomBytes, createHash } from 'node:crypto';
import { database } from '@aurex/db';
import { digest, seal } from '@aurex/domain';
import { webConfigurationIssues } from '@/lib/deployment-status';
export async function GET() {
  if (
    process.env.AUTH_MODE !== 'cognito' ||
    !process.env.COGNITO_DOMAIN ||
    !process.env.COGNITO_CLIENT_ID ||
    webConfigurationIssues(process.env).length > 0
  )
    return NextResponse.json(
      { message: 'Organization sign-in is not configured.' },
      { status: 503 },
    );
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  await database().webSession.create({
    data: {
      id: 'oidc:' + digest(state),
      encryptedToken: seal(JSON.stringify({ verifier, nonce }), process.env.SESSION_KEY!),
      expiresAt: new Date(Date.now() + 300_000),
    },
  });
  (await cookies()).set('aurex_oidc', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/callback',
    maxAge: 300,
  });
  const url = new URL('/oauth2/authorize', process.env.COGNITO_DOMAIN);
  for (const [key, value] of Object.entries({
    client_id: process.env.COGNITO_CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: process.env.APP_ORIGIN + '/api/auth/callback',
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }))
    url.searchParams.set(key, value);
  return NextResponse.redirect(url);
}

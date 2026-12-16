import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { database } from '@aurex/db';
import { digest, unseal } from '@aurex/domain';
import { removeSession, saveSession } from '@/lib/session';
export async function GET(req: NextRequest) {
  try {
    if (process.env.AUTH_MODE !== 'cognito') throw new Error('disabled');
    const state = req.nextUrl.searchParams.get('state');
    const code = req.nextUrl.searchParams.get('code');
    const jar = await cookies();
    if (!state || !code || jar.get('aurex_oidc')?.value !== state) throw new Error('state');
    const id = 'oidc:' + digest(state);
    const db = database();
    const pending = await db.webSession.findUnique({ where: { id } });
    if (!pending || pending.expiresAt < new Date()) throw new Error('expired');
    const used = await db.webSession.deleteMany({ where: { id } });
    if (used.count !== 1) throw new Error('replay');
    jar.delete('aurex_oidc');
    const { verifier, nonce } = JSON.parse(
      unseal(pending.encryptedToken, process.env.SESSION_KEY!),
    );
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.COGNITO_CLIENT_ID!,
      redirect_uri: process.env.APP_ORIGIN + '/api/auth/callback',
      code,
      code_verifier: verifier,
    });
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (process.env.COGNITO_CLIENT_SECRET)
      headers.Authorization =
        'Basic ' +
        Buffer.from(
          process.env.COGNITO_CLIENT_ID + ':' + process.env.COGNITO_CLIENT_SECRET,
        ).toString('base64');
    const tokens = await fetch(new URL('/oauth2/token', process.env.COGNITO_DOMAIN), {
      method: 'POST',
      headers,
      body: form,
      cache: 'no-store',
    });
    if (!tokens.ok) throw new Error('exchange');
    const result = await tokens.json();
    const jwks = createRemoteJWKSet(new URL(process.env.COGNITO_ISSUER + '/.well-known/jwks.json'));
    const verified = await jwtVerify(result.id_token, jwks, {
      issuer: process.env.COGNITO_ISSUER,
      audience: process.env.COGNITO_CLIENT_ID,
      algorithms: ['RS256'],
    });
    if (verified.payload.nonce !== nonce) throw new Error('nonce');
    const me = await fetch(`${process.env.API_URL}/api/v1/me`, {
      headers: { Authorization: `Bearer ${result.access_token}` },
      cache: 'no-store',
    });
    if (!me.ok) throw new Error('provisioning');
    const user = await me.json();
    const landing =
      Array.isArray(user.permissions) && user.permissions.includes('director.read')
        ? '/director'
        : '/';
    await removeSession();
    await saveSession(result.access_token, result.expires_in, user.id);
    return NextResponse.redirect(new URL(landing, process.env.APP_ORIGIN));
  } catch {
    return NextResponse.redirect(new URL('/login?error=organization', process.env.APP_ORIGIN));
  }
}

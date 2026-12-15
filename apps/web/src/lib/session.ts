import 'server-only';
import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import { database } from '@aurex/db';
import { digest, seal, unseal } from '@aurex/domain';
import type { Actor } from '@aurex/contracts';
import { redirect } from 'next/navigation';
import { apiFetch } from './api-fetch';
export const cookieName = 'aurex_session';
export async function sessionToken() {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return null;
  const session = await database().webSession.findUnique({ where: { id: digest(value) } });
  if (!session || session.expiresAt < new Date()) return null;
  try {
    return unseal(session.encryptedToken, process.env.SESSION_KEY!);
  } catch {
    return null;
  }
}
export async function saveSession(token: string, seconds: number, userId?: string) {
  const value = randomBytes(32).toString('base64url');
  await database().webSession.create({
    data: {
      id: digest(value),
      userId,
      encryptedToken: seal(token, process.env.SESSION_KEY!),
      expiresAt: new Date(Date.now() + Math.min(seconds, 3600) * 1000),
    },
  });
  (await cookies()).set(cookieName, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.min(seconds, 3600),
  });
}
export async function removeSession() {
  const value = (await cookies()).get(cookieName)?.value;
  if (value) await database().webSession.deleteMany({ where: { id: digest(value) } });
  (await cookies()).delete(cookieName);
}
export async function serverApi<T>(path: string): Promise<T> {
  const token = await sessionToken();
  if (!token) redirect('/login');
  const response = await apiFetch(path, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (response.status === 401) redirect('/login');
  if (!response.ok)
    throw new Error(
      response.status === 403
        ? 'You do not have permission to view this page.'
        : 'The workspace service is unavailable.',
    );
  return response.json() as Promise<T>;
}
export async function requireActor() {
  return serverApi<Actor>('me');
}

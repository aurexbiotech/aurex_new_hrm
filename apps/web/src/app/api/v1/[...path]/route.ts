import { NextRequest, NextResponse } from 'next/server';
import { sessionToken } from '@/lib/session';
import { sameOrigin, rejectedOrigin } from '@/lib/http';
import { apiFetch } from '@/lib/api-fetch';
const allowed =
  /^(me|workspace|audit|roles|director(?:\/[a-z-]+)?|jobs(?:\/[a-f0-9-]+\/retry)?|users(?:\/[a-f0-9-]+)?|masters(?:\/[a-z]+)(?:\/[a-f0-9-]+)?(?:\/(?:submit|review))?|purchase-orders(?:\/[a-f0-9-]+\/(?:approve|receive))?|inventory|documents(?:\/[a-f0-9-]+\/download)?)$/;
async function proxy(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) return rejectedOrigin();
  const path = (await params).path.join('/');
  if (!allowed.test(path))
    return NextResponse.json({ message: 'Route not found.' }, { status: 404 });
  const token = await sessionToken();
  if (!token) return NextResponse.json({ message: 'Sign in to continue.' }, { status: 401 });
  const size = Number(req.headers.get('content-length') ?? 0);
  if (size > 6 * 1024 * 1024)
    return NextResponse.json({ message: 'Upload is too large.' }, { status: 413 });
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  for (const name of ['content-type', 'idempotency-key']) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  let body: ArrayBuffer | undefined;
  if (!['GET', 'HEAD'].includes(req.method) && req.body) {
    const reader = req.body.getReader();
    const chunks: Buffer[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > 6 * 1024 * 1024) {
        await reader.cancel();
        return NextResponse.json({ message: 'Upload is too large.' }, { status: 413 });
      }
      chunks.push(Buffer.from(value));
    }
    body = new Uint8Array(Buffer.concat(chunks)).buffer;
  }
  const response = await apiFetch(`${path}${req.nextUrl.search}`, {
    method: req.method,
    headers,
    body,
    cache: 'no-store',
    redirect: 'manual',
  });
  const outgoing = new Headers({ 'Cache-Control': 'no-store' });
  for (const name of ['content-type', 'content-disposition', 'x-request-id', 'location']) {
    const value = response.headers.get(name);
    if (value) outgoing.set(name, value);
  }
  return new NextResponse(response.body, { status: response.status, headers: outgoing });
}
export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;

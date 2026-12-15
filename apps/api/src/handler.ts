import serverless from 'serverless-http';
import { createApp } from './app.ts';

let application: Promise<ReturnType<typeof serverless>> | undefined;
async function handler() {
  return (application ??= createApp(false).then((app) =>
    serverless(app.getHttpAdapter().getInstance(), {
      binary: ['application/octet-stream', 'application/pdf', 'image/*'],
    }),
  ));
}

// Executes the same NestJS controllers inside Next.js, without opening another port.
export async function dispatch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = new URL(path, 'http://internal');
  const body =
    options.body == null ? undefined : Buffer.from(await new Response(options.body).arrayBuffer());
  const incomingHeaders: Record<string, string> = {};
  new Headers(options.headers).forEach((value, key) => (incomingHeaders[key] = value));
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => (query[key] = value));
  const result = (await (
    await handler()
  )(
    {
      httpMethod: options.method || 'GET',
      path: url.pathname,
      headers: incomingHeaders,
      queryStringParameters: query,
      body: body?.toString('base64'),
      isBase64Encoded: !!body,
      requestContext: { identity: { sourceIp: '127.0.0.1' } },
    },
    {},
  )) as {
    statusCode: number;
    headers?: Record<string, string | number | boolean>;
    body: string;
    isBase64Encoded?: boolean;
  };
  const headers = new Headers();
  for (const [key, value] of Object.entries(result.headers ?? {})) {
    if (
      value != null &&
      !['content-length', 'transfer-encoding', 'connection'].includes(key.toLowerCase())
    )
      headers.set(key, String(value));
  }
  const bytes = result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body;
  return new Response([204, 304].includes(result.statusCode) ? null : bytes, {
    status: result.statusCode,
    headers,
  });
}

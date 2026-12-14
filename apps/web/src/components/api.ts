'use client';
export async function mutate(
  path: string,
  data: unknown,
  method = 'POST',
  key = crypto.randomUUID(),
) {
  const response = await fetch('/api/v1/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      typeof body.message === 'string' ? body.message : 'The request could not be completed.',
    );
  return body;
}

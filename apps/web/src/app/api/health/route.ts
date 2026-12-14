// Liveness only: a successful response does not assert API/database readiness.
export function GET() {
  return Response.json({ status: 'ok', service: 'web' });
}

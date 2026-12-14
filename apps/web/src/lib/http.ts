import { NextRequest, NextResponse } from 'next/server';
export function sameOrigin(req: NextRequest) {
  return req.headers.get('origin') === process.env.APP_ORIGIN;
}
export function rejectedOrigin() {
  return NextResponse.json({ message: 'Request origin is not allowed.' }, { status: 403 });
}

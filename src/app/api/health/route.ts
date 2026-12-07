import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  return NextResponse.json(
    {
      status: 'UP',
      service: 'skilllinkr-ams',
      liveness: '/api/health/liveness',
      readiness: '/api/health/readiness',
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}

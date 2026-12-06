import { NextResponse } from 'next/server';
import { getRepository } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const repo = getRepository();
    const res = await repo.healthCheck();
    return NextResponse.json({
      status: 'ok',
      database: res.driver,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Healthcheck failed';
    return NextResponse.json(
      { status: 'degraded', error: msg, timestamp: new Date().toISOString() },
      { status: 503 }
    );
  }
}

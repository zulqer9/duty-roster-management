import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';

export async function GET() {
  try {
    await requireAdmin();
    const repo = getRepository();
    const logs = await repo.listAuditLogs(150);
    return NextResponse.json({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}

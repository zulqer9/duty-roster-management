import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';

const approveSchema = z.object({ rosterId: z.string().uuid() });

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = approveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid rosterId required.' }, { status: 400 });
    }
    const repo = getRepository();
    const result = await repo.approveMasterRoster(parsed.data.rosterId, admin.email);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

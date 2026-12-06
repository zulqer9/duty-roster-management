import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';

const reviseSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = reviseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid year and month required.' }, { status: 400 });
    }
    const repo = getRepository();
    const draftRevision = await repo.createMasterRevision(
      parsed.data.year,
      parsed.data.month,
      admin.email
    );
    return NextResponse.json({ roster: draftRevision });
  } catch (err) {
    return handleApiError(err);
  }
}

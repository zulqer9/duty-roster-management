import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { reservedDoAdjustSchema } from '@/lib/validators';

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const employeeId = req.nextUrl.searchParams.get('employeeId') ?? undefined;
    const repo = getRepository();
    const entries = await repo.listReservedDoLedger(employeeId);
    return NextResponse.json({ entries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = reservedDoAdjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid reserved D/o entry' },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const entry = await repo.adjustPersonalReservedDo({
      ...parsed.data,
      actorEmail: admin.email,
    });
    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { leaveCreateSchema } from '@/lib/validators';

export async function GET() {
  try {
    await requireAdmin();
    const repo = getRepository();
    const records = await repo.listLeaveRecords();
    return NextResponse.json({ records });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = leaveCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid leave/training data' },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const record = await repo.createLeaveRecord(parsed.data, admin.email);
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Record id is required.' }, { status: 400 });
    }
    const repo = getRepository();
    await repo.deleteLeaveRecord(id, admin.email);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

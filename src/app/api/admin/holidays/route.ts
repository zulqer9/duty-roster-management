import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { holidayCreateSchema } from '@/lib/validators';

export async function GET() {
  try {
    await requireAdmin();
    const repo = getRepository();
    const holidays = await repo.listHolidays();
    return NextResponse.json({ holidays });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = holidayCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid holiday data' },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const holiday = await repo.createHoliday(parsed.data, admin.email);
    return NextResponse.json({ holiday }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Holiday id is required.' }, { status: 400 });
    }
    const repo = getRepository();
    await repo.deleteHoliday(id, admin.email);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

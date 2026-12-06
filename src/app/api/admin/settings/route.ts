import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { orgSettingsUpdateSchema } from '@/lib/validators';

export async function GET() {
  try {
    await requireAdmin();
    const repo = getRepository();
    const settings = await repo.getSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = orgSettingsUpdateSchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
    }
    const repo = getRepository();
    const settings = await repo.updateSettings(parsed.data, admin.email);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

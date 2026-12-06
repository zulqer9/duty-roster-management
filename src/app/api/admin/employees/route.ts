import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { employeeCreateSchema, employeeUpdateSchema } from '@/lib/validators';

export async function GET() {
  try {
    await requireAdmin();
    const repo = getRepository();
    const employees = await repo.listAdminEmployees();
    return NextResponse.json({ employees });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = employeeCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid employee data' },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const employee = await repo.createEmployee(parsed.data, admin.email);
    return NextResponse.json({ employee }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const id = String(body?.id ?? '');
    if (!id) {
      return NextResponse.json({ error: 'Employee id is required.' }, { status: 400 });
    }
    const parsed = employeeUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid update payload' },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const employee = await repo.updateEmployee(id, parsed.data, admin.email);
    return NextResponse.json({ employee });
  } catch (err) {
    return handleApiError(err);
  }
}

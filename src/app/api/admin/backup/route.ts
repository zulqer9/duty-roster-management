import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';

export async function GET() {
  try {
    const admin = await requireAdmin();
    const repo = getRepository();
    const bundle = await repo.exportFullBackup();
    await repo.addAuditLog({
      actor_id: admin.email,
      actor_role: 'admin',
      action: 'EXPORT_BACKUP',
      entity_type: 'system',
      entity_id: 'backup',
      previous_value: null,
      new_value: { exportedAt: bundle.exportedAt, rosterCount: bundle.rosters.length },
      reason: 'Admin downloaded system backup',
    });

    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="duty-roster-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

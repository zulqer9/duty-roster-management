import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { AdminDashboardClient } from '@/components/AdminDashboardClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  const repo = getRepository();
  const [settings, employees, holidays, leaveRecords, rosters, auditLogs, reservedLedger] =
    await Promise.all([
      repo.getSettings(),
      repo.listAdminEmployees(),
      repo.listHolidays(),
      repo.listLeaveRecords(),
      repo.listRosters(undefined, undefined, true),
      repo.listAuditLogs(100),
      repo.listReservedDoLedger(),
    ]);

  return (
    <AdminDashboardClient
      adminEmail={session.email}
      initialSettings={settings}
      initialEmployees={employees}
      initialHolidays={holidays}
      initialLeaveRecords={leaveRecords}
      initialRosters={rosters}
      initialAuditLogs={auditLogs}
      initialReservedLedger={reservedLedger}
    />
  );
}

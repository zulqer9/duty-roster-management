import { NextRequest, NextResponse } from 'next/server';
import { getDateStatusesAndSuggestions } from '@/domain/availability';
import { buildMonthCalendar } from '@/domain/calendar';
import { Employee } from '@/domain/types';
import { handleApiError } from '@/lib/api-utils';
import { getRepository } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Public Read-Only Roster Endpoint (MBR Sec 1.3 & 14).
 * - Never requires login.
 * - Never exposes unapproved drafts, admin_notes, audit_logs, or credentials.
 */
export async function GET(req: NextRequest) {
  try {
    const repo = getRepository();
    const sp = req.nextUrl.searchParams;
    const now = new Date();
    const year = Number(sp.get('year') ?? now.getUTCFullYear());
    const month = Number(sp.get('month') ?? now.getUTCMonth() + 1);
    const statusDate = sp.get('date');

    const [publicEmployees, holidays, leaveRecords, publishedRosters, balances, settings] =
      await Promise.all([
        repo.listPublicEmployees(),
        repo.listHolidays(),
        repo.listLeaveRecords(),
        repo.listRosters(year, month, false), // includeDrafts = false!
        repo.listBalances(year, month),
        repo.getSettings(),
      ]);

    const calendar = buildMonthCalendar(year, month, holidays);

    // Prefer Active Running Roster for public view, fallback to Approved Master
    const running = publishedRosters.find((r) => r.roster_type === 'running' && r.status === 'active');
    const approvedMaster = publishedRosters.find(
      (r) => r.roster_type === 'master' && r.status === 'approved'
    );
    const activeRoster = running ?? approvedMaster ?? null;

    const assignments = activeRoster ? await repo.getAssignments(activeRoster.id) : [];

    // Also list all published months so Public Viewer can switch months easily
    const allPublished = await repo.listRosters(undefined, undefined, false);
    const availablePeriods = Array.from(
      new Set(allPublished.map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`))
    ).map((p) => {
      const [y, m] = p.split('-').map(Number);
      return { year: y, month: m };
    });

    const targetDate =
      statusDate && /^\d{4}-\d{2}-\d{2}$/.test(statusDate)
        ? statusDate
        : calendar.days[0]?.date ?? `${year}-${String(month).padStart(2, '0')}-01`;

    // Cast PublicEmployeeProfile without admin_notes for status projection
    const safeEmployeesForStatus: Employee[] = publicEmployees.map((e) => ({
      ...e,
      initial_monthly_do_balance: 0,
      personal_reserved_do_balance: 0,
    }));

    const { statuses, suggestedReplacements } = getDateStatusesAndSuggestions({
      date: targetDate,
      employees: safeEmployeesForStatus,
      assignments,
      leaveRecords,
    });

    return NextResponse.json({
      orgName: settings.org_name,
      year,
      month,
      calendar,
      roster: activeRoster,
      approvedMasterId: approvedMaster?.id ?? null,
      runningRosterId: running?.id ?? null,
      employees: publicEmployees,
      assignments,
      balances,
      leaveRecords: leaveRecords.map((l) => ({
        id: l.id,
        employee_id: l.employee_id,
        record_type: l.record_type,
        start_date: l.start_date,
        end_date: l.end_date,
      })),
      dateStatus: {
        date: targetDate,
        statuses,
        availableSuggestions: suggestedReplacements,
      },
      availablePeriods,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

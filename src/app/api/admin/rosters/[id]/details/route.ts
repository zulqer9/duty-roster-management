import { NextRequest, NextResponse } from 'next/server';
import { getDateStatusesAndSuggestions } from '@/domain/availability';
import { buildMonthCalendar } from '@/domain/calendar';
import { compareMasterVsRunning } from '@/domain/comparison';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const statusDate = req.nextUrl.searchParams.get('date');

    const repo = getRepository();
    const roster = await repo.getRosterById(id, true);
    if (!roster) {
      return NextResponse.json({ error: 'Roster not found.' }, { status: 404 });
    }

    const [employees, holidays, leaveRecords, assignments, balances, changeHistory, versions] =
      await Promise.all([
        repo.listAdminEmployees(),
        repo.listHolidays(),
        repo.listLeaveRecords(),
        repo.getAssignments(roster.id),
        repo.listBalances(roster.year, roster.month),
        repo.listChangeHistory(roster.id),
        repo.listRosterVersions(roster.id),
      ]);

    const calendar = buildMonthCalendar(roster.year, roster.month, holidays);

    let masterVsRunningDiffs: ReturnType<typeof compareMasterVsRunning> = [];
    if (roster.roster_type === 'running' && roster.parent_master_id) {
      const masterAssignments = await repo.getAssignments(roster.parent_master_id);
      masterVsRunningDiffs = compareMasterVsRunning({
        employees,
        masterAssignments,
        runningAssignments: assignments,
        changeHistory,
      });
    }

    const targetDate =
      statusDate && /^\d{4}-\d{2}-\d{2}$/.test(statusDate)
        ? statusDate
        : calendar.days[0]?.date ?? `${roster.year}-${String(roster.month).padStart(2, '0')}-01`;

    const { statuses, suggestedReplacements } = getDateStatusesAndSuggestions({
      date: targetDate,
      employees,
      assignments,
      leaveRecords,
    });

    return NextResponse.json({
      roster,
      calendar,
      employees,
      assignments,
      balances,
      changeHistory,
      versions,
      masterVsRunningDiffs,
      dateStatus: {
        date: targetDate,
        statuses,
        suggestedReplacements,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { buildMonthCalendar } from '@/domain/calendar';
import { compareMasterVsRunning } from '@/domain/comparison';
import { buildRosterExcelBuffer, buildRosterPdfBuffer } from '@/domain/reports';
import { Employee } from '@/domain/types';
import { handleApiError } from '@/lib/api-utils';
import { getAdminSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rosterId = sp.get('rosterId');
    const format = sp.get('format') === 'pdf' ? 'pdf' : 'xlsx';
    const scope = (sp.get('scope') ?? 'roster') as 'roster' | 'balance' | 'daily' | 'comparison';
    const dailyDate = sp.get('date') ?? undefined;

    if (!rosterId) {
      return NextResponse.json({ error: 'rosterId is required.' }, { status: 400 });
    }

    const session = await getAdminSession();
    const isAdmin = Boolean(session);
    const repo = getRepository();

    // Public users can ONLY export published rosters (approved or active)!
    const roster = await repo.getRosterById(rosterId, isAdmin);
    if (!roster) {
      return NextResponse.json({ error: 'Roster not found or not published.' }, { status: 404 });
    }

    const [holidays, assignments, balances, leaveRecords] = await Promise.all([
      repo.listHolidays(),
      repo.getAssignments(roster.id),
      repo.listBalances(roster.year, roster.month),
      repo.listLeaveRecords(),
    ]);

    const employees: Employee[] = isAdmin
      ? await repo.listAdminEmployees()
      : (await repo.listPublicEmployees()).map((p) => ({
          ...p,
          initial_monthly_do_balance: 0,
          personal_reserved_do_balance: 0,
        }));

    const calendar = buildMonthCalendar(roster.year, roster.month, holidays);

    let masterVsRunningDiffs: ReturnType<typeof compareMasterVsRunning> = [];
    let changeHistory: Awaited<ReturnType<typeof repo.listChangeHistory>> = [];
    if (isAdmin && roster.roster_type === 'running' && roster.parent_master_id) {
      const masterAssignments = await repo.getAssignments(roster.parent_master_id);
      changeHistory = await repo.listChangeHistory(roster.id);
      masterVsRunningDiffs = compareMasterVsRunning({
        employees,
        masterAssignments,
        runningAssignments: assignments,
        changeHistory,
      });
    }

    const period = `${roster.year}-${String(roster.month).padStart(2, '0')}`;
    const filename = `duty-roster-${roster.roster_type}-${period}-rev${roster.revision_number}.${format}`;

    if (format === 'xlsx') {
      const buf = await buildRosterExcelBuffer({
        roster,
        calendar,
        employees,
        assignments,
        balances,
        leaveRecords,
        masterVsRunningDiffs: isAdmin ? masterVsRunningDiffs : [],
        changeHistory: isAdmin ? changeHistory : [],
      });
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    }

    const pdfBuf = buildRosterPdfBuffer({
      roster,
      calendar,
      employees,
      assignments,
      balances,
      reportScope: scope,
      dailyDate,
      masterVsRunningDiffs: isAdmin ? masterVsRunningDiffs : [],
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

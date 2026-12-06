import { NextRequest, NextResponse } from 'next/server';
import { computeMonthlyBalances } from '@/domain/balance';
import { buildMonthCalendar, getPreviousYearMonth } from '@/domain/calendar';
import { ShuffleScope, smartShuffleRoster } from '@/domain/shuffle';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { shuffleRosterSchema } from '@/lib/validators';

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = shuffleRosterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid shuffle payload' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const repo = getRepository();
    const roster = await repo.getRosterById(d.rosterId, true);
    if (!roster) {
      return NextResponse.json({ error: 'Roster not found.' }, { status: 404 });
    }
    if (roster.roster_type === 'master' && roster.status !== 'draft') {
      return NextResponse.json(
        { error: 'Approved Master Roster is immutable. Create a revision or edit Running Roster.' },
        { status: 409 }
      );
    }

    const prevPeriod = getPreviousYearMonth(roster.year, roster.month);
    const [settings, employees, holidays, leaveRecords, assignments, prevBalances, currBalances] =
      await Promise.all([
        repo.getSettings(),
        repo.listAdminEmployees(),
        repo.listHolidays(),
        repo.listLeaveRecords(),
        repo.getAssignments(roster.id),
        repo.listBalances(prevPeriod.year, prevPeriod.month),
        repo.listBalances(roster.year, roster.month),
      ]);

    const calendar = buildMonthCalendar(roster.year, roster.month, holidays);

    let scope: ShuffleScope = { mode: 'all' };
    if (d.mode === 'employee' && d.employeeId) scope = { mode: 'employee', employeeId: d.employeeId };
    else if (d.mode === 'date' && d.date) scope = { mode: 'date', date: d.date };
    else if (d.mode === 'shift' && d.shiftCode) scope = { mode: 'shift', shiftCode: d.shiftCode };
    else if (d.mode === 'date_range' && d.startDate && d.endDate)
      scope = { mode: 'date_range', startDate: d.startDate, endDate: d.endDate };

    const result = smartShuffleRoster({
      scope,
      calendar,
      employees,
      leaveRecords,
      assignments,
      morningStaffing: roster.morning_staffing,
      eveningStaffing: roster.evening_staffing,
      nightStaffing: roster.night_staffing_selected,
      previousMonthBalances: prevBalances,
      settings,
      lockedEmployeeIds: d.lockedEmployeeIds,
      lockedDates: d.lockedDates,
    });

    if (result.success && d.applyChanges) {
      const targetMap = new Map(
        currBalances.map((b) => [
          b.employee_id,
          {
            standard: b.night_duty_standard,
            target: b.night_duty_actual,
            prevAdjustment: 0,
          },
        ])
      );
      const updatedBalances = computeMonthlyBalances({
        calendar,
        employees,
        assignments: result.updatedAssignments,
        nightTargets: targetMap,
        previousMonthBalances: prevBalances,
        settings,
      });

      await repo.replaceAssignments(
        roster.id,
        result.updatedAssignments,
        updatedBalances,
        admin.email,
        `Smart Shuffle (${d.mode}): ${result.diffs.length} shifts rotated`
      );
      await repo.addAuditLog({
        actor_id: admin.email,
        actor_role: 'admin',
        action: 'SHUFFLE_ROSTER',
        entity_type: 'rosters',
        entity_id: roster.id,
        previous_value: null,
        new_value: { mode: d.mode, changedCount: result.diffs.length },
        reason: `Smart shuffle (${d.mode})`,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { prepareDutyReplacement } from '@/domain/availability';
import { computeMonthlyBalances } from '@/domain/balance';
import { buildMonthCalendar, getPreviousYearMonth } from '@/domain/calendar';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { exchangeSchema } from '@/lib/validators';

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = exchangeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid exchange payload' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.originalEmployeeId === d.replacementEmployeeId) {
      return NextResponse.json(
        { error: 'Original and replacement employees must be different.' },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const roster = await repo.getRosterById(d.rosterId, true);
    if (!roster) {
      return NextResponse.json({ error: 'Roster not found.' }, { status: 404 });
    }
    if (roster.roster_type === 'master' && roster.status !== 'draft') {
      return NextResponse.json(
        { error: 'Approved Master Roster is immutable. Use Running Roster for operational replacements.' },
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

    const result = prepareDutyReplacement({
      calendar,
      employees,
      leaveRecords,
      assignments,
      settings,
      morningStaffing: roster.morning_staffing,
      eveningStaffing: roster.evening_staffing,
      nightStaffing: roster.night_staffing_selected,
      dutyDate: d.dutyDate,
      originalEmployeeId: d.originalEmployeeId,
      replacementEmployeeId: d.replacementEmployeeId,
      confirmDoubleDuty: d.confirmDoubleDuty,
    });

    if (result.requiresDoubleDutyConfirmation) {
      return NextResponse.json(result, { status: 409 });
    }
    if (!result.allowed) {
      return NextResponse.json(
        { error: result.errors[0]?.message ?? 'Replacement violates mandatory rules.', ...result },
        { status: 409 }
      );
    }

    const targetMap = new Map(
      currBalances.map((b) => [
        b.employee_id,
        { standard: b.night_duty_standard, target: b.night_duty_actual, prevAdjustment: 0 },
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
      `Replacement on ${d.dutyDate}: ${result.originalShift}`
    );

    await repo.recordChangeHistory({
      roster_id: roster.id,
      duty_date: d.dutyDate,
      change_type: d.confirmDoubleDuty ? 'double_duty' : 'replacement',
      employee_id: d.originalEmployeeId,
      replacement_employee_id: d.replacementEmployeeId,
      original_shift: result.originalShift ?? '',
      updated_shift: d.confirmDoubleDuty
        ? `${result.replacementPreviousShift}+${result.originalShift}`
        : result.originalShift ?? '',
      is_same_day_emergency: d.isSameDayEmergency,
      reason: d.reason,
      changed_by: admin.email,
    } as Parameters<typeof repo.recordChangeHistory>[0]);

    await repo.addAuditLog({
      actor_id: admin.email,
      actor_role: 'admin',
      action: 'DUTY_REPLACEMENT',
      entity_type: 'rosters',
      entity_id: roster.id,
      previous_value: { originalEmployeeId: d.originalEmployeeId, shift: result.originalShift },
      new_value: {
        replacementEmployeeId: d.replacementEmployeeId,
        doubleDuty: d.confirmDoubleDuty,
      },
      reason: d.reason,
    });

    return NextResponse.json({ saved: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}

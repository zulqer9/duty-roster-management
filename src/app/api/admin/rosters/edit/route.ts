import { NextRequest, NextResponse } from 'next/server';
import { computeMonthlyBalances } from '@/domain/balance';
import { buildMonthCalendar, getPreviousYearMonth } from '@/domain/calendar';
import { validateRoster } from '@/domain/validation';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { manualEditSchema } from '@/lib/validators';

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = manualEditSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid edit payload' },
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
        { error: 'Approved Master Roster is immutable. Create a new revision instead.' },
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
    const updatedAssignments = assignments.map((a) => ({ ...a }));
    const target = updatedAssignments.find(
      (a) => a.employee_id === d.employeeId && a.duty_date === d.dutyDate
    );

    const origShift = target?.shift_code ?? 'OFF';

    if (target) {
      target.shift_code = d.shiftCode;
      if (d.isLocked !== undefined) target.is_locked = d.isLocked;
      target.source = 'manual';
      target.is_double_duty = false;
      target.secondary_shift_code = null;
    } else {
      updatedAssignments.push({
        roster_id: roster.id,
        employee_id: d.employeeId,
        duty_date: d.dutyDate,
        shift_code: d.shiftCode,
        is_locked: d.isLocked ?? false,
        is_double_duty: false,
        secondary_shift_code: null,
        source: 'manual',
        night_sequence_position: null,
      });
    }

    const validation = validateRoster({
      calendar,
      employees,
      leaveRecords,
      assignments: updatedAssignments,
      morningStaffing: roster.morning_staffing,
      eveningStaffing: roster.evening_staffing,
      nightStaffing: roster.night_staffing_selected,
      previousMonthBalances: prevBalances,
      settings,
    });

    // Block saving if edit violates Leave/Training, Eligibility, or N/o -> D/o mandatory rule
    const hardRuleBreak = validation.conflicts.find(
      (c) =>
        c.code === 'NO_DO_SEQUENCE_BROKEN' ||
        c.code === 'LEAVE_CONFLICT' ||
        c.code === 'TRAINING_CONFLICT' ||
        c.code === 'INELIGIBLE_EMPLOYEE'
    );
    if (hardRuleBreak) {
      return NextResponse.json(
        {
          error: hardRuleBreak.message,
          validation,
        },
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
      assignments: updatedAssignments,
      nightTargets: targetMap,
      previousMonthBalances: prevBalances,
      settings,
    });

    await repo.replaceAssignments(
      roster.id,
      updatedAssignments,
      updatedBalances,
      admin.email,
      `Manual edit on ${d.dutyDate}: ${origShift} -> ${d.shiftCode}`
    );

    await repo.recordChangeHistory({
      roster_id: roster.id,
      duty_date: d.dutyDate,
      change_type: 'manual_edit',
      employee_id: d.employeeId,
      replacement_employee_id: null,
      original_shift: origShift,
      updated_shift: d.shiftCode,
      is_same_day_emergency: d.isSameDayEmergency,
      reason: d.reason,
      changed_by: admin.email,
    } as Parameters<typeof repo.recordChangeHistory>[0]);

    await repo.addAuditLog({
      actor_id: admin.email,
      actor_role: 'admin',
      action: 'MANUAL_ROSTER_EDIT',
      entity_type: 'roster_assignments',
      entity_id: roster.id,
      previous_value: { employeeId: d.employeeId, dutyDate: d.dutyDate, shift: origShift },
      new_value: { shift: d.shiftCode, isLocked: d.isLocked },
      reason: d.reason,
    });

    return NextResponse.json({
      saved: true,
      validation,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

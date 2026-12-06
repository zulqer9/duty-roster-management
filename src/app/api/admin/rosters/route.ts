import { NextRequest, NextResponse } from 'next/server';
import { getDaysInMonth, formatIsoDate, getPreviousYearMonth } from '@/domain/calendar';
import { generateMonthlyRoster } from '@/domain/roster-generation';
import { RosterAssignment } from '@/domain/types';
import { handleApiError } from '@/lib/api-utils';
import { requireAdmin } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { generateRosterSchema } from '@/lib/validators';

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const sp = req.nextUrl.searchParams;
    const year = sp.get('year') ? Number(sp.get('year')) : undefined;
    const month = sp.get('month') ? Number(sp.get('month')) : undefined;
    const repo = getRepository();
    const rosters = await repo.listRosters(year, month, true);
    return NextResponse.json({ rosters });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = generateRosterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid generate request' },
        { status: 400 }
      );
    }

    const { year, month, overrideMorningStaffing, overrideEveningStaffing, overrideNightStaffing } =
      parsed.data;

    const repo = getRepository();
    const prevPeriod = getPreviousYearMonth(year, month);

    const [
      settings,
      employees,
      holidays,
      leaveRecords,
      previousMonthBalances,
      prevRosters,
      currentRosters,
    ] = await Promise.all([
      repo.getSettings(),
      repo.listAdminEmployees(),
      repo.listHolidays(),
      repo.listLeaveRecords(),
      repo.listBalances(prevPeriod.year, prevPeriod.month),
      repo.listRosters(prevPeriod.year, prevPeriod.month, false),
      repo.listRosters(year, month, true),
    ]);

    // Extract previous month's ending 2 days of Night duties for cross-month N/o -> D/o continuity
    const prevRunningOrMaster =
      prevRosters.find((r) => r.roster_type === 'running' && r.status === 'active') ??
      prevRosters.find((r) => r.roster_type === 'master' && r.status === 'approved');
    let previousMonthEndingNights: Array<{ employee_id: string; duty_date: string }> = [];
    if (prevRunningOrMaster) {
      const prevDays = getDaysInMonth(prevPeriod.year, prevPeriod.month);
      const dLast = formatIsoDate(prevPeriod.year, prevPeriod.month, prevDays);
      const dPrev = formatIsoDate(prevPeriod.year, prevPeriod.month, Math.max(1, prevDays - 1));
      const prevAssigns = await repo.getAssignments(prevRunningOrMaster.id);
      previousMonthEndingNights = prevAssigns
        .filter((a) => a.shift_code === 'N' && (a.duty_date === dLast || a.duty_date === dPrev))
        .map((a) => ({ employee_id: a.employee_id, duty_date: a.duty_date }));
    }

    // Preserve any existing locked assignments in current draft
    const existingDraft = currentRosters.find(
      (r) => r.roster_type === 'master' && r.status === 'draft'
    );
    let lockedAssignments: RosterAssignment[] = [];
    if (existingDraft) {
      const existingAssigns = await repo.getAssignments(existingDraft.id);
      lockedAssignments = existingAssigns.filter((a) => a.is_locked);
    }

    const generated = generateMonthlyRoster({
      year,
      month,
      employees,
      holidays,
      leaveRecords,
      settings,
      previousMonthBalances,
      previousMonthEndingNights,
      lockedAssignments,
      overrideMorningStaffing,
      overrideEveningStaffing,
      overrideNightStaffing,
    });

    const savedRoster = await repo.saveDraftRoster({
      roster: {
        year,
        month,
        roster_type: 'master',
        status: 'draft',
        revision_number: existingDraft?.revision_number ?? 1,
        parent_master_id: existingDraft?.parent_master_id ?? null,
        morning_staffing: generated.morningStaffing,
        evening_staffing: generated.eveningStaffing,
        night_staffing_selected: generated.nightStaffingSelected,
        night_formula_n: generated.nightDiagnostics.formulaN,
        eligible_night_count: generated.nightDiagnostics.eligibleEmployeeCount,
        validation_summary: generated.validation,
      },
      assignments: generated.assignments,
      balances: generated.balances,
      actorEmail: admin.email,
    });

    // Record Short Leave Forward Shift events in duty_change_history
    for (const fs of generated.nightDiagnostics.forwardShifts) {
      await repo.recordChangeHistory({
        roster_id: savedRoster.id,
        duty_date: fs.date,
        change_type: 'short_leave_forward_shift',
        employee_id: fs.shortLeaveEmployeeId,
        replacement_employee_id: fs.shiftedInEmployeeId,
        original_shift: 'N',
        updated_shift: 'LEAVE->N(Shifted)',
        is_same_day_emergency: false,
        reason: fs.reason,
        changed_by: admin.email,
      } as Parameters<typeof repo.recordChangeHistory>[0]);
    }

    return NextResponse.json({
      roster: savedRoster,
      diagnostics: generated.nightDiagnostics,
      validation: generated.validation,
      calendar: generated.calendar,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

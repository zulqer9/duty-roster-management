import {
  DutyBalanceLedger,
  Employee,
  MonthCalendarSummary,
  OrganizationSettings,
  RosterAssignment,
} from './types';

/**
 * Computes Monthly Duty Balance Ledgers (MBR Sec 7.4, 8.1, 8.4).
 * Note: Personal Reserved D/o is NEVER mixed here (MBR Sec 8.2).
 */
export function computeMonthlyBalances(params: {
  calendar: MonthCalendarSummary;
  employees: Employee[];
  assignments: RosterAssignment[];
  nightTargets: Map<string, { standard: number; target: number; prevAdjustment: number }>;
  previousMonthBalances: DutyBalanceLedger[];
  settings: OrganizationSettings;
}): DutyBalanceLedger[] {
  const { calendar, employees, assignments, nightTargets, previousMonthBalances, settings } = params;
  const prevMap = new Map(previousMonthBalances.map((b) => [b.employee_id, b]));

  const counts = new Map<
    string,
    { night: number; morning: number; evening: number; doCount: number }
  >();
  for (const emp of employees) {
    counts.set(emp.id, { night: 0, morning: 0, evening: 0, doCount: 0 });
  }

  for (const a of assignments) {
    const c = counts.get(a.employee_id);
    if (!c) continue;
    if (a.shift_code === 'N') c.night += 1;
    if (a.shift_code === 'M') c.morning += 1;
    if (a.shift_code === 'E') c.evening += 1;
    if (a.shift_code === 'DO') c.doCount += 1;
    if (a.is_double_duty && a.secondary_shift_code === 'M') c.morning += 1;
    if (a.is_double_duty && a.secondary_shift_code === 'E') c.evening += 1;
  }

  const ledgers: DutyBalanceLedger[] = [];
  for (const emp of employees) {
    if (!emp.is_active) continue;
    const c = counts.get(emp.id)!;
    const prev = prevMap.get(emp.id);
    const t = nightTargets.get(emp.id);

    const standardNight = t?.standard ?? 0;
    // MBR 7.4: If employee performed 1 extra Night Duty above standard this month,
    // next month's mandatory adjustment MUST be -1.
    const nextMonthNightAdjustment =
      emp.night_eligible && standardNight > 0 && c.night > standardNight ? -1 : 0;

    const entitlement = calendar.totalMonthlyDoEntitlement;
    const priorCarry = prev ? prev.monthly_do_carry_forward : emp.initial_monthly_do_balance;

    let carryForward = 0;
    if (settings.excess_do_policy === 'carry_forward_review') {
      carryForward = priorCarry + (entitlement - c.doCount);
    } else if (settings.excess_do_policy === 'reset_monthly') {
      carryForward = 0;
    } else {
      carryForward = priorCarry;
    }

    ledgers.push({
      employee_id: emp.id,
      year: calendar.year,
      month: calendar.month,
      fridays_count: calendar.fridaysCount,
      holidays_count: calendar.governmentHolidaysCount,
      monthly_do_entitlement: entitlement,
      actual_monthly_do: c.doCount,
      monthly_do_carry_forward: carryForward,
      night_duty_standard: standardNight,
      night_duty_actual: c.night,
      next_month_night_adjustment: nextMonthNightAdjustment,
      morning_duty_count: c.morning,
      evening_duty_count: c.evening,
      general_duty_count: c.morning + c.evening,
    });
  }

  return ledgers;
}

import { Employee, LeaveAndTrainingRecord, MonthCalendarSummary } from './types';

export function isDateInRange(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate;
}

export function getActiveRestrictionsOnDate(
  employeeId: string,
  date: string,
  records: LeaveAndTrainingRecord[]
): LeaveAndTrainingRecord[] {
  return records.filter(
    (r) => r.employee_id === employeeId && isDateInRange(date, r.start_date, r.end_date)
  );
}

/**
 * MBR Sec 6.3: Long Leave employee is excluded from that month's Night Duty allocation.
 * Any long_leave overlapping the month excludes the employee from night allocation.
 */
export function hasLongLeaveInMonth(
  employeeId: string,
  calendar: MonthCalendarSummary,
  records: LeaveAndTrainingRecord[]
): boolean {
  const monthStart = calendar.days[0]?.date;
  const monthEnd = calendar.days[calendar.days.length - 1]?.date;
  if (!monthStart || !monthEnd) return false;

  return records.some(
    (r) =>
      r.employee_id === employeeId &&
      r.record_type === 'long_leave' &&
      r.start_date <= monthEnd &&
      r.end_date >= monthStart
  );
}

export function hasShortLeaveOnDate(
  employeeId: string,
  date: string,
  records: LeaveAndTrainingRecord[]
): boolean {
  return records.some(
    (r) =>
      r.employee_id === employeeId &&
      r.record_type === 'short_leave' &&
      isDateInRange(date, r.start_date, r.end_date)
  );
}

export function isRestrictedFromGeneralDutyOnDate(
  employee: Employee,
  date: string,
  records: LeaveAndTrainingRecord[]
): { restricted: boolean; reasonType: 'TRAINING' | 'LEAVE' | null } {
  if (!employee.is_active || !employee.duty_eligible) {
    return { restricted: true, reasonType: null };
  }
  const active = getActiveRestrictionsOnDate(employee.id, date, records);
  const blocking = active.find((r) => r.affects_general_eligibility);
  if (!blocking) {
    return { restricted: false, reasonType: null };
  }
  return {
    restricted: true,
    reasonType: blocking.record_type === 'training' ? 'TRAINING' : 'LEAVE',
  };
}

export function isRestrictedFromNightDutyOnDate(
  employee: Employee,
  date: string,
  records: LeaveAndTrainingRecord[]
): boolean {
  if (!employee.is_active || !employee.duty_eligible || !employee.night_eligible) {
    return true;
  }
  const active = getActiveRestrictionsOnDate(employee.id, date, records);
  return active.some((r) => r.affects_night_eligibility);
}

export function getEligibleNightEmployees(
  employees: Employee[],
  calendar: MonthCalendarSummary,
  records: LeaveAndTrainingRecord[]
): Employee[] {
  return employees
    .filter(
      (emp) =>
        emp.is_active &&
        emp.duty_eligible &&
        emp.night_eligible &&
        !hasLongLeaveInMonth(emp.id, calendar, records)
    )
    .sort((a, b) => a.night_sequence_order - b.night_sequence_order || a.employee_code.localeCompare(b.employee_code));
}

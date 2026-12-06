import { addDaysToIsoDate } from './calendar';
import {
  hasLongLeaveInMonth,
  isRestrictedFromGeneralDutyOnDate,
  isRestrictedFromNightDutyOnDate,
} from './leave';
import {
  DutyBalanceLedger,
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  OrganizationSettings,
  RosterAssignment,
  ValidationConflict,
  ValidationSummary,
} from './types';

export interface ValidateRosterInput {
  calendar: MonthCalendarSummary;
  employees: Employee[];
  leaveRecords: LeaveAndTrainingRecord[];
  assignments: RosterAssignment[];
  morningStaffing: number;
  eveningStaffing: number;
  nightStaffing: number;
  previousMonthBalances?: DutyBalanceLedger[];
  settings?: OrganizationSettings;
  extraConflicts?: ValidationConflict[];
}

export function validateRoster(input: ValidateRosterInput): ValidationSummary {
  const {
    calendar,
    employees,
    leaveRecords,
    assignments,
    morningStaffing,
    eveningStaffing,
    nightStaffing,
    previousMonthBalances = [],
    extraConflicts = [],
  } = input;

  const conflicts: ValidationConflict[] = [...extraConflicts];
  const activeEmployees = employees.filter((e) => e.is_active);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const monthStart = calendar.days[0]?.date ?? '';
  const monthEnd = calendar.days[calendar.days.length - 1]?.date ?? '';

  // 1. Duplicate assignment check
  const seenKeys = new Map<string, RosterAssignment>();
  for (const a of assignments) {
    const key = `${a.employee_id}|${a.duty_date}`;
    if (seenKeys.has(key)) {
      const emp = empMap.get(a.employee_id);
      conflicts.push({
        code: 'DUPLICATE_ASSIGNMENT',
        severity: 'error',
        date: a.duty_date,
        employeeId: a.employee_id,
        employeeName: emp?.name,
        message: `Duplicate assignment for ${emp?.name ?? a.employee_id} on ${a.duty_date}.`,
      });
    } else {
      seenKeys.set(key, a);
    }
  }

  // 2. Missing assignments (completeness)
  let missingCount = 0;
  for (const emp of activeEmployees) {
    for (const day of calendar.days) {
      if (!seenKeys.has(`${emp.id}|${day.date}`)) {
        missingCount += 1;
        if (missingCount <= 20) {
          conflicts.push({
            code: 'MISSING_ASSIGNMENT',
            severity: 'error',
            date: day.date,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `Missing roster entry for ${emp.name} on ${day.date}.`,
          });
        }
      }
    }
  }

  // 3. Daily staffing coverage (M, E, N)
  for (const day of calendar.days) {
    let mCount = 0;
    let eCount = 0;
    let nCount = 0;
    for (const emp of activeEmployees) {
      const a = seenKeys.get(`${emp.id}|${day.date}`);
      if (!a) continue;
      if (a.shift_code === 'M' || a.secondary_shift_code === 'M') mCount += 1;
      if (a.shift_code === 'E' || a.secondary_shift_code === 'E') eCount += 1;
      if (a.shift_code === 'N') nCount += 1;
    }

    if (mCount < morningStaffing) {
      conflicts.push({
        code: 'STAFFING_SHORTAGE',
        severity: 'error',
        date: day.date,
        message: `Morning staffing below requirement on ${day.date} (${mCount}/${morningStaffing}).`,
      });
    }
    if (eCount < eveningStaffing) {
      conflicts.push({
        code: 'STAFFING_SHORTAGE',
        severity: 'error',
        date: day.date,
        message: `Evening staffing below requirement on ${day.date} (${eCount}/${eveningStaffing}).`,
      });
    }
    if (nCount < nightStaffing) {
      conflicts.push({
        code: 'STAFFING_SHORTAGE',
        severity: 'error',
        date: day.date,
        message: `Night staffing below requirement on ${day.date} (${nCount}/${nightStaffing}).`,
      });
    }
  }

  // 4. Employee eligibility, Leave/Training conflict & Mandatory N -> N/o -> D/o sequence
  for (const a of assignments) {
    const emp = empMap.get(a.employee_id);
    if (!emp) continue;

    const isWorkingDuty = a.shift_code === 'M' || a.shift_code === 'E' || a.shift_code === 'N';
    if (isWorkingDuty) {
      if (!emp.is_active || !emp.duty_eligible) {
        conflicts.push({
          code: 'INELIGIBLE_EMPLOYEE',
          severity: 'error',
          date: a.duty_date,
          employeeId: emp.id,
          employeeName: emp.name,
          message: `Inactive or duty-ineligible employee ${emp.name} assigned ${a.shift_code} on ${a.duty_date}.`,
        });
      }

      if (a.shift_code === 'N') {
        if (hasLongLeaveInMonth(emp.id, calendar, leaveRecords)) {
          conflicts.push({
            code: 'LEAVE_CONFLICT',
            severity: 'error',
            date: a.duty_date,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `${emp.name} is on Long Leave this month and cannot have Night Duty on ${a.duty_date}.`,
          });
        } else if (isRestrictedFromNightDutyOnDate(emp, a.duty_date, leaveRecords)) {
          conflicts.push({
            code: 'LEAVE_CONFLICT',
            severity: 'error',
            date: a.duty_date,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `${emp.name} is restricted from Night Duty on ${a.duty_date}.`,
          });
        }
      } else {
        const res = isRestrictedFromGeneralDutyOnDate(emp, a.duty_date, leaveRecords);
        if (res.restricted) {
          conflicts.push({
            code: res.reasonType === 'TRAINING' ? 'TRAINING_CONFLICT' : 'LEAVE_CONFLICT',
            severity: 'error',
            date: a.duty_date,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `${emp.name} has ${res.reasonType ?? 'restriction'} on ${a.duty_date} and cannot work ${a.shift_code}.`,
          });
        }
      }
    }

    // Check Mandatory Night -> N/o -> D/o sequence (MBR 8.3)
    if (a.shift_code === 'N') {
      const d1 = addDaysToIsoDate(a.duty_date, 1);
      const d2 = addDaysToIsoDate(a.duty_date, 2);
      const next1 = seenKeys.get(`${a.employee_id}|${d1}`);
      // Only enforce N/o -> D/o after final night in a consecutive block
      if (!next1 || next1.shift_code !== 'N') {
        if (d1 >= monthStart && d1 <= monthEnd && (!next1 || next1.shift_code !== 'NO')) {
          conflicts.push({
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: d1,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `${emp.name} worked Night on ${a.duty_date}; ${d1} MUST be N/o (found ${next1?.shift_code ?? 'missing'}).`,
          });
        }
        const next2 = seenKeys.get(`${a.employee_id}|${d2}`);
        if (d2 >= monthStart && d2 <= monthEnd && (!next2 || next2.shift_code !== 'DO')) {
          conflicts.push({
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: d2,
            employeeId: emp.id,
            employeeName: emp.name,
            message: `${emp.name} worked Night on ${a.duty_date}; ${d2} MUST be D/o (found ${next2?.shift_code ?? 'missing'}).`,
          });
        }
      }
    }
  }

  // 5. Previous-Month Mandatory -1 Night Adjustment verification (MBR 7.4)
  if (previousMonthBalances.length > 0) {
    const eligibleNightCount = activeEmployees.filter(
      (e) => e.duty_eligible && e.night_eligible && !hasLongLeaveInMonth(e.id, calendar, leaveRecords)
    ).length;
    if (eligibleNightCount > 0) {
      const standardFloor = Math.floor((calendar.totalDays * nightStaffing) / eligibleNightCount);
      const nightActuals = new Map<string, number>();
      for (const a of assignments) {
        if (a.shift_code === 'N') {
          nightActuals.set(a.employee_id, (nightActuals.get(a.employee_id) ?? 0) + 1);
        }
      }
      for (const prev of previousMonthBalances) {
        if (prev.next_month_night_adjustment < 0) {
          const emp = empMap.get(prev.employee_id);
          if (!emp || !emp.is_active || !emp.night_eligible || hasLongLeaveInMonth(emp.id, calendar, leaveRecords)) {
            continue;
          }
          const actual = nightActuals.get(emp.id) ?? 0;
          if (standardFloor > 0 && actual >= standardFloor) {
            conflicts.push({
              code: 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT',
              severity: 'error',
              employeeId: emp.id,
              employeeName: emp.name,
              message: `${emp.name} had +1 extra night last month (requires -1 adjustment this month: < ${standardFloor}), but has ${actual}.`,
            });
          }
        }
      }
    }
  }

  // Deduplicate identical conflict messages
  const uniqueConflicts: ValidationConflict[] = [];
  const seenMsg = new Set<string>();
  for (const c of conflicts) {
    const k = `${c.code}|${c.date ?? ''}|${c.employeeId ?? ''}|${c.message}`;
    if (!seenMsg.has(k)) {
      seenMsg.add(k);
      uniqueConflicts.push(c);
    }
  }

  const errorCount = uniqueConflicts.filter((c) => c.severity === 'error').length;
  const warningCount = uniqueConflicts.filter((c) => c.severity === 'warning').length;

  return {
    isValid: errorCount === 0,
    isComplete: missingCount === 0,
    errorCount,
    warningCount,
    conflicts: uniqueConflicts,
  };
}

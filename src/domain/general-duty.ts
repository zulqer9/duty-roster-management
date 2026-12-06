import { isRestrictedFromGeneralDutyOnDate } from './leave';
import {
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  OrganizationSettings,
  RosterAssignment,
  ValidationConflict,
} from './types';

export interface GeneralDutyInput {
  calendar: MonthCalendarSummary;
  employees: Employee[];
  leaveRecords: LeaveAndTrainingRecord[];
  settings: OrganizationSettings;
  existingAssignments: RosterAssignment[]; // N, NO, DO, and locked assignments
  morningStaffing: number;
  eveningStaffing: number;
}

export interface GeneralDutyOutput {
  assignments: RosterAssignment[];
  conflicts: ValidationConflict[];
}

/**
 * Allocates Morning (M / স) and Evening (E / বি) shifts fairly across eligible available employees,
 * marks Leave/Training, and sets remaining free days to OFF (MBR Sec 9).
 */
export function allocateGeneralDuties(input: GeneralDutyInput): GeneralDutyOutput {
  const {
    calendar,
    employees,
    leaveRecords,
    settings,
    existingAssignments,
    morningStaffing,
    eveningStaffing,
  } = input;

  const conflicts: ValidationConflict[] = [];
  const assignmentMap = new Map<string, RosterAssignment>();
  for (const a of existingAssignments) {
    assignmentMap.set(`${a.employee_id}|${a.duty_date}`, { ...a });
  }

  const morningCount = new Map<string, number>();
  const eveningCount = new Map<string, number>();
  const totalCount = new Map<string, number>();
  for (const emp of employees) {
    morningCount.set(emp.id, 0);
    eveningCount.set(emp.id, 0);
    totalCount.set(emp.id, 0);
  }

  // Seed counts from any pre-existing/locked assignments
  for (const a of existingAssignments) {
    if (a.shift_code === 'M') {
      morningCount.set(a.employee_id, (morningCount.get(a.employee_id) ?? 0) + 1);
      totalCount.set(a.employee_id, (totalCount.get(a.employee_id) ?? 0) + 1);
    } else if (a.shift_code === 'E') {
      eveningCount.set(a.employee_id, (eveningCount.get(a.employee_id) ?? 0) + 1);
      totalCount.set(a.employee_id, (totalCount.get(a.employee_id) ?? 0) + 1);
    } else if (a.shift_code === 'N') {
      totalCount.set(a.employee_id, (totalCount.get(a.employee_id) ?? 0) + 1);
    }
  }

  const activeEmployees = employees.filter((e) => e.is_active);

  for (let dayIdx = 0; dayIdx < calendar.days.length; dayIdx++) {
    const date = calendar.days[dayIdx].date;

    // 1. Mark Leave/Training restrictions for employees without N/NO/DO or locked shifts
    const availablePool: Employee[] = [];
    for (const emp of activeEmployees) {
      const key = `${emp.id}|${date}`;
      if (assignmentMap.has(key)) continue;

      const restriction = isRestrictedFromGeneralDutyOnDate(emp, date, leaveRecords);
      if (restriction.restricted) {
        if (restriction.reasonType) {
          assignmentMap.set(key, {
            employee_id: emp.id,
            duty_date: date,
            shift_code: restriction.reasonType,
            is_locked: false,
            is_double_duty: false,
            secondary_shift_code: null,
            source: 'auto',
            night_sequence_position: null,
          });
        } else {
          assignmentMap.set(key, {
            employee_id: emp.id,
            duty_date: date,
            shift_code: 'OFF',
            is_locked: false,
            is_double_duty: false,
            secondary_shift_code: null,
            source: 'auto',
            night_sequence_position: null,
          });
        }
        continue;
      }

      availablePool.push(emp);
    }

    // 2. Count already locked/assigned M & E on this date
    let assignedMorning = 0;
    let assignedEvening = 0;
    for (const emp of activeEmployees) {
      const existing = assignmentMap.get(`${emp.id}|${date}`);
      if (existing?.shift_code === 'M') assignedMorning += 1;
      if (existing?.shift_code === 'E') assignedEvening += 1;
    }

    const neededMorning = Math.max(0, morningStaffing - assignedMorning);
    const neededEvening = Math.max(0, eveningStaffing - assignedEvening);

    // 3. Allocate Morning (M) using fairness sorting
    const sortCandidates = (shift: 'M' | 'E', pool: Employee[]): Employee[] => {
      return [...pool].sort((a, b) => {
        if (settings.general_duty_strategy === 'shift_parity') {
          const sa = shift === 'M' ? morningCount.get(a.id) ?? 0 : eveningCount.get(a.id) ?? 0;
          const sb = shift === 'M' ? morningCount.get(b.id) ?? 0 : eveningCount.get(b.id) ?? 0;
          if (sa !== sb) return sa - sb;
        }
        const ta = totalCount.get(a.id) ?? 0;
        const tb = totalCount.get(b.id) ?? 0;
        if (ta !== tb) return ta - tb;
        // Deterministic rotation by day index so ties rotate fairly
        const rotA = (a.night_sequence_order + dayIdx) % Math.max(1, activeEmployees.length);
        const rotB = (b.night_sequence_order + dayIdx) % Math.max(1, activeEmployees.length);
        return rotA - rotB || a.employee_code.localeCompare(b.employee_code);
      });
    };

    const morningSorted = sortCandidates('M', availablePool);
    const chosenMorningIds = new Set<string>();
    for (let i = 0; i < Math.min(neededMorning, morningSorted.length); i++) {
      const emp = morningSorted[i];
      chosenMorningIds.add(emp.id);
      assignmentMap.set(`${emp.id}|${date}`, {
        employee_id: emp.id,
        duty_date: date,
        shift_code: 'M',
        is_locked: false,
        is_double_duty: false,
        secondary_shift_code: null,
        source: 'auto',
        night_sequence_position: null,
      });
      morningCount.set(emp.id, (morningCount.get(emp.id) ?? 0) + 1);
      totalCount.set(emp.id, (totalCount.get(emp.id) ?? 0) + 1);
    }

    if (chosenMorningIds.size < neededMorning) {
      conflicts.push({
        code: 'STAFFING_SHORTAGE',
        severity: 'error',
        date,
        message: `Morning shift shortage on ${date}: needed ${morningStaffing}, available ${assignedMorning + chosenMorningIds.size}.`,
      });
    }

    // 4. Allocate Evening (E) from remaining available pool
    const remainingForEvening = availablePool.filter((e) => !chosenMorningIds.has(e.id));
    const eveningSorted = sortCandidates('E', remainingForEvening);
    const chosenEveningIds = new Set<string>();

    for (let i = 0; i < Math.min(neededEvening, eveningSorted.length); i++) {
      const emp = eveningSorted[i];
      chosenEveningIds.add(emp.id);
      assignmentMap.set(`${emp.id}|${date}`, {
        employee_id: emp.id,
        duty_date: date,
        shift_code: 'E',
        is_locked: false,
        is_double_duty: false,
        secondary_shift_code: null,
        source: 'auto',
        night_sequence_position: null,
      });
      eveningCount.set(emp.id, (eveningCount.get(emp.id) ?? 0) + 1);
      totalCount.set(emp.id, (totalCount.get(emp.id) ?? 0) + 1);
    }

    if (chosenEveningIds.size < neededEvening) {
      conflicts.push({
        code: 'STAFFING_SHORTAGE',
        severity: 'error',
        date,
        message: `Evening shift shortage on ${date}: needed ${eveningStaffing}, available ${assignedEvening + chosenEveningIds.size}.`,
      });
    }

    // 5. Remaining available employees are OFF
    for (const emp of remainingForEvening) {
      if (!chosenEveningIds.has(emp.id)) {
        assignmentMap.set(`${emp.id}|${date}`, {
          employee_id: emp.id,
          duty_date: date,
          shift_code: 'OFF',
          is_locked: false,
          is_double_duty: false,
          secondary_shift_code: null,
          source: 'auto',
          night_sequence_position: null,
        });
      }
    }
  }

  return {
    assignments: Array.from(assignmentMap.values()),
    conflicts,
  };
}

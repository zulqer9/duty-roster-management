import { addDaysToIsoDate } from './calendar';
import {
  Employee,
  MonthCalendarSummary,
  RosterAssignment,
  ValidationConflict,
} from './types';

export interface RecoveryScheduleResult {
  recoveryAssignments: RosterAssignment[];
  conflicts: ValidationConflict[];
}

/**
 * Enforces Mandatory Sequence (MBR Sec 8.3):
 *   Night Duty (N) -> next day N/o (NO) -> day after D/o (DO)
 * Only triggers N/o -> D/o after the last consecutive Night Duty in a block.
 */
export function buildNoDoAfterNightDuties(
  calendar: MonthCalendarSummary,
  employees: Employee[],
  nightAssignments: RosterAssignment[],
  lockedAssignments: RosterAssignment[] = [],
  previousMonthEndingNights: Array<{ employee_id: string; duty_date: string }> = []
): RecoveryScheduleResult {
  const monthStart = calendar.days[0]?.date ?? '';
  const monthEnd = calendar.days[calendar.days.length - 1]?.date ?? '';
  const recoveryAssignments: RosterAssignment[] = [];
  const conflicts: ValidationConflict[] = [];

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const lockedMap = new Map<string, RosterAssignment>();
  for (const la of lockedAssignments) {
    if (la.is_locked) {
      lockedMap.set(`${la.employee_id}|${la.duty_date}`, la);
    }
  }

  // Group night dates per employee (including end of previous month for day-1/day-2 N/o -> D/o)
  const nightDatesByEmp = new Map<string, Set<string>>();
  for (const prev of previousMonthEndingNights) {
    const s = nightDatesByEmp.get(prev.employee_id) ?? new Set<string>();
    s.add(prev.duty_date);
    nightDatesByEmp.set(prev.employee_id, s);
  }
  for (const na of nightAssignments) {
    const s = nightDatesByEmp.get(na.employee_id) ?? new Set<string>();
    s.add(na.duty_date);
    nightDatesByEmp.set(na.employee_id, s);
  }

  const assignedRecoveryKeys = new Set<string>();

  for (const [empId, nightSet] of nightDatesByEmp.entries()) {
    const emp = empMap.get(empId);
    for (const nDate of nightSet) {
      const d1 = addDaysToIsoDate(nDate, 1);
      const d2 = addDaysToIsoDate(nDate, 2);

      // If d1 is another consecutive Night Duty in a multi-night block, N/o starts after block ends
      if (nightSet.has(d1)) {
        continue;
      }

      // Day + 1 = N/o
      if (d1 >= monthStart && d1 <= monthEnd) {
        const key1 = `${empId}|${d1}`;
        const locked = lockedMap.get(key1);
        if (locked && locked.shift_code !== 'NO') {
          conflicts.push({
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: d1,
            employeeId: empId,
            employeeName: emp?.name,
            message: `Mandatory N/o on ${d1} after Night Duty on ${nDate} conflicts with locked ${locked.shift_code} assignment.`,
          });
        } else if (!assignedRecoveryKeys.has(key1) && !nightSet.has(d1)) {
          assignedRecoveryKeys.add(key1);
          recoveryAssignments.push({
            employee_id: empId,
            duty_date: d1,
            shift_code: 'NO',
            is_locked: Boolean(locked),
            is_double_duty: false,
            secondary_shift_code: null,
            source: locked ? locked.source : 'auto',
            night_sequence_position: null,
          });
        }
      }

      // Day + 2 = D/o
      if (d2 >= monthStart && d2 <= monthEnd) {
        const key2 = `${empId}|${d2}`;
        const locked = lockedMap.get(key2);
        if (locked && locked.shift_code !== 'DO') {
          conflicts.push({
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: d2,
            employeeId: empId,
            employeeName: emp?.name,
            message: `Mandatory D/o on ${d2} after Night Duty on ${nDate} conflicts with locked ${locked.shift_code} assignment.`,
          });
        } else if (!assignedRecoveryKeys.has(key2) && !nightSet.has(d2)) {
          assignedRecoveryKeys.add(key2);
          recoveryAssignments.push({
            employee_id: empId,
            duty_date: d2,
            shift_code: 'DO',
            is_locked: Boolean(locked),
            is_double_duty: false,
            secondary_shift_code: null,
            source: locked ? locked.source : 'auto',
            night_sequence_position: null,
          });
        }
      }
    }
  }

  return { recoveryAssignments, conflicts };
}

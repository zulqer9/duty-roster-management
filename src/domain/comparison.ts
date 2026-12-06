import { Employee, RosterAssignment, ShiftCode } from './types';

export interface ChangeHistoryItem {
  id: string;
  duty_date: string;
  employee_id: string;
  replacement_employee_id: string | null;
  change_type: string;
  original_shift: string;
  updated_shift: string;
  is_same_day_emergency: boolean;
  reason: string;
  changed_by: string;
  changed_at: string;
}

export interface MasterVsRunningDiffRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  date: string;
  originalAssignment: ShiftCode;
  updatedAssignment: ShiftCode;
  isDoubleDuty: boolean;
  secondaryShift: 'M' | 'E' | null;
  changeReason: string;
  changedBy: string;
  timestamp: string;
}

/**
 * Compares Approved Master Roster assignments against Operational Running Roster (MBR Sec 12.4).
 */
export function compareMasterVsRunning(params: {
  employees: Employee[];
  masterAssignments: RosterAssignment[];
  runningAssignments: RosterAssignment[];
  changeHistory: ChangeHistoryItem[];
}): MasterVsRunningDiffRow[] {
  const empMap = new Map(params.employees.map((e) => [e.id, e]));
  const masterMap = new Map(
    params.masterAssignments.map((a) => [`${a.employee_id}|${a.duty_date}`, a])
  );
  const historyMap = new Map<string, ChangeHistoryItem>();
  // Keep latest change entry per employee+date
  const sortedHistory = [...params.changeHistory].sort((a, b) =>
    b.changed_at.localeCompare(a.changed_at)
  );
  for (const h of sortedHistory) {
    const key = `${h.employee_id}|${h.duty_date}`;
    if (!historyMap.has(key)) {
      historyMap.set(key, h);
    }
  }

  const diffs: MasterVsRunningDiffRow[] = [];
  for (const r of params.runningAssignments) {
    const key = `${r.employee_id}|${r.duty_date}`;
    const m = masterMap.get(key);
    const origShift: ShiftCode = m?.shift_code ?? 'OFF';
    const changed =
      origShift !== r.shift_code ||
      Boolean(m?.is_double_duty) !== Boolean(r.is_double_duty) ||
      m?.secondary_shift_code !== r.secondary_shift_code;

    if (changed) {
      const emp = empMap.get(r.employee_id);
      const hist = historyMap.get(key);
      diffs.push({
        employeeId: r.employee_id,
        employeeCode: emp?.employee_code ?? '',
        employeeName: emp?.name ?? r.employee_id,
        date: r.duty_date,
        originalAssignment: origShift,
        updatedAssignment: r.shift_code,
        isDoubleDuty: r.is_double_duty,
        secondaryShift: r.secondary_shift_code,
        changeReason: hist?.reason ?? 'Operational adjustment',
        changedBy: hist?.changed_by ?? 'admin',
        timestamp: hist?.changed_at ?? '',
      });
    }
  }

  return diffs.sort((a, b) => a.date.localeCompare(b.date) || a.employeeCode.localeCompare(b.employeeCode));
}

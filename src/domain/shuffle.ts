import {
  DutyBalanceLedger,
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  OrganizationSettings,
  RosterAssignment,
  ShiftCode,
  ValidationSummary,
} from './types';
import { validateRoster } from './validation';

export type ShuffleScope =
  | { mode: 'all' }
  | { mode: 'employee'; employeeId: string }
  | { mode: 'date'; date: string }
  | { mode: 'shift'; shiftCode: 'M' | 'E' }
  | { mode: 'date_range'; startDate: string; endDate: string };

export interface ShuffleRequest {
  scope: ShuffleScope;
  calendar: MonthCalendarSummary;
  employees: Employee[];
  leaveRecords: LeaveAndTrainingRecord[];
  assignments: RosterAssignment[];
  morningStaffing: number;
  eveningStaffing: number;
  nightStaffing: number;
  previousMonthBalances?: DutyBalanceLedger[];
  settings?: OrganizationSettings;
  lockedEmployeeIds?: string[];
  lockedDates?: string[];
  seed?: number;
}

export interface ShufflePreviewDiff {
  employeeId: string;
  employeeName: string;
  date: string;
  beforeShift: ShiftCode;
  afterShift: ShiftCode;
}

export interface ShuffleResult {
  success: boolean;
  failureReason: string | null;
  updatedAssignments: RosterAssignment[];
  diffs: ShufflePreviewDiff[];
  validation: ValidationSummary;
}

function deterministicShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = seed || 1234567;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Smart Shuffle (MBR Sec 11):
 * - Supports All, Employee, Date, Shift, and Date Range scopes.
 * - Never moves locked assignments, locked employees, locked dates, Night (N), N/o, D/o, Leave, or Training.
 * - Swaps General Duties (M, E, OFF) within valid eligibility pools, then validates all mandatory rules.
 * - Never commits a rule-breaking shuffle; returns explicit failureReason if no valid shuffle is possible.
 */
export function smartShuffleRoster(req: ShuffleRequest): ShuffleResult {
  const lockedEmpSet = new Set(req.lockedEmployeeIds ?? []);
  const lockedDateSet = new Set(req.lockedDates ?? []);
  const empMap = new Map(req.employees.map((e) => [e.id, e]));

  const isInScope = (a: RosterAssignment): boolean => {
    if (a.is_locked) return false;
    if (lockedEmpSet.has(a.employee_id)) return false;
    if (lockedDateSet.has(a.duty_date)) return false;
    // Never break Night Duty or N/o -> D/o or Leave/Training during general shuffle
    if (a.shift_code !== 'M' && a.shift_code !== 'E' && a.shift_code !== 'OFF') {
      return false;
    }

    switch (req.scope.mode) {
      case 'all':
        return true;
      case 'employee':
        return a.employee_id === req.scope.employeeId;
      case 'date':
        return a.duty_date === req.scope.date;
      case 'shift':
        return a.shift_code === req.scope.shiftCode || a.shift_code === 'OFF';
      case 'date_range':
        return a.duty_date >= req.scope.startDate && a.duty_date <= req.scope.endDate;
    }
  };

  const cloned = req.assignments.map((a) => ({ ...a }));
  const byDate = new Map<string, RosterAssignment[]>();
  for (const a of cloned) {
    const list = byDate.get(a.duty_date) ?? [];
    list.push(a);
    byDate.set(a.duty_date, list);
  }

  let seedCounter = req.seed ?? Date.now();
  let swapsAttempted = 0;

  if (req.scope.mode === 'employee') {
    // For single employee shuffle: swap their eligible M/E/OFF shifts on two dates with another unlocked eligible employee on the same dates
    const targetEmpId = req.scope.employeeId;
    const empDays = cloned.filter((a) => a.employee_id === targetEmpId && isInScope(a));
    const shuffledDays = deterministicShuffle(empDays, seedCounter);

    for (const a of shuffledDays) {
      const sameDateEntries = (byDate.get(a.duty_date) ?? []).filter(
        (other) =>
          other.employee_id !== targetEmpId &&
          !other.is_locked &&
          !lockedEmpSet.has(other.employee_id) &&
          !lockedDateSet.has(other.duty_date) &&
          (other.shift_code === 'M' || other.shift_code === 'E' || other.shift_code === 'OFF') &&
          other.shift_code !== a.shift_code
      );
      if (sameDateEntries.length === 0) continue;
      const partner = deterministicShuffle(sameDateEntries, ++seedCounter)[0];
      const tempShift = a.shift_code;
      a.shift_code = partner.shift_code;
      partner.shift_code = tempShift;
      a.source = 'shuffle';
      partner.source = 'shuffle';
      swapsAttempted += 1;
      if (swapsAttempted >= 6) break;
    }
  } else {
    // Rotate unlocked M / E / OFF shifts within each in-scope date (keeps daily M/E staffing counts exact!)
    const sortedDates = Array.from(byDate.keys()).sort();
    for (const date of sortedDates) {
      const dayEntries = byDate.get(date) ?? [];
      const swappable = dayEntries.filter(isInScope);
      if (swappable.length < 2) continue;

      const shiftPool = swappable.map((e) => e.shift_code);
      const uniqueShifts = new Set(shiftPool);
      if (uniqueShifts.size < 2) continue;

      const rotated = deterministicShuffle(shiftPool, ++seedCounter);
      let changed = false;
      for (let i = 0; i < swappable.length; i++) {
        if (swappable[i].shift_code !== rotated[i]) {
          swappable[i].shift_code = rotated[i];
          swappable[i].source = 'shuffle';
          changed = true;
        }
      }
      if (changed) swapsAttempted += 1;
    }
  }

  const diffs: ShufflePreviewDiff[] = [];
  const beforeMap = new Map(req.assignments.map((a) => [`${a.employee_id}|${a.duty_date}`, a]));
  for (const after of cloned) {
    const before = beforeMap.get(`${after.employee_id}|${after.duty_date}`);
    if (before && before.shift_code !== after.shift_code) {
      const emp = empMap.get(after.employee_id);
      diffs.push({
        employeeId: after.employee_id,
        employeeName: emp?.name ?? after.employee_id,
        date: after.duty_date,
        beforeShift: before.shift_code,
        afterShift: after.shift_code,
      });
    }
  }

  if (swapsAttempted === 0 || diffs.length === 0) {
    const baselineValidation = validateRoster({
      calendar: req.calendar,
      employees: req.employees,
      leaveRecords: req.leaveRecords,
      assignments: req.assignments,
      morningStaffing: req.morningStaffing,
      eveningStaffing: req.eveningStaffing,
      nightStaffing: req.nightStaffing,
      previousMonthBalances: req.previousMonthBalances,
      settings: req.settings,
    });
    return {
      success: false,
      failureReason:
        'No eligible unlocked shifts could be swapped in the selected scope without affecting locked, Night, N/o, D/o, or Leave assignments.',
      updatedAssignments: req.assignments,
      diffs: [],
      validation: baselineValidation,
    };
  }

  const validation = validateRoster({
    calendar: req.calendar,
    employees: req.employees,
    leaveRecords: req.leaveRecords,
    assignments: cloned,
    morningStaffing: req.morningStaffing,
    eveningStaffing: req.eveningStaffing,
    nightStaffing: req.nightStaffing,
    previousMonthBalances: req.previousMonthBalances,
    settings: req.settings,
  });

  if (!validation.isValid) {
    return {
      success: false,
      failureReason: `Shuffle aborted because it would violate mandatory rules: ${validation.conflicts[0]?.message ?? 'Validation failed'}`,
      updatedAssignments: req.assignments,
      diffs: [],
      validation,
    };
  }

  return {
    success: true,
    failureReason: null,
    updatedAssignments: cloned,
    diffs,
    validation,
  };
}

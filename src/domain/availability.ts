import {
  isRestrictedFromGeneralDutyOnDate,
  isRestrictedFromNightDutyOnDate,
} from './leave';
import {
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  OrganizationSettings,
  RosterAssignment,
  ShiftCode,
  ValidationConflict,
} from './types';
import { validateRoster } from './validation';

export type AvailabilityCategory = 'Available (Off)' | 'Available (D/o)' | 'Not Available';

export interface EmployeeDateStatus {
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string;
  shiftCode: ShiftCode;
  statusLabel: string;
  availability: AvailabilityCategory;
  isAvailableForReplacement: boolean;
  priorityRank: number; // 1 = Off (preferred), 2 = D/o, 99 = Unavailable
}

/**
 * Classifies all employees' statuses on a specific date (MBR Sec 14.3 & 14.4).
 * - Off = Available (Priority 1)
 * - D/o = Available (Priority 2)
 * - Assigned Duty / N/o / Leave / Training = Not Available
 */
export function getDateStatusesAndSuggestions(params: {
  date: string;
  targetShiftNeeded?: 'M' | 'E' | 'N';
  employees: Employee[];
  assignments: RosterAssignment[];
  leaveRecords: LeaveAndTrainingRecord[];
}): {
  statuses: EmployeeDateStatus[];
  suggestedReplacements: EmployeeDateStatus[];
} {
  const { date, targetShiftNeeded, employees, assignments, leaveRecords } = params;
  const assignMap = new Map<string, RosterAssignment>();
  for (const a of assignments) {
    if (a.duty_date === date) {
      assignMap.set(a.employee_id, a);
    }
  }

  const statuses: EmployeeDateStatus[] = [];

  for (const emp of employees) {
    if (!emp.is_active) continue;
    const a = assignMap.get(emp.id);
    const shiftCode: ShiftCode = a?.shift_code ?? 'OFF';

    let statusLabel = 'Free / Off';
    let availability: AvailabilityCategory = 'Available (Off)';
    let priorityRank = 1;

    switch (shiftCode) {
      case 'M':
        statusLabel = 'Morning Duty (স)';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'E':
        statusLabel = 'Evening Duty (বি)';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'N':
        statusLabel = 'Night Duty (রা)';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'NO':
        statusLabel = 'N/o (Mandatory Rest)';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'DO':
        statusLabel = 'D/o';
        availability = 'Available (D/o)';
        priorityRank = 2;
        break;
      case 'LEAVE':
        statusLabel = 'Leave';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'TRAINING':
        statusLabel = 'Training';
        availability = 'Not Available';
        priorityRank = 99;
        break;
      case 'OFF':
        statusLabel = 'Off (Available)';
        availability = 'Available (Off)';
        priorityRank = 1;
        break;
    }

    let eligibleForTarget = emp.duty_eligible;
    if (targetShiftNeeded === 'N') {
      eligibleForTarget = !isRestrictedFromNightDutyOnDate(emp, date, leaveRecords);
    } else if (targetShiftNeeded) {
      eligibleForTarget = !isRestrictedFromGeneralDutyOnDate(emp, date, leaveRecords).restricted;
    }

    const isAvailableForReplacement = availability !== 'Not Available' && eligibleForTarget;

    statuses.push({
      employeeId: emp.id,
      employeeCode: emp.employee_code,
      name: emp.name,
      designation: emp.designation,
      shiftCode,
      statusLabel,
      availability,
      isAvailableForReplacement,
      priorityRank,
    });
  }

  // MBR Sec 13 & 14.4: Prefer Off employees first, then D/o; never auto-assign!
  const suggestedReplacements = statuses
    .filter((s) => s.isAvailableForReplacement)
    .sort((a, b) => a.priorityRank - b.priorityRank || a.employeeCode.localeCompare(b.employeeCode));

  return { statuses, suggestedReplacements };
}

export interface ReplacementInput {
  calendar: MonthCalendarSummary;
  employees: Employee[];
  leaveRecords: LeaveAndTrainingRecord[];
  assignments: RosterAssignment[];
  settings: OrganizationSettings;
  morningStaffing: number;
  eveningStaffing: number;
  nightStaffing: number;
  dutyDate: string;
  originalEmployeeId: string;
  replacementEmployeeId: string;
  confirmDoubleDuty?: boolean;
}

export interface ReplacementResult {
  allowed: boolean;
  requiresDoubleDutyConfirmation: boolean;
  warnings: ValidationConflict[];
  errors: ValidationConflict[];
  updatedAssignments: RosterAssignment[];
  originalShift: ShiftCode | null;
  replacementPreviousShift: ShiftCode | null;
}

/**
 * Validates and prepares a Duty Exchange / Replacement (MBR Sec 13).
 * - Checks eligibility, Leave/Training, N/o -> D/o, and staffing.
 * - Handles Double Duty carefully with explicit confirmation & warning (MBR Sec 13 & 25).
 */
export function prepareDutyReplacement(input: ReplacementInput): ReplacementResult {
  const {
    calendar,
    employees,
    leaveRecords,
    assignments,
    settings,
    morningStaffing,
    eveningStaffing,
    nightStaffing,
    dutyDate,
    originalEmployeeId,
    replacementEmployeeId,
    confirmDoubleDuty = false,
  } = input;

  const cloned = assignments.map((a) => ({ ...a }));
  const orig = cloned.find(
    (a) => a.employee_id === originalEmployeeId && a.duty_date === dutyDate
  );
  const repl = cloned.find(
    (a) => a.employee_id === replacementEmployeeId && a.duty_date === dutyDate
  );

  if (!orig || !repl) {
    return {
      allowed: false,
      requiresDoubleDutyConfirmation: false,
      warnings: [],
      errors: [
        {
          code: 'MISSING_ASSIGNMENT',
          severity: 'error',
          date: dutyDate,
          message: 'Could not find roster assignments for both employees on the selected date.',
        },
      ],
      updatedAssignments: assignments,
      originalShift: orig?.shift_code ?? null,
      replacementPreviousShift: repl?.shift_code ?? null,
    };
  }

  const targetShift = orig.shift_code;
  const replPrevShift = repl.shift_code;

  if (targetShift !== 'M' && targetShift !== 'E' && targetShift !== 'N') {
    return {
      allowed: false,
      requiresDoubleDutyConfirmation: false,
      warnings: [],
      errors: [
        {
          code: 'INELIGIBLE_EMPLOYEE',
          severity: 'error',
          date: dutyDate,
          message: `Cannot replace shift "${targetShift}". Only M, E, or N duties can be replaced.`,
        },
      ],
      updatedAssignments: assignments,
      originalShift: targetShift,
      replacementPreviousShift: replPrevShift,
    };
  }

  // Never allow Double Duty to break mandatory N/o or D/o recovery after Night Duty!
  const replAlreadyWorking = replPrevShift === 'M' || replPrevShift === 'E' || replPrevShift === 'N';
  if (replAlreadyWorking) {
    if (settings.double_duty_policy === 'forbid_double_duty') {
      return {
        allowed: false,
        requiresDoubleDutyConfirmation: false,
        warnings: [],
        errors: [
          {
            code: 'DOUBLE_DUTY_FORBIDDEN',
            severity: 'error',
            date: dutyDate,
            employeeId: replacementEmployeeId,
            message: 'Organization policy forbids Double Duty.',
          },
        ],
        updatedAssignments: assignments,
        originalShift: targetShift,
        replacementPreviousShift: replPrevShift,
      };
    }

    if (targetShift === 'N' || replPrevShift === 'N') {
      return {
        allowed: false,
        requiresDoubleDutyConfirmation: false,
        warnings: [],
        errors: [
          {
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: dutyDate,
            employeeId: replacementEmployeeId,
            message: 'Double Duty involving Night Duty is forbidden because it violates mandatory N/o -> D/o rest.',
          },
        ],
        updatedAssignments: assignments,
        originalShift: targetShift,
        replacementPreviousShift: replPrevShift,
      };
    }

    const warning: ValidationConflict = {
      code: 'DOUBLE_DUTY_CONFIRMATION_REQUIRED',
      severity: 'warning',
      date: dutyDate,
      employeeId: replacementEmployeeId,
      message: `Replacement employee already has ${replPrevShift} on ${dutyDate}. Assigning ${targetShift} creates a Double Duty and requires explicit Admin confirmation (MBR Sec 13 & 25).`,
    };

    if (!confirmDoubleDuty) {
      return {
        allowed: false,
        requiresDoubleDutyConfirmation: true,
        warnings: [warning],
        errors: [],
        updatedAssignments: assignments,
        originalShift: targetShift,
        replacementPreviousShift: replPrevShift,
      };
    }

    // Apply Double Duty cleanly
    orig.shift_code = 'OFF';
    orig.source = 'exchange';
    repl.is_double_duty = true;
    repl.secondary_shift_code = targetShift;
    repl.source = 'exchange';
  } else {
    // Standard replacement from OFF or D/o
    if (replPrevShift === 'NO') {
      return {
        allowed: false,
        requiresDoubleDutyConfirmation: false,
        warnings: [],
        errors: [
          {
            code: 'NO_DO_SEQUENCE_BROKEN',
            severity: 'error',
            date: dutyDate,
            employeeId: replacementEmployeeId,
            message: 'Cannot assign duty on mandatory N/o rest day.',
          },
        ],
        updatedAssignments: assignments,
        originalShift: targetShift,
        replacementPreviousShift: replPrevShift,
      };
    }

    orig.shift_code = 'OFF';
    orig.source = 'exchange';
    repl.shift_code = targetShift;
    repl.source = 'exchange';
  }

  const validation = validateRoster({
    calendar,
    employees,
    leaveRecords,
    assignments: cloned,
    morningStaffing,
    eveningStaffing,
    nightStaffing,
    settings,
  });

  const errors = validation.conflicts.filter((c) => c.severity === 'error');
  const warnings = validation.conflicts.filter((c) => c.severity === 'warning');

  return {
    allowed: errors.length === 0,
    requiresDoubleDutyConfirmation: false,
    warnings,
    errors,
    updatedAssignments: errors.length === 0 ? cloned : assignments,
    originalShift: targetShift,
    replacementPreviousShift: replPrevShift,
  };
}

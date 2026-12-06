import { computeMonthlyBalances } from './balance';
import { buildMonthCalendar } from './calendar';
import { buildNoDoAfterNightDuties } from './day-off';
import { allocateGeneralDuties } from './general-duty';
import { allocateNightDuties } from './night-duty';
import {
  DutyBalanceLedger,
  Employee,
  GeneratedRosterResult,
  GovernmentHoliday,
  LeaveAndTrainingRecord,
  OrganizationSettings,
  RosterAssignment,
} from './types';
import { validateRoster } from './validation';

export interface GenerateMonthlyRosterInput {
  year: number;
  month: number;
  employees: Employee[];
  holidays: GovernmentHoliday[];
  leaveRecords: LeaveAndTrainingRecord[];
  settings: OrganizationSettings;
  previousMonthBalances?: DutyBalanceLedger[];
  previousMonthEndingNights?: Array<{ employee_id: string; duty_date: string }>;
  lockedAssignments?: RosterAssignment[];
  overrideMorningStaffing?: number;
  overrideEveningStaffing?: number;
  overrideNightStaffing?: number;
}

/**
 * Orchestrates the 15-step Automatic Roster Generation workflow (MBR Sec 10.1).
 */
export function generateMonthlyRoster(input: GenerateMonthlyRosterInput): GeneratedRosterResult {
  const calendar = buildMonthCalendar(input.year, input.month, input.holidays);
  const morningStaffing = input.overrideMorningStaffing ?? input.settings.default_morning_staffing;
  const eveningStaffing = input.overrideEveningStaffing ?? input.settings.default_evening_staffing;

  // Step 5-6: Dynamic Night Staffing & Night Duty Allocation
  const nightOut = allocateNightDuties({
    calendar,
    employees: input.employees,
    leaveRecords: input.leaveRecords,
    settings: input.settings,
    previousMonthBalances: input.previousMonthBalances ?? [],
    lockedAssignments: input.lockedAssignments,
    overrideNightStaffing: input.overrideNightStaffing,
  });

  // Step 7: Mandatory N/o -> D/o generation
  const recoveryOut = buildNoDoAfterNightDuties(
    calendar,
    input.employees,
    nightOut.nightAssignments,
    input.lockedAssignments ?? [],
    input.previousMonthEndingNights ?? []
  );

  // Combine Night, N/o, D/o, and any locked non-night assignments
  const preGeneralMap = new Map<string, RosterAssignment>();
  for (const la of input.lockedAssignments ?? []) {
    if (la.is_locked) {
      preGeneralMap.set(`${la.employee_id}|${la.duty_date}`, { ...la });
    }
  }
  for (const na of nightOut.nightAssignments) {
    preGeneralMap.set(`${na.employee_id}|${na.duty_date}`, na);
  }
  for (const ra of recoveryOut.recoveryAssignments) {
    const k = `${ra.employee_id}|${ra.duty_date}`;
    if (!preGeneralMap.has(k)) {
      preGeneralMap.set(k, ra);
    }
  }

  // Step 8-9: General Duty (Morning & Evening) Allocation + OFF + Leave/Training
  const generalOut = allocateGeneralDuties({
    calendar,
    employees: input.employees,
    leaveRecords: input.leaveRecords,
    settings: input.settings,
    existingAssignments: Array.from(preGeneralMap.values()),
    morningStaffing,
    eveningStaffing,
  });

  // Step 10: Monthly Balance Ledger Calculation
  const balances = computeMonthlyBalances({
    calendar,
    employees: input.employees,
    assignments: generalOut.assignments,
    nightTargets: nightOut.targetCountsByEmployee,
    previousMonthBalances: input.previousMonthBalances ?? [],
    settings: input.settings,
  });

  // Step 11-12: Conflict Detection & Completeness Validation
  const validation = validateRoster({
    calendar,
    employees: input.employees,
    leaveRecords: input.leaveRecords,
    assignments: generalOut.assignments,
    morningStaffing,
    eveningStaffing,
    nightStaffing: nightOut.diagnostics.selectedNightStaffing,
    previousMonthBalances: input.previousMonthBalances ?? [],
    settings: input.settings,
    extraConflicts: [
      ...nightOut.conflicts,
      ...recoveryOut.conflicts,
      ...generalOut.conflicts,
    ],
  });

  return {
    calendar,
    nightStaffingSelected: nightOut.diagnostics.selectedNightStaffing,
    morningStaffing,
    eveningStaffing,
    nightDiagnostics: nightOut.diagnostics,
    assignments: generalOut.assignments,
    balances,
    validation,
  };
}

export type ShiftCode = 'M' | 'E' | 'N' | 'NO' | 'DO' | 'OFF' | 'LEAVE' | 'TRAINING';

export const SHIFT_BENGALI_CODES: Record<ShiftCode, string> = {
  M: 'স',
  E: 'বি',
  N: 'রা',
  NO: 'N/o',
  DO: 'D/o',
  OFF: 'Off',
  LEAVE: 'Leave',
  TRAINING: 'Training',
};

export const SHIFT_DISPLAY_NAMES: Record<ShiftCode, string> = {
  M: 'Morning (স)',
  E: 'Evening (বি)',
  N: 'Night (রা)',
  NO: 'Night Off (N/o)',
  DO: 'Day Off (D/o)',
  OFF: 'Off',
  LEAVE: 'Leave',
  TRAINING: 'Training',
};

export type LeaveRecordType =
  | 'short_leave'
  | 'long_leave'
  | 'annual_leave'
  | 'training'
  | 'other_restriction';

export type RosterType = 'master' | 'running';
export type RosterStatus = 'draft' | 'approved' | 'superseded' | 'active';
export type AssignmentSource = 'auto' | 'shuffle' | 'manual' | 'exchange' | 'forward_shift';

export interface OrganizationSettings {
  id: string;
  org_name: string;
  default_morning_staffing: number;
  default_evening_staffing: number;
  default_night_staffing_baseline: number;
  night_staffing_min: number;
  night_staffing_max: number;
  night_staffing_strategy: 'balanced_integer' | 'prefer_baseline' | 'prefer_higher_coverage';
  night_block_length: number;
  general_duty_strategy: 'shift_parity' | 'total_duty_parity';
  excess_do_policy: 'carry_forward_review' | 'reset_monthly' | 'manual_admin_only';
  reserved_do_policy: 'manual_ledger_only';
  double_duty_policy: 'require_admin_confirmation' | 'forbid_double_duty';
  master_deadline_day: number;
}

export interface Employee {
  id: string;
  employee_code: string;
  name: string;
  designation: string;
  department: string;
  is_active: boolean;
  duty_eligible: boolean;
  night_eligible: boolean;
  initial_monthly_do_balance: number;
  personal_reserved_do_balance: number;
  night_sequence_order: number;
  admin_notes?: string;
}

export interface PublicEmployeeProfile {
  id: string;
  employee_code: string;
  name: string;
  designation: string;
  department: string;
  is_active: boolean;
  duty_eligible: boolean;
  night_eligible: boolean;
  night_sequence_order: number;
}

export interface GovernmentHoliday {
  id: string;
  holiday_date: string; // YYYY-MM-DD
  title: string;
  description: string;
}

export interface LeaveAndTrainingRecord {
  id: string;
  employee_id: string;
  record_type: LeaveRecordType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  affects_night_eligibility: boolean;
  affects_general_eligibility: boolean;
  reason: string;
}

export interface CalendarDayInfo {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  weekdayIndex: number; // 0=Sun..5=Fri..6=Sat
  weekdayName: string;
  isFriday: boolean;
  isGovernmentHoliday: boolean;
  holidayTitle: string | null;
  doEntitlementCount: number; // 1 for Friday, 1 for Holiday, 2 if BOTH!
}

export interface MonthCalendarSummary {
  year: number;
  month: number; // 1-12
  totalDays: number;
  fridaysCount: number;
  governmentHolidaysCount: number;
  overlappingFridayHolidayCount: number;
  totalMonthlyDoEntitlement: number; // Always fridaysCount + governmentHolidaysCount
  days: CalendarDayInfo[];
}

export interface RosterAssignment {
  id?: string;
  roster_id?: string;
  employee_id: string;
  duty_date: string; // YYYY-MM-DD
  shift_code: ShiftCode;
  is_locked: boolean;
  is_double_duty: boolean;
  secondary_shift_code: 'M' | 'E' | null;
  source: AssignmentSource;
  night_sequence_position: number | null;
}

export interface Roster {
  id: string;
  year: number;
  month: number;
  roster_type: RosterType;
  status: RosterStatus;
  revision_number: number;
  parent_master_id: string | null;
  morning_staffing: number;
  evening_staffing: number;
  night_staffing_selected: number;
  night_formula_n: number | null;
  eligible_night_count: number;
  validation_summary: ValidationSummary;
  approved_at: string | null;
  approved_by: string | null;
  created_at?: string;
}

export interface ValidationConflict {
  code:
    | 'STAFFING_SHORTAGE'
    | 'STAFFING_SURPLUS'
    | 'INELIGIBLE_EMPLOYEE'
    | 'LEAVE_CONFLICT'
    | 'TRAINING_CONFLICT'
    | 'NO_DO_SEQUENCE_BROKEN'
    | 'DUPLICATE_ASSIGNMENT'
    | 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT'
    | 'NIGHT_ALLOCATION_INFEASIBLE'
    | 'SHORT_LEAVE_FORWARD_SHIFT_FAILED'
    | 'MISSING_ASSIGNMENT'
    | 'DOUBLE_DUTY_CONFIRMATION_REQUIRED'
    | 'DOUBLE_DUTY_FORBIDDEN'
    | 'LOCKED_ASSIGNMENT_VIOLATION';
  severity: 'error' | 'warning';
  date?: string;
  employeeId?: string;
  employeeName?: string;
  message: string;
}

export interface ValidationSummary {
  isValid: boolean;
  isComplete: boolean;
  errorCount: number;
  warningCount: number;
  conflicts: ValidationConflict[];
}

export interface DutyBalanceLedger {
  employee_id: string;
  year: number;
  month: number;
  fridays_count: number;
  holidays_count: number;
  monthly_do_entitlement: number;
  actual_monthly_do: number;
  monthly_do_carry_forward: number;
  night_duty_standard: number;
  night_duty_actual: number;
  next_month_night_adjustment: number;
  morning_duty_count: number;
  evening_duty_count: number;
  general_duty_count: number;
}

export interface NightAllocationDiagnostics {
  daysInMonth: number;
  eligibleEmployeeCount: number;
  selectedNightStaffing: number;
  formulaN: number;
  totalNightSlots: number;
  candidateEvaluations: Array<{
    staffingS: number;
    averageN: number;
    totalSlots: number;
    maxSpread: number;
    feasible: boolean;
    score: number;
  }>;
  forwardShifts: Array<{
    date: string;
    shortLeaveEmployeeId: string;
    shiftedInEmployeeId: string;
    reason: string;
  }>;
}

export interface GeneratedRosterResult {
  calendar: MonthCalendarSummary;
  nightStaffingSelected: number;
  morningStaffing: number;
  eveningStaffing: number;
  nightDiagnostics: NightAllocationDiagnostics;
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  validation: ValidationSummary;
}

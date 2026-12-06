import { describe, expect, it } from 'vitest';
import { getDateStatusesAndSuggestions, prepareDutyReplacement } from '@/domain/availability';
import { buildMonthCalendar } from '@/domain/calendar';
import { compareMasterVsRunning } from '@/domain/comparison';
import { allocateNightDuties } from '@/domain/night-duty';
import { generateMonthlyRoster } from '@/domain/roster-generation';
import { smartShuffleRoster } from '@/domain/shuffle';
import {
  DutyBalanceLedger,
  Employee,
  GovernmentHoliday,
  LeaveAndTrainingRecord,
  OrganizationSettings,
} from '@/domain/types';
import { validateRoster } from '@/domain/validation';

const DEFAULT_SETTINGS: OrganizationSettings = {
  id: 'org-1',
  org_name: 'Test Org',
  default_morning_staffing: 8,
  default_evening_staffing: 3,
  default_night_staffing_baseline: 3,
  night_staffing_min: 2,
  night_staffing_max: 5,
  night_staffing_strategy: 'balanced_integer',
  night_block_length: 1,
  general_duty_strategy: 'shift_parity',
  excess_do_policy: 'carry_forward_review',
  reserved_do_policy: 'manual_ledger_only',
  double_duty_policy: 'require_admin_confirmation',
  master_deadline_day: 20,
};

function makeEmployees(count: number): Employee[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `emp-${i + 1}`,
    employee_code: `EMP-${String(i + 1).padStart(3, '0')}`,
    name: `Employee ${i + 1}`,
    designation: 'Operator',
    department: 'Operations',
    is_active: true,
    duty_eligible: true,
    night_eligible: true,
    initial_monthly_do_balance: 0,
    personal_reserved_do_balance: 0,
    night_sequence_order: i + 1,
  }));
}

describe('Calendar & Monthly D/o Entitlement (MBR Sec 4)', () => {
  it('handles 28, 29, 30, and 31 day months accurately', () => {
    expect(buildMonthCalendar(2026, 2, []).totalDays).toBe(28);
    expect(buildMonthCalendar(2024, 2, []).totalDays).toBe(29);
    expect(buildMonthCalendar(2026, 4, []).totalDays).toBe(30);
    expect(buildMonthCalendar(2026, 12, []).totalDays).toBe(31);
  });

  it('counts Friday + overlapping Government Holiday as 2 separate D/o entitlements', () => {
    // 2026-12-25 is a Friday!
    const holidays: GovernmentHoliday[] = [
      { id: 'h1', holiday_date: '2026-12-16', title: 'Victory Day', description: '' },
      { id: 'h2', holiday_date: '2026-12-25', title: 'Christmas Day', description: '' },
    ];
    const cal = buildMonthCalendar(2026, 12, holidays);
    expect(cal.fridaysCount).toBe(4); // Dec 4, 11, 18, 25
    expect(cal.governmentHolidaysCount).toBe(2);
    expect(cal.overlappingFridayHolidayCount).toBe(1);
    expect(cal.totalMonthlyDoEntitlement).toBe(6); // 4 + 2 = 6, NEVER 5!
    const dec25 = cal.days.find((d) => d.date === '2026-12-25');
    expect(dec25?.doEntitlementCount).toBe(2);
  });
});

describe('Night Duty Formula, Dynamic S, Integer Allocation & Prev-Month Adjustment (MBR Sec 7)', () => {
  it('allocates exact integer counts for D=30, S=3, E=20 (10 get 4, 10 get 5, total=90)', () => {
    const employees = makeEmployees(20);
    const cal = buildMonthCalendar(2026, 4, []); // 30 days
    const out = allocateNightDuties({
      calendar: cal,
      employees,
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      previousMonthBalances: [],
      overrideNightStaffing: 3,
    });

    expect(out.conflicts).toHaveLength(0);
    expect(out.diagnostics.formulaN).toBe(4.5);
    expect(out.diagnostics.totalNightSlots).toBe(90);

    const counts = new Map<string, number>();
    for (const a of out.nightAssignments) {
      counts.set(a.employee_id, (counts.get(a.employee_id) ?? 0) + 1);
    }
    const vals = employees.map((e) => counts.get(e.id) ?? 0);
    expect(vals.filter((v) => v === 4)).toHaveLength(10);
    expect(vals.filter((v) => v === 5)).toHaveLength(10);
    expect(vals.reduce((a, b) => a + b, 0)).toBe(90);
  });

  it('selects dynamic night staffing S without hardcoding S=3', () => {
    const employees = makeEmployees(24);
    const cal = buildMonthCalendar(2026, 4, []); // 30 days: S=4 gives 120 slots / 24 = 5.0 exact integer!
    const out = allocateNightDuties({
      calendar: cal,
      employees,
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      previousMonthBalances: [],
    });
    expect(out.diagnostics.selectedNightStaffing).toBe(4);
    expect(out.diagnostics.formulaN).toBe(5);
  });

  it('enforces mandatory -1 night adjustment for employees with extra night in previous month', () => {
    const employees = makeEmployees(20);
    const cal = buildMonthCalendar(2026, 4, []); // D=30, S=3 -> std 4 or 5
    const prevBalances: DutyBalanceLedger[] = [
      {
        employee_id: 'emp-1',
        year: 2026,
        month: 3,
        fridays_count: 4,
        holidays_count: 1,
        monthly_do_entitlement: 5,
        actual_monthly_do: 5,
        monthly_do_carry_forward: 0,
        night_duty_standard: 4,
        night_duty_actual: 5,
        next_month_night_adjustment: -1,
        morning_duty_count: 8,
        evening_duty_count: 3,
        general_duty_count: 11,
      },
    ];

    const out = allocateNightDuties({
      calendar: cal,
      employees,
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      previousMonthBalances: prevBalances,
      overrideNightStaffing: 3,
    });

    const emp1Nights = out.nightAssignments.filter((a) => a.employee_id === 'emp-1').length;
    expect(emp1Nights).toBeLessThan(4); // Must be 3 (one fewer than standard 4)
    expect(out.conflicts).toHaveLength(0);
  });

  it('reports explicit conflict when -1 adjustment is mathematically infeasible', () => {
    const employees = makeEmployees(10);
    const cal = buildMonthCalendar(2026, 4, []);
    // All 10 employees flagged -1 simultaneously -> impossible to reduce everyone while keeping S=3
    const prevBalances: DutyBalanceLedger[] = employees.map((e) => ({
      employee_id: e.id,
      year: 2026,
      month: 3,
      fridays_count: 4,
      holidays_count: 0,
      monthly_do_entitlement: 4,
      actual_monthly_do: 4,
      monthly_do_carry_forward: 0,
      night_duty_standard: 9,
      night_duty_actual: 10,
      next_month_night_adjustment: -1,
      morning_duty_count: 5,
      evening_duty_count: 3,
      general_duty_count: 8,
    }));

    const out = allocateNightDuties({
      calendar: cal,
      employees,
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      previousMonthBalances: prevBalances,
      overrideNightStaffing: 3,
    });

    expect(out.conflicts.some((c) => c.code === 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT')).toBe(true);
  });

  it('excludes Long Leave employees from Night Duty and applies Short Leave forward-shifting', () => {
    const employees = makeEmployees(22);
    const leaveRecords: LeaveAndTrainingRecord[] = [
      {
        id: 'l-long',
        employee_id: 'emp-2',
        record_type: 'long_leave',
        start_date: '2026-12-01',
        end_date: '2026-12-20',
        affects_night_eligibility: true,
        affects_general_eligibility: true,
        reason: 'Medical Long Leave',
      },
      {
        id: 'l-short',
        employee_id: 'emp-1',
        record_type: 'short_leave',
        start_date: '2026-12-01',
        end_date: '2026-12-01',
        affects_night_eligibility: true,
        affects_general_eligibility: true,
        reason: '1-day Short Leave',
      },
    ];

    const res = generateMonthlyRoster({
      year: 2026,
      month: 12,
      employees,
      holidays: [],
      leaveRecords,
      settings: DEFAULT_SETTINGS,
      overrideNightStaffing: 3,
    });

    const emp2Nights = res.assignments.filter(
      (a) => a.employee_id === 'emp-2' && a.shift_code === 'N'
    );
    expect(emp2Nights).toHaveLength(0);
    expect(res.nightDiagnostics.forwardShifts.length).toBeGreaterThan(0);
    expect(res.nightDiagnostics.forwardShifts[0].shortLeaveEmployeeId).toBe('emp-1');
    expect(res.validation.isValid).toBe(true);
  });
});

describe('Mandatory N -> N/o -> D/o, Smart Shuffle, Availability & Double Duty (MBR Sec 8, 11, 13)', () => {
  it('generates valid complete roster with N -> N/o -> D/o sequence intact', () => {
    const employees = makeEmployees(22);
    const res = generateMonthlyRoster({
      year: 2026,
      month: 12,
      employees,
      holidays: [],
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      overrideNightStaffing: 3,
    });

    expect(res.validation.isComplete).toBe(true);
    expect(res.validation.isValid).toBe(true);

    // Corrupt a mandatory N/o cell and confirm validator catches it
    const broken = res.assignments.map((a) => ({ ...a }));
    const nightCell = broken.find((a) => a.shift_code === 'N' && a.duty_date === '2026-12-01')!;
    const nextDay = broken.find(
      (a) => a.employee_id === nightCell.employee_id && a.duty_date === '2026-12-02'
    )!;
    nextDay.shift_code = 'M';

    const check = validateRoster({
      calendar: res.calendar,
      employees,
      leaveRecords: [],
      assignments: broken,
      morningStaffing: 8,
      eveningStaffing: 3,
      nightStaffing: 3,
    });
    expect(check.isValid).toBe(false);
    expect(check.conflicts.some((c) => c.code === 'NO_DO_SEQUENCE_BROKEN')).toBe(true);
  });

  it('Smart Shuffle preserves locked assignments, Night/No/Do, and staffing coverage', () => {
    const employees = makeEmployees(22);
    const res = generateMonthlyRoster({
      year: 2026,
      month: 12,
      employees,
      holidays: [],
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      overrideNightStaffing: 3,
    });

    // Lock emp-5 on 2026-12-05
    const target = res.assignments.find(
      (a) => a.employee_id === 'emp-5' && a.duty_date === '2026-12-05'
    )!;
    target.is_locked = true;
    const lockedShiftBefore = target.shift_code;

    const shuffled = smartShuffleRoster({
      scope: { mode: 'all' },
      calendar: res.calendar,
      employees,
      leaveRecords: [],
      assignments: res.assignments,
      morningStaffing: 8,
      eveningStaffing: 3,
      nightStaffing: 3,
      seed: 42,
    });

    expect(shuffled.success).toBe(true);
    expect(shuffled.validation.isValid).toBe(true);
    const lockedAfter = shuffled.updatedAssignments.find(
      (a) => a.employee_id === 'emp-5' && a.duty_date === '2026-12-05'
    )!;
    expect(lockedAfter.shift_code).toBe(lockedShiftBefore);
  });

  it('prioritizes Off over D/o in Availability Suggestions and requires Admin confirmation for Double Duty', () => {
    const employees = makeEmployees(22);
    const res = generateMonthlyRoster({
      year: 2026,
      month: 12,
      employees,
      holidays: [],
      leaveRecords: [],
      settings: DEFAULT_SETTINGS,
      overrideNightStaffing: 3,
    });

    const date = '2026-12-05';
    const { suggestedReplacements } = getDateStatusesAndSuggestions({
      date,
      targetShiftNeeded: 'M',
      employees,
      assignments: res.assignments,
      leaveRecords: [],
    });
    expect(suggestedReplacements.length).toBeGreaterThan(0);
    // First suggestion should be priority 1 (Off) if any Off exists
    const hasOff = suggestedReplacements.some((s) => s.shiftCode === 'OFF');
    if (hasOff) {
      expect(suggestedReplacements[0].shiftCode).toBe('OFF');
    }

    // Attempt Double Duty replacement (two workers already assigned M and E on same day)
    const morningEmp = res.assignments.find((a) => a.duty_date === date && a.shift_code === 'M')!;
    const eveningEmp = res.assignments.find((a) => a.duty_date === date && a.shift_code === 'E')!;

    const unconfirmed = prepareDutyReplacement({
      calendar: res.calendar,
      employees,
      leaveRecords: [],
      assignments: res.assignments,
      settings: DEFAULT_SETTINGS,
      morningStaffing: 8,
      eveningStaffing: 3,
      nightStaffing: 3,
      dutyDate: date,
      originalEmployeeId: morningEmp.employee_id,
      replacementEmployeeId: eveningEmp.employee_id,
      confirmDoubleDuty: false,
    });
    expect(unconfirmed.allowed).toBe(false);
    expect(unconfirmed.requiresDoubleDutyConfirmation).toBe(true);

    const confirmed = prepareDutyReplacement({
      calendar: res.calendar,
      employees,
      leaveRecords: [],
      assignments: res.assignments,
      settings: DEFAULT_SETTINGS,
      morningStaffing: 8,
      eveningStaffing: 3,
      nightStaffing: 3,
      dutyDate: date,
      originalEmployeeId: morningEmp.employee_id,
      replacementEmployeeId: eveningEmp.employee_id,
      confirmDoubleDuty: true,
    });
    expect(confirmed.allowed).toBe(true);
    const updatedRepl = confirmed.updatedAssignments.find(
      (a) => a.employee_id === eveningEmp.employee_id && a.duty_date === date
    )!;
    expect(updatedRepl.is_double_duty).toBe(true);
    expect(updatedRepl.secondary_shift_code).toBe('M');
  });

  it('compares Master vs Running differences cleanly', () => {
    const employees = makeEmployees(4);
    const diffs = compareMasterVsRunning({
      employees,
      masterAssignments: [
        {
          employee_id: 'emp-1',
          duty_date: '2026-12-01',
          shift_code: 'M',
          is_locked: false,
          is_double_duty: false,
          secondary_shift_code: null,
          source: 'auto',
          night_sequence_position: null,
        },
      ],
      runningAssignments: [
        {
          employee_id: 'emp-1',
          duty_date: '2026-12-01',
          shift_code: 'OFF',
          is_locked: false,
          is_double_duty: false,
          secondary_shift_code: null,
          source: 'exchange',
          night_sequence_position: null,
        },
      ],
      changeHistory: [
        {
          id: 'ch-1',
          duty_date: '2026-12-01',
          employee_id: 'emp-1',
          replacement_employee_id: 'emp-2',
          change_type: 'replacement',
          original_shift: 'M',
          updated_shift: 'OFF',
          is_same_day_emergency: false,
          reason: 'Family emergency',
          changed_by: 'admin@example.com',
          changed_at: '2026-12-01T08:00:00Z',
        },
      ],
    });
    expect(diffs).toHaveLength(1);
    expect(diffs[0].changeReason).toBe('Family emergency');
  });
});

import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const orgSettingsUpdateSchema = z.object({
  org_name: z.string().trim().min(2).max(120),
  default_morning_staffing: z.number().int().min(0).max(200),
  default_evening_staffing: z.number().int().min(0).max(200),
  default_night_staffing_baseline: z.number().int().min(1).max(100),
  night_staffing_min: z.number().int().min(1).max(100),
  night_staffing_max: z.number().int().min(1).max(100),
  night_staffing_strategy: z.enum([
    'balanced_integer',
    'prefer_baseline',
    'prefer_higher_coverage',
  ]),
  night_block_length: z.number().int().min(1).max(7),
  general_duty_strategy: z.enum(['shift_parity', 'total_duty_parity']),
  excess_do_policy: z.enum(['carry_forward_review', 'reset_monthly', 'manual_admin_only']),
  double_duty_policy: z.enum(['require_admin_confirmation', 'forbid_double_duty']),
  master_deadline_day: z.number().int().min(1).max(28),
});

export const employeeCreateSchema = z.object({
  employee_code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  designation: z.string().trim().max(120).default(''),
  department: z.string().trim().max(120).default(''),
  is_active: z.boolean().default(true),
  duty_eligible: z.boolean().default(true),
  night_eligible: z.boolean().default(true),
  initial_monthly_do_balance: z.number().int().min(-365).max(365).default(0),
  personal_reserved_do_balance: z.number().int().min(-365).max(365).default(0),
  night_sequence_order: z.number().int().min(0).max(10000).default(100),
  admin_notes: z.string().trim().max(1000).default(''),
});

export const employeeUpdateSchema = employeeCreateSchema.partial();

export const holidayCreateSchema = z.object({
  holiday_date: z.string().regex(isoDateRegex, 'Invalid date (YYYY-MM-DD)'),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).default(''),
});

export const leaveCreateSchema = z
  .object({
    employee_id: z.string().uuid(),
    record_type: z.enum([
      'short_leave',
      'long_leave',
      'annual_leave',
      'training',
      'other_restriction',
    ]),
    start_date: z.string().regex(isoDateRegex),
    end_date: z.string().regex(isoDateRegex),
    affects_night_eligibility: z.boolean().default(true),
    affects_general_eligibility: z.boolean().default(true),
    reason: z.string().trim().max(300).default(''),
  })
  .refine((d) => d.end_date >= d.start_date, {
    message: 'end_date must be >= start_date',
  });

export const generateRosterSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  overrideMorningStaffing: z.number().int().min(0).max(200).optional(),
  overrideEveningStaffing: z.number().int().min(0).max(200).optional(),
  overrideNightStaffing: z.number().int().min(1).max(100).optional(),
});

export const shuffleRosterSchema = z.object({
  rosterId: z.string().uuid(),
  mode: z.enum(['all', 'employee', 'date', 'shift', 'date_range']),
  employeeId: z.string().uuid().optional(),
  date: z.string().regex(isoDateRegex).optional(),
  shiftCode: z.enum(['M', 'E']).optional(),
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
  lockedEmployeeIds: z.array(z.string().uuid()).optional(),
  lockedDates: z.array(z.string().regex(isoDateRegex)).optional(),
  applyChanges: z.boolean().default(false),
});

export const manualEditSchema = z.object({
  rosterId: z.string().uuid(),
  employeeId: z.string().uuid(),
  dutyDate: z.string().regex(isoDateRegex),
  shiftCode: z.enum(['M', 'E', 'N', 'NO', 'DO', 'OFF', 'LEAVE', 'TRAINING']),
  isLocked: z.boolean().optional(),
  reason: z.string().trim().min(2).max(300),
  isSameDayEmergency: z.boolean().default(false),
  confirmDoubleDuty: z.boolean().default(false),
});

export const exchangeSchema = z.object({
  rosterId: z.string().uuid(),
  dutyDate: z.string().regex(isoDateRegex),
  originalEmployeeId: z.string().uuid(),
  replacementEmployeeId: z.string().uuid(),
  reason: z.string().trim().min(2).max(300),
  isSameDayEmergency: z.boolean().default(false),
  confirmDoubleDuty: z.boolean().default(false),
});

export const reservedDoAdjustSchema = z.object({
  employeeId: z.string().uuid(),
  delta: z.number().int().min(-30).max(30).refine((v) => v !== 0, 'Delta cannot be 0'),
  entryType: z.enum(['manual_credit', 'manual_debit', 'adjustment']),
  reason: z.string().trim().min(3).max(300),
});

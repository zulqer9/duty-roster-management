-- ============================================================================
-- Synthetic Development & Beta Seed Data (MBR & Blueprint Sec 10.2)
-- Uses 100% synthetic employee names and IDs. Never real employee data.
-- ============================================================================

INSERT INTO public.organization_settings (
  org_name,
  default_morning_staffing,
  default_evening_staffing,
  default_night_staffing_baseline,
  night_staffing_min,
  night_staffing_max,
  night_staffing_strategy,
  night_block_length,
  general_duty_strategy,
  excess_do_policy,
  reserved_do_policy,
  double_duty_policy,
  master_deadline_day
)
SELECT
  'Operations Division (Synthetic Demo)',
  8, 3, 3, 2, 5,
  'balanced_integer',
  1,
  'shift_parity',
  'carry_forward_review',
  'manual_ledger_only',
  'require_admin_confirmation',
  20
WHERE NOT EXISTS (SELECT 1 FROM public.organization_settings);

-- 20 Synthetic Employees (fits 8 Morning + 3 Evening + 3-4 Night + N/o + D/o + Off comfortably)
INSERT INTO public.employees (employee_code, name, designation, department, is_active, duty_eligible, night_eligible, initial_monthly_do_balance, personal_reserved_do_balance, night_sequence_order)
VALUES
  ('EMP-001', 'Arif Rahman', 'Senior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 2, 1),
  ('EMP-002', 'Babul Hossain', 'Senior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 1, 2),
  ('EMP-003', 'Chandan Das', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 3),
  ('EMP-004', 'Delwar Karim', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 1, 4),
  ('EMP-005', 'Emon Chowdhury', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 5),
  ('EMP-006', 'Farhan Ahmed', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 3, 6),
  ('EMP-007', 'Gias Uddin', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 7),
  ('EMP-008', 'Habibullah Mia', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 2, 8),
  ('EMP-009', 'Imran Siddiqui', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 9),
  ('EMP-010', 'Jahidul Islam', 'Operator', 'Operations', TRUE, TRUE, TRUE, 0, 1, 10),
  ('EMP-011', 'Kamrul Hasan', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 11),
  ('EMP-012', 'Liton Mia', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 12),
  ('EMP-013', 'Mahmudul Alam', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 1, 13),
  ('EMP-014', 'Nasir Uddin', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 14),
  ('EMP-015', 'Omar Faruk', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 0, 15),
  ('EMP-016', 'Parvez Molla', 'Junior Operator', 'Operations', TRUE, TRUE, TRUE, 0, 2, 16),
  ('EMP-017', 'Quazi Tariq', 'Support Staff', 'Operations', TRUE, TRUE, TRUE, 0, 0, 17),
  ('EMP-018', 'Rafiqul Islam', 'Support Staff', 'Operations', TRUE, TRUE, TRUE, 0, 0, 18),
  ('EMP-019', 'Sabbir Khan', 'Support Staff', 'Operations', TRUE, TRUE, TRUE, 0, 1, 19),
  ('EMP-020', 'Tanvir Hasan', 'Support Staff', 'Operations', TRUE, TRUE, TRUE, 0, 0, 20),
  ('EMP-021', 'Uzzal Roy', 'Day Specialist', 'Operations', TRUE, TRUE, FALSE, 0, 0, 21),
  ('EMP-022', 'Wahiduzzaman', 'Day Specialist', 'Operations', TRUE, TRUE, FALSE, 0, 1, 22),
  ('EMP-023', 'Yasin Arafat', 'Former Staff', 'Operations', FALSE, FALSE, FALSE, 0, 0, 99)
ON CONFLICT (employee_code) DO NOTHING;

-- Synthetic Government Holidays for current test months
INSERT INTO public.government_holidays (holiday_date, title, description)
VALUES
  ('2026-12-16', 'Victory Day', 'National Government Holiday'),
  ('2026-12-25', 'Christmas Day', 'Public Holiday (Overlaps Friday in 2026!)'),
  ('2027-01-01', 'New Year Day (Test Holiday)', 'Synthetic Test Holiday')
ON CONFLICT (holiday_date) DO NOTHING;

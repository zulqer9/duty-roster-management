# Requirements Traceability Matrix

Source of Truth: `MASTER_BUSINESS_REQUIREMENTS.md` (Version 2.0, Locked).
Process Authority: `AI_DEVELOPMENT_BLUEPRINT.md`.

## 1. Core Feature Traceability (31 Required Features)

| # | Feature | MBR Ref | Module / File | Implementation Status | Verification |
|---|---|---|---|---|---|
| 1 | Organization Configuration | Sec 2.1, 5.2, 25 | `organization_settings`, `/api/admin/settings`, Admin Settings Tab | Implemented | Typecheck + Build + DB Schema |
| 2 | Employee Management | Sec 3 | `employees`, `/api/admin/employees`, Admin Employees Tab | Implemented | Unit + DB Integration + E2E |
| 3 | Calendar Management | Sec 4.1 | `src/domain/calendar.ts` | Implemented | Unit (`tests/domain-rules.test.ts`) |
| 4 | Government Holiday Management | Sec 4.2, 4.3 | `src/domain/calendar.ts`, `/api/admin/holidays` | Implemented | Unit (Friday+Holiday=2 D/o) |
| 5 | Shift & Staffing Configuration | Sec 5 | `src/domain/types.ts`, `organization_settings` | Implemented | Unit + UI |
| 6 | Leave Management | Sec 6.1-6.4 | `src/domain/leave.ts`, `/api/admin/leave` | Implemented | Unit (Long/Short Leave) |
| 7 | Training Management | Sec 6.5 | `src/domain/leave.ts`, `leave_and_training_records` | Implemented | Unit + Validation |
| 8 | Night Duty Allocation | Sec 7 | `src/domain/night-duty.ts` | Implemented | Unit (Dynamic S, N=(D*S)/E, -1 Adj, Conflicts) |
| 9 | General Duty Allocation | Sec 9 | `src/domain/general-duty.ts` | Implemented | Unit + E2E |
| 10 | Monthly D/o Management | Sec 8.1 | `src/domain/calendar.ts`, `src/domain/balance.ts` | Implemented | Unit + DB Integration |
| 11 | N/o Management | Sec 8.3 | `src/domain/day-off.ts`, `src/domain/validation.ts` | Implemented | Unit (N->N/o->D/o) |
| 12 | Personal Reserved D/o Management | Sec 8.2 | `personal_reserved_do_ledger`, `/api/admin/reserved-do` | Implemented | DB Integration (Strictly isolated) |
| 13 | Duty Balance Ledger | Sec 8.4 | `src/domain/balance.ts`, `duty_balance_ledgers` | Implemented | Unit + DB Integration |
| 14 | Automatic Roster Generation | Sec 10 | `src/domain/roster-generation.ts`, `/api/admin/rosters` | Implemented | Unit + DB Integration + E2E |
| 15 | Smart Shuffle | Sec 11 | `src/domain/shuffle.ts`, `/api/admin/rosters/shuffle` | Implemented | Unit + E2E (Preview & Apply) |
| 16 | Manual Roster Editing | Sec 11 | `/api/admin/rosters/edit`, Admin Roster Modal | Implemented | Build + API Validation |
| 17 | Assignment Locking | Sec 11 | `is_locked`, `shuffle.ts`, `roster-generation.ts` | Implemented | Unit (Locked preserved in Shuffle) |
| 18 | Undo / Redo | Sec 11 | `AdminDashboardClient.tsx` (`undoStack` / `redoStack`) | Implemented | Typecheck + Build |
| 19 | Master Roster (Draft, Approve, Immutable, Revision) | Sec 12.1 | `0002_rls_and_security.sql`, `pglite-repo.ts`, `supabase-repo.ts` | Implemented | DB Integration + E2E |
| 20 | Running Roster (Operational, Versioned, Comparison) | Sec 12.2-12.4 | `roster_versions`, `src/domain/comparison.ts` | Implemented | Unit + DB Integration + E2E |
| 21 | Revision History | Sec 12.1, 12.2 | `createMasterRevision`, `roster_versions` | Implemented | DB Integration |
| 22 | Duty Exchange / Replacement | Sec 13 | `src/domain/availability.ts`, `/api/admin/rosters/exchange` | Implemented | Unit (incl. Double Duty confirmation) |
| 23 | Employee Profile | Sec 14.2 | `src/components/PublicRosterClient.tsx` | Implemented | E2E (Profile + Free Days) |
| 24 | Availability Suggestion | Sec 14.4 | `src/domain/availability.ts`, Admin Exchange Tab | Implemented | Unit (Off > D/o priority) |
| 25 | Admin Dashboard | Sec 15 | `src/app/admin/page.tsx`, `AdminDashboardClient.tsx` | Implemented | E2E + Auth Gate |
| 26 | Public Roster Interface | Sec 14.1, 14.3 | `src/app/page.tsx`, `/api/public/roster` | Implemented | E2E (Desktop + Mobile) |
| 27 | Excel Export | Sec 16 | `src/domain/reports.ts`, `/api/exports/roster?format=xlsx` | Implemented | DB Integration + E2E (`PK` xlsx verified) |
| 28 | PDF Export | Sec 16 | `src/domain/reports.ts`, `/api/exports/roster?format=pdf` | Implemented | DB Integration + E2E (`%PDF-` verified) |
| 29 | Audit Log | Sec 17.3 | `audit_logs`, `/api/admin/audit` | Implemented | DB Integration + E2E (401 unauth) |
| 30 | Backup & Recovery | Sec 17.4 | `exportFullBackup`, `/api/admin/backup` | Implemented | DB Integration + E2E (401 unauth) |
| 31 | Validation & Conflict Detection | Sec 10.2, 11, 13 | `src/domain/validation.ts` | Implemented | Unit (All hard rules verified) |

## 2. Locked Business Rules (Section 24)

All 18 locked rules are implemented in the domain layer and enforced in PostgreSQL schema/RLS/triggers (`supabase/migrations/0001_initial_schema.sql` & `0002_rls_and_security.sql`).

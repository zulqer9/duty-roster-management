# Requirements Traceability Matrix

Source of Truth: `MASTER_BUSINESS_REQUIREMENTS.md` (Version 2.0, Locked).
Process Authority: `AI_DEVELOPMENT_BLUEPRINT.md`.

## 1. Core Feature Traceability (31 Required Features)

| # | Feature | MBR Ref | Module | Implementation Status | Test Coverage |
|---|---|---|---|---|---|
| 1 | Organization Configuration | Sec 2.1, 5.2, 25 | `organization` | Pending | Planned |
| 2 | Employee Management | Sec 3 | `employees` | Pending | Planned |
| 3 | Calendar Management | Sec 4.1 | `calendar` | Pending | Planned |
| 4 | Government Holiday Management | Sec 4.2, 4.3 | `holidays` | Pending | Planned |
| 5 | Shift & Staffing Configuration | Sec 5 | `shifts` | Pending | Planned |
| 6 | Leave Management | Sec 6.1-6.4 | `leave` | Pending | Planned |
| 7 | Training Management | Sec 6.5 | `training` | Pending | Planned |
| 8 | Night Duty Allocation | Sec 7 | `night-duty` | Pending | Planned |
| 9 | General Duty Allocation | Sec 9 | `general-duty` | Pending | Planned |
| 10 | Monthly D/o Management | Sec 8.1 | `day-off` | Pending | Planned |
| 11 | N/o Management | Sec 8.3 | `day-off` | Pending | Planned |
| 12 | Personal Reserved D/o Management | Sec 8.2 | `day-off` / `balance` | Pending | Planned |
| 13 | Duty Balance Ledger | Sec 8.4 | `balance` | Pending | Planned |
| 14 | Automatic Roster Generation | Sec 10 | `roster-generation` | Pending | Planned |
| 15 | Smart Shuffle | Sec 11 | `shuffle` | Pending | Planned |
| 16 | Manual Roster Editing | Sec 11 | `roster-generation` / `running-roster` | Pending | Planned |
| 17 | Assignment Locking | Sec 11 | `shuffle` / `roster-generation` | Pending | Planned |
| 18 | Undo / Redo | Sec 11 | `roster-generation` (client/state stack) | Pending | Planned |
| 19 | Master Roster (Draft, Approve, Immutable, Revision) | Sec 12.1 | `master-roster` | Pending | Planned |
| 20 | Running Roster (Operational, Versioned, Comparison) | Sec 12.2-12.4 | `running-roster` | Pending | Planned |
| 21 | Revision History | Sec 12.1, 12.2 | `master-roster` / `running-roster` | Pending | Planned |
| 22 | Duty Exchange / Replacement | Sec 13 | `exchange` | Pending | Planned |
| 23 | Employee Profile | Sec 14.2 | `public-ui` / `employees` | Pending | Planned |
| 24 | Availability Suggestion | Sec 14.4 | `availability` | Pending | Planned |
| 25 | Admin Dashboard | Sec 15 | `admin-ui` | Pending | Planned |
| 26 | Public Roster Interface | Sec 14.1, 14.3 | `public-ui` | Pending | Planned |
| 27 | Excel Export | Sec 16 | `reports` | Pending | Planned |
| 28 | PDF Export | Sec 16 | `reports` | Pending | Planned |
| 29 | Audit Log | Sec 17.3 | `audit` | Pending | Planned |
| 30 | Backup & Recovery | Sec 17.4 | `backup` | Pending | Planned |
| 31 | Validation & Conflict Detection | Sec 10.2, 11, 13 | `shared-validation` | Pending | Planned |

## 2. Locked Business Rules (Section 24)

1. Friday + Government Holiday on same date = 2 separate D/o entitlements.
2. Personal Reserved D/o must remain completely separate from Monthly D/o ledger.
3. Night Duty Formula = `(D * S) / E`.
4. Night Duty Allocation must be an integer per employee.
5. Night Staffing (`S`) is dynamic, NOT hardcoded to fixed 3.
6. If an employee does 1 extra Night Duty above standard in previous month, they MUST get 1 fewer in next month (unless impossible without breaking mandatory constraints, in which case show Conflict).
7. Long Leave employee excluded from that month's Night Duty allocation.
8. Short Leave inside Night Sequence triggers forward-shifting to next eligible employee, placing leave employee at end of sequence while preserving original sequence & history.
9. Mandatory sequence: `Night Duty -> N/o -> D/o`.
10. Public Viewer can view full roster and employee profiles without login.
11. Public Viewer is strictly read-only.
12. Public Viewer cannot submit exchange requests.
13. Only authenticated Admin can edit or manage anything.
14. Approved Master Roster is immutable (must create new Revision to change).
15. Running Roster is versioned with Master vs Running comparison.
16. Shuffle must never break any mandatory rule (must show failure reason if unable).
17. Historical data cannot be deleted (inactive employees preserved).
18. Critical changes recorded in Audit Log (actor, action, previous value, new value, timestamp, reason).

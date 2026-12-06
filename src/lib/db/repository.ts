import { ChangeHistoryItem } from '@/domain/comparison';
import {
  DutyBalanceLedger,
  Employee,
  GovernmentHoliday,
  LeaveAndTrainingRecord,
  OrganizationSettings,
  PublicEmployeeProfile,
  Roster,
  RosterAssignment,
} from '@/domain/types';

export interface AuditLogItem {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  previous_value: unknown;
  new_value: unknown;
  reason: string;
  created_at: string;
}

export interface RosterVersionItem {
  id: string;
  roster_id: string;
  version_number: number;
  snapshot_json: unknown;
  change_summary: string;
  created_by: string;
  created_at: string;
}

export interface PersonalReservedDoEntry {
  id: string;
  employee_id: string;
  delta: number;
  balance_after: number;
  entry_type: 'initial' | 'manual_credit' | 'manual_debit' | 'adjustment';
  reason: string;
  recorded_by: string;
  created_at: string;
}

export interface BackupBundle {
  exportedAt: string;
  version: string;
  organizationSettings: OrganizationSettings | null;
  employees: Employee[];
  holidays: GovernmentHoliday[];
  leaveRecords: LeaveAndTrainingRecord[];
  rosters: Roster[];
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  reservedDoLedger: PersonalReservedDoEntry[];
  changeHistory: ChangeHistoryItem[];
  auditLogs: AuditLogItem[];
}

export interface RosterRepository {
  healthCheck(): Promise<{ ok: boolean; driver: 'supabase' | 'pglite' }>;

  // Organization Settings
  getSettings(): Promise<OrganizationSettings>;
  updateSettings(
    patch: Partial<OrganizationSettings>,
    actorEmail: string
  ): Promise<OrganizationSettings>;

  // Employees (never deleted; public projection hides admin_notes)
  listPublicEmployees(): Promise<PublicEmployeeProfile[]>;
  listAdminEmployees(): Promise<Employee[]>;
  createEmployee(
    emp: Omit<Employee, 'id'>,
    actorEmail: string
  ): Promise<Employee>;
  updateEmployee(
    id: string,
    patch: Partial<Employee>,
    actorEmail: string
  ): Promise<Employee>;

  // Government Holidays
  listHolidays(): Promise<GovernmentHoliday[]>;
  createHoliday(
    h: Omit<GovernmentHoliday, 'id'>,
    actorEmail: string
  ): Promise<GovernmentHoliday>;
  deleteHoliday(id: string, actorEmail: string): Promise<void>;

  // Leave & Training
  listLeaveRecords(): Promise<LeaveAndTrainingRecord[]>;
  createLeaveRecord(
    rec: Omit<LeaveAndTrainingRecord, 'id'>,
    actorEmail: string
  ): Promise<LeaveAndTrainingRecord>;
  deleteLeaveRecord(id: string, actorEmail: string): Promise<void>;

  // Rosters & Assignments
  listRosters(year?: number, month?: number, includeDrafts?: boolean): Promise<Roster[]>;
  getRosterById(id: string, includeDrafts?: boolean): Promise<Roster | null>;
  getAssignments(rosterId: string): Promise<RosterAssignment[]>;
  saveDraftRoster(params: {
    roster: Omit<Roster, 'id' | 'approved_at' | 'approved_by'>;
    assignments: RosterAssignment[];
    balances: DutyBalanceLedger[];
    actorEmail: string;
  }): Promise<Roster>;
  replaceAssignments(
    rosterId: string,
    assignments: RosterAssignment[],
    balances: DutyBalanceLedger[],
    actorEmail: string,
    actionSummary: string
  ): Promise<void>;
  approveMasterRoster(rosterId: string, actorEmail: string): Promise<{
    approvedMaster: Roster;
    runningRoster: Roster;
  }>;
  createMasterRevision(year: number, month: number, actorEmail: string): Promise<Roster>;

  // Change History & Versions
  listChangeHistory(rosterId: string): Promise<ChangeHistoryItem[]>;
  recordChangeHistory(
    entry: Omit<ChangeHistoryItem, 'id' | 'changed_at'>
  ): Promise<ChangeHistoryItem>;
  listRosterVersions(rosterId: string): Promise<RosterVersionItem[]>;

  // Balances & Personal Reserved D/o (Strictly separate)
  listBalances(year: number, month: number): Promise<DutyBalanceLedger[]>;
  listReservedDoLedger(employeeId?: string): Promise<PersonalReservedDoEntry[]>;
  adjustPersonalReservedDo(params: {
    employeeId: string;
    delta: number;
    entryType: 'manual_credit' | 'manual_debit' | 'adjustment';
    reason: string;
    actorEmail: string;
  }): Promise<PersonalReservedDoEntry>;

  // Audit Log (Admin-only)
  listAuditLogs(limit?: number): Promise<AuditLogItem[]>;
  addAuditLog(entry: Omit<AuditLogItem, 'id' | 'created_at'>): Promise<void>;

  // Backup & Recovery
  exportFullBackup(): Promise<BackupBundle>;
}

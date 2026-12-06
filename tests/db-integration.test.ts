import { describe, expect, it } from 'vitest';
import { buildMonthCalendar } from '@/domain/calendar';
import { buildRosterExcelBuffer, buildRosterPdfBuffer } from '@/domain/reports';
import { generateMonthlyRoster } from '@/domain/roster-generation';
import { PgliteRosterRepository } from '@/lib/db/pglite-repo';

describe('PostgreSQL Schema, Immutability, Ledgers & Export Integration (PGlite)', () => {
  it('runs migrations, generates draft, enforces Master immutability, separates Reserved D/o, and exports Excel/PDF', async () => {
    const repo = new PgliteRosterRepository();
    const health = await repo.healthCheck();
    expect(health.ok).toBe(true);

    const settings = await repo.getSettings();
    const employees = await repo.listAdminEmployees();
    const holidays = await repo.listHolidays();
    const leaveRecords = await repo.listLeaveRecords();

    // Seed has 22 active employees and 1 inactive (EMP-023)
    expect(employees.filter((e) => e.is_active)).toHaveLength(22);
    expect(employees.some((e) => !e.is_active)).toBe(true);

    // Public employee view must never contain admin_notes
    const publicProfiles = await repo.listPublicEmployees();
    expect((publicProfiles[0] as unknown as Record<string, unknown>).admin_notes).toBeUndefined();

    const generated = generateMonthlyRoster({
      year: 2026,
      month: 12,
      employees,
      holidays,
      leaveRecords,
      settings,
    });
    expect(generated.validation.isValid).toBe(true);

    const draft = await repo.saveDraftRoster({
      roster: {
        year: 2026,
        month: 12,
        roster_type: 'master',
        status: 'draft',
        revision_number: 1,
        parent_master_id: null,
        morning_staffing: generated.morningStaffing,
        evening_staffing: generated.eveningStaffing,
        night_staffing_selected: generated.nightStaffingSelected,
        night_formula_n: generated.nightDiagnostics.formulaN,
        eligible_night_count: generated.nightDiagnostics.eligibleEmployeeCount,
        validation_summary: generated.validation,
      },
      assignments: generated.assignments,
      balances: generated.balances,
      actorEmail: 'admin@test.local',
    });

    const { approvedMaster, runningRoster } = await repo.approveMasterRoster(
      draft.id,
      'admin@test.local'
    );
    expect(approvedMaster.status).toBe('approved');
    expect(runningRoster.status).toBe('active');
    expect(runningRoster.parent_master_id).toBe(approvedMaster.id);

    // Attempting to overwrite Approved Master must throw immutability error!
    await expect(
      repo.replaceAssignments(
        approvedMaster.id,
        generated.assignments,
        generated.balances,
        'admin@test.local',
        'Illegal edit'
      )
    ).rejects.toThrow(/immutable/i);

    // Creating a new revision succeeds cleanly without touching Approved Master Rev 1
    const rev2 = await repo.createMasterRevision(2026, 12, 'admin@test.local');
    expect(rev2.revision_number).toBe(2);
    expect(rev2.status).toBe('draft');

    // Personal Reserved D/o adjustment remains completely separate from Monthly D/o
    const targetEmp = employees[0];
    const monthlyBefore = await repo.listBalances(2026, 12);
    const empMonthlyBefore = monthlyBefore.find((b) => b.employee_id === targetEmp.id)!;

    const reservedEntry = await repo.adjustPersonalReservedDo({
      employeeId: targetEmp.id,
      delta: 2,
      entryType: 'manual_credit',
      reason: 'Special weekend overtime credit',
      actorEmail: 'admin@test.local',
    });
    expect(reservedEntry.balance_after).toBe(targetEmp.personal_reserved_do_balance + 2);

    const monthlyAfter = await repo.listBalances(2026, 12);
    const empMonthlyAfter = monthlyAfter.find((b) => b.employee_id === targetEmp.id)!;
    expect(empMonthlyAfter.monthly_do_entitlement).toBe(empMonthlyBefore.monthly_do_entitlement);

    // Exports: Excel (.xlsx) and PDF (.pdf)
    const cal = buildMonthCalendar(2026, 12, holidays);
    const runAssigns = await repo.getAssignments(runningRoster.id);
    const xlsxBuf = await buildRosterExcelBuffer({
      roster: runningRoster,
      calendar: cal,
      employees,
      assignments: runAssigns,
      balances: monthlyAfter,
      leaveRecords,
    });
    expect(xlsxBuf.subarray(0, 2).toString()).toBe('PK'); // Valid ZIP/XLSX container

    const pdfBuf = buildRosterPdfBuffer({
      roster: runningRoster,
      calendar: cal,
      employees,
      assignments: runAssigns,
      balances: monthlyAfter,
    });
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');

    // Backup bundle & Audit logs
    const backup = await repo.exportFullBackup();
    expect(backup.employees.length).toBeGreaterThanOrEqual(23);
    expect(backup.rosters.length).toBeGreaterThanOrEqual(3);
    const logs = await repo.listAuditLogs(20);
    expect(logs.some((l) => l.action === 'APPROVE_MASTER_ROSTER')).toBe(true);
  });
});

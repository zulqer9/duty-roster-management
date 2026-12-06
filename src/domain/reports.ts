import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MasterVsRunningDiffRow, ChangeHistoryItem } from './comparison';
import {
  DutyBalanceLedger,
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  Roster,
  RosterAssignment,
  SHIFT_BENGALI_CODES,
} from './types';

function formatShiftForCell(a?: RosterAssignment): string {
  if (!a) return '-';
  const base = SHIFT_BENGALI_CODES[a.shift_code] ?? a.shift_code;
  if (a.is_double_duty && a.secondary_shift_code) {
    return `${base}+${SHIFT_BENGALI_CODES[a.secondary_shift_code]}`;
  }
  return base;
}

function formatShiftAsciiForPdf(a?: RosterAssignment): string {
  if (!a) return '-';
  const map: Record<string, string> = {
    M: 'M',
    E: 'E',
    N: 'N',
    NO: 'N/o',
    DO: 'D/o',
    OFF: 'Off',
    LEAVE: 'Lv',
    TRAINING: 'Tr',
  };
  const base = map[a.shift_code] ?? a.shift_code;
  if (a.is_double_duty && a.secondary_shift_code) {
    return `${base}+${map[a.secondary_shift_code]}`;
  }
  return base;
}

/**
 * Generates an office-ready, multi-sheet Excel (.xlsx) workbook covering:
 * - Roster Matrix (Master or Running)
 * - Night Duty & Balance Summary
 * - D/o Balance & Personal Reserved D/o (separate!)
 * - Leave / Training Report
 * - Master vs Running Comparison & Change History
 */
export async function buildRosterExcelBuffer(params: {
  roster: Roster;
  calendar: MonthCalendarSummary;
  employees: Employee[];
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  leaveRecords: LeaveAndTrainingRecord[];
  masterVsRunningDiffs?: MasterVsRunningDiffRow[];
  changeHistory?: ChangeHistoryItem[];
}): Promise<Buffer> {
  const {
    roster,
    calendar,
    employees,
    assignments,
    balances,
    leaveRecords,
    masterVsRunningDiffs = [],
    changeHistory = [],
  } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Duty Roster Management System';
  wb.created = new Date();

  const titleLabel = roster.roster_type === 'master' ? 'Master Roster' : 'Running Roster';
  const assignMap = new Map(assignments.map((a) => [`${a.employee_id}|${a.duty_date}`, a]));
  const balanceMap = new Map(balances.map((b) => [b.employee_id, b]));
  const activeEmployees = employees.filter((e) => e.is_active);

  // Sheet 1: Monthly Roster Matrix
  const ws = wb.addWorksheet(`${titleLabel} ${roster.year}-${String(roster.month).padStart(2, '0')}`, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const headerRow = [
    'Emp ID',
    'Employee Name',
    'Designation',
    ...calendar.days.map((d) => `${d.dayOfMonth} (${d.weekdayName}${d.isGovernmentHoliday ? '*' : ''})`),
    'স (M)',
    'বি (E)',
    'রা (N)',
    'D/o',
  ];

  ws.addRow([`${titleLabel} — ${roster.year}-${String(roster.month).padStart(2, '0')} (Rev ${roster.revision_number}, Status: ${roster.status})`]);
  ws.addRow([
    `Night Formula: N = (${calendar.totalDays} × ${roster.night_staffing_selected}) ÷ ${roster.eligible_night_count} = ${roster.night_formula_n ?? '-'} | Monthly D/o Entitlement: ${calendar.totalMonthlyDoEntitlement} (Fridays: ${calendar.fridaysCount} + Holidays: ${calendar.governmentHolidaysCount})`,
  ]);
  const hdr = ws.addRow(headerRow);
  hdr.font = { bold: true };
  hdr.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  for (const emp of activeEmployees) {
    const b = balanceMap.get(emp.id);
    const rowValues = [
      emp.employee_code,
      emp.name,
      emp.designation,
      ...calendar.days.map((d) => formatShiftForCell(assignMap.get(`${emp.id}|${d.date}`))),
      b?.morning_duty_count ?? 0,
      b?.evening_duty_count ?? 0,
      b?.night_duty_actual ?? 0,
      b?.actual_monthly_do ?? 0,
    ];
    const r = ws.addRow(rowValues);
    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });
  }
  ws.getColumn(1).width = 12;
  ws.getColumn(2).width = 22;
  ws.getColumn(3).width = 18;

  // Sheet 2: Night Duty & D/o Balance Report (Personal Reserved D/o kept in separate column/ledger)
  const wsBal = wb.addWorksheet('Balance & Night Distribution');
  wsBal.addRow([
    'Emp ID',
    'Name',
    'Monthly D/o Entitlement',
    'Actual Monthly D/o',
    'Monthly D/o Carry Forward',
    'Personal Reserved D/o (Separate)',
    'Night Standard',
    'Night Actual',
    'Next Month Night Adj',
    'Morning (স)',
    'Evening (বি)',
    'General Total',
  ]).font = { bold: true };

  for (const emp of activeEmployees) {
    const b = balanceMap.get(emp.id);
    wsBal.addRow([
      emp.employee_code,
      emp.name,
      b?.monthly_do_entitlement ?? calendar.totalMonthlyDoEntitlement,
      b?.actual_monthly_do ?? 0,
      b?.monthly_do_carry_forward ?? 0,
      emp.personal_reserved_do_balance,
      b?.night_duty_standard ?? 0,
      b?.night_duty_actual ?? 0,
      b?.next_month_night_adjustment ?? 0,
      b?.morning_duty_count ?? 0,
      b?.evening_duty_count ?? 0,
      b?.general_duty_count ?? 0,
    ]);
  }

  // Sheet 3: Leave & Training Report
  const wsLeave = wb.addWorksheet('Leave & Training');
  wsLeave.addRow(['Employee', 'Type', 'Start Date', 'End Date', 'Reason']).font = { bold: true };
  const empMap = new Map(employees.map((e) => [e.id, e]));
  for (const lr of leaveRecords) {
    const emp = empMap.get(lr.employee_id);
    wsLeave.addRow([
      emp ? `${emp.employee_code} - ${emp.name}` : lr.employee_id,
      lr.record_type,
      lr.start_date,
      lr.end_date,
      lr.reason,
    ]);
  }

  // Sheet 4: Master vs Running & Change History
  const wsDiff = wb.addWorksheet('Master vs Running & History');
  wsDiff.addRow(['Master vs Running Comparison']).font = { bold: true };
  wsDiff.addRow([
    'Emp ID',
    'Employee',
    'Date',
    'Original (Master)',
    'Updated (Running)',
    'Reason',
    'Changed By',
    'Timestamp',
  ]).font = { bold: true };
  for (const d of masterVsRunningDiffs) {
    wsDiff.addRow([
      d.employeeCode,
      d.employeeName,
      d.date,
      d.originalAssignment,
      d.isDoubleDuty && d.secondaryShift ? `${d.updatedAssignment}+${d.secondaryShift}` : d.updatedAssignment,
      d.changeReason,
      d.changedBy,
      d.timestamp,
    ]);
  }
  wsDiff.addRow([]);
  wsDiff.addRow(['Change History Log']).font = { bold: true };
  wsDiff.addRow(['Date', 'Type', 'Employee', 'Original', 'Updated', 'Emergency?', 'Reason', 'Actor', 'Timestamp']).font = { bold: true };
  for (const h of changeHistory) {
    const emp = empMap.get(h.employee_id);
    wsDiff.addRow([
      h.duty_date,
      h.change_type,
      emp?.name ?? h.employee_id,
      h.original_shift,
      h.updated_shift,
      h.is_same_day_emergency ? 'YES' : 'No',
      h.reason,
      h.changed_by,
      h.changed_at,
    ]);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Generates a clean print-friendly Landscape PDF report via jsPDF + autotable.
 * (Uses ASCII shift legend M=Morning/স, E=Evening/বি, N=Night/রা for universal PDF font compatibility,
 * while the browser Print View preserves native Bengali glyphs.)
 */
export function buildRosterPdfBuffer(params: {
  roster: Roster;
  calendar: MonthCalendarSummary;
  employees: Employee[];
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  reportScope?: 'roster' | 'balance' | 'daily' | 'comparison';
  dailyDate?: string;
  masterVsRunningDiffs?: MasterVsRunningDiffRow[];
}): Buffer {
  const {
    roster,
    calendar,
    employees,
    assignments,
    balances,
    reportScope = 'roster',
    dailyDate,
    masterVsRunningDiffs = [],
  } = params;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const titleLabel = roster.roster_type === 'master' ? 'Master Duty Roster' : 'Running Duty Roster';
  const periodLabel = `${roster.year}-${String(roster.month).padStart(2, '0')}`;

  doc.setFontSize(13);
  doc.text(`${titleLabel} (${periodLabel}) - Rev ${roster.revision_number} [${roster.status.toUpperCase()}]`, 28, 28);
  doc.setFontSize(8.5);
  doc.text(
    `Legend: M=Morning | E=Evening | N=Night | N/o=Night Off | D/o=Day Off | Off=Free | Lv=Leave | Tr=Training | D/o Entitled: ${calendar.totalMonthlyDoEntitlement}`,
    28,
    43
  );

  const assignMap = new Map(assignments.map((a) => [`${a.employee_id}|${a.duty_date}`, a]));
  const balanceMap = new Map(balances.map((b) => [b.employee_id, b]));
  const activeEmployees = employees.filter((e) => e.is_active);

  if (reportScope === 'daily' && dailyDate) {
    const rows = activeEmployees.map((emp) => {
      const a = assignMap.get(`${emp.id}|${dailyDate}`);
      return [emp.employee_code, emp.name, emp.designation, dailyDate, formatShiftAsciiForPdf(a)];
    });
    autoTable(doc, {
      startY: 56,
      head: [['Emp ID', 'Employee Name', 'Designation', 'Date', 'Shift']],
      body: rows,
      styles: { fontSize: 8 },
    });
  } else if (reportScope === 'balance') {
    const rows = activeEmployees.map((emp) => {
      const b = balanceMap.get(emp.id);
      return [
        emp.employee_code,
        emp.name,
        b?.monthly_do_entitlement ?? calendar.totalMonthlyDoEntitlement,
        b?.actual_monthly_do ?? 0,
        b?.monthly_do_carry_forward ?? 0,
        emp.personal_reserved_do_balance,
        b?.night_duty_standard ?? 0,
        b?.night_duty_actual ?? 0,
        b?.next_month_night_adjustment ?? 0,
        b?.morning_duty_count ?? 0,
        b?.evening_duty_count ?? 0,
      ];
    });
    autoTable(doc, {
      startY: 56,
      head: [
        [
          'Emp ID',
          'Name',
          'D/o Ent.',
          'D/o Act.',
          'D/o Carry',
          'Reserved D/o',
          'N Std',
          'N Act',
          'Next N Adj',
          'M',
          'E',
        ],
      ],
      body: rows,
      styles: { fontSize: 8 },
    });
  } else if (reportScope === 'comparison') {
    const rows = masterVsRunningDiffs.map((d) => [
      d.employeeCode,
      d.employeeName,
      d.date,
      d.originalAssignment,
      d.updatedAssignment,
      d.changeReason,
      d.changedBy,
      d.timestamp,
    ]);
    autoTable(doc, {
      startY: 56,
      head: [['Emp ID', 'Employee', 'Date', 'Master', 'Running', 'Reason', 'By', 'Time']],
      body: rows.length > 0 ? rows : [['-', 'No differences from Approved Master', '-', '-', '-', '-', '-', '-']],
      styles: { fontSize: 8 },
    });
  } else {
    // Full Monthly Matrix
    const head = [
      'ID',
      'Name',
      ...calendar.days.map((d) => String(d.dayOfMonth)),
      'M',
      'E',
      'N',
      'D/o',
    ];
    const body = activeEmployees.map((emp) => {
      const b = balanceMap.get(emp.id);
      return [
        emp.employee_code,
        emp.name.slice(0, 16),
        ...calendar.days.map((d) => formatShiftAsciiForPdf(assignMap.get(`${emp.id}|${d.date}`))),
        String(b?.morning_duty_count ?? 0),
        String(b?.evening_duty_count ?? 0),
        String(b?.night_duty_actual ?? 0),
        String(b?.actual_monthly_do ?? 0),
      ];
    });
    autoTable(doc, {
      startY: 56,
      head: [head],
      body,
      styles: { fontSize: 6.2, cellPadding: 2, halign: 'center' },
      columnStyles: {
        0: { halign: 'left', cellWidth: 38 },
        1: { halign: 'left', cellWidth: 70 },
      },
    });
  }

  return Buffer.from(doc.output('arraybuffer'));
}

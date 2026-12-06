'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  DatabaseBackup,
  FileSpreadsheet,
  History,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Undo2,
  Redo2,
  Users,
} from 'lucide-react';
import { EmployeeDateStatus } from '@/domain/availability';
import { ChangeHistoryItem, MasterVsRunningDiffRow } from '@/domain/comparison';
import {
  DutyBalanceLedger,
  Employee,
  GovernmentHoliday,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  OrganizationSettings,
  Roster,
  RosterAssignment,
  ShiftCode,
} from '@/domain/types';
import { AuditLogItem, PersonalReservedDoEntry, RosterVersionItem } from '@/lib/db/repository';
import { ShiftBadge } from './ShiftBadge';

type AdminTab = 'overview' | 'roster' | 'exchange' | 'employees' | 'calendar' | 'settings';

interface UndoStackItem {
  employeeId: string;
  dutyDate: string;
  beforeShift: ShiftCode;
  afterShift: ShiftCode;
  beforeLocked: boolean;
  afterLocked: boolean;
}

interface RosterDetailsPayload {
  roster: Roster;
  calendar: MonthCalendarSummary;
  employees: Employee[];
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  changeHistory: ChangeHistoryItem[];
  versions: RosterVersionItem[];
  masterVsRunningDiffs: MasterVsRunningDiffRow[];
  dateStatus: {
    date: string;
    statuses: EmployeeDateStatus[];
    suggestedReplacements: EmployeeDateStatus[];
  };
}

export function AdminDashboardClient({
  adminEmail,
  initialSettings,
  initialEmployees,
  initialHolidays,
  initialLeaveRecords,
  initialRosters,
  initialAuditLogs,
  initialReservedLedger,
}: {
  adminEmail: string;
  initialSettings: OrganizationSettings;
  initialEmployees: Employee[];
  initialHolidays: GovernmentHoliday[];
  initialLeaveRecords: LeaveAndTrainingRecord[];
  initialRosters: Roster[];
  initialAuditLogs: AuditLogItem[];
  initialReservedLedger: PersonalReservedDoEntry[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [settings, setSettings] = useState<OrganizationSettings>(initialSettings);
  const [employees, setEmployees] = useState<Employee[]>(initialEmployees);
  const [holidays, setHolidays] = useState<GovernmentHoliday[]>(initialHolidays);
  const [leaveRecords, setLeaveRecords] = useState<LeaveAndTrainingRecord[]>(initialLeaveRecords);
  const [rosters, setRosters] = useState<Roster[]>(initialRosters);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>(initialAuditLogs);
  const [reservedLedger, setReservedLedger] =
    useState<PersonalReservedDoEntry[]>(initialReservedLedger);

  const now = new Date();
  const [year, setYear] = useState<number>(initialRosters[0]?.year ?? now.getUTCFullYear());
  const [month, setMonth] = useState<number>(initialRosters[0]?.month ?? now.getUTCMonth() + 1);
  const [selectedRosterId, setSelectedRosterId] = useState<string>(initialRosters[0]?.id ?? '');
  const [rosterDetails, setRosterDetails] = useState<RosterDetailsPayload | null>(null);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Undo/Redo stack for manual edits
  const [undoStack, setUndoStack] = useState<UndoStackItem[]>([]);
  const [redoStack, setRedoStack] = useState<UndoStackItem[]>([]);

  // Manual edit modal state
  const [editingCell, setEditingCell] = useState<{
    employeeId: string;
    employeeName: string;
    dutyDate: string;
    shiftCode: ShiftCode;
    isLocked: boolean;
  } | null>(null);
  const [editShift, setEditShift] = useState<ShiftCode>('M');
  const [editLocked, setEditLocked] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [editEmergency, setEditEmergency] = useState(false);

  // Shuffle state
  const [shuffleMode, setShuffleMode] = useState<'all' | 'employee' | 'date' | 'shift' | 'date_range'>('all');
  const [shuffleEmpId, setShuffleEmpId] = useState('');
  const [shuffleDate, setShuffleDate] = useState('');
  const [shuffleShift, setShuffleShift] = useState<'M' | 'E'>('M');
  const [shuffleStart, setShuffleStart] = useState('');
  const [shuffleEnd, setShuffleEnd] = useState('');
  const [shufflePreview, setShufflePreview] = useState<{
    success: boolean;
    failureReason: string | null;
    diffs: Array<{
      employeeId: string;
      employeeName: string;
      date: string;
      beforeShift: ShiftCode;
      afterShift: ShiftCode;
    }>;
  } | null>(null);

  // Exchange state
  const [exDate, setExDate] = useState('');
  const [exOrigEmpId, setExOrigEmpId] = useState('');
  const [exReplEmpId, setExReplEmpId] = useState('');
  const [exReason, setExReason] = useState('');
  const [exEmergency, setExEmergency] = useState(false);
  const [doubleDutyWarning, setDoubleDutyWarning] = useState<string | null>(null);

  // Forms: Employee, Reserved D/o, Holiday, Leave
  const [newEmp, setNewEmp] = useState({
    employee_code: '',
    name: '',
    designation: 'Operator',
    department: 'Operations',
    night_eligible: true,
    duty_eligible: true,
    night_sequence_order: initialEmployees.length + 1,
  });
  const [resDoForm, setResDoForm] = useState({
    employeeId: initialEmployees[0]?.id ?? '',
    delta: 1,
    entryType: 'manual_credit' as 'manual_credit' | 'manual_debit' | 'adjustment',
    reason: '',
  });
  const [newHoliday, setNewHoliday] = useState({ holiday_date: '', title: '', description: '' });
  const [newLeave, setNewLeave] = useState({
    employee_id: initialEmployees[0]?.id ?? '',
    record_type: 'short_leave' as LeaveAndTrainingRecord['record_type'],
    start_date: '',
    end_date: '',
    reason: '',
  });

  const loadRosterDetails = useCallback(async (id: string, inspectDate?: string) => {
    if (!id) {
      setRosterDetails(null);
      return;
    }
    const qs = inspectDate ? `?date=${encodeURIComponent(inspectDate)}` : '';
    const res = await fetch(`/api/admin/rosters/${id}/details${qs}`);
    if (res.ok) {
      const json: RosterDetailsPayload = await res.json();
      setRosterDetails(json);
      setExDate((prev) => prev || json.dateStatus.date);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const [rRes, eRes, hRes, lRes, aRes, resDoRes, sRes] = await Promise.all([
      fetch('/api/admin/rosters'),
      fetch('/api/admin/employees'),
      fetch('/api/admin/holidays'),
      fetch('/api/admin/leave'),
      fetch('/api/admin/audit'),
      fetch('/api/admin/reserved-do'),
      fetch('/api/admin/settings'),
    ]);
    if (rRes.ok) {
      const rj = await rRes.json();
      setRosters(rj.rosters ?? []);
    }
    if (eRes.ok) setEmployees((await eRes.json()).employees ?? []);
    if (hRes.ok) setHolidays((await hRes.json()).holidays ?? []);
    if (lRes.ok) setLeaveRecords((await lRes.json()).records ?? []);
    if (aRes.ok) setAuditLogs((await aRes.json()).logs ?? []);
    if (resDoRes.ok) setReservedLedger((await resDoRes.json()).entries ?? []);
    if (sRes.ok) setSettings((await sRes.json()).settings);
  }, []);

  useEffect(() => {
    if (selectedRosterId) {
      loadRosterDetails(selectedRosterId);
    }
  }, [selectedRosterId, loadRosterDetails]);

  const activeEmployees = useMemo(() => employees.filter((e) => e.is_active), [employees]);
  const nightEligibleCount = useMemo(
    () => activeEmployees.filter((e) => e.duty_eligible && e.night_eligible).length,
    [activeEmployees]
  );

  const assignmentMap = useMemo(() => {
    const m = new Map<string, RosterAssignment>();
    for (const a of rosterDetails?.assignments ?? []) {
      m.set(`${a.employee_id}|${a.duty_date}`, a);
    }
    return m;
  }, [rosterDetails]);

  const balanceMap = useMemo(() => {
    const m = new Map<string, DutyBalanceLedger>();
    for (const b of rosterDetails?.balances ?? []) {
      m.set(b.employee_id, b);
    }
    return m;
  }, [rosterDetails]);

  async function handleGenerateDraft() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/rosters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, month }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Generation failed.' });
        return;
      }
      await refreshAll();
      setSelectedRosterId(data.roster.id);
      await loadRosterDetails(data.roster.id);
      setBanner({
        type: data.validation.isValid ? 'ok' : 'err',
        text: data.validation.isValid
          ? `Draft roster generated for ${year}-${month} (Dynamic Night S=${data.roster.night_staffing_selected}, N=${data.roster.night_formula_n}).`
          : `Draft generated with ${data.validation.errorCount} conflict(s). Review alerts below.`,
      });
      setTab('roster');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveMaster() {
    if (!rosterDetails?.roster) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/rosters/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rosterId: rosterDetails.roster.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Approval failed.' });
        return;
      }
      await refreshAll();
      setSelectedRosterId(data.runningRoster.id);
      await loadRosterDetails(data.runningRoster.id);
      setBanner({
        type: 'ok',
        text: 'Master Roster approved (Immutable) and Active Running Roster published!',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRevision() {
    if (!rosterDetails?.roster) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/rosters/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: rosterDetails.roster.year, month: rosterDetails.roster.month }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Revision creation failed.' });
        return;
      }
      await refreshAll();
      setSelectedRosterId(data.roster.id);
      await loadRosterDetails(data.roster.id);
      setBanner({ type: 'ok', text: `Created Draft Revision ${data.roster.revision_number}.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveManualEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCell || !rosterDetails?.roster) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/rosters/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rosterId: rosterDetails.roster.id,
          employeeId: editingCell.employeeId,
          dutyDate: editingCell.dutyDate,
          shiftCode: editShift,
          isLocked: editLocked,
          reason: editReason || 'Manual adjustment',
          isSameDayEmergency: editEmergency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Manual edit blocked by validation.' });
        return;
      }
      setUndoStack((prev) => [
        ...prev,
        {
          employeeId: editingCell.employeeId,
          dutyDate: editingCell.dutyDate,
          beforeShift: editingCell.shiftCode,
          afterShift: editShift,
          beforeLocked: editingCell.isLocked,
          afterLocked: editLocked,
        },
      ]);
      setRedoStack([]);
      setEditingCell(null);
      setEditReason('');
      await loadRosterDetails(rosterDetails.roster.id);
      setBanner({ type: 'ok', text: 'Manual roster edit saved and logged.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleUndo() {
    const last = undoStack[undoStack.length - 1];
    if (!last || !rosterDetails?.roster) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/rosters/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rosterId: rosterDetails.roster.id,
          employeeId: last.employeeId,
          dutyDate: last.dutyDate,
          shiftCode: last.beforeShift,
          isLocked: last.beforeLocked,
          reason: 'Undo previous manual edit',
        }),
      });
      if (res.ok) {
        setUndoStack((prev) => prev.slice(0, -1));
        setRedoStack((prev) => [...prev, last]);
        await loadRosterDetails(rosterDetails.roster.id);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRedo() {
    const last = redoStack[redoStack.length - 1];
    if (!last || !rosterDetails?.roster) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/rosters/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rosterId: rosterDetails.roster.id,
          employeeId: last.employeeId,
          dutyDate: last.dutyDate,
          shiftCode: last.afterShift,
          isLocked: last.afterLocked,
          reason: 'Redo manual edit',
        }),
      });
      if (res.ok) {
        setRedoStack((prev) => prev.slice(0, -1));
        setUndoStack((prev) => [...prev, last]);
        await loadRosterDetails(rosterDetails.roster.id);
      }
    } finally {
      setBusy(false);
    }
  }

  async function runShuffle(applyChanges: boolean) {
    if (!rosterDetails?.roster) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/rosters/shuffle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rosterId: rosterDetails.roster.id,
          mode: shuffleMode,
          employeeId: shuffleMode === 'employee' ? shuffleEmpId || activeEmployees[0]?.id : undefined,
          date: shuffleMode === 'date' ? shuffleDate || rosterDetails.calendar.days[0]?.date : undefined,
          shiftCode: shuffleMode === 'shift' ? shuffleShift : undefined,
          startDate: shuffleMode === 'date_range' ? shuffleStart : undefined,
          endDate: shuffleMode === 'date_range' ? shuffleEnd : undefined,
          applyChanges,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Shuffle failed.' });
        return;
      }
      setShufflePreview(data);
      if (!data.success) {
        setBanner({ type: 'err', text: data.failureReason ?? 'Shuffle blocked by mandatory rules.' });
      } else if (applyChanges) {
        setShufflePreview(null);
        await loadRosterDetails(rosterDetails.roster.id);
        setBanner({ type: 'ok', text: `Smart shuffle applied (${data.diffs.length} shifts updated).` });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExchange(confirmDoubleDuty = false) {
    if (!rosterDetails?.roster) return;
    setBusy(true);
    setDoubleDutyWarning(null);
    try {
      const res = await fetch('/api/admin/rosters/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rosterId: rosterDetails.roster.id,
          dutyDate: exDate,
          originalEmployeeId: exOrigEmpId,
          replacementEmployeeId: exReplEmpId,
          reason: exReason,
          isSameDayEmergency: exEmergency,
          confirmDoubleDuty,
        }),
      });
      const data = await res.json();
      if (data.requiresDoubleDutyConfirmation) {
        setDoubleDutyWarning(data.warnings?.[0]?.message ?? 'Double Duty confirmation required.');
        return;
      }
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error ?? 'Replacement failed.' });
        return;
      }
      setExReason('');
      await loadRosterDetails(rosterDetails.roster.id, exDate);
      setBanner({ type: 'ok', text: 'Duty replacement applied and logged.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth', { method: 'DELETE' });
    router.push('/admin/login');
    router.refresh();
  }

  const isSelectedImmutable =
    rosterDetails?.roster.roster_type === 'master' &&
    rosterDetails.roster.status !== 'draft';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Header */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-emerald-400" />
            <div>
              <h1 className="text-base font-bold">Admin Control Panel — {settings.org_name}</h1>
              <p className="text-xs text-slate-300">Signed in as {adminEmail}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="rounded-md border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-800"
            >
              Public View
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 pb-2 text-xs font-semibold">
          {(
            [
              ['overview', 'Dashboard Overview'],
              ['roster', 'Roster Grid & Shuffle'],
              ['exchange', 'Exchange & Availability'],
              ['employees', 'Employees & Reserved D/o'],
              ['calendar', 'Holidays & Leave/Training'],
              ['settings', 'Settings, Audit & Backup'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 whitespace-nowrap ${
                tab === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5">
        {banner && (
          <div
            role="alert"
            className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm font-medium ${
              banner.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: DASHBOARD OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Active Employees</div>
                <div className="mt-1 text-2xl font-bold">{activeEmployees.length}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Total stored (with historical): {employees.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Night Duty Eligible</div>
                <div className="mt-1 text-2xl font-bold text-indigo-700">{nightEligibleCount}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Dynamic Night Bounds: {settings.night_staffing_min}–{settings.night_staffing_max}/night
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Default Shift Staffing</div>
                <div className="mt-1 text-lg font-bold">
                  স: {settings.default_morning_staffing} • বি: {settings.default_evening_staffing} • রা: Dynamic
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Master Deadline: Day {settings.master_deadline_day} of month
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Leave / Training Records</div>
                <div className="mt-1 text-2xl font-bold text-amber-700">{leaveRecords.length}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Government Holidays: {holidays.length}
                </div>
              </div>
            </div>

            {/* Quick Generate Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Generate Monthly Draft Roster</h2>
              <p className="mt-1 text-xs text-slate-500">
                Runs the 15-step rule engine: Calendar & overlapping Friday+Holiday check, Dynamic Night Staffing N=(D×S)÷E, Previous-Month -1 Adjustment, Short Leave Forward Shift, N/o → D/o, and Morning/Evening Balance.
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Year</label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="mt-1 w-28 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Month</label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        Month {m}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateDraft}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                  Generate Draft Roster
                </button>
              </div>
            </section>

            {/* Saved Rosters & Recent Activity */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-bold">Saved Rosters (Master & Running)</h3>
                <div className="mt-3 space-y-2">
                  {rosters.length === 0 && (
                    <p className="text-xs text-slate-500">No rosters generated yet.</p>
                  )}
                  {rosters.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold">
                          {r.year}-{String(r.month).padStart(2, '0')}
                        </span>{' '}
                        • {r.roster_type.toUpperCase()} Rev {r.revision_number} •{' '}
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            r.status === 'approved' || r.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.status === 'draft'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRosterId(r.id);
                            setTab('roster');
                          }}
                          className="rounded bg-slate-900 px-2.5 py-1 text-white hover:bg-slate-700"
                        >
                          Open
                        </button>
                        <a
                          href={`/api/exports/roster?rosterId=${r.id}&format=xlsx`}
                          className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
                        >
                          Excel
                        </a>
                        <a
                          href={`/api/exports/roster?rosterId=${r.id}&format=pdf`}
                          className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
                        >
                          PDF
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-bold">Recent Audit Activity</h3>
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
                  {auditLogs.slice(0, 10).map((log) => (
                    <div key={log.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                      <div className="font-semibold text-slate-800">
                        {log.action} <span className="text-slate-400">by {log.actor_id}</span>
                      </div>
                      <div className="text-slate-600">{log.reason}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: ROSTER GRID & SHUFFLE */}
        {tab === 'roster' && (
          <div className="space-y-5">
            {/* Roster Selector & Workflow Actions */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Active Roster Selector"
                  value={selectedRosterId}
                  onChange={(e) => setSelectedRosterId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
                >
                  <option value="">-- Select a Roster --</option>
                  {rosters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.year}-{String(r.month).padStart(2, '0')} | {r.roster_type.toUpperCase()} Rev{' '}
                      {r.revision_number} ({r.status})
                    </option>
                  ))}
                </select>

                {rosterDetails?.roster && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
                      Night S={rosterDetails.roster.night_staffing_selected} (N=
                      {rosterDetails.roster.night_formula_n})
                    </span>
                    {rosterDetails.roster.validation_summary.isValid ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Validated
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2.5 py-1 font-semibold text-rose-800">
                        <AlertTriangle className="h-3.5 w-3.5" />{' '}
                        {rosterDetails.roster.validation_summary.errorCount} Conflict(s)
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </button>
                )}
                {redoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRedo}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <Redo2 className="h-3.5 w-3.5" /> Redo
                  </button>
                )}

                {rosterDetails?.roster.roster_type === 'master' &&
                  rosterDetails.roster.status === 'draft' && (
                    <button
                      type="button"
                      disabled={busy || !rosterDetails.roster.validation_summary.isValid}
                      onClick={handleApproveMaster}
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Approve Master & Create Running Roster
                    </button>
                  )}

                {rosterDetails?.roster.roster_type === 'master' &&
                  rosterDetails.roster.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCreateRevision}
                      className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      Create New Master Revision
                    </button>
                  )}

                {rosterDetails?.roster && (
                  <>
                    <a
                      href={`/api/exports/roster?rosterId=${rosterDetails.roster.id}&format=xlsx`}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                      Excel
                    </a>
                    <a
                      href={`/api/exports/roster?rosterId=${rosterDetails.roster.id}&format=pdf`}
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
                    >
                      PDF
                    </a>
                  </>
                )}
              </div>
            </section>

            {/* Conflict Alerts */}
            {rosterDetails && !rosterDetails.roster.validation_summary.isValid && (
              <section className="rounded-xl border border-rose-300 bg-rose-50 p-4">
                <h3 className="text-xs font-bold text-rose-900">
                  Validation & Conflict Alerts
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-rose-800">
                  {rosterDetails.roster.validation_summary.conflicts.slice(0, 12).map((c, idx) => (
                    <li key={idx}>{c.message}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* Smart Shuffle Bar */}
            {rosterDetails && !isSelectedImmutable && (
              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Smart Shuffle Scope
                    </label>
                    <select
                      value={shuffleMode}
                      onChange={(e) =>
                        setShuffleMode(e.target.value as typeof shuffleMode)
                      }
                      className="mt-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="all">Shuffle All (General Duties)</option>
                      <option value="employee">Individual Employee</option>
                      <option value="date">Specific Date</option>
                      <option value="shift">Specific Shift (M / E)</option>
                      <option value="date_range">Date Range</option>
                    </select>
                  </div>

                  {shuffleMode === 'employee' && (
                    <select
                      value={shuffleEmpId}
                      onChange={(e) => setShuffleEmpId(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {shuffleMode === 'date' && (
                    <input
                      type="date"
                      value={shuffleDate}
                      onChange={(e) => setShuffleDate(e.target.value)}
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  )}

                  {shuffleMode === 'shift' && (
                    <select
                      value={shuffleShift}
                      onChange={(e) => setShuffleShift(e.target.value as 'M' | 'E')}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="M">Morning (স)</option>
                      <option value="E">Evening (বি)</option>
                    </select>
                  )}

                  {shuffleMode === 'date_range' && (
                    <>
                      <input
                        type="date"
                        value={shuffleStart}
                        onChange={(e) => setShuffleStart(e.target.value)}
                        className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="date"
                        value={shuffleEnd}
                        onChange={(e) => setShuffleEnd(e.target.value)}
                        className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runShuffle(false)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-600 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" /> Preview Shuffle
                  </button>

                  {shufflePreview?.success && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runShuffle(true)}
                      className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Apply {shufflePreview.diffs.length} Changes
                    </button>
                  )}
                </div>

                {shufflePreview && shufflePreview.diffs.length > 0 && (
                  <div className="mt-3 max-h-40 overflow-y-auto rounded border border-slate-200 bg-slate-50 p-2 text-xs">
                    <div className="mb-1 font-semibold">Before / After Preview:</div>
                    {shufflePreview.diffs.slice(0, 20).map((d, idx) => (
                      <div key={idx}>
                        {d.date} • {d.employeeName}: <strong>{d.beforeShift}</strong> →{' '}
                        <strong className="text-blue-700">{d.afterShift}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Roster Matrix */}
            {rosterDetails && (
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
                  {isSelectedImmutable
                    ? 'This Approved Master Roster is immutable. Switch to the Active Running Roster or create a New Revision to make edits.'
                    : 'Click any cell to manually edit shift, lock/unlock assignment, or record a change.'}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100">
                        <th className="sticky left-0 z-10 min-w-[160px] border-r border-slate-200 bg-slate-100 px-3 py-2">
                          Employee
                        </th>
                        {rosterDetails.calendar.days.map((d) => (
                          <th
                            key={d.date}
                            className={`border-r border-slate-200 px-1.5 py-1.5 text-center ${
                              d.isFriday || d.isGovernmentHoliday ? 'bg-emerald-50' : ''
                            }`}
                          >
                            <div>{d.dayOfMonth}</div>
                            <div className="text-[10px] text-slate-500">
                              {d.weekdayName.slice(0, 2)}
                            </div>
                          </th>
                        ))}
                        <th className="border-r px-2 py-2 text-center">স</th>
                        <th className="border-r px-2 py-2 text-center">বি</th>
                        <th className="border-r px-2 py-2 text-center">রা</th>
                        <th className="px-2 py-2 text-center">D/o</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeEmployees.map((emp) => {
                        const bal = balanceMap.get(emp.id);
                        return (
                          <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50">
                            <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-1.5">
                              <div className="font-semibold">{emp.name}</div>
                              <div className="text-[10px] text-slate-400">{emp.employee_code}</div>
                            </td>
                            {rosterDetails.calendar.days.map((d) => {
                              const a = assignmentMap.get(`${emp.id}|${d.date}`);
                              const sc = a?.shift_code ?? 'OFF';
                              return (
                                <td
                                  key={d.date}
                                  className="border-r border-slate-100 px-1 py-1 text-center"
                                >
                                  <button
                                    type="button"
                                    disabled={isSelectedImmutable}
                                    onClick={() => {
                                      setEditingCell({
                                        employeeId: emp.id,
                                        employeeName: emp.name,
                                        dutyDate: d.date,
                                        shiftCode: sc,
                                        isLocked: Boolean(a?.is_locked),
                                      });
                                      setEditShift(sc);
                                      setEditLocked(Boolean(a?.is_locked));
                                    }}
                                    className="rounded hover:ring-2 hover:ring-blue-400 disabled:cursor-default disabled:hover:ring-0"
                                  >
                                    <ShiftBadge
                                      shiftCode={sc}
                                      isDoubleDuty={a?.is_double_duty}
                                      secondaryShift={a?.secondary_shift_code}
                                      isLocked={a?.is_locked}
                                    />
                                  </button>
                                </td>
                              );
                            })}
                            <td className="border-r px-2 text-center">{bal?.morning_duty_count ?? 0}</td>
                            <td className="border-r px-2 text-center">{bal?.evening_duty_count ?? 0}</td>
                            <td className="border-r px-2 text-center font-bold text-indigo-700">
                              {bal?.night_duty_actual ?? 0}
                            </td>
                            <td className="px-2 text-center font-bold text-emerald-700">
                              {bal?.actual_monthly_do ?? 0}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Master vs Running Comparison & Version History */}
            {rosterDetails && rosterDetails.roster.roster_type === 'running' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <History className="h-4 w-4 text-blue-600" /> Master vs Running Comparison
                  </h3>
                  <div className="mt-3 max-h-64 overflow-y-auto text-xs">
                    {rosterDetails.masterVsRunningDiffs.length === 0 ? (
                      <p className="text-slate-500">Running Roster matches Approved Master exactly.</p>
                    ) : (
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b text-slate-500">
                            <th className="py-1">Date</th>
                            <th>Employee</th>
                            <th>Master</th>
                            <th>Running</th>
                            <th>Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rosterDetails.masterVsRunningDiffs.map((diff, i) => (
                            <tr key={i} className="border-b border-slate-100">
                              <td className="py-1">{diff.date}</td>
                              <td>{diff.employeeName}</td>
                              <td>{diff.originalAssignment}</td>
                              <td className="font-semibold text-blue-700">{diff.updatedAssignment}</td>
                              <td>{diff.changeReason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-bold">Running Roster Versions & Change History</h3>
                  <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
                    {rosterDetails.versions.map((v) => (
                      <div key={v.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                        <span className="font-bold">v{v.version_number}</span> — {v.change_summary}
                      </div>
                    ))}
                    {rosterDetails.changeHistory.map((h) => (
                      <div key={h.id} className="rounded border border-amber-100 bg-amber-50/50 p-2">
                        {h.duty_date} • {h.change_type}: {h.original_shift} → {h.updated_shift} ({h.reason})
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EXCHANGE & AVAILABILITY */}
        {tab === 'exchange' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Duty Exchange & Replacement</h2>
              <p className="mt-1 text-xs text-slate-500">
                Select date and employee to replace. Suggestions prioritize Off employees first, then D/o. Double Duty requires explicit confirmation.
              </p>

              {!rosterDetails ? (
                <p className="mt-4 text-xs text-amber-700">
                  Open a Draft or Active Running Roster in the Roster tab first.
                </p>
              ) : (
                <div className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700">Duty Date</label>
                    <input
                      type="date"
                      value={exDate}
                      onChange={(e) => {
                        setExDate(e.target.value);
                        loadRosterDetails(rosterDetails.roster.id, e.target.value);
                      }}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Employee Being Replaced</label>
                    <select
                      value={exOrigEmpId}
                      onChange={(e) => setExOrigEmpId(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5"
                    >
                      <option value="">-- Select Employee --</option>
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.employee_code} — {e.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Replacement Employee</label>
                    <select
                      value={exReplEmpId}
                      onChange={(e) => setExReplEmpId(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5"
                    >
                      <option value="">-- Select Replacement --</option>
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.employee_code} — {e.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Change Reason (Mandatory)</label>
                    <input
                      type="text"
                      value={exReason}
                      onChange={(e) => setExReason(e.target.value)}
                      placeholder="e.g., Personal emergency / medical leave"
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={exEmergency}
                      onChange={(e) => setExEmergency(e.target.checked)}
                    />
                    Same-day Extreme Emergency Change
                  </label>

                  {doubleDutyWarning && (
                    <div className="rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">
                      <p className="font-semibold">{doubleDutyWarning}</p>
                      <button
                        type="button"
                        onClick={() => handleExchange(true)}
                        className="mt-2 rounded bg-amber-700 px-3 py-1 font-semibold text-white"
                      >
                        Confirm Double Duty Replacement
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy || !exOrigEmpId || !exReplEmpId || !exReason}
                    onClick={() => handleExchange(false)}
                    className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    Apply Replacement
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">
                Availability Suggestions on {rosterDetails?.dateStatus.date ?? exDate}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Off employees are ranked first, followed by D/o. Suggestions never auto-assign duties.
              </p>
              <div className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto text-xs">
                {(rosterDetails?.dateStatus.suggestedReplacements ?? []).map((s) => (
                  <div key={s.employeeId} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-semibold">{s.name}</span> ({s.employeeCode})
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                        {s.availability}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExReplEmpId(s.employeeId)}
                        className="rounded border border-blue-600 px-2 py-0.5 text-blue-700 hover:bg-blue-50"
                      >
                        Pick
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: EMPLOYEES & PERSONAL RESERVED D/O */}
        {tab === 'employees' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <Users className="h-4 w-4 text-blue-600" /> Employee Directory (Historical Safe)
              </h2>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/employees', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newEmp),
                  });
                  const d = await res.json();
                  if (!res.ok) {
                    setBanner({ type: 'err', text: d.error ?? 'Failed to add employee' });
                    return;
                  }
                  setNewEmp({
                    employee_code: '',
                    name: '',
                    designation: 'Operator',
                    department: 'Operations',
                    night_eligible: true,
                    duty_eligible: true,
                    night_sequence_order: employees.length + 2,
                  });
                  await refreshAll();
                  setBanner({ type: 'ok', text: `Added ${d.employee.name}.` });
                }}
                className="mt-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-6"
              >
                <input
                  required
                  placeholder="ID (e.g. EMP-024)"
                  value={newEmp.employee_code}
                  onChange={(e) => setNewEmp({ ...newEmp, employee_code: e.target.value })}
                  className="rounded border px-2 py-1.5"
                />
                <input
                  required
                  placeholder="Full Name"
                  value={newEmp.name}
                  onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })}
                  className="rounded border px-2 py-1.5 sm:col-span-2"
                />
                <input
                  placeholder="Designation"
                  value={newEmp.designation}
                  onChange={(e) => setNewEmp({ ...newEmp, designation: e.target.value })}
                  className="rounded border px-2 py-1.5"
                />
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={newEmp.night_eligible}
                    onChange={(e) => setNewEmp({ ...newEmp, night_eligible: e.target.checked })}
                  />
                  Night Eligible
                </label>
                <button
                  type="submit"
                  className="rounded bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                >
                  Add Employee
                </button>
              </form>

              <div className="mt-4 max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-slate-500">
                      <th className="py-2">ID</th>
                      <th>Name</th>
                      <th>Seq</th>
                      <th>Duty</th>
                      <th>Night</th>
                      <th>Reserved D/o</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => (
                      <tr key={emp.id} className="border-b border-slate-100">
                        <td className="py-2 font-mono">{emp.employee_code}</td>
                        <td className="font-semibold">{emp.name}</td>
                        <td>{emp.night_sequence_order}</td>
                        <td>{emp.duty_eligible ? 'Yes' : 'No'}</td>
                        <td>{emp.night_eligible ? 'Yes' : 'No'}</td>
                        <td className="font-bold text-indigo-700">
                          {emp.personal_reserved_do_balance}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch('/api/admin/employees', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ id: emp.id, is_active: !emp.is_active }),
                              });
                              await refreshAll();
                            }}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              emp.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {emp.is_active ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Separate Personal Reserved D/o Ledger */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">Personal Reserved D/o Ledger</h3>
              <p className="mt-1 text-xs text-slate-500">
                Strictly isolated from Monthly D/o Entitlement (MBR Sec 8.2). Admin manual entries only.
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/reserved-do', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(resDoForm),
                  });
                  const d = await res.json();
                  if (!res.ok) {
                    setBanner({ type: 'err', text: d.error ?? 'Adjustment failed' });
                    return;
                  }
                  setResDoForm({ ...resDoForm, reason: '' });
                  await refreshAll();
                  setBanner({ type: 'ok', text: 'Personal Reserved D/o ledger updated.' });
                }}
                className="mt-3 space-y-2 text-xs"
              >
                <select
                  value={resDoForm.employeeId}
                  onChange={(e) => setResDoForm({ ...resDoForm, employeeId: e.target.value })}
                  className="w-full rounded border px-2 py-1.5"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employee_code} — {e.name} (Bal: {e.personal_reserved_do_balance})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select
                    value={resDoForm.entryType}
                    onChange={(e) =>
                      setResDoForm({
                        ...resDoForm,
                        entryType: e.target.value as typeof resDoForm.entryType,
                      })
                    }
                    className="flex-1 rounded border px-2 py-1.5"
                  >
                    <option value="manual_credit">Manual Credit (+)</option>
                    <option value="manual_debit">Manual Debit (-)</option>
                    <option value="adjustment">Adjustment</option>
                  </select>
                  <input
                    type="number"
                    value={resDoForm.delta}
                    onChange={(e) => setResDoForm({ ...resDoForm, delta: Number(e.target.value) })}
                    className="w-20 rounded border px-2 py-1.5"
                  />
                </div>
                <input
                  required
                  placeholder="Reason (required)"
                  value={resDoForm.reason}
                  onChange={(e) => setResDoForm({ ...resDoForm, reason: e.target.value })}
                  className="w-full rounded border px-2 py-1.5"
                />
                <button
                  type="submit"
                  className="w-full rounded bg-indigo-700 px-3 py-1.5 font-semibold text-white hover:bg-indigo-800"
                >
                  Record Reserved D/o Entry
                </button>
              </form>

              <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {reservedLedger.slice(0, 15).map((entry) => (
                  <div key={entry.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                    <span className="font-bold">
                      {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                    </span>{' '}
                    (After: {entry.balance_after}) — {entry.reason}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: HOLIDAYS & LEAVE / TRAINING */}
        {tab === 'calendar' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <Calendar className="h-4 w-4 text-emerald-600" /> Government Holidays
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                If a Government Holiday falls on a Friday, both are counted separately (Total = 2 D/o entitlements).
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/holidays', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newHoliday),
                  });
                  if (res.ok) {
                    setNewHoliday({ holiday_date: '', title: '', description: '' });
                    await refreshAll();
                  }
                }}
                className="mt-3 flex flex-wrap gap-2 text-xs"
              >
                <input
                  required
                  type="date"
                  value={newHoliday.holiday_date}
                  onChange={(e) => setNewHoliday({ ...newHoliday, holiday_date: e.target.value })}
                  className="rounded border px-2 py-1.5"
                />
                <input
                  required
                  placeholder="Holiday Title"
                  value={newHoliday.title}
                  onChange={(e) => setNewHoliday({ ...newHoliday, title: e.target.value })}
                  className="flex-1 rounded border px-2 py-1.5"
                />
                <button
                  type="submit"
                  className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                >
                  Add Holiday
                </button>
              </form>

              <div className="mt-4 space-y-1.5 text-xs">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded border border-slate-100 px-3 py-2"
                  >
                    <div>
                      <span className="font-mono font-semibold">{h.holiday_date}</span> — {h.title}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/admin/holidays?id=${h.id}`, { method: 'DELETE' });
                        await refreshAll();
                      }}
                      className="text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Leave & Training Restrictions</h2>
              <p className="mt-1 text-xs text-slate-500">
                Short Leave triggers Night Sequence forward-shifting. Long Leave excludes employee from that month&apos;s Night Duty allocation.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/leave', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newLeave),
                  });
                  const d = await res.json();
                  if (!res.ok) {
                    setBanner({ type: 'err', text: d.error ?? 'Failed to add leave' });
                    return;
                  }
                  setNewLeave({ ...newLeave, start_date: '', end_date: '', reason: '' });
                  await refreshAll();
                }}
                className="mt-3 grid gap-2 text-xs sm:grid-cols-2"
              >
                <select
                  value={newLeave.employee_id}
                  onChange={(e) => setNewLeave({ ...newLeave, employee_id: e.target.value })}
                  className="rounded border px-2 py-1.5"
                >
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newLeave.record_type}
                  onChange={(e) =>
                    setNewLeave({
                      ...newLeave,
                      record_type: e.target.value as LeaveAndTrainingRecord['record_type'],
                    })
                  }
                  className="rounded border px-2 py-1.5"
                >
                  <option value="short_leave">Short Leave</option>
                  <option value="long_leave">Long Leave</option>
                  <option value="annual_leave">Annual Leave</option>
                  <option value="training">Training</option>
                  <option value="other_restriction">Other Restriction</option>
                </select>
                <input
                  required
                  type="date"
                  value={newLeave.start_date}
                  onChange={(e) => setNewLeave({ ...newLeave, start_date: e.target.value })}
                  className="rounded border px-2 py-1.5"
                />
                <input
                  required
                  type="date"
                  value={newLeave.end_date}
                  onChange={(e) => setNewLeave({ ...newLeave, end_date: e.target.value })}
                  className="rounded border px-2 py-1.5"
                />
                <input
                  placeholder="Reason"
                  value={newLeave.reason}
                  onChange={(e) => setNewLeave({ ...newLeave, reason: e.target.value })}
                  className="rounded border px-2 py-1.5 sm:col-span-2"
                />
                <button
                  type="submit"
                  className="rounded bg-blue-700 px-3 py-1.5 font-semibold text-white sm:col-span-2"
                >
                  Add Leave / Training Record
                </button>
              </form>

              <div className="mt-4 max-h-64 space-y-1.5 overflow-y-auto text-xs">
                {leaveRecords.map((lr) => {
                  const emp = employees.find((e) => e.id === lr.employee_id);
                  return (
                    <div
                      key={lr.id}
                      className="flex items-center justify-between rounded border border-slate-100 px-3 py-2"
                    >
                      <div>
                        <strong>{emp?.name ?? lr.employee_id}</strong> ({lr.record_type}):{' '}
                        {lr.start_date} → {lr.end_date}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/admin/leave?id=${lr.id}`, { method: 'DELETE' });
                          await refreshAll();
                        }}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 6: SETTINGS, AUDIT & BACKUP */}
        {tab === 'settings' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Organization & Configurable Rule Settings</h2>
              <p className="mt-1 text-xs text-slate-500">
                Unresolved rules from MBR Section 25 are kept configurable here rather than hardcoded.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/settings', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(settings),
                  });
                  if (res.ok) {
                    setBanner({ type: 'ok', text: 'Organization settings saved.' });
                    await refreshAll();
                  }
                }}
                className="mt-4 grid gap-3 text-xs sm:grid-cols-2"
              >
                <div className="sm:col-span-2">
                  <label className="font-semibold">Organization Name</label>
                  <input
                    value={settings.org_name}
                    onChange={(e) => setSettings({ ...settings, org_name: e.target.value })}
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Morning Staffing</label>
                  <input
                    type="number"
                    value={settings.default_morning_staffing}
                    onChange={(e) =>
                      setSettings({ ...settings, default_morning_staffing: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Evening Staffing</label>
                  <input
                    type="number"
                    value={settings.default_evening_staffing}
                    onChange={(e) =>
                      setSettings({ ...settings, default_evening_staffing: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Night Min Staffing</label>
                  <input
                    type="number"
                    value={settings.night_staffing_min}
                    onChange={(e) =>
                      setSettings({ ...settings, night_staffing_min: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Night Max Staffing</label>
                  <input
                    type="number"
                    value={settings.night_staffing_max}
                    onChange={(e) =>
                      setSettings({ ...settings, night_staffing_max: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Night Block Length (Days)</label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={settings.night_block_length}
                    onChange={(e) =>
                      setSettings({ ...settings, night_block_length: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Double Duty Policy</label>
                  <select
                    value={settings.double_duty_policy}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        double_duty_policy: e.target.value as OrganizationSettings['double_duty_policy'],
                      })
                    }
                    className="mt-1 w-full rounded border bg-white px-2.5 py-1.5"
                  >
                    <option value="require_admin_confirmation">Require Admin Confirmation</option>
                    <option value="forbid_double_duty">Forbid Double Duty</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white sm:col-span-2"
                >
                  Save Settings
                </button>
              </form>

              <div className="mt-6 border-t border-slate-200 pt-4">
                <h3 className="text-sm font-bold">Database Backup & Recovery</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Export a complete snapshot of employees, rosters, balances, reserved D/o, and audit logs.
                </p>
                <a
                  href="/api/admin/backup"
                  className="mt-3 inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <DatabaseBackup className="h-4 w-4" /> Download Full System Backup (.json)
                </a>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Immutable Audit Log</h2>
              <div className="mt-3 max-h-[480px] space-y-2 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="rounded border border-slate-200 bg-slate-50 p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span>{log.action}</span>
                      <span className="text-slate-400">{log.created_at.slice(0, 19)}</span>
                    </div>
                    <div className="text-slate-600">
                      Actor: {log.actor_id} • Entity: {log.entity_type}
                    </div>
                    <div className="text-slate-700">Reason: {log.reason}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Manual Edit Modal */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleSaveManualEdit}
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-3 text-xs"
          >
            <h3 className="text-base font-bold">
              Edit Assignment — {editingCell.employeeName} ({editingCell.dutyDate})
            </h3>
            <div>
              <label className="block font-semibold">Shift</label>
              <select
                value={editShift}
                onChange={(e) => setEditShift(e.target.value as ShiftCode)}
                className="mt-1 w-full rounded border px-3 py-2"
              >
                <option value="M">Morning (স)</option>
                <option value="E">Evening (বি)</option>
                <option value="N">Night (রা)</option>
                <option value="NO">N/o</option>
                <option value="DO">D/o</option>
                <option value="OFF">Off</option>
                <option value="LEAVE">Leave</option>
                <option value="TRAINING">Training</option>
              </select>
            </div>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={editLocked}
                onChange={(e) => setEditLocked(e.target.checked)}
              />
              Lock Assignment (protected during shuffle & regeneration)
            </label>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={editEmergency}
                onChange={(e) => setEditEmergency(e.target.checked)}
              />
              Same-day Extreme Emergency Change
            </label>
            <div>
              <label className="block font-semibold">Reason (Required)</label>
              <input
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Reason for manual change"
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="rounded border px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-blue-700 px-4 py-1.5 font-semibold text-white"
              >
                Save Change
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

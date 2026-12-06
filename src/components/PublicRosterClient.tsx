'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import { EmployeeDateStatus } from '@/domain/availability';
import {
  DutyBalanceLedger,
  MonthCalendarSummary,
  PublicEmployeeProfile,
  Roster,
  RosterAssignment,
  SHIFT_BENGALI_CODES,
} from '@/domain/types';
import { ShiftBadge } from './ShiftBadge';

interface PublicRosterData {
  orgName: string;
  year: number;
  month: number;
  calendar: MonthCalendarSummary;
  roster: Roster | null;
  employees: PublicEmployeeProfile[];
  assignments: RosterAssignment[];
  balances: DutyBalanceLedger[];
  dateStatus: {
    date: string;
    statuses: EmployeeDateStatus[];
    availableSuggestions: EmployeeDateStatus[];
  };
  availablePeriods: Array<{ year: number; month: number }>;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function PublicRosterClient({ initialData }: { initialData: PublicRosterData }) {
  const [data, setData] = useState<PublicRosterData>(initialData);
  const [year, setYear] = useState(initialData.year);
  const [month, setMonth] = useState(initialData.month);
  const [selectedDate, setSelectedDate] = useState(initialData.dateStatus.date);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<PublicEmployeeProfile | null>(null);
  const [loading, setLoading] = useState(false);

  const loadPeriod = useCallback(async (y: number, m: number, d?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ year: String(y), month: String(m) });
      if (d) qs.set('date', d);
      const res = await fetch(`/api/public/roster?${qs.toString()}`);
      if (res.ok) {
        const json: PublicRosterData = await res.json();
        setData(json);
        setSelectedDate(json.dateStatus.date);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const activeEmployees = useMemo(() => {
    return data.employees
      .filter((e) => e.is_active)
      .filter(
        (e) =>
          !searchQuery.trim() ||
          e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.employee_code.toLowerCase().includes(searchQuery.toLowerCase())
      );
  }, [data.employees, searchQuery]);

  const assignmentMap = useMemo(() => {
    const m = new Map<string, RosterAssignment>();
    for (const a of data.assignments) {
      m.set(`${a.employee_id}|${a.duty_date}`, a);
    }
    return m;
  }, [data.assignments]);

  const balanceMap = useMemo(() => {
    const m = new Map<string, DutyBalanceLedger>();
    for (const b of data.balances) {
      m.set(b.employee_id, b);
    }
    return m;
  }, [data.balances]);

  const selectedEmployeeStats = useMemo(() => {
    if (!selectedEmployee) return null;
    const empAssigns = data.calendar.days.map((d) => ({
      day: d,
      assignment: assignmentMap.get(`${selectedEmployee.id}|${d.date}`),
    }));
    const counts = { M: 0, E: 0, N: 0, NO: 0, DO: 0, OFF: 0, LEAVE: 0, TRAINING: 0 };
    const freeDays: string[] = [];
    for (const item of empAssigns) {
      const sc = item.assignment?.shift_code ?? 'OFF';
      counts[sc] += 1;
      if (sc === 'OFF' || sc === 'DO') {
        freeDays.push(item.day.date);
      }
    }
    return { empAssigns, counts, freeDays };
  }, [selectedEmployee, data.calendar.days, assignmentMap]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-700 text-white font-bold">
              DR
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{data.orgName}</h1>
              <p className="text-xs text-slate-500">
                Public Read-Only Duty Roster • No Login Required
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.roster && (
              <>
                <a
                  href={`/api/exports/roster?rosterId=${data.roster.id}&format=xlsx`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Excel
                </a>
                <a
                  href={`/api/exports/roster?rosterId=${data.roster.id}&format=pdf`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4 text-rose-600" />
                  PDF
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4 text-slate-600" />
                  Print
                </button>
              </>
            )}
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Lock className="h-3.5 w-3.5" />
              Admin Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6">
        {/* Controls Bar */}
        <section className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-blue-600" />
              <select
                aria-label="Month"
                value={month}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setMonth(m);
                  loadPeriod(year, m);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                aria-label="Year"
                type="number"
                value={year}
                min={2020}
                max={2100}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setYear(y);
                  if (y >= 2020 && y <= 2100) loadPeriod(y, month);
                }}
                className="w-24 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
              />
            </div>

            {data.availablePeriods.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500">Published:</span>
                {data.availablePeriods.slice(0, 6).map((p) => (
                  <button
                    key={`${p.year}-${p.month}`}
                    type="button"
                    onClick={() => {
                      setYear(p.year);
                      setMonth(p.month);
                      loadPeriod(p.year, p.month);
                    }}
                    className={`rounded-full px-2.5 py-0.5 font-medium ${
                      p.year === year && p.month === month
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {MONTH_NAMES[p.month - 1].slice(0, 3)} {p.year}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search employee name or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
        </section>

        {/* Legend & Summary */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Shift Legend:</span>
            {(['M', 'E', 'N', 'NO', 'DO', 'OFF', 'LEAVE', 'TRAINING'] as const).map((code) => (
              <span key={code} className="inline-flex items-center gap-1">
                <ShiftBadge shiftCode={code} />
                <span className="text-slate-500">
                  {code === 'M'
                    ? 'Morning'
                    : code === 'E'
                    ? 'Evening'
                    : code === 'N'
                    ? 'Night'
                    : code === 'NO'
                    ? 'Night Off'
                    : code === 'DO'
                    ? 'Day Off'
                    : code}
                </span>
              </span>
            ))}
          </div>
          <div className="text-slate-600">
            Monthly D/o Entitlement:{' '}
            <strong className="text-slate-900">{data.calendar.totalMonthlyDoEntitlement}</strong>{' '}
            (Fridays: {data.calendar.fridaysCount} + Holidays:{' '}
            {data.calendar.governmentHolidaysCount})
          </div>
        </section>

        {loading && (
          <div className="rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-700">
            Loading roster data...
          </div>
        )}

        {/* Main Roster Table or Empty State */}
        {!data.roster ? (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <h2 className="text-lg font-semibold text-slate-800">
              No Published Roster for {MONTH_NAMES[month - 1]} {year}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Only Admin-approved Master or Active Running Rosters appear on the public view.
            </p>
          </section>
        ) : (
          <section className="print-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {MONTH_NAMES[month - 1]} {year} —{' '}
                  {data.roster.roster_type === 'running'
                    ? 'Operational Running Roster'
                    : 'Approved Master Roster'}{' '}
                  (Rev {data.roster.revision_number})
                </h2>
                <p className="text-xs text-slate-500">
                  Click any employee name to view their detailed profile & available days, or click a date header to inspect everyone&apos;s status on that day.
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                Read-Only Public View
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                    <th className="sticky left-0 z-10 min-w-[170px] border-r border-slate-200 bg-slate-100 px-3 py-2 font-semibold">
                      Employee
                    </th>
                    {data.calendar.days.map((d) => (
                      <th
                        key={d.date}
                        onClick={() => loadPeriod(year, month, d.date)}
                        title={
                          d.isGovernmentHoliday
                            ? `${d.holidayTitle} (${d.weekdayName})`
                            : d.weekdayName
                        }
                        className={`cursor-pointer border-r border-slate-200 px-1.5 py-1.5 text-center transition hover:bg-blue-100 ${
                          d.date === selectedDate
                            ? 'bg-blue-100 ring-2 ring-inset ring-blue-500'
                            : d.isFriday || d.isGovernmentHoliday
                            ? 'bg-emerald-50'
                            : ''
                        }`}
                      >
                        <div className="font-bold">{d.dayOfMonth}</div>
                        <div className="text-[10px] text-slate-500">
                          {d.weekdayName.slice(0, 2)}
                          {d.isGovernmentHoliday ? '*' : ''}
                        </div>
                      </th>
                    ))}
                    <th className="border-r border-slate-200 px-2 py-2 text-center">স</th>
                    <th className="border-r border-slate-200 px-2 py-2 text-center">বি</th>
                    <th className="border-r border-slate-200 px-2 py-2 text-center">রা</th>
                    <th className="px-2 py-2 text-center">D/o</th>
                  </tr>
                </thead>
                <tbody>
                  {activeEmployees.map((emp) => {
                    const bal = balanceMap.get(emp.id);
                    return (
                      <tr
                        key={emp.id}
                        className="border-b border-slate-100 hover:bg-slate-50/80"
                      >
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setSelectedEmployee(emp)}
                            className="text-left hover:text-blue-700 hover:underline"
                          >
                            <div className="font-semibold text-slate-900">{emp.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {emp.employee_code} • {emp.designation}
                            </div>
                          </button>
                        </td>
                        {data.calendar.days.map((d) => {
                          const a = assignmentMap.get(`${emp.id}|${d.date}`);
                          return (
                            <td
                              key={d.date}
                              className={`border-r border-slate-100 px-1 py-1.5 text-center ${
                                d.date === selectedDate ? 'bg-blue-50/40' : ''
                              }`}
                            >
                              {a ? (
                                <ShiftBadge
                                  shiftCode={a.shift_code}
                                  isDoubleDuty={a.is_double_duty}
                                  secondaryShift={a.secondary_shift_code}
                                />
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="border-r border-slate-100 px-2 py-1.5 text-center font-medium">
                          {bal?.morning_duty_count ?? 0}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-center font-medium">
                          {bal?.evening_duty_count ?? 0}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-center font-semibold text-indigo-700">
                          {bal?.night_duty_actual ?? 0}
                        </td>
                        <td className="px-2 py-1.5 text-center font-semibold text-emerald-700">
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

        {/* Selected Employee Profile & Other Employee Status Panel */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Employee Profile Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Employee Profile & Availability</h3>
            {!selectedEmployee || !selectedEmployeeStats ? (
              <div className="mt-3 text-sm text-slate-500">
                Select any employee from the roster table above (or pick from the dropdown) to inspect their full monthly duty summary and free/available days.
                <div className="mt-3">
                  <select
                    aria-label="Select Employee Profile"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                    value=""
                    onChange={(e) => {
                      const found = data.employees.find((x) => x.id === e.target.value);
                      if (found) setSelectedEmployee(found);
                    }}
                  >
                    <option value="">-- Choose an employee --</option>
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.employee_code} — {e.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-lg font-bold text-slate-900">{selectedEmployee.name}</div>
                    <div className="text-xs text-slate-500">
                      {selectedEmployee.employee_code} • {selectedEmployee.designation} ({selectedEmployee.department})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEmployee(null)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    Clear
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-center text-xs">
                  <div className="rounded-lg bg-amber-50 p-2">
                    <div className="font-bold text-amber-900">{selectedEmployeeStats.counts.M}</div>
                    <div className="text-amber-700">Morning (স)</div>
                  </div>
                  <div className="rounded-lg bg-sky-50 p-2">
                    <div className="font-bold text-sky-900">{selectedEmployeeStats.counts.E}</div>
                    <div className="text-sky-700">Evening (বি)</div>
                  </div>
                  <div className="rounded-lg bg-indigo-50 p-2">
                    <div className="font-bold text-indigo-900">{selectedEmployeeStats.counts.N}</div>
                    <div className="text-indigo-700">Night (রা)</div>
                  </div>
                  <div className="rounded-lg bg-purple-50 p-2">
                    <div className="font-bold text-purple-900">{selectedEmployeeStats.counts.NO}</div>
                    <div className="text-purple-700">N/o</div>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-2">
                    <div className="font-bold text-emerald-900">{selectedEmployeeStats.counts.DO}</div>
                    <div className="text-emerald-700">D/o</div>
                  </div>
                  <div className="rounded-lg bg-slate-100 p-2">
                    <div className="font-bold text-slate-900">{selectedEmployeeStats.counts.OFF}</div>
                    <div className="text-slate-600">Off</div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-700">
                    Free / Available Days (Off & D/o): {selectedEmployeeStats.freeDays.length} day(s)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedEmployeeStats.freeDays.map((fd) => (
                      <span
                        key={fd}
                        className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 border border-emerald-200"
                      >
                        {fd.slice(8)} ({SHIFT_BENGALI_CODES[assignmentMap.get(`${selectedEmployee.id}|${fd}`)?.shift_code ?? 'OFF']})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Other Employee Status on Selected Date */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                All Employee Status on {selectedDate}
              </h3>
              <input
                type="date"
                aria-label="Inspect Date Status"
                value={selectedDate}
                onChange={(e) => {
                  const d = e.target.value;
                  setSelectedDate(d);
                  loadPeriod(year, month, d);
                }}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Shows who is on Night, Morning, Evening, Off (Available), D/o (Available), or Leave/Training.
            </p>

            <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {data.dateStatus.statuses.map((st) => (
                <div
                  key={st.employeeId}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{st.name}</span>{' '}
                    <span className="text-slate-400">({st.employeeCode})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ShiftBadge shiftCode={st.shiftCode} />
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        st.availability === 'Not Available'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {st.availability}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

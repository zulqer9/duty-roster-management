import { getDateStatusesAndSuggestions } from '@/domain/availability';
import { buildMonthCalendar } from '@/domain/calendar';
import { Employee } from '@/domain/types';
import { getRepository } from '@/lib/db';
import { PublicRosterClient } from '@/components/PublicRosterClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;

  try {
    const repo = getRepository();
    const allPublished = await repo.listRosters(undefined, undefined, false);
    if (allPublished.length > 0) {
      year = allPublished[0].year;
      month = allPublished[0].month;
    }

    const [publicEmployees, holidays, leaveRecords, publishedRosters, balances, settings] =
      await Promise.all([
        repo.listPublicEmployees(),
        repo.listHolidays(),
        repo.listLeaveRecords(),
        repo.listRosters(year, month, false),
        repo.listBalances(year, month),
        repo.getSettings(),
      ]);

    const calendar = buildMonthCalendar(year, month, holidays);
    const running = publishedRosters.find(
      (r) => r.roster_type === 'running' && r.status === 'active'
    );
    const approvedMaster = publishedRosters.find(
      (r) => r.roster_type === 'master' && r.status === 'approved'
    );
    const activeRoster = running ?? approvedMaster ?? null;
    const assignments = activeRoster ? await repo.getAssignments(activeRoster.id) : [];

    const targetDate = calendar.days[0]?.date ?? `${year}-${String(month).padStart(2, '0')}-01`;
    const safeEmployeesForStatus: Employee[] = publicEmployees.map((e) => ({
      ...e,
      initial_monthly_do_balance: 0,
      personal_reserved_do_balance: 0,
    }));
    const { statuses, suggestedReplacements } = getDateStatusesAndSuggestions({
      date: targetDate,
      employees: safeEmployeesForStatus,
      assignments,
      leaveRecords,
    });

    const availablePeriods = Array.from(
      new Set(allPublished.map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`))
    ).map((p) => {
      const [y, m] = p.split('-').map(Number);
      return { year: y, month: m };
    });

    return (
      <PublicRosterClient
        initialData={{
          orgName: settings.org_name,
          year,
          month,
          calendar,
          roster: activeRoster,
          employees: publicEmployees,
          assignments,
          balances,
          dateStatus: {
            date: targetDate,
            statuses,
            availableSuggestions: suggestedReplacements,
          },
          availablePeriods,
        }}
      />
    );
  } catch (err) {
    // TEMPORARY UI PREVIEW BYPASS: render PublicRosterClient fallback instead of blocking screen.
    // Original blocking screen preserved below in comments so it can be restored easily.
    void err;
    const fallbackCalendar = buildMonthCalendar(year, month, []);
    const fallbackDate =
      fallbackCalendar.days[0]?.date ?? `${year}-${String(month).padStart(2, '0')}-01`;
    return (
      <PublicRosterClient
        initialData={{
          orgName: 'Duty Roster Management System (Preview)',
          year,
          month,
          calendar: fallbackCalendar,
          roster: null,
          employees: [],
          assignments: [],
          balances: [],
          dateStatus: {
            date: fallbackDate,
            statuses: [],
            availableSuggestions: [],
          },
          availablePeriods: [],
        }}
      />
    );
    /*
    const msg = err instanceof Error ? err.message : 'Database setup required.';
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-lg rounded-xl border border-amber-300 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Duty Roster Management System</h1>
          <p className="mt-2 text-sm text-amber-800">{msg}</p>
          <p className="mt-2 text-xs text-slate-500">
            Configure Supabase environment variables (.env.local) and apply migrations to start.
          </p>
        </div>
      </div>
    );
    */
  }
}

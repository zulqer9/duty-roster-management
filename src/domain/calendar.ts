import { CalendarDayInfo, GovernmentHoliday, MonthCalendarSummary } from './types';

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12 || !Number.isInteger(month)) {
    throw new Error(`Invalid month: ${month}. Expected integer 1..12.`);
  }
  if (year < 2000 || year > 2150 || !Number.isInteger(year)) {
    throw new Error(`Invalid year: ${year}.`);
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatIsoDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getPreviousYearMonth(year: number, month: number): { year: number; month: number } {
  if (month === 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

export function getNextYearMonth(year: number, month: number): { year: number; month: number } {
  if (month === 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: month + 1 };
}

/**
 * Builds monthly calendar and calculates Monthly D/o Entitlement.
 * MBR Sec 4.3 & 8.1:
 *   - Friday = 1 D/o entitlement
 *   - Government Holiday = 1 D/o entitlement
 *   - Overlapping Friday + Government Holiday = 2 separate D/o entitlements (never merged into 1).
 */
export function buildMonthCalendar(
  year: number,
  month: number,
  holidays: GovernmentHoliday[]
): MonthCalendarSummary {
  const totalDays = getDaysInMonth(year, month);
  const holidayMap = new Map<string, GovernmentHoliday>();
  for (const h of holidays) {
    holidayMap.set(h.holiday_date, h);
  }

  const days: CalendarDayInfo[] = [];
  let fridaysCount = 0;
  let governmentHolidaysCount = 0;
  let overlappingFridayHolidayCount = 0;

  for (let day = 1; day <= totalDays; day++) {
    const date = formatIsoDate(year, month, day);
    const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const isFriday = weekdayIndex === 5;
    const holiday = holidayMap.get(date);
    const isGovernmentHoliday = Boolean(holiday);

    if (isFriday) fridaysCount += 1;
    if (isGovernmentHoliday) governmentHolidaysCount += 1;
    if (isFriday && isGovernmentHoliday) overlappingFridayHolidayCount += 1;

    const doEntitlementCount = (isFriday ? 1 : 0) + (isGovernmentHoliday ? 1 : 0);

    days.push({
      date,
      dayOfMonth: day,
      weekdayIndex,
      weekdayName: WEEKDAY_NAMES[weekdayIndex],
      isFriday,
      isGovernmentHoliday,
      holidayTitle: holiday ? holiday.title : null,
      doEntitlementCount,
    });
  }

  return {
    year,
    month,
    totalDays,
    fridaysCount,
    governmentHolidaysCount,
    overlappingFridayHolidayCount,
    totalMonthlyDoEntitlement: fridaysCount + governmentHolidaysCount,
    days,
  };
}

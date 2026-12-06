import { addDaysToIsoDate } from './calendar';
import {
  getEligibleNightEmployees,
  hasShortLeaveOnDate,
  isRestrictedFromNightDutyOnDate,
} from './leave';
import {
  DutyBalanceLedger,
  Employee,
  LeaveAndTrainingRecord,
  MonthCalendarSummary,
  NightAllocationDiagnostics,
  OrganizationSettings,
  RosterAssignment,
  ValidationConflict,
} from './types';

export interface NightAllocationInput {
  calendar: MonthCalendarSummary;
  employees: Employee[];
  leaveRecords: LeaveAndTrainingRecord[];
  settings: OrganizationSettings;
  previousMonthBalances: DutyBalanceLedger[];
  lockedAssignments?: RosterAssignment[];
  overrideNightStaffing?: number;
}

export interface NightAllocationOutput {
  diagnostics: NightAllocationDiagnostics;
  nightAssignments: RosterAssignment[];
  targetCountsByEmployee: Map<string, { standard: number; target: number; prevAdjustment: number }>;
  conflicts: ValidationConflict[];
}

/**
 * Evaluates Dynamic Night Staffing S without hardcoding S=3.
 * Formula (MBR 7.1): N = (D * S) / E
 */
export function selectDynamicNightStaffing(
  daysInMonth: number,
  eligibleCount: number,
  settings: OrganizationSettings,
  overrideS?: number
): {
  selectedS: number;
  formulaN: number;
  candidates: NightAllocationDiagnostics['candidateEvaluations'];
} {
  if (overrideS !== undefined) {
    const totalSlots = daysInMonth * overrideS;
    const avg = eligibleCount > 0 ? totalSlots / eligibleCount : 0;
    const rem = eligibleCount > 0 ? totalSlots % eligibleCount : 0;
    const blockLen = Math.max(1, settings.night_block_length);
    const minNeeded = Math.ceil((overrideS * (blockLen + 2)) / blockLen);
    return {
      selectedS: overrideS,
      formulaN: Number(avg.toFixed(4)),
      candidates: [
        {
          staffingS: overrideS,
          averageN: Number(avg.toFixed(4)),
          totalSlots,
          maxSpread: rem === 0 ? 0 : 1,
          feasible: eligibleCount >= minNeeded,
          score: 100,
        },
      ],
    };
  }

  const minS = Math.max(1, settings.night_staffing_min);
  const maxS = Math.max(minS, settings.night_staffing_max);
  const blockLen = Math.max(1, settings.night_block_length);
  const candidates: NightAllocationDiagnostics['candidateEvaluations'] = [];

  for (let s = minS; s <= maxS; s++) {
    const totalSlots = daysInMonth * s;
    const avg = eligibleCount > 0 ? totalSlots / eligibleCount : 0;
    const rem = eligibleCount > 0 ? totalSlots % eligibleCount : 0;
    // Minimum employees needed so each night shift can be followed by N/o and D/o
    const minRequiredEmployees = Math.ceil((s * (blockLen + 2)) / blockLen);
    const feasible = eligibleCount >= minRequiredEmployees && eligibleCount > 0;
    const maxSpread = rem === 0 ? 0 : 1;

    // Lower remainder ratio & proximity to baseline determine balance score
    const fractionalDistance =
      eligibleCount > 0 ? Math.min(rem, eligibleCount - rem) / eligibleCount : 1;
    const baselineDist = Math.abs(s - settings.default_night_staffing_baseline);

    let score = feasible ? 100 : -1000;
    if (settings.night_staffing_strategy === 'balanced_integer') {
      score += (rem === 0 ? 40 : 0) + (1 - fractionalDistance) * 30 - baselineDist * 5;
    } else if (settings.night_staffing_strategy === 'prefer_baseline') {
      score += 50 - baselineDist * 25 + (rem === 0 ? 15 : 0);
    } else {
      // prefer_higher_coverage
      score += s * 15 + (rem === 0 ? 20 : 0);
    }

    candidates.push({
      staffingS: s,
      averageN: Number(avg.toFixed(4)),
      totalSlots,
      maxSpread,
      feasible,
      score: Number(score.toFixed(2)),
    });
  }

  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const chosen = sorted[0] ?? {
    staffingS: settings.default_night_staffing_baseline,
    averageN: 0,
  };

  return {
    selectedS: chosen.staffingS,
    formulaN: chosen.averageN,
    candidates,
  };
}

/**
 * Computes integer Night Duty targets (MBR 7.3) and applies Mandatory Next-Month Adjustment (MBR 7.4).
 * If an employee had +1 extra night duty in previous month vs standard, target is reduced by 1.
 */
export function computeNightTargets(
  eligibleEmployees: Employee[],
  totalNightSlots: number,
  previousMonthBalances: DutyBalanceLedger[]
): {
  targets: Map<string, { standard: number; target: number; prevAdjustment: number }>;
  conflicts: ValidationConflict[];
} {
  const targets = new Map<string, { standard: number; target: number; prevAdjustment: number }>();
  const conflicts: ValidationConflict[] = [];

  const E = eligibleEmployees.length;
  if (E === 0) {
    return { targets, conflicts };
  }

  const prevMap = new Map<string, DutyBalanceLedger>();
  for (const b of previousMonthBalances) {
    prevMap.set(b.employee_id, b);
  }

  const baseFloor = Math.floor(totalNightSlots / E);
  const remainder = totalNightSlots % E;
  // Standard threshold for whether someone did "1 extra night" in previous month:
  // If previous month's actual > standard, previous balance recorded next_month_night_adjustment = -1.
  const prevAdjustedIds = new Set<string>();
  for (const emp of eligibleEmployees) {
    const prev = prevMap.get(emp.id);
    if (prev && prev.next_month_night_adjustment < 0) {
      prevAdjustedIds.add(emp.id);
    }
  }

  // Assign base targets: employees with -1 adjustment from previous month MUST NOT get an extra slot
  // and must receive baseFloor (or 1 less than standard).
  const adjustedCount = prevAdjustedIds.size;
  const nonAdjustedCount = E - adjustedCount;

  // Check if remainder slots can be absorbed by nonAdjusted employees without exceeding baseFloor + 1
  if (remainder > nonAdjustedCount) {
    conflicts.push({
      code: 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT',
      severity: 'error',
      message: `Cannot satisfy mandatory -1 previous-month night duty adjustment for ${adjustedCount} employees with ${remainder} remainder night slots among ${E} eligible staff.`,
    });
  }

  // When remainder == 0, every standard employee gets baseFloor; adjusted employees need baseFloor - 1,
  // meaning adjustedCount extra slots must be redistributed to nonAdjusted employees.
  let extraToRedistribute = 0;
  for (const emp of eligibleEmployees) {
    const isAdjusted = prevAdjustedIds.has(emp.id);
    const standard = baseFloor + (remainder > 0 ? 0 : 0);
    if (isAdjusted) {
      const target = Math.max(0, baseFloor - 1);
      extraToRedistribute += baseFloor - target;
      targets.set(emp.id, { standard: baseFloor, target, prevAdjustment: -1 });
    } else {
      targets.set(emp.id, { standard, target: baseFloor, prevAdjustment: 0 });
    }
  }

  // Total slots needed to assign = totalNightSlots
  const currentSum = Array.from(targets.values()).reduce((acc, v) => acc + v.target, 0);
  let remainingToDistribute = totalNightSlots - currentSum;

  // First distribute to non-adjusted employees (up to baseFloor + 1)
  const nonAdjusted = eligibleEmployees.filter((e) => !prevAdjustedIds.has(e.id));
  let idx = 0;
  let guard = 0;
  while (remainingToDistribute > 0 && nonAdjusted.length > 0 && guard < totalNightSlots * 2) {
    const emp = nonAdjusted[idx % nonAdjusted.length];
    const entry = targets.get(emp.id)!;
    // Keep fairness spread <= 1 above standard unless mathematically impossible
    if (entry.target < baseFloor + 1 || idx >= nonAdjusted.length) {
      entry.target += 1;
      remainingToDistribute -= 1;
    }
    idx += 1;
    guard += 1;
  }

  if (remainingToDistribute > 0) {
    conflicts.push({
      code: 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT',
      severity: 'error',
      message: `Unable to distribute ${remainingToDistribute} remaining night slots while preserving mandatory -1 previous-month adjustments.`,
    });
  }

  // Verify no adjusted employee got >= standard when standard > 0 and nonAdjusted exist
  for (const emp of eligibleEmployees) {
    const t = targets.get(emp.id)!;
    if (t.prevAdjustment < 0 && nonAdjusted.length > 0 && t.target >= t.standard && t.standard > 0) {
      conflicts.push({
        code: 'PREV_MONTH_NIGHT_ADJUSTMENT_CONFLICT',
        severity: 'error',
        employeeId: emp.id,
        employeeName: emp.name,
        message: `${emp.name} requires -1 night duty adjustment from previous month but target (${t.target}) could not be kept below standard (${t.standard}).`,
      });
    }
  }

  void extraToRedistribute;
  return { targets, conflicts };
}

/**
 * Allocates Night Duties across the month preserving Night Sequence and Short Leave Forward-Shifting (MBR 6.2 & 7.5).
 */
export function allocateNightDuties(input: NightAllocationInput): NightAllocationOutput {
  const { calendar, employees, leaveRecords, settings, previousMonthBalances } = input;
  const conflicts: ValidationConflict[] = [];
  const eligibleEmployees = getEligibleNightEmployees(employees, calendar, leaveRecords);
  const E = eligibleEmployees.length;
  const D = calendar.totalDays;

  const { selectedS, formulaN, candidates } = selectDynamicNightStaffing(
    D,
    E,
    settings,
    input.overrideNightStaffing
  );

  const totalNightSlots = D * selectedS;
  const { targets, conflicts: targetConflicts } = computeNightTargets(
    eligibleEmployees,
    totalNightSlots,
    previousMonthBalances
  );
  conflicts.push(...targetConflicts);

  const remainingByEmp = new Map<string, number>();
  for (const [empId, t] of targets.entries()) {
    remainingByEmp.set(empId, t.target);
  }

  // Track locked night assignments first
  const lockedNightsByDate = new Map<string, RosterAssignment[]>();
  const lockedBlockedDates = new Set<string>(); // "empId|date"
  for (const la of input.lockedAssignments ?? []) {
    if (la.shift_code === 'N') {
      const list = lockedNightsByDate.get(la.duty_date) ?? [];
      list.push(la);
      lockedNightsByDate.set(la.duty_date, list);
      const rem = remainingByEmp.get(la.employee_id) ?? 0;
      remainingByEmp.set(la.employee_id, Math.max(0, rem - 1));
    } else if (la.is_locked) {
      lockedBlockedDates.add(`${la.employee_id}|${la.duty_date}`);
    }
  }

  // Sequence queue preserves original Night Sequence order
  const sequenceQueue = [...eligibleEmployees];
  const nightAssignments: RosterAssignment[] = [];
  const forwardShifts: NightAllocationDiagnostics['forwardShifts'] = [];

  // Track employee recovery blackout dates (N/o and D/o after a night duty)
  const recoveryBlocked = new Set<string>(); // "empId|date"
  const assignedNightDates = new Map<string, Set<string>>(); // empId -> Set<date>

  const markNightAndRecovery = (empId: string, date: string, source: RosterAssignment['source'], seqPos: number, isLocked: boolean) => {
    nightAssignments.push({
      employee_id: empId,
      duty_date: date,
      shift_code: 'N',
      is_locked: isLocked,
      is_double_duty: false,
      secondary_shift_code: null,
      source,
      night_sequence_position: seqPos,
    });
    const set = assignedNightDates.get(empId) ?? new Set<string>();
    set.add(date);
    assignedNightDates.set(empId, set);

    // Block day+1 (N/o) and day+2 (D/o) from having another night duty unless part of configured block
    const d1 = addDaysToIsoDate(date, 1);
    const d2 = addDaysToIsoDate(date, 2);
    recoveryBlocked.add(`${empId}|${d1}`);
    recoveryBlocked.add(`${empId}|${d2}`);
  };

  const canWorkNightOnDate = (emp: Employee, date: string, enforceTarget: boolean): boolean => {
    if (isRestrictedFromNightDutyOnDate(emp, date, leaveRecords)) return false;
    if (recoveryBlocked.has(`${emp.id}|${date}`)) return false;
    if (lockedBlockedDates.has(`${emp.id}|${date}`)) return false;
    const empDates = assignedNightDates.get(emp.id);
    if (empDates?.has(date)) return false;
    if (enforceTarget && (remainingByEmp.get(emp.id) ?? 0) <= 0) return false;
    return true;
  };

  const blockLength = Math.max(1, settings.night_block_length);

  // Walk days in chronological order
  for (let dayIdx = 0; dayIdx < calendar.days.length; dayIdx++) {
    const day = calendar.days[dayIdx];
    const date = day.date;

    const alreadyOnDate = lockedNightsByDate.get(date) ?? [];
    for (const locked of alreadyOnDate) {
      markNightAndRecovery(
        locked.employee_id,
        date,
        locked.source,
        locked.night_sequence_position ?? 0,
        true
      );
    }

    const existingCount = nightAssignments.filter((a) => a.duty_date === date).length;
    let needed = selectedS - existingCount;
    if (needed <= 0) continue;

    // Support configurable Night Block Length > 1 by continuing employees who started a block yesterday
    if (blockLength > 1 && dayIdx > 0) {
      const prevDate = calendar.days[dayIdx - 1].date;
      for (const emp of sequenceQueue) {
        if (needed <= 0) break;
        const dates = assignedNightDates.get(emp.id);
        if (!dates?.has(prevDate)) continue;
        // Count consecutive nights ending yesterday
        let streak = 0;
        for (let back = 1; back <= blockLength; back++) {
          const checkD = addDaysToIsoDate(date, -back);
          if (dates.has(checkD)) streak += 1;
          else break;
        }
        if (streak > 0 && streak < blockLength && !isRestrictedFromNightDutyOnDate(emp, date, leaveRecords) && !lockedBlockedDates.has(`${emp.id}|${date}`)) {
          // Temporarily allow continuation within the block
          recoveryBlocked.delete(`${emp.id}|${date}`);
          if (canWorkNightOnDate(emp, date, true)) {
            markNightAndRecovery(emp.id, date, 'auto', emp.night_sequence_order, false);
            remainingByEmp.set(emp.id, Math.max(0, (remainingByEmp.get(emp.id) ?? 0) - 1));
            needed -= 1;
          }
        }
      }
    }

    // Fill remaining night slots from the Night Sequence queue
    let attempts = 0;
    const shortLeaveDeferredToday: Employee[] = [];

    while (needed > 0 && attempts < sequenceQueue.length * 2) {
      attempts += 1;
      const candidate = sequenceQueue.shift();
      if (!candidate) break;

      if (hasShortLeaveOnDate(candidate.id, date, leaveRecords)) {
        // MBR Sec 6.2: Short Leave inside Night Sequence -> forward-shift next eligible candidate
        // and place Short Leave employee at the end of sequence!
        shortLeaveDeferredToday.push(candidate);
        sequenceQueue.push(candidate);
        continue;
      }

      if (canWorkNightOnDate(candidate, date, true)) {
        const wasForwardShifted = shortLeaveDeferredToday.length > 0;
        const source: RosterAssignment['source'] = wasForwardShifted ? 'forward_shift' : 'auto';
        markNightAndRecovery(candidate.id, date, source, candidate.night_sequence_order, false);
        remainingByEmp.set(candidate.id, Math.max(0, (remainingByEmp.get(candidate.id) ?? 0) - 1));
        needed -= 1;
        sequenceQueue.push(candidate);

        if (wasForwardShifted) {
          const deferredEmp = shortLeaveDeferredToday.shift()!;
          forwardShifts.push({
            date,
            shortLeaveEmployeeId: deferredEmp.id,
            shiftedInEmployeeId: candidate.id,
            reason: `Short Leave forward-shift: ${candidate.name} shifted forward for ${deferredEmp.name}`,
          });
        }
      } else {
        sequenceQueue.push(candidate);
      }
    }

    // Fallback pass without strict target cap (still NEVER breaking N/o, D/o, Leave, or Eligibility)
    if (needed > 0) {
      for (let i = 0; i < sequenceQueue.length && needed > 0; i++) {
        const candidate = sequenceQueue[i];
        if (canWorkNightOnDate(candidate, date, false)) {
          const wasForwardShifted = shortLeaveDeferredToday.length > 0;
          markNightAndRecovery(
            candidate.id,
            date,
            wasForwardShifted ? 'forward_shift' : 'auto',
            candidate.night_sequence_order,
            false
          );
          remainingByEmp.set(candidate.id, Math.max(0, (remainingByEmp.get(candidate.id) ?? 0) - 1));
          needed -= 1;
          if (wasForwardShifted) {
            const deferredEmp = shortLeaveDeferredToday.shift()!;
            forwardShifts.push({
              date,
              shortLeaveEmployeeId: deferredEmp.id,
              shiftedInEmployeeId: candidate.id,
              reason: `Short Leave forward-shift (target overflow): ${candidate.name} shifted forward for ${deferredEmp.name}`,
            });
          }
        }
      }
    }

    if (needed > 0) {
      conflicts.push({
        code: shortLeaveDeferredToday.length > 0 ? 'SHORT_LEAVE_FORWARD_SHIFT_FAILED' : 'NIGHT_ALLOCATION_INFEASIBLE',
        severity: 'error',
        date,
        message: `Could not assign ${needed} required Night Duty slot(s) on ${date} without violating Leave, N/o, D/o, or Eligibility constraints.`,
      });
    }
  }

  return {
    diagnostics: {
      daysInMonth: D,
      eligibleEmployeeCount: E,
      selectedNightStaffing: selectedS,
      formulaN,
      totalNightSlots,
      candidateEvaluations: candidates,
      forwardShifts,
    },
    nightAssignments,
    targetCountsByEmployee: targets,
    conflicts,
  };
}

'use client';

import { SHIFT_BENGALI_CODES, ShiftCode } from '@/domain/types';

const BADGE_STYLES: Record<ShiftCode, string> = {
  M: 'bg-amber-100 text-amber-900 border-amber-300',
  E: 'bg-sky-100 text-sky-900 border-sky-300',
  N: 'bg-indigo-700 text-white border-indigo-800',
  NO: 'bg-purple-100 text-purple-900 border-purple-300',
  DO: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  OFF: 'bg-slate-100 text-slate-600 border-slate-200',
  LEAVE: 'bg-rose-100 text-rose-900 border-rose-300',
  TRAINING: 'bg-orange-100 text-orange-900 border-orange-300',
};

export function ShiftBadge({
  shiftCode,
  isDoubleDuty = false,
  secondaryShift = null,
  isLocked = false,
}: {
  shiftCode: ShiftCode;
  isDoubleDuty?: boolean;
  secondaryShift?: 'M' | 'E' | null;
  isLocked?: boolean;
}) {
  const label = SHIFT_BENGALI_CODES[shiftCode] ?? shiftCode;
  const fullLabel =
    isDoubleDuty && secondaryShift
      ? `${label}+${SHIFT_BENGALI_CODES[secondaryShift]}`
      : label;

  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${BADGE_STYLES[shiftCode]}`}
      title={isLocked ? `${fullLabel} (Locked)` : fullLabel}
    >
      {fullLabel}
      {isLocked && <span className="ml-0.5 text-[10px]" aria-label="locked">🔒</span>}
    </span>
  );
}

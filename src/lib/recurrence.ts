import type {
  RecurrenceCustomUnit,
  RecurrenceFrequency,
  TaskItem,
  TaskRecurrence,
} from '../types/pomotask';

export const DEFAULT_RECURRENCE: TaskRecurrence = {
  frequency: 'none',
  interval: 1,
  customUnit: 'days',
  daysOfWeek: [],
  endDate: '',
};

const VALID_FREQUENCIES: RecurrenceFrequency[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'custom',
];

const VALID_UNITS: RecurrenceCustomUnit[] = ['days', 'weeks', 'months', 'years'];

export const WEEKDAY_OPTIONS_ES: Array<{ day: number; short: string; label: string }> = [
  { day: 1, short: 'L', label: 'Lun' },
  { day: 2, short: 'M', label: 'Mar' },
  { day: 3, short: 'X', label: 'Mié' },
  { day: 4, short: 'J', label: 'Jue' },
  { day: 5, short: 'V', label: 'Vie' },
  { day: 6, short: 'S', label: 'Sáb' },
  { day: 0, short: 'D', label: 'Dom' },
];

export function sanitizeRecurrence(input?: Partial<TaskRecurrence> | null): TaskRecurrence {
  if (!input || !input.frequency || !VALID_FREQUENCIES.includes(input.frequency)) {
    return { ...DEFAULT_RECURRENCE };
  }
  const frequency = input.frequency;
  if (frequency === 'none') {
    return { ...DEFAULT_RECURRENCE };
  }

  const rawInterval = typeof input.interval === 'number' && Number.isFinite(input.interval) ? input.interval : 1;
  const interval = Math.min(365, Math.max(1, Math.round(rawInterval)));

  const defaultUnit: RecurrenceCustomUnit =
    frequency === 'weekly'
      ? 'weeks'
      : frequency === 'monthly'
        ? 'months'
        : frequency === 'yearly'
          ? 'years'
          : 'days';

  const customUnit =
    frequency === 'custom' && input.customUnit && VALID_UNITS.includes(input.customUnit)
      ? input.customUnit
      : defaultUnit;

  const daysOfWeek =
    frequency === 'weekly' || (frequency === 'custom' && customUnit === 'weeks')
      ? Array.from(
          new Set(
            (input.daysOfWeek || [])
              .filter((d) => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)
          )
        )
          .sort((a, b) => a - b)
          .slice(0, 7)
      : [];

  const endDate =
    typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
      ? input.endDate.trim()
      : '';

  return {
    frequency,
    interval,
    customUnit,
    daysOfWeek,
    endDate,
  };
}

export function isActiveRecurrence(rec?: Partial<TaskRecurrence> | null): boolean {
  return Boolean(rec && rec.frequency && rec.frequency !== 'none');
}

export function formatRecurrenceLabel(rec?: Partial<TaskRecurrence> | null): string {
  if (!rec || !rec.frequency || rec.frequency === 'none') return '';
  const clean = sanitizeRecurrence(rec);

  const dayNames = clean.daysOfWeek
    .map((d) => WEEKDAY_OPTIONS_ES.find((o) => o.day === d)?.label || '')
    .filter(Boolean);
  const daysSuffix = dayNames.length > 0 ? ` (${dayNames.join(', ')})` : '';
  const endSuffix = clean.endDate ? ` · hasta ${clean.endDate}` : '';

  if (clean.frequency === 'daily') {
    return `Diaria${endSuffix}`;
  }
  if (clean.frequency === 'weekly') {
    return `Semanal${daysSuffix}${endSuffix}`;
  }
  if (clean.frequency === 'monthly') {
    return `Mensual${endSuffix}`;
  }
  if (clean.frequency === 'yearly') {
    return `Anual${endSuffix}`;
  }

  const n = clean.interval;
  const unitLabel =
    clean.customUnit === 'days'
      ? n === 1
        ? 'día'
        : 'días'
      : clean.customUnit === 'weeks'
        ? n === 1
          ? 'semana'
          : 'semanas'
        : clean.customUnit === 'months'
          ? n === 1
            ? 'mes'
            : 'meses'
          : n === 1
            ? 'año'
            : 'años';

  return `Cada ${n} ${unitLabel}${daysSuffix}${endSuffix}`;
}

function parseLocalDate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setHours(0, 0, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addMonthsClamped(base: Date, months: number): Date {
  const targetMonthIndex = base.getMonth() + months;
  const targetYear = base.getFullYear() + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const day = Math.min(base.getDate(), maxDayInMonth);
  const next = new Date(targetYear, normalizedMonth, day);
  next.setHours(0, 0, 0, 0);
  return next;
}

export function addDaysToDateKey(dateStr: string, deltaDays: number): string {
  const base = parseLocalDate(dateStr);
  if (!base) return dateStr;
  const next = new Date(base);
  next.setDate(next.getDate() + deltaDays);
  return formatLocalDate(next);
}

export function computeNextOccurrenceDates(
  task: Pick<TaskItem, 'startDate' | 'dueDate'>,
  recurrence: TaskRecurrence
): { nextStartDate: string; nextDueDate: string; shiftDays: number } | null {
  const clean = sanitizeRecurrence(recurrence);
  if (clean.frequency === 'none') return null;

  const todayKey = formatLocalDate(new Date());
  const baseDueStr =
    (task.dueDate && parseLocalDate(task.dueDate) ? task.dueDate : '') ||
    (task.startDate && parseLocalDate(task.startDate) ? task.startDate : '') ||
    todayKey;

  const baseDueDate = parseLocalDate(baseDueStr) || new Date();
  baseDueDate.setHours(0, 0, 0, 0);

  let nextDue: Date;

  if (clean.frequency === 'daily') {
    nextDue = new Date(baseDueDate);
    nextDue.setDate(nextDue.getDate() + 1);
  } else if (
    clean.frequency === 'weekly' ||
    (clean.frequency === 'custom' && clean.customUnit === 'weeks')
  ) {
    const intervalWeeks = clean.frequency === 'weekly' ? 1 : clean.interval;
    if (clean.daysOfWeek.length > 0) {
      const currentDow = baseDueDate.getDay();
      const sortedDows = [...clean.daysOfWeek].sort((a, b) => a - b);
      const laterInSameWeek = sortedDows.find((d) => d > currentDow);
      if (laterInSameWeek !== undefined) {
        nextDue = new Date(baseDueDate);
        nextDue.setDate(nextDue.getDate() + (laterInSameWeek - currentDow));
      } else {
        const firstDow = sortedDows[0];
        const daysUntilFirstNextCycle = 7 - currentDow + (intervalWeeks - 1) * 7 + firstDow;
        nextDue = new Date(baseDueDate);
        nextDue.setDate(nextDue.getDate() + daysUntilFirstNextCycle);
      }
    } else {
      nextDue = new Date(baseDueDate);
      nextDue.setDate(nextDue.getDate() + 7 * intervalWeeks);
    }
  } else if (
    clean.frequency === 'monthly' ||
    (clean.frequency === 'custom' && clean.customUnit === 'months')
  ) {
    const intervalMonths = clean.frequency === 'monthly' ? 1 : clean.interval;
    nextDue = addMonthsClamped(baseDueDate, intervalMonths);
  } else if (
    clean.frequency === 'yearly' ||
    (clean.frequency === 'custom' && clean.customUnit === 'years')
  ) {
    const intervalYears = clean.frequency === 'yearly' ? 1 : clean.interval;
    nextDue = addMonthsClamped(baseDueDate, 12 * intervalYears);
  } else {
    nextDue = new Date(baseDueDate);
    nextDue.setDate(nextDue.getDate() + clean.interval);
  }

  const nextDueKey = formatLocalDate(nextDue);
  if (clean.endDate && nextDueKey > clean.endDate) {
    return null;
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const shiftDays = Math.round((nextDue.getTime() - baseDueDate.getTime()) / dayMs);

  let nextStartDate = nextDueKey;
  if (task.startDate && parseLocalDate(task.startDate)) {
    nextStartDate = addDaysToDateKey(task.startDate, shiftDays);
  }

  return {
    nextStartDate,
    nextDueDate: task.dueDate ? nextDueKey : '',
    shiftDays,
  };
}

export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';

export interface TimeZoneOption {
  id: string;
  label: string;
  region: string;
}

export const TIMEZONE_OPTIONS: TimeZoneOption[] = [
  { id: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires, Argentina (GMT-3)', region: 'Argentina' },
  { id: 'America/Argentina/Cordoba', label: 'Córdoba, Argentina (GMT-3)', region: 'Argentina' },
  { id: 'America/Argentina/Mendoza', label: 'Mendoza, Argentina (GMT-3)', region: 'Argentina' },
  { id: 'America/Montevideo', label: 'Montevideo, Uruguay (GMT-3)', region: 'Sudamérica' },
  { id: 'America/Santiago', label: 'Santiago, Chile (GMT-4/-3)', region: 'Sudamérica' },
  { id: 'America/Sao_Paulo', label: 'São Paulo, Brasil (GMT-3)', region: 'Sudamérica' },
  { id: 'America/Asuncion', label: 'Asunción, Paraguay (GMT-4/-3)', region: 'Sudamérica' },
  { id: 'America/La_Paz', label: 'La Paz, Bolivia (GMT-4)', region: 'Sudamérica' },
  { id: 'America/Lima', label: 'Lima, Perú (GMT-5)', region: 'Sudamérica' },
  { id: 'America/Bogota', label: 'Bogotá, Colombia (GMT-5)', region: 'Sudamérica' },
  { id: 'America/Mexico_City', label: 'Ciudad de México (GMT-6)', region: 'Norteamérica' },
  { id: 'America/New_York', label: 'Nueva York, EE. UU. (EST/EDT)', region: 'Norteamérica' },
  { id: 'America/Los_Angeles', label: 'Los Ángeles, EE. UU. (PST/PDT)', region: 'Norteamérica' },
  { id: 'Europe/Madrid', label: 'Madrid, España (CET/CEST)', region: 'Europa' },
  { id: 'Europe/London', label: 'Londres, Reino Unido (GMT/BST)', region: 'Europa' },
  { id: 'UTC', label: 'UTC (Tiempo Universal Coordinado)', region: 'Global' },
];

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function sanitizeTimeZone(raw?: string): string {
  const candidate = (raw || '').trim();
  if (candidate && isValidTimeZone(candidate)) return candidate;
  return DEFAULT_TIMEZONE;
}

export function sanitizeStartTime(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}`;
}

export function timeToMinutes(hhmm?: string): number | null {
  const clean = sanitizeStartTime(hhmm);
  if (!clean) return null;
  const [hh, mm] = clean.split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesToTimeString(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const base = timeToMinutes(hhmm);
  if (base === null) return '';
  return minutesToTimeString(base + deltaMinutes);
}

export function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hours} h` : `${hours} h ${rem} min`;
}

export function calculateEstimatedMinutes(estimatedPomodoros: number, workMinutes: number): number {
  const pomos = Math.min(50, Math.max(1, Math.round(estimatedPomodoros || 1)));
  const perPomo = Math.min(120, Math.max(1, Math.round(workMinutes || 25)));
  return pomos * perPomo;
}

export interface ZonedDateParts {
  dateKey: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  totalMinutes: number;
  hhmm: string;
}

export function getZonedDateParts(date: Date, timeZone: string = DEFAULT_TIMEZONE): ZonedDateParts {
  const tz = sanitizeTimeZone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    dateKey,
    year,
    month,
    day,
    hour,
    minute,
    second,
    totalMinutes: hour * 60 + minute,
    hhmm,
  };
}

export function getZonedTodayDateKey(timeZone: string = DEFAULT_TIMEZONE): string {
  return getZonedDateParts(new Date(), timeZone).dateKey;
}

export function formatTimeInZone(isoOrDate: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return getZonedDateParts(d, timeZone).hhmm;
}

export function getTimeZoneShortLabel(timeZone: string = DEFAULT_TIMEZONE): string {
  const tz = sanitizeTimeZone(timeZone);
  const preset = TIMEZONE_OPTIONS.find((opt) => opt.id === tz);
  if (preset) return preset.label;
  try {
    const parts = new Intl.DateTimeFormat('es-AR', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    const offset = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    const city = tz.split('/').pop()?.replace(/_/g, ' ') || tz;
    return offset ? `${city} (${offset})` : city;
  } catch {
    return tz;
  }
}

export function getTimeZoneOffsetGmt(timeZone: string = DEFAULT_TIMEZONE): string {
  const tz = sanitizeTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('es-AR', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT-3';
  } catch {
    return 'GMT-3';
  }
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

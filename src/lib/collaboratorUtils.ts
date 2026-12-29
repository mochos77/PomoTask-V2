import type { Collaborator, TaskItem } from '../types/pomotask';

const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function getCollaboratorFullName(
  c: Pick<Collaborator, 'firstName' | 'lastName'>
): string {
  return `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Sin nombre';
}

export function sanitizeWhatsAppPhone(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return digits;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  if (
    (navigator.maxTouchPoints > 1 ||
      window.matchMedia?.('(pointer: coarse)')?.matches) &&
    window.innerWidth < 1024
  ) {
    return true;
  }
  return false;
}

export function buildWhatsAppWebUrl(phone: string, message: string): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || '');
  if (digits) {
    return `https://web.whatsapp.com/send?phone=${digits}&text=${encodedText}`;
  }
  return `https://web.whatsapp.com/send?text=${encodedText}`;
}

export function buildWhatsAppMobileAppUrl(phone: string, message: string): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || '');
  if (digits) {
    return `whatsapp://send?phone=${digits}&text=${encodedText}`;
  }
  return `whatsapp://send?text=${encodedText}`;
}

export function buildWhatsAppMeUrl(phone: string, message: string): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || '');
  if (digits) {
    return `https://wa.me/${digits}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

export function buildWhatsAppApiUrl(phone: string, message: string): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || '');
  if (digits) {
    return `https://api.whatsapp.com/send?phone=${digits}&text=${encodedText}`;
  }
  return `https://api.whatsapp.com/send?text=${encodedText}`;
}

function parseDateKeyToUtcMs(dateKey: string): number | null {
  const match = (dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

export function diffDateKeysDays(fromDateKey: string, toDateKey: string): number {
  const fromMs = parseDateKeyToUtcMs(fromDateKey);
  const toMs = parseDateKeyToUtcMs(toDateKey);
  if (fromMs === null || toMs === null) return Number.NaN;
  return Math.round((toMs - fromMs) / 86400000);
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function buildOccurrenceDateKey(year: number, month: number, day: number): string {
  const safeDay = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export interface BirthdayInfo {
  daysUntil: number;
  isToday: boolean;
  turningAge: number | null;
  formattedMonthDay: string;
  nextDateKey: string;
}

export function getBirthdayInfo(
  birthDate: string,
  todayDateKey: string
): BirthdayInfo | null {
  const birthMatch = (birthDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const todayMatch = (todayDateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!birthMatch || !todayMatch) return null;

  const birthYear = Number(birthMatch[1]);
  const birthMonth = Number(birthMatch[2]);
  const birthDay = Number(birthMatch[3]);
  if (birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) return null;

  const todayYear = Number(todayMatch[1]);

  let nextDateKey = buildOccurrenceDateKey(todayYear, birthMonth, birthDay);
  let daysUntil = diffDateKeysDays(todayDateKey, nextDateKey);
  let targetYear = todayYear;

  if (Number.isNaN(daysUntil)) return null;
  if (daysUntil < 0) {
    targetYear = todayYear + 1;
    nextDateKey = buildOccurrenceDateKey(targetYear, birthMonth, birthDay);
    daysUntil = diffDateKeysDays(todayDateKey, nextDateKey);
  }

  const turningAge =
    birthYear >= 1900 && birthYear <= targetYear ? targetYear - birthYear : null;
  const formattedMonthDay = `${birthDay} ${MONTHS_ES_SHORT[birthMonth - 1] || ''}`;

  return {
    daysUntil,
    isToday: daysUntil === 0,
    turningAge,
    formattedMonthDay,
    nextDateKey,
  };
}

export function buildTaskReminderText(params: {
  recipientName: string;
  task: TaskItem;
  workspaceName?: string;
  daysUntilDue?: number;
}): string {
  const { recipientName, task, workspaceName, daysUntilDue } = params;
  const lines: string[] = [
    `Hola ${recipientName || 'equipo'},`,
    '',
    `Te comparto un recordatorio sobre la tarea: "${task.title}".`,
  ];

  if (workspaceName) {
    lines.push(`Espacio / Grupo: ${workspaceName}`);
  }
  if (task.dueDate) {
    if (typeof daysUntilDue === 'number' && !Number.isNaN(daysUntilDue)) {
      if (daysUntilDue < 0) {
        lines.push(
          `Fecha límite: ${task.dueDate} (vencida hace ${Math.abs(daysUntilDue)} día${Math.abs(daysUntilDue) === 1 ? '' : 's'})`
        );
      } else if (daysUntilDue === 0) {
        lines.push(`Fecha límite: ${task.dueDate} (vence hoy)`);
      } else {
        lines.push(
          `Fecha límite: ${task.dueDate} (en ${daysUntilDue} día${daysUntilDue === 1 ? '' : 's'})`
        );
      }
    } else {
      lines.push(`Fecha límite: ${task.dueDate}`);
    }
  }
  if (task.startTime) {
    lines.push(`Horario programado: ${task.startTime} hs`);
  }
  if (task.description?.trim()) {
    lines.push(`Detalle: ${task.description.trim()}`);
  }

  lines.push('', '¡Gracias!');
  return lines.join('\n');
}

export function buildBirthdayGreetingText(params: {
  collaborator: Collaborator;
  senderName?: string;
}): string {
  const fullName = getCollaboratorFullName(params.collaborator);
  const firstName = params.collaborator.firstName?.trim() || fullName;
  const signOff = params.senderName?.trim() ? `\n\nUn saludo grande,\n${params.senderName.trim()}` : '';
  return `¡Muy feliz cumpleaños, ${firstName}! Que pases un excelente día y un gran año por delante.${signOff}`;
}

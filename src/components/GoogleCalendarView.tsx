import { WheelField } from './WheelField';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Plus,
  Trash2,
  ExternalLink,
  Clock,
  Video,
  MapPin,
  Users,
  X,
  List,
  Search,
  ListTodo,
  CheckCircle2,
  Globe,
  Settings2,
} from 'lucide-react';
import {
  addMinutesToTime,
  calculateEstimatedMinutes,
  DEFAULT_TIMEZONE,
  formatCountdownMMSS,
  formatDurationMinutes,
  getTimeZoneOffsetGmt,
  getTimeZoneShortLabel,
  getZonedDateParts,
  sanitizeStartTime,
  sanitizeTimeZone,
  TIMEZONE_OPTIONS,
  timeToMinutes,
} from '../lib/timeUtils';
import {
  QUADRANT_META,
  type ActivePomodoroState,
  type GoogleCalendarEvent,
  type GoogleCalendarListEntry,
  type SubtaskItem,
  type TaskItem,
} from '../types/pomotask';
import { UserAvatar } from './UserAvatar';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface GoogleCalendarViewProps {
  tasks: TaskItem[];
  subtasksByTaskId?: Record<string, SubtaskItem[]>;
  currentUserId?: string;
  avatarMap?: AvatarLookupMap;
  googleEvents: GoogleCalendarEvent[];
  googleCalendars: GoogleCalendarListEntry[];
  needsCalendarListReconnect: boolean;
  hasGoogleToken: boolean;
  isLoadingEvents: boolean;
  eventsError: string | null;
  workMinutes: number;
  timeZone?: string;
  activePomodoro?: ActivePomodoroState | null;
  onChangeTimeZone?: (tz: string) => Promise<void> | void;
  onRefreshEvents: (referenceDate: Date) => Promise<void>;
  onReconnectGoogle: () => Promise<void>;
  onSelectTask: (task: TaskItem) => void;
  onRequestCreateEvent: (draft: {
    summary: string;
    description: string;
    dateStr: string;
    startTime: string;
    durationMinutes: number;
    calendarId?: string;
    location?: string;
    attendeesEmails?: string[];
    addGoogleMeet?: boolean;
  }) => void;
  onRequestDeleteEvent: (ev: GoogleCalendarEvent) => void;
  onRequestTimeBlockTask: (
    task: TaskItem,
    slot: { dateStr: string; startTime: string; durationMinutes: number }
  ) => void;
  onConvertEventToTask: (ev: GoogleCalendarEvent) => void;
}

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const HOURS_ARRAY = Array.from({ length: 24 }, (_, h) => h);
const HOUR_HEIGHT = 56;

function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - day);
  return copy;
}

function dateKeyToNoonDate(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function getEventMeetingUrl(ev: GoogleCalendarEvent): string | null {
  if (ev.hangoutLink) return ev.hangoutLink;
  const videoEntry = ev.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  );
  if (videoEntry?.uri) return videoEntry.uri;
  const anyEntry = ev.conferenceData?.entryPoints?.find((ep) => ep.uri && /^https?:\/\//i.test(ep.uri));
  return anyEntry?.uri || null;
}

export function isMeetingEvent(ev: GoogleCalendarEvent): boolean {
  if (getEventMeetingUrl(ev)) return true;
  if (ev.attendees && ev.attendees.length > 0) return true;
  const text = `${ev.summary || ''} ${ev.location || ''}`.toLowerCase();
  return /(reuni[oó]n|meeting|meet\.google|zoom\.us|teams\.microsoft|llamada|call|daily|standup|sync|entrevista|demo|review)/i.test(
    text
  );
}

export function getEventDateKeys(
  ev: GoogleCalendarEvent,
  timeZone: string = DEFAULT_TIMEZONE
): string[] {
  const keys: string[] = [];
  if (ev.start.date) {
    const startParts = ev.start.date.split('-').map(Number);
    const startDt = new Date(startParts[0], startParts[1] - 1, startParts[2]);
    let endDt = new Date(startDt);
    if (ev.end.date) {
      const endParts = ev.end.date.split('-').map(Number);
      // Google Calendar all-day end.date is exclusive
      endDt = new Date(endParts[0], endParts[1] - 1, endParts[2] - 1);
    }
    if (endDt < startDt) endDt = new Date(startDt);
    const cursor = new Date(startDt);
    let safety = 0;
    while (cursor <= endDt && safety < 60) {
      keys.push(toLocalDateStr(cursor));
      cursor.setDate(cursor.getDate() + 1);
      safety++;
    }
    return keys;
  }

  if (ev.start.dateTime) {
    const tz = sanitizeTimeZone(timeZone);
    const startDt = new Date(ev.start.dateTime);
    let endDt = ev.end.dateTime ? new Date(ev.end.dateTime) : new Date(startDt);
    if (endDt.getTime() > startDt.getTime()) {
      endDt = new Date(endDt.getTime() - 1000);
    }
    const startKey = getZonedDateParts(startDt, tz).dateKey;
    const endKey = getZonedDateParts(endDt, tz).dateKey;
    const [sy, sm, sd] = startKey.split('-').map(Number);
    const [ey, em, ed] = endKey.split('-').map(Number);
    const cursor = new Date(sy, sm - 1, sd);
    const lastDay = new Date(ey, em - 1, ed);
    let safety = 0;
    while (cursor <= lastDay && safety < 60) {
      keys.push(toLocalDateStr(cursor));
      cursor.setDate(cursor.getDate() + 1);
      safety++;
    }
  }
  return keys;
}

function formatEventTime(ev: GoogleCalendarEvent, timeZone: string = DEFAULT_TIMEZONE): string {
  if (!ev.start.dateTime) return 'Todo el día';
  const tz = sanitizeTimeZone(timeZone);
  const start = getZonedDateParts(new Date(ev.start.dateTime), tz).hhmm;
  const end = ev.end.dateTime ? getZonedDateParts(new Date(ev.end.dateTime), tz).hhmm : null;
  return end ? `${start}–${end}` : start;
}

function formatEventTypeLabel(ev: GoogleCalendarEvent): string {
  if (ev.eventType === 'outOfOffice') return 'Fuera de oficina';
  if (ev.eventType === 'focusTime') return 'Tiempo de enfoque';
  if (ev.eventType === 'workingLocation') return 'Ubicación laboral';
  if (ev.eventType === 'birthday') return 'Cumpleaños';
  if (ev.eventType === 'fromGmail') return 'Desde Gmail';
  if (isMeetingEvent(ev)) return 'Reunión';
  return 'Evento';
}

function formatRsvpStatus(status?: string): string {
  if (status === 'accepted') return 'Aceptó';
  if (status === 'declined') return 'Rechazó';
  if (status === 'tentative') return 'Tal vez';
  return 'Pendiente';
}

type TimedBlock =
  | {
      kind: 'event';
      key: string;
      startMin: number;
      endMin: number;
      event: GoogleCalendarEvent;
      col: number;
      totalCols: number;
    }
  | {
      kind: 'task';
      key: string;
      startMin: number;
      endMin: number;
      task: TaskItem;
      startLabel: string;
      endLabel: string;
      durationMins: number;
      col: number;
      totalCols: number;
    };

function layoutTimedBlocksForDay(
  dateKey: string,
  dayEvents: GoogleCalendarEvent[],
  dayTasks: TaskItem[],
  workMinutes: number,
  timeZone: string
): TimedBlock[] {
  const tz = sanitizeTimeZone(timeZone);
  const raw: TimedBlock[] = [];

  for (const ev of dayEvents) {
    if (!ev.start.dateTime) continue;
    const startDt = new Date(ev.start.dateTime);
    const endDt = ev.end.dateTime
      ? new Date(ev.end.dateTime)
      : new Date(startDt.getTime() + 30 * 60 * 1000);
    const startParts = getZonedDateParts(startDt, tz);
    const endMinus1s = endDt.getTime() > startDt.getTime() ? new Date(endDt.getTime() - 1000) : endDt;
    const endParts = getZonedDateParts(endMinus1s, tz);

    const startMin = startParts.dateKey < dateKey ? 0 : startParts.totalMinutes;
    let endMin =
      endParts.dateKey > dateKey
        ? 1440
        : endParts.totalMinutes + (endDt.getTime() > startDt.getTime() ? 1 : 0);
    if (endMin <= startMin + 20) {
      endMin = Math.min(1440, startMin + 25);
    }

    raw.push({
      kind: 'event',
      key: `ev_${ev.calendarId || 'primary'}_${ev.id}_${dateKey}`,
      startMin,
      endMin,
      event: ev,
      col: 0,
      totalCols: 1,
    });
  }

  for (const t of dayTasks) {
    const cleanStart = sanitizeStartTime(t.startTime);
    if (!cleanStart) continue;
    const startMin = timeToMinutes(cleanStart);
    if (startMin === null) continue;
    const durationMins = calculateEstimatedMinutes(t.estimatedPomodoros, workMinutes);
    const endMin = Math.min(1440, startMin + Math.max(25, durationMins));
    const endLabel = addMinutesToTime(cleanStart, durationMins);

    raw.push({
      kind: 'task',
      key: `tsk_${t.id}_${dateKey}`,
      startMin,
      endMin,
      task: t,
      startLabel: cleanStart,
      endLabel,
      durationMins,
      col: 0,
      totalCols: 1,
    });
  }

  if (raw.length === 0) return [];
  raw.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  // Cluster overlapping blocks so each cluster computes independent column counts
  let cluster: TimedBlock[] = [];
  let clusterEnd = -1;

  const finalizeCluster = (items: TimedBlock[]) => {
    if (items.length === 0) return;
    const colEnds: number[] = [];
    for (const item of items) {
      let placedCol = colEnds.findIndex((endT) => endT <= item.startMin);
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[placedCol] = item.endMin;
      }
      item.col = placedCol;
    }
    const colsCount = Math.max(1, colEnds.length);
    for (const item of items) {
      item.totalCols = colsCount;
    }
  };

  for (const block of raw) {
    if (cluster.length === 0 || block.startMin < clusterEnd) {
      cluster.push(block);
      clusterEnd = Math.max(clusterEnd, block.endMin);
    } else {
      finalizeCluster(cluster);
      cluster = [block];
      clusterEnd = block.endMin;
    }
  }
  finalizeCluster(cluster);

  return raw;
}

export const GoogleCalendarView: React.FC<GoogleCalendarViewProps> = ({
  tasks,
  subtasksByTaskId = {},
  currentUserId = '',
  avatarMap = {},
  googleEvents,
  googleCalendars,
  needsCalendarListReconnect,
  hasGoogleToken,
  isLoadingEvents,
  eventsError,
  workMinutes,
  timeZone = DEFAULT_TIMEZONE,
  activePomodoro = null,
  onChangeTimeZone,
  onRefreshEvents,
  onReconnectGoogle,
  onSelectTask,
  onRequestCreateEvent,
  onRequestDeleteEvent,
  onRequestTimeBlockTask,
  onConvertEventToTask,
}) => {
  const activeTimeZone = sanitizeTimeZone(timeZone);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const nowParts = useMemo(() => getZonedDateParts(nowTick, activeTimeZone), [nowTick, activeTimeZone]);
  const todayStr = nowParts.dateKey;

  const [calMode, setCalMode] = useState<'week' | 'day' | 'month' | 'agenda'>('week');
  const [cursorDate, setCursorDate] = useState<Date>(() =>
    dateKeyToNoonDate(getZonedDateParts(new Date(), activeTimeZone).dateKey)
  );
  const [hiddenCalendarIds, setHiddenCalendarIds] = useState<Set<string>>(new Set());
  const [showTasksOverlay, setShowTasksOverlay] = useState(true);
  const [eventFilter, setEventFilter] = useState<'all' | 'meetings' | 'other'>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<GoogleCalendarEvent | null>(null);
  const [tzModalOpen, setTzModalOpen] = useState(false);
  const [tzSearch, setTzSearch] = useState('');
  const [savingTz, setSavingTz] = useState(false);

  // Quick Google Calendar Event / Meeting form
  const [showNewEventForm, setShowNewEventForm] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evCalendarId, setEvCalendarId] = useState('primary');
  const [evDate, setEvDate] = useState(() => getZonedDateParts(new Date(), activeTimeZone).dateKey);
  const [evStartTime, setEvStartTime] = useState('10:00');
  const [evDuration, setEvDuration] = useState(60);
  const [evLocation, setEvLocation] = useState('');
  const [evAttendees, setEvAttendees] = useState('');
  const [evAddMeet, setEvAddMeet] = useState(false);
  const [evNotes, setEvNotes] = useState('');

  // Time blocking state
  const [blockDate, setBlockDate] = useState(() =>
    getZonedDateParts(new Date(), activeTimeZone).dateKey
  );
  const [blockTime, setBlockTime] = useState('09:00');

  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  // Update live current-time line every 30 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(new Date());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Scroll hourly grid near current hour when entering Day or Week view
  useEffect(() => {
    if (calMode !== 'week' && calMode !== 'day') return;
    const el = gridScrollRef.current;
    if (!el) return;
    const targetHour = Math.max(0, nowParts.hour - 2);
    el.scrollTop = targetHour * HOUR_HEIGHT;
  }, [calMode, activeTimeZone]);

  const writableCalendars = useMemo(
    () =>
      googleCalendars.filter(
        (c) => c.primary || c.accessRole === 'owner' || c.accessRole === 'writer'
      ),
    [googleCalendars]
  );

  const taskByGoogleEventId = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const t of tasks) {
      if (t.googleEventId) {
        map.set(t.googleEventId, t);
      }
    }
    return map;
  }, [tasks]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return googleEvents.filter((ev) => {
      if (taskByGoogleEventId.has(ev.id)) return false;
      const cid = ev.calendarId || 'primary';
      if (hiddenCalendarIds.has(cid)) return false;
      const meeting = isMeetingEvent(ev);
      if (eventFilter === 'meetings' && !meeting) return false;
      if (eventFilter === 'other' && meeting) return false;
      if (q) {
        const hay = `${ev.summary || ''} ${ev.description || ''} ${ev.location || ''} ${
          ev.calendarName || ''
        } ${(ev.attendees || []).map((a) => `${a.displayName || ''} ${a.email}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [googleEvents, taskByGoogleEventId, hiddenCalendarIds, eventFilter, searchText]);

  const activeTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'archived' && t.status !== 'completed')
        .sort((a, b) => {
          const rank: Record<string, number> = { do: 0, schedule: 1, delegate: 2, eliminate: 3 };
          return (rank[a.quadrant] ?? 9) - (rank[b.quadrant] ?? 9);
        }),
    [tasks]
  );

  const navigate = (delta: number) => {
    const next = new Date(cursorDate);
    if (calMode === 'day') next.setDate(next.getDate() + delta);
    else if (calMode === 'week') next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    setCursorDate(next);
    if (hasGoogleToken) {
      void onRefreshEvents(next);
    }
  };

  const weekDates = useMemo(() => {
    const monday = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return { date: d, dateStr: toLocalDateStr(d) };
    });
  }, [cursorDate]);

  const monthCells = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = offset - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: d.getDate(), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: day, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const nextDay = cells.length - offset - daysInMonth + 1;
      const d = new Date(year, month + 1, nextDay);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: d.getDate(), inMonth: false });
    }
    return cells;
  }, [cursorDate]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, GoogleCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const keys = getEventDateKeys(ev, activeTimeZone);
      for (const key of keys) {
        const arr = map.get(key) || [];
        arr.push(ev);
        map.set(key, arr);
      }
    }
    return map;
  }, [filteredEvents, activeTimeZone]);

  const subtasksByDate = useMemo(() => {
    const map = new Map<string, Array<{ sub: SubtaskItem; parent: TaskItem }>>();
    for (const parent of activeTasks) {
      const subs = subtasksByTaskId[parent.id] || [];
      for (const sub of subs) {
        if (!sub.dueDate) continue;
        const arr = map.get(sub.dueDate) || [];
        arr.push({ sub, parent });
        map.set(sub.dueDate, arr);
      }
    }
    return map;
  }, [activeTasks, subtasksByTaskId]);

  const tasksForDay = (dateKey: string): TaskItem[] => {
    if (!showTasksOverlay) return [];
    return activeTasks.filter(
      (t) => t.dueDate === dateKey || (!t.dueDate && t.startDate === dateKey)
    );
  };

  const agendaGroups = useMemo(() => {
    const entries: Array<{
      dateStr: string;
      events: GoogleCalendarEvent[];
      dayTasks: TaskItem[];
      daySubtasks: Array<{ sub: SubtaskItem; parent: TaskItem }>;
    }> = [];
    const allKeys = new Set<string>();
    eventsByDate.forEach((_, k) => {
      if (k >= todayStr) allKeys.add(k);
    });
    if (showTasksOverlay) {
      activeTasks.forEach((t) => {
        const dKey = t.dueDate || t.startDate;
        if (dKey && dKey >= todayStr) allKeys.add(dKey);
      });
      subtasksByDate.forEach((_, k) => {
        if (k >= todayStr) allKeys.add(k);
      });
    }
    const sortedKeys = Array.from(allKeys).sort();
    for (const key of sortedKeys) {
      entries.push({
        dateStr: key,
        events: eventsByDate.get(key) || [],
        dayTasks: showTasksOverlay
          ? activeTasks.filter((t) => (t.dueDate || t.startDate) === key)
          : [],
        daySubtasks: showTasksOverlay ? subtasksByDate.get(key) || [] : [],
      });
    }
    return entries;
  }, [eventsByDate, activeTasks, subtasksByDate, showTasksOverlay, todayStr]);

  const toggleCalendarVisibility = (calId: string) => {
    setHiddenCalendarIds((prev) => {
      const next = new Set(prev);
      if (next.has(calId)) next.delete(calId);
      else next.add(calId);
      return next;
    });
  };

  const handleSubmitNewEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim()) return;
    const emails = evAttendees
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'));

    onRequestCreateEvent({
      summary: evSummary.trim(),
      description: evNotes.trim(),
      dateStr: evDate,
      startTime: evStartTime,
      durationMinutes: evDuration,
      calendarId: evCalendarId || 'primary',
      location: evLocation.trim(),
      attendeesEmails: emails,
      addGoogleMeet: evAddMeet,
    });
    setEvSummary('');
    setEvNotes('');
    setEvLocation('');
    setEvAttendees('');
    setEvAddMeet(false);
    setShowNewEventForm(false);
  };

  const handleSlotClick = (dateStr: string, hour: number) => {
    const hhmm = `${String(hour).padStart(2, '0')}:00`;
    setEvDate(dateStr);
    setEvStartTime(hhmm);
    setBlockDate(dateStr);
    setBlockTime(hhmm);
    if (hasGoogleToken) {
      setShowNewEventForm(true);
      window.setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  const handleSelectTimeZone = async (nextTz: string) => {
    if (!onChangeTimeZone) {
      setTzModalOpen(false);
      return;
    }
    setSavingTz(true);
    try {
      await onChangeTimeZone(nextTz);
      setTzModalOpen(false);
    } finally {
      setSavingTz(false);
    }
  };

  const rangeTitle = useMemo(() => {
    if (calMode === 'agenda') return 'Agenda completa (próximos eventos y reuniones)';
    if (calMode === 'day') {
      return cursorDate.toLocaleDateString('es-AR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
    if (calMode === 'week') {
      const start = weekDates[0].date;
      const end = weekDates[6].date;
      return `${start.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    return cursorDate.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  }, [calMode, cursorDate, weekDates]);

  const activeDayStr = toLocalDateStr(cursorDate);
  const meetingsCount = useMemo(
    () => filteredEvents.filter((ev) => isMeetingEvent(ev)).length,
    [filteredEvents]
  );

  const nowOffsetPx = (nowParts.totalMinutes / 60) * HOUR_HEIGHT;
  const gmtBadge = getTimeZoneOffsetGmt(activeTimeZone);
  const tzDisplayLabel = getTimeZoneShortLabel(activeTimeZone);

  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
    } catch {
      return DEFAULT_TIMEZONE;
    }
  }, []);

  const filteredTimeZoneOptions = useMemo(() => {
    const q = tzSearch.trim().toLowerCase();
    if (!q) return TIMEZONE_OPTIONS;
    return TIMEZONE_OPTIONS.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.id.toLowerCase().includes(q) ||
        opt.region.toLowerCase().includes(q)
    );
  }, [tzSearch]);

  const renderHourlyGrid = (columns: Array<{ date: Date; dateStr: string; weekdayIdx: number }>) => {
    const isSingleDay = columns.length === 1;
    const anyTodayVisible = columns.some((c) => c.dateStr === todayStr);

    return (
      <div className="flex flex-col">
        {/* Scrollable wrapper supporting horizontal on small screens + vertical 24h grid */}
        <div
          ref={gridScrollRef}
          className="overflow-auto max-h-[680px] relative bg-white dark:bg-[#1C241F]"
        >
          <div className={isSingleDay ? 'min-w-[420px]' : 'min-w-[780px]'}>
            {/* Sticky Header + All-day / untimed strip */}
            <div className="sticky top-0 z-20 bg-white dark:bg-[#1C241F] border-b border-[#E4E0D5] dark:border-[#2C3730] shadow-[0_2px_6px_rgba(31,39,33,0.03)]">
              {/* Weekday headers */}
              <div className="flex border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A]">
                <div className="w-16 shrink-0 border-r border-[#E4E0D5] dark:border-[#2C3730] px-1.5 py-2 flex flex-col items-center justify-center">
                  <span className="font-mono text-[11.5px] font-bold text-[#567A60] dark:text-[#86BF96]">
                    {gmtBadge}
                  </span>
                  <span className="text-[9px] text-[#3E4840] dark:text-[#B0BCB2] truncate max-w-full">
                    {nowParts.hhmm}
                  </span>
                </div>
                <div
                  className="flex-1 grid divide-x divide-[#EFECE4] dark:divide-[#27322B]"
                  style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
                >
                  {columns.map((col) => {
                    const isToday = col.dateStr === todayStr;
                    return (
                      <button
                        key={col.dateStr}
                        type="button"
                        onClick={() => {
                          if (!isSingleDay) {
                            setCursorDate(col.date);
                            setCalMode('day');
                          }
                        }}
                        className={`px-2 py-2.5 text-center transition-colors ${
                          isToday ? 'bg-[#E9F0EA]/85' : 'bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4]/70 dark:hover:bg-[#2A362E]'
                        }`}
                      >
                        <p
                          className={`text-xs font-semibold uppercase tracking-wide ${
                            isToday ? 'text-[#34593F] dark:text-[#9FD3AD]' : 'text-[#3E4840] dark:text-[#B0BCB2]'
                          }`}
                        >
                          {WEEKDAYS_ES[col.weekdayIdx]}
                        </p>
                        <div className="mt-0.5 flex items-center justify-center gap-1">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums w-7 h-7 inline-flex items-center justify-center rounded-full ${
                              isToday
                                ? 'bg-[#567A60] text-white shadow-xs'
                                : 'text-[#121814] dark:text-[#F1F4F1]'
                            }`}
                          >
                            {col.date.getDate()}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* All-day Google events + untimed tasks + subtasks row */}
              {(() => {
                const hasAnyAllDay = columns.some((col) => {
                  const allDayEvents = (eventsByDate.get(col.dateStr) || []).filter(
                    (ev) => !ev.start.dateTime
                  );
                  const untimedTasks = tasksForDay(col.dateStr).filter(
                    (t) => !sanitizeStartTime(t.startTime)
                  );
                  const subs = showTasksOverlay ? subtasksByDate.get(col.dateStr) || [] : [];
                  return allDayEvents.length > 0 || untimedTasks.length > 0 || subs.length > 0;
                });

                if (!hasAnyAllDay) return null;

                return (
                  <div className="flex border-b border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3]/60 dark:bg-[#212A24]">
                    <div className="w-16 shrink-0 border-r border-[#E4E0D5] dark:border-[#2C3730] px-1 py-2 text-[11.5px] font-medium text-[#3E4840] dark:text-[#B0BCB2] text-center flex items-center justify-center">
                      Todo el día
                    </div>
                    <div
                      className="flex-1 grid divide-x divide-[#EFECE4] dark:divide-[#27322B]"
                      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
                    >
                      {columns.map((col) => {
                        const allDayEvents = (eventsByDate.get(col.dateStr) || []).filter(
                          (ev) => !ev.start.dateTime
                        );
                        const untimedTasks = tasksForDay(col.dateStr).filter(
                          (t) => !sanitizeStartTime(t.startTime)
                        );
                        const daySubtasks = showTasksOverlay
                          ? subtasksByDate.get(col.dateStr) || []
                          : [];

                        return (
                          <div key={col.dateStr} className="p-1.5 space-y-1 max-h-28 overflow-y-auto">
                            {allDayEvents.map((ev) => {
                              const color = ev.calendarColor || '#567A60';
                              return (
                                <button
                                  key={`allday_${ev.calendarId || 'primary'}_${ev.id}_${col.dateStr}`}
                                  type="button"
                                  onClick={() => setSelectedEvent(ev)}
                                  className="w-full text-left px-1.5 py-0.5 rounded bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:border-[#8AA791] text-[11.5px] font-medium text-[#121814] dark:text-[#F1F4F1] flex items-center gap-1 truncate"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span className="truncate">{ev.summary || '(Sin título)'}</span>
                                </button>
                              );
                            })}
                            {untimedTasks.map((t) => (
                              <button
                                key={`untimed_${t.id}`}
                                type="button"
                                onClick={() => onSelectTask(t)}
                                className={`w-full text-left px-1.5 py-0.5 rounded text-[11.5px] font-medium border truncate flex items-center gap-1 ${QUADRANT_META[t.quadrant].accentBg} ${QUADRANT_META[t.quadrant].accentText} ${QUADRANT_META[t.quadrant].accentBorder}`}
                                title={`${t.title} (${formatDurationMinutes(calculateEstimatedMinutes(t.estimatedPomodoros, workMinutes))})`}
                              >
                                <span className="truncate">{t.title}</span>
                              </button>
                            ))}
                            {daySubtasks.map(({ sub, parent }) => {
                              const isMine =
                                Boolean(currentUserId) && sub.assigneeId === currentUserId;
                              return (
                                <button
                                  key={`sub_${sub.id}`}
                                  type="button"
                                  onClick={() => onSelectTask(parent)}
                                  title={`Subtarea: ${sub.title} · en "${parent.title}"`}
                                  className={`w-full text-left px-1.5 py-0.5 rounded text-[11.5px] border border-dashed truncate font-medium ${
                                    isMine
                                      ? 'bg-[#EDF3EE] dark:bg-[#1D2E23] border-[#A3C2A9] text-[#243B2B] dark:text-[#BFE3C8]'
                                      : 'bg-[#EEF2F4] dark:bg-[#1D282E] border-[#CBD7DD] text-[#344A56]'
                                  }`}
                                >
                                  ↳ {sub.title}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 24-Hour Grid Body */}
            <div className="flex relative" style={{ height: `${HOURS_ARRAY.length * HOUR_HEIGHT}px` }}>
              {/* Left Hour Axis */}
              <div className="w-16 shrink-0 border-r border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3]/60 dark:bg-[#212A24] relative select-none">
                {HOURS_ARRAY.map((hour) => (
                  <div
                    key={hour}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className="relative border-b border-transparent pr-2 text-right"
                  >
                    <span className="font-mono text-[11.5px] font-medium text-[#3E4840] dark:text-[#B0BCB2] tabular-nums block -translate-y-2 pt-0.5">
                      {`${String(hour).padStart(2, '0')}:00`}
                    </span>
                  </div>
                ))}

                {/* Live Current Time Badge on Axis */}
                {anyTodayVisible && (
                  <div
                    style={{ top: `${nowOffsetPx}px` }}
                    className="absolute right-1 -translate-y-1/2 z-20 pointer-events-none"
                  >
                    <span className="inline-block px-1.5 py-0.5 rounded bg-[#D45B43] text-white font-mono text-[11.5px] font-bold tabular-nums shadow-xs">
                      {nowParts.hhmm}
                    </span>
                  </div>
                )}
              </div>

              {/* Day Columns */}
              <div
                className="flex-1 grid divide-x divide-[#EFECE4] dark:divide-[#27322B] relative"
                style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
              >
                {columns.map((col) => {
                  const isToday = col.dateStr === todayStr;
                  const dayEvents = eventsByDate.get(col.dateStr) || [];
                  const dayTasks = tasksForDay(col.dateStr);
                  const blocks = layoutTimedBlocksForDay(
                    col.dateStr,
                    dayEvents,
                    dayTasks,
                    workMinutes,
                    activeTimeZone
                  );

                  return (
                    <div
                      key={col.dateStr}
                      className={`relative ${
                        isToday ? 'bg-[#F8FBF8] dark:bg-[#16221B]' : 'bg-white dark:bg-[#1C241F]'
                      }`}
                      style={{ height: `${HOURS_ARRAY.length * HOUR_HEIGHT}px` }}
                    >
                      {/* Clickable Hour & Half-Hour Background Rows */}
                      {HOURS_ARRAY.map((hour) => (
                        <button
                          key={hour}
                          type="button"
                          onClick={() => handleSlotClick(col.dateStr, hour)}
                          title={`Click para agendar o reservar bloque el ${col.dateStr} a las ${String(
                            hour
                          ).padStart(2, '0')}:00`}
                          style={{ height: `${HOUR_HEIGHT}px` }}
                          className="w-full block border-b border-[#EFECE4] dark:border-[#27322B] relative hover:bg-[#E9F0EA]/35 dark:hover:bg-[#23362A]/45 transition-colors text-left group"
                        >
                          <span className="absolute inset-x-0 top-1/2 border-t border-dotted border-[#F2EFE7] dark:border-[#222C25] pointer-events-none" />
                          <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 top-1 text-[9px] font-mono text-[#567A60] dark:text-[#86BF96] pointer-events-none">
                            + {String(hour).padStart(2, '0')}:00
                          </span>
                        </button>
                      ))}

                      {/* Live Current-Time Horizontal Rule (Google Calendar style) */}
                      {isToday ? (
                        <div
                          style={{ top: `${nowOffsetPx}px` }}
                          className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                          aria-label={`Hora actual: ${nowParts.hhmm}`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-[#D45B43] -ml-1.5 ring-2 ring-white dark:ring-[#1C241F] dark:ring-[#16221B] shadow-xs shrink-0" />
                          <div className="flex-1 h-[2px] bg-[#D45B43] shadow-[0_0_4px_rgba(212,91,67,0.35)]" />
                        </div>
                      ) : anyTodayVisible ? (
                        <div
                          style={{ top: `${nowOffsetPx}px` }}
                          className="absolute inset-x-0 z-10 pointer-events-none border-t border-dashed border-[#D45B43]/30"
                        />
                      ) : null}

                      {/* Positioned Events & Timed Tasks */}
                      {blocks.map((block) => {
                        const topPx = (block.startMin / 60) * HOUR_HEIGHT + 1;
                        const heightPx = Math.max(
                          22,
                          ((block.endMin - block.startMin) / 60) * HOUR_HEIGHT - 2
                        );
                        const colWidthPct = 100 / block.totalCols;
                        const leftPct = block.col * colWidthPct;

                        if (block.kind === 'event') {
                          const ev = block.event;
                          const color = ev.calendarColor || '#567A60';
                          const meetUrl = getEventMeetingUrl(ev);
                          return (
                            <button
                              key={block.key}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(ev);
                              }}
                              style={{
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${colWidthPct}% - 4px)`,
                                borderLeftColor: color,
                              }}
                              title={`${formatEventTime(ev, activeTimeZone)} · ${
                                ev.summary || '(Sin título)'
                              }`}
                              className="absolute z-10 text-left px-2 py-1 rounded-lg bg-[#FAF8F3]/95 dark:bg-[#171E1A]/95 hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] border-l-4 shadow-2xs overflow-hidden transition-colors"
                            >
                              <div className="flex items-center justify-between gap-1 text-[11.5px] font-mono text-[#364038] dark:text-[#B9C5BB] tabular-nums">
                                <span className="truncate font-semibold">
                                  {formatEventTime(ev, activeTimeZone)}
                                </span>
                                {meetUrl && <Video className="w-2.5 h-2.5 text-[#5F7B88] dark:text-[#A5C3D2] shrink-0" />}
                              </div>
                              <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate leading-tight">
                                {ev.summary || '(Sin título)'}
                              </p>
                              {heightPx >= 52 && ev.location && (
                                <p className="text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2] truncate mt-0.5">
                                  {ev.location}
                                </p>
                              )}
                            </button>
                          );
                        }

                        const t = block.task;
                        const isPomoTask =
                          activePomodoro?.taskId === t.id && activePomodoro.mode === 'work';
                        const isPomoRunning = Boolean(isPomoTask && activePomodoro?.isRunning);
                        return (
                          <button
                            key={block.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(t);
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${colWidthPct}% - 4px)`,
                            }}
                            title={`${block.startLabel}→${block.endLabel} (${formatDurationMinutes(
                              block.durationMins
                            )}) · ${t.title}`}
                            className={`absolute z-10 text-left px-2 py-1 rounded-lg border border-l-4 shadow-2xs overflow-hidden transition-colors ${
                              isPomoTask
                                ? 'bg-[#DCE8DE] border-[#567A60] border-l-[#34593F] text-[#121814] dark:text-[#F1F4F1]'
                                : `${QUADRANT_META[t.quadrant].accentBg} ${QUADRANT_META[t.quadrant].accentText} ${QUADRANT_META[t.quadrant].accentBorder}`
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[11.5px] font-mono tabular-nums">
                              <span className="truncate font-semibold">
                                {block.startLabel}→{block.endLabel} ·{' '}
                                {formatDurationMinutes(block.durationMins)}
                              </span>
                              {isPomoTask && activePomodoro && (
                                <span className="inline-flex items-center gap-0.5 px-1 rounded bg-white dark:bg-[#1C241F] text-[#243B2B] dark:text-[#BFE3C8] font-bold shrink-0">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      isPomoRunning ? 'bg-[#567A60] animate-pulse' : 'bg-[#B37E34]'
                                    }`}
                                  />
                                  {formatCountdownMMSS(activePomodoro.secondsLeft)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-semibold truncate leading-tight">
                              {t.title}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div>
          <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">
            Google Calendar y Time Blocking
          </h2>
          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
            Grilla horaria en vivo con hora de{' '}
            <strong className="font-semibold text-[#121814] dark:text-[#F1F4F1]">{tzDisplayLabel}</strong> ·{' '}
            <span className="font-mono font-semibold text-[#567A60] dark:text-[#86BF96]">{nowParts.hhmm}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl text-xs">
            {(
              [
                { id: 'agenda', label: 'Agenda', icon: List },
                { id: 'day', label: 'Día', icon: null },
                { id: 'week', label: 'Semana', icon: null },
                { id: 'month', label: 'Mes', icon: null },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={calMode === opt.id}
                onClick={() => setCalMode(opt.id)}
                className={`px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
                  calMode === opt.id
                    ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                    : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setTzModalOpen(true)}
            title="Configurar zona horaria del calendario"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
          >
            <Globe className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            <span className="font-mono font-semibold">{gmtBadge}</span>
            <span className="hidden sm:inline max-w-[140px] truncate">{tzDisplayLabel}</span>
            <Settings2 className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA]" />
          </button>

          {hasGoogleToken ? (
            <>
              <button
                type="button"
                onClick={() => void onRefreshEvents(cursorDate)}
                disabled={isLoadingEvents}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingEvents ? 'animate-spin' : ''}`} />
                Sincronizar
              </button>
              <button
                type="button"
                onClick={() => setShowNewEventForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuevo evento / reunión
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void onReconnectGoogle()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] shadow-sm"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Conectar Google Calendar
            </button>
          )}
        </div>
      </div>

      {needsCalendarListReconnect && hasGoogleToken && (
        <div className="px-4 py-3 bg-[#EEF2F4] dark:bg-[#1D282E] border border-[#D2DCE1] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#384D59]">
          <span>
            Estás viendo solo tu calendario principal. Reconectá tu cuenta de Google una vez para importar también tus calendarios secundarios, compartidos, de equipo y feriados.
          </span>
          <button
            type="button"
            onClick={() => void onReconnectGoogle()}
            className="px-3 py-1.5 bg-[#5F7B88] text-white font-semibold rounded-xl hover:bg-[#4F6874] whitespace-nowrap shrink-0"
          >
            Reconectar Google
          </button>
        </div>
      )}

      {eventsError && (
        <div className="px-4 py-3 bg-[#FAF3E5] dark:bg-[#2E2518] border border-[#EADAB8] dark:border-[#524227] rounded-2xl flex items-center justify-between gap-3 text-xs text-[#8C6429]">
          <span>{eventsError}</span>
          <button
            type="button"
            onClick={() => void onReconnectGoogle()}
            className="px-3 py-1 bg-[#B37E34] text-white font-medium rounded-lg whitespace-nowrap"
          >
            Reconectar Google
          </button>
        </div>
      )}

      {/* ==================== CALENDAR FILTERS & SEARCH BAR ==================== */}
      <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 space-y-3 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9CA39B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar reuniones, invitados o eventos..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60] w-64 text-[#121814] dark:text-[#F1F4F1]"
              />
            </div>

            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as 'all' | 'meetings' | 'other')}
              className="px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            >
              <option value="all">Todos los eventos ({filteredEvents.length})</option>
              <option value="meetings">Solo reuniones ({meetingsCount})</option>
              <option value="other">Otros eventos y feriados</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-[#4D574F] dark:text-[#B4C0B6] cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={showTasksOverlay}
                onChange={(e) => setShowTasksOverlay(e.target.checked)}
                className="rounded border-[#C8D9CB] dark:border-[#334D3C] accent-[#567A60]"
              />
              Mostrar tareas PomoTask
            </label>
          </div>

          <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
            {googleCalendars.length || 1} calendario(s) · {filteredEvents.length} eventos cargados
          </span>
        </div>

        {googleCalendars.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#EFECE4] dark:border-[#27322B]">
            <span className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2] mr-1">Calendarios activos:</span>
            {googleCalendars.map((cal) => {
              const hidden = hiddenCalendarIds.has(cal.id);
              const color = cal.backgroundColor || '#567A60';
              return (
                <button
                  key={cal.id}
                  type="button"
                  onClick={() => toggleCalendarVisibility(cal.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                    hidden
                      ? 'bg-[#FAF8F3] dark:bg-[#171E1A] border-[#E4E0D5] dark:border-[#2C3730] text-[#9CA39B] line-through'
                      : 'bg-white dark:bg-[#1C241F] border-[#E4E0D5] dark:border-[#2C3730] text-[#121814] dark:text-[#F1F4F1] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: hidden ? '#D5D8D2' : color }}
                  />
                  <span className="truncate max-w-[180px]">
                    {cal.primary ? 'Principal' : cal.summary}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== NEW EVENT / MEETING FORM ==================== */}
      {showNewEventForm && (
        <form
          ref={formRef}
          onSubmit={handleSubmitNewEvent}
          className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end shadow-[0_2px_10px_rgba(31,39,33,0.03)]"
        >
          <div className="md:col-span-4 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Título del evento o reunión</label>
            <input
              type="text"
              required
              value={evSummary}
              onChange={(e) => setEvSummary(e.target.value)}
              placeholder="Ej. Reunión de revisión semanal"
              className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Calendario</label>
            <select
              value={evCalendarId}
              onChange={(e) => setEvCalendarId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            >
              {writableCalendars.length > 0 ? (
                writableCalendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.primary ? 'Principal' : c.summary}
                  </option>
                ))
              ) : (
                <option value="primary">Calendario principal</option>
              )}
            </select>
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Fecha</label>
            <input
              type="date"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-1 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Inicio</label>
            <WheelField clearable={false} label="Hora de inicio"
              type="time"
              value={evStartTime}
              onChange={(next) => setEvStartTime(next)}
              className="w-full px-2 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Duración (min)</label>
            <WheelField label="Duración (min)"
              type="number"
              min={15}
              max={480}
              step={5}
              value={evDuration}
              onChange={(next) => setEvDuration(next)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Ubicación (opcional)</label>
            <input
              type="text"
              value={evLocation}
              onChange={(e) => setEvLocation(e.target.value)}
              placeholder="Oficina, sala o enlace externo"
              className="w-full px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-5 space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
              Invitados (correos separados por coma)
            </label>
            <input
              type="text"
              value={evAttendees}
              onChange={(e) => setEvAttendees(e.target.value)}
              placeholder="ana@empresa.com, juan@empresa.com"
              className="w-full px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-3 flex items-center h-8">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] cursor-pointer">
              <input
                type="checkbox"
                checked={evAddMeet}
                onChange={(e) => setEvAddMeet(e.target.checked)}
                className="rounded border-[#C8D9CB] dark:border-[#334D3C] accent-[#567A60]"
              />
              Incluir enlace de Google Meet
            </label>
          </div>

          <div className="md:col-span-10">
            <input
              type="text"
              value={evNotes}
              onChange={(e) => setEvNotes(e.target.value)}
              placeholder="Descripción o agenda de la reunión (opcional)"
              className="w-full px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
            >
              Agendar
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* ==================== INTEGRATED GOOGLE CALENDAR ==================== */}
        <section className="xl:col-span-8 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between gap-3">
            {calMode !== 'agenda' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="p-1.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                  aria-label="Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const todayTarget = dateKeyToNoonDate(todayStr);
                    setCursorDate(todayTarget);
                    if (calMode === 'week' || calMode === 'day') {
                      window.setTimeout(() => {
                        if (gridScrollRef.current) {
                          gridScrollRef.current.scrollTop = Math.max(0, nowParts.hour - 2) * HOUR_HEIGHT;
                        }
                      }, 40);
                    }
                    if (hasGoogleToken) void onRefreshEvents(todayTarget);
                  }}
                  className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => navigate(1)}
                  className="p-1.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                  aria-label="Siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">Orden cronológico</span>
            )}
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1] capitalize">
              {rangeTitle}
            </h3>
          </div>

          {/* ==================== AGENDA VIEW ==================== */}
          {calMode === 'agenda' && (
            <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-[680px] overflow-y-auto">
              {agendaGroups.length === 0 ? (
                <div className="p-12 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                  {hasGoogleToken
                    ? 'No hay próximos eventos ni reuniones en este rango.'
                    : 'Conectá Google Calendar para ver todas tus reuniones y eventos.'}
                </div>
              ) : (
                agendaGroups.map((grp) => {
                  const [y, m, d] = grp.dateStr.split('-').map(Number);
                  const dateLabel = new Date(y, m - 1, d).toLocaleDateString('es-AR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  });
                  return (
                    <div key={grp.dateStr} className="p-5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4
                          className={`font-display text-xs font-bold capitalize ${
                            grp.dateStr === todayStr ? 'text-[#567A60] dark:text-[#86BF96]' : 'text-[#4D574F] dark:text-[#B4C0B6]'
                          }`}
                        >
                          {grp.dateStr === todayStr ? `Hoy · ${dateLabel}` : dateLabel}
                        </h4>
                        <span className="font-mono text-xs text-[#455047] dark:text-[#A8B5AA] tabular-nums">
                          {grp.events.length + grp.dayTasks.length + grp.daySubtasks.length} elementos
                        </span>
                      </div>

                      <div className="space-y-2">
                        {grp.events.map((ev) => {
                          const meetUrl = getEventMeetingUrl(ev);
                          const color = ev.calendarColor || '#567A60';
                          return (
                            <div
                              key={`${ev.calendarId || 'primary'}_${ev.id}_${grp.dateStr}`}
                              onClick={() => setSelectedEvent(ev)}
                              className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4]/70 dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span className="font-mono font-semibold text-[#121814] dark:text-[#F1F4F1] tabular-nums">
                                    {formatEventTime(ev, activeTimeZone)}
                                  </span>
                                  <span className="text-[#B5B9B1]">·</span>
                                  <span className="text-[#4D574F] dark:text-[#B4C0B6] font-medium">
                                    {formatEventTypeLabel(ev)}
                                  </span>
                                  {ev.calendarName && (
                                    <>
                                      <span className="text-[#B5B9B1]">·</span>
                                      <span className="text-[#3E4840] dark:text-[#B0BCB2]">{ev.calendarName}</span>
                                    </>
                                  )}
                                </div>
                                <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1]">
                                  {ev.summary || '(Sin título)'}
                                </p>
                                {(ev.location || (ev.attendees && ev.attendees.length > 0)) && (
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                                    {ev.location && (
                                      <span className="inline-flex items-center gap-1 truncate max-w-xs">
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        {ev.location}
                                      </span>
                                    )}
                                    {ev.attendees && ev.attendees.length > 0 && (
                                      <span className="inline-flex items-center gap-1">
                                        <Users className="w-3 h-3 shrink-0" />
                                        {ev.attendees.length} invitados
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {(() => {
                                  const linkedTask = taskByGoogleEventId.get(ev.id);
                                  return linkedTask ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectTask(linkedTask);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE5DC] whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Ver tarea
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onConvertEventToTask(ev);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] hover:border-[#C8D9CB] dark:hover:border-[#496D55] hover:text-[#2E4836] whitespace-nowrap"
                                    >
                                      <ListTodo className="w-3.5 h-3.5" />
                                      Convertir en tarea
                                    </button>
                                  );
                                })()}
                                {meetUrl && (
                                  <a
                                    href={meetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#5F7B88] rounded-xl hover:bg-[#4F6874] whitespace-nowrap"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    Unirse
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {grp.dayTasks.map((t) => {
                          const cleanStart = sanitizeStartTime(t.startTime);
                          const estMins = calculateEstimatedMinutes(
                            t.estimatedPomodoros,
                            workMinutes
                          );
                          const endTime = cleanStart ? addMinutesToTime(cleanStart, estMins) : '';
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => onSelectTask(t)}
                              className="w-full text-left px-3.5 py-2.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] flex items-center justify-between gap-2"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <UserAvatar
                                  uid={t.assigneeId}
                                  name={avatarMap[t.assigneeId]?.displayName || t.assigneeName}
                                  photoUrl={avatarMap[t.assigneeId]?.photoUrl}
                                  size="xs"
                                />
                                <span className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                                  {cleanStart ? `${cleanStart}→${endTime} · ` : 'Tarea: '}
                                  {t.title}
                                </span>
                              </span>
                              <span className={`text-xs font-medium shrink-0 ${QUADRANT_META[t.quadrant].accentText}`}>
                                {formatDurationMinutes(estMins)} · {QUADRANT_META[t.quadrant].shortLabel}
                              </span>
                            </button>
                          );
                        })}

                        {grp.daySubtasks.map(({ sub, parent }) => {
                          const isMine = Boolean(currentUserId) && sub.assigneeId === currentUserId;
                          const subAssigneeName =
                            avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => onSelectTask(parent)}
                              className={`w-full text-left px-3.5 py-2.5 border border-dashed rounded-xl flex items-center justify-between gap-2 transition-colors ${
                                isMine
                                  ? 'bg-[#EDF3EE]/80 border-[#A3C2A9] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                                  : 'bg-[#EEF2F4]/70 border-[#CBD7DD] hover:bg-[#EEF2F4]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <UserAvatar
                                  uid={sub.assigneeId}
                                  name={subAssigneeName}
                                  photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                                  size="xs"
                                />
                                <span className="min-w-0">
                                  <span
                                    className={`block text-xs font-semibold truncate ${
                                      sub.completed ? 'line-through text-[#9CA39B]' : 'text-[#121814] dark:text-[#F1F4F1]'
                                    }`}
                                  >
                                    ↳ Subtarea: {sub.title}
                                  </span>
                                  <span className="block text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                                    En: {parent.title} · Responsable: {subAssigneeName}
                                  </span>
                                </span>
                              </span>
                              {isMine && (
                                <span className="text-xs font-semibold text-[#3B5944] dark:text-[#9FD3AD] shrink-0">
                                  Tu subtarea
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ==================== DAY HOURLY GRID VIEW ==================== */}
          {calMode === 'day' &&
            renderHourlyGrid([
              {
                date: cursorDate,
                dateStr: activeDayStr,
                weekdayIdx: (cursorDate.getDay() + 6) % 7,
              },
            ])}

          {/* ==================== WEEK HOURLY GRID VIEW ==================== */}
          {calMode === 'week' &&
            renderHourlyGrid(
              weekDates.map((d, idx) => ({
                date: d.date,
                dateStr: d.dateStr,
                weekdayIdx: idx,
              }))
            )}

          {/* ==================== MONTH VIEW ==================== */}
          {calMode === 'month' && (
            <div>
              <div className="grid grid-cols-7 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A]">
                {WEEKDAYS_ES.map((d) => (
                  <div key={d} className="py-2 text-center text-xs font-semibold text-[#3E4840] dark:text-[#B0BCB2]">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[#EFECE4] dark:divide-[#27322B]">
                {monthCells.map((cell) => {
                  const dayEvents = eventsByDate.get(cell.dateStr) || [];
                  const dayTasks = tasksForDay(cell.dateStr);
                  const daySubtasks = showTasksOverlay
                    ? subtasksByDate.get(cell.dateStr) || []
                    : [];
                  const totalItems = dayEvents.length + dayTasks.length + daySubtasks.length;

                  return (
                    <div
                      key={cell.dateStr}
                      className={`min-h-[120px] p-1.5 space-y-1 ${
                        cell.inMonth ? 'bg-white dark:bg-[#1C241F]' : 'bg-[#FAF8F3]/70 dark:bg-[#171E1A]/75'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            const [y, m, d] = cell.dateStr.split('-').map(Number);
                            setCursorDate(new Date(y, m - 1, d, 12, 0, 0));
                            setCalMode('day');
                          }}
                          className={`font-mono text-xs tabular-nums hover:underline ${
                            cell.dateStr === todayStr
                              ? 'font-bold text-[#567A60] dark:text-[#86BF96]'
                              : cell.inMonth
                                ? 'text-[#344037] dark:text-[#C5D1C7]'
                                : 'text-[#9CA39B]'
                          }`}
                        >
                          {cell.dayNum}
                        </button>
                        {totalItems > 0 && (
                          <span className="font-mono text-[11.5px] text-[#455047] dark:text-[#A8B5AA] tabular-nums">
                            {totalItems}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {dayEvents.map((ev) => {
                          const color = ev.calendarColor || '#567A60';
                          const hasVideo = Boolean(getEventMeetingUrl(ev));
                          return (
                            <button
                              key={`${ev.calendarId || 'primary'}_${ev.id}_${cell.dateStr}`}
                              type="button"
                              onClick={() => setSelectedEvent(ev)}
                              className="w-full text-left px-1.5 py-0.5 rounded bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] text-[11.5px] text-[#121814] dark:text-[#F1F4F1] flex items-center gap-1 truncate"
                              title={`${formatEventTime(ev, activeTimeZone)} · ${ev.summary || '(Sin título)'}`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              {hasVideo && <Video className="w-2.5 h-2.5 text-[#5F7B88] dark:text-[#A5C3D2] shrink-0" />}
                              <span className="truncate">{ev.summary || '(Sin título)'}</span>
                            </button>
                          );
                        })}
                        {dayTasks.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSelectTask(t)}
                            className={`w-full text-left px-1.5 py-0.5 rounded text-[11.5px] truncate border ${QUADRANT_META[t.quadrant].accentBg} ${QUADRANT_META[t.quadrant].accentText} ${QUADRANT_META[t.quadrant].accentBorder}`}
                          >
                            {t.startTime ? `${t.startTime} ` : ''}
                            {t.title}
                          </button>
                        ))}
                        {daySubtasks.map(({ sub, parent }) => {
                          const isMine = Boolean(currentUserId) && sub.assigneeId === currentUserId;
                          const subAssigneeName =
                            avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => onSelectTask(parent)}
                              title={`Subtarea: ${sub.title} (${subAssigneeName}) · en "${parent.title}"`}
                              className={`w-full text-left px-1.5 py-0.5 rounded text-[11.5px] truncate border border-dashed font-medium ${
                                isMine
                                  ? 'bg-[#EDF3EE] dark:bg-[#1D2E23] border-[#A3C2A9] text-[#243B2B] dark:text-[#BFE3C8]'
                                  : 'bg-[#EEF2F4] dark:bg-[#1D282E] border-[#CBD7DD] text-[#344A56]'
                              }`}
                            >
                              ↳ {sub.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ==================== TIME BLOCKING PANEL ==================== */}
        <aside className="xl:col-span-4 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Time Blocking rápido
              </h3>
            </div>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
              Elegí día y hora (o tocá un horario en la grilla) para reservar bloques en tu Google Calendar.
            </p>
          </div>

          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] grid grid-cols-2 gap-2.5 bg-white dark:bg-[#1C241F]">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Día del bloque</label>
              <input
                type="date"
                value={blockDate}
                onChange={(e) => setBlockDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Hora inicio</label>
              <WheelField clearable={false} label="Hora del bloque"
                type="time"
                value={blockTime}
                onChange={(next) => setBlockTime(next)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              />
            </div>
          </div>

          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-[520px] overflow-y-auto">
            {activeTasks.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                No hay tareas pendientes para reservar en agenda.
              </p>
            ) : (
              activeTasks.map((task) => {
                const suggestedMinutes = calculateEstimatedMinutes(
                  task.estimatedPomodoros,
                  workMinutes
                );
                const taskStart = sanitizeStartTime(task.startTime);
                return (
                  <div key={task.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">{task.title}</p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5 font-mono tabular-nums">
                        <span className={QUADRANT_META[task.quadrant].accentText}>
                          {QUADRANT_META[task.quadrant].shortLabel}
                        </span>
                        {' · '}
                        {formatDurationMinutes(suggestedMinutes)}
                        {taskStart ? ` · ${taskStart}` : ''}
                        {task.googleEventId ? ' · Agendada' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestTimeBlockTask(task, {
                          dateStr: task.dueDate || blockDate,
                          startTime: taskStart || blockTime,
                          durationMinutes: suggestedMinutes,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] whitespace-nowrap shrink-0"
                    >
                      Bloquear
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* ==================== TIMEZONE CONFIG MODAL ==================== */}
      {tzModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setTzModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    Zona horaria del calendario
                  </h3>
                  <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                    Por defecto: Buenos Aires, Argentina (GMT-3)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTzModalOpen(false)}
                className="p-1 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                aria-label="Cerrar configuración de zona horaria"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="p-3 bg-[#E9F0EA]/70 border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-[#34593F] dark:text-[#9FD3AD] font-semibold">Zona activa</p>
                  <p className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">{tzDisplayLabel}</p>
                </div>
                <span className="font-mono text-sm font-bold text-[#243B2B] dark:text-[#BFE3C8] tabular-nums">
                  {nowParts.hhmm} ({gmtBadge})
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingTz}
                  onClick={() => void handleSelectTimeZone(DEFAULT_TIMEZONE)}
                  className="px-3 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE7DE] dark:hover:bg-[#294031] disabled:opacity-50"
                >
                  Restablecer Buenos Aires (GMT-3)
                </button>
                {browserTz !== activeTimeZone && (
                  <button
                    type="button"
                    disabled={savingTz}
                    onClick={() => void handleSelectTimeZone(browserTz)}
                    className="px-3 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] disabled:opacity-50"
                  >
                    Usar zona del navegador ({browserTz})
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tzSearch}
                  onChange={(e) => setTzSearch(e.target.value)}
                  placeholder="Buscar ciudad, país o zona..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                />
              </div>

              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl max-h-64 overflow-y-auto">
                {filteredTimeZoneOptions.map((opt) => {
                  const selected = opt.id === activeTimeZone;
                  const previewTime = getZonedDateParts(nowTick, opt.id).hhmm;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={savingTz}
                      onClick={() => void handleSelectTimeZone(opt.id)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                        selected ? 'bg-[#E9F0EA]/80' : 'hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">{opt.label}</p>
                        <p className="text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2]">
                          {opt.region} · {opt.id}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#34593F] dark:text-[#9FD3AD] tabular-nums shrink-0">
                        {previewTime}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== EVENT & MEETING DETAIL MODAL ==================== */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: selectedEvent.calendarColor || '#567A60' }}
                  />
                  <span>{selectedEvent.calendarName || 'Google Calendar'}</span>
                  <span>·</span>
                  <span>{formatEventTypeLabel(selectedEvent)}</span>
                </div>
                <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1] mt-1">
                  {selectedEvent.summary || '(Sin título)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                aria-label="Cerrar detalle"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs text-[#4D574F] dark:text-[#B4C0B6]">
              <div className="flex items-center gap-2 font-mono text-[#121814] dark:text-[#F1F4F1]">
                <Clock className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                <span>
                  {getEventDateKeys(selectedEvent, activeTimeZone)[0] || ''} ·{' '}
                  {formatEventTime(selectedEvent, activeTimeZone)} ({gmtBadge})
                </span>
              </div>

              {getEventMeetingUrl(selectedEvent) && (
                <div>
                  <a
                    href={getEventMeetingUrl(selectedEvent)!}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#5F7B88] rounded-xl hover:bg-[#4F6874]"
                  >
                    <Video className="w-4 h-4" />
                    Unirse a la reunión / videollamada
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {selectedEvent.location && (
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] shrink-0 mt-0.5" />
                  <span>{selectedEvent.location}</span>
                </div>
              )}

              {selectedEvent.organizer && (
                <p className="text-[#3E4840] dark:text-[#B0BCB2]">
                  Organizador:{' '}
                  <span className="text-[#121814] dark:text-[#F1F4F1] font-medium">
                    {selectedEvent.organizer.displayName || selectedEvent.organizer.email}
                  </span>
                </p>
              )}

              {selectedEvent.description && (
                <div className="p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl whitespace-pre-wrap leading-relaxed text-[#4D574F] dark:text-[#B4C0B6]">
                  {selectedEvent.description}
                </div>
              )}

              {selectedEvent.attendees && selectedEvent.attendees.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#121814] dark:text-[#F1F4F1] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA]" />
                    Invitados ({selectedEvent.attendees.length})
                  </p>
                  <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl max-h-40 overflow-y-auto">
                    {selectedEvent.attendees.map((att) => (
                      <div
                        key={att.email}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="truncate text-[#121814] dark:text-[#F1F4F1]">
                          {att.displayName ? `${att.displayName} (${att.email})` : att.email}
                        </span>
                        <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2] shrink-0">
                          {formatRsvpStatus(att.responseStatus)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex flex-wrap items-center justify-between gap-3">
              {selectedEvent.canEdit !== false ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedEvent;
                    setSelectedEvent(null);
                    onRequestDeleteEvent(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D45B43] dark:text-[#F4A696] hover:bg-[#FCEEEB] dark:hover:bg-[#3A221E] rounded-xl"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar evento
                </button>
              ) : (
                <span className="text-xs text-[#455047] dark:text-[#A8B5AA]">Calendario de solo lectura</span>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const linkedTask = taskByGoogleEventId.get(selectedEvent.id);
                  return linkedTask ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEvent(null);
                        onSelectTask(linkedTask);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE5DC]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ver tarea vinculada
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedEvent;
                        setSelectedEvent(null);
                        onConvertEventToTask(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
                    >
                      <ListTodo className="w-3.5 h-3.5" />
                      Convertir en tarea
                    </button>
                  );
                })()}
                {selectedEvent.htmlLink && (
                  <a
                    href={selectedEvent.htmlLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                  >
                    Abrir en Google
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] bg-[#EFECE4] dark:bg-[#232D27] rounded-xl hover:bg-[#E4E0D5]"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  Mail,
  CheckCircle2,
  Circle,
  Play,
  MessageCircle,
  Plus,
  CalendarDays,
  Cake,
  Clock,
  AlertTriangle,
  ArrowRight,
  CornerDownRight,
  Video,
  X,
} from 'lucide-react';
import {
  QUADRANT_META,
  STATUS_META,
  type ActivePomodoroState,
  type Collaborator,
  type EisenhowerQuadrant,
  type GoogleCalendarEvent,
  type PomodoroSession,
  type SubtaskItem,
  type TaskItem,
  type TaskStatus,
} from '../types/pomotask';
import { TomatoIcon } from './TomatoIcon';
import { UserAvatar } from './UserAvatar';
import { TaskStatusSelect } from './TaskStatusSelect';
import { useThemePreference } from '../lib/theme';
import type { AvatarLookupMap } from './TaskDetailDrawer';
import { getEventDateKeys, getEventMeetingUrl } from './GoogleCalendarView';
import {
  DEFAULT_TIMEZONE,
  getZonedDateParts,
  getZonedTodayDateKey,
  sanitizeStartTime,
} from '../lib/timeUtils';
import {
  diffDateKeysDays,
  getBirthdayInfo,
  getCollaboratorFullName,
} from '../lib/collaboratorUtils';

interface AnalyticsHistoryViewProps {
  tasks: TaskItem[];
  pomodoroSessions: PomodoroSession[];
  subtasksByTaskId?: Record<string, SubtaskItem[]>;
  collaborators?: Collaborator[];
  googleEvents?: GoogleCalendarEvent[];
  avatarMap?: AvatarLookupMap;
  currentUserId?: string;
  timeZone?: string;
  workMinutes?: number;
  activePomodoro?: ActivePomodoroState | null;
  onSendWeeklyEmailReport: (summaryText: string) => void;
  onSelectTask?: (task: TaskItem) => void;
  onToggleTaskComplete?: (task: TaskItem) => Promise<void>;
  onChangeTaskStatus?: (task: TaskItem, status: TaskStatus) => Promise<void>;
  onToggleSubtaskComplete?: (task: TaskItem, sub: SubtaskItem) => Promise<void>;
  onStartPomodoroForTask?: (task: TaskItem) => void;
  onSendTaskEmail?: (task: TaskItem) => void;
  onSendTaskWhatsApp?: (task: TaskItem) => void;
  onConvertGoogleEventToTask?: (ev: GoogleCalendarEvent) => void;
  onSendBirthdayEmail?: (col: Collaborator) => void;
  onSendBirthdayWhatsApp?: (col: Collaborator) => void;
  onCreateTaskModal?: () => void;
  onNavigateTab?: (tab: 'eisenhower' | 'planner' | 'inbox' | 'collaborators' | 'gcalendar') => void;
}

const STATUS_ORDER: TaskStatus[] = [
  'pending',
  'in_progress',
  'in_review',
  'completed',
  'archived',
];

const QUADRANT_PRIORITY: Record<EisenhowerQuadrant, number> = {
  do: 0,
  schedule: 1,
  delegate: 2,
  eliminate: 3,
};

export const AnalyticsHistoryView: React.FC<AnalyticsHistoryViewProps> = ({
  tasks,
  pomodoroSessions,
  subtasksByTaskId = {},
  collaborators = [],
  googleEvents = [],
  avatarMap = {},
  currentUserId = '',
  timeZone = DEFAULT_TIMEZONE,
  workMinutes = 25,
  activePomodoro = null,
  onSendWeeklyEmailReport,
  onSelectTask,
  onToggleTaskComplete,
  onChangeTaskStatus,
  onToggleSubtaskComplete,
  onStartPomodoroForTask,
  onSendTaskEmail,
  onSendTaskWhatsApp,
  onConvertGoogleEventToTask,
  onSendBirthdayEmail,
  onSendBirthdayWhatsApp,
  onCreateTaskModal,
  onNavigateTab,
}) => {
  const { isDark } = useThemePreference();
  const [historyTab, setHistoryTab] = useState<'tasks' | 'pomodoros'>('tasks');
  const [todayFilter, setTodayFilter] = useState<'all' | 'today' | 'overdue'>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<TaskStatus | null>(null);

  const todayKey = useMemo(() => getZonedTodayDateKey(timeZone), [timeZone]);

  const todayHeadingLabel = useMemo(() => {
    try {
      const formatted = new Intl.DateTimeFormat('es-AR', {
        timeZone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
      return formatted.charAt(0).toUpperCase() + formatted.slice(1);
    } catch {
      return todayKey;
    }
  }, [timeZone, todayKey]);

  // Task counts by every status
  const statusCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = {
      pending: 0,
      in_progress: 0,
      in_review: 0,
      completed: 0,
      archived: 0,
    };
    tasks.forEach((t) => {
      if (t.status in counts) {
        counts[t.status] += 1;
      }
    });
    return counts;
  }, [tasks]);

  const statusFilteredTasks = useMemo(() => {
    if (!selectedStatusFilter) return [];
    return tasks
      .filter((t) => t.status === selectedStatusFilter)
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
  }, [tasks, selectedStatusFilter]);

  // Overdue vs Today tasks
  const { overdueTasks, todayTasks, todaySubtasks, completedTodayCount } = useMemo(() => {
    const overdue: Array<{ task: TaskItem; daysOverdue: number }> = [];
    const dueOrActiveToday: TaskItem[] = [];
    const subsForToday: Array<{
      subtask: SubtaskItem;
      parentTask: TaskItem;
      isOverdue: boolean;
    }> = [];
    let completedToday = 0;

    tasks.forEach((t) => {
      if (t.status === 'completed') {
        if (t.completedAt && t.completedAt.slice(0, 10) === todayKey) {
          completedToday += 1;
        }
        return;
      }
      if (t.status === 'archived') return;

      const diff = t.dueDate ? diffDateKeysDays(todayKey, t.dueDate) : Number.NaN;
      const isOverdue = !Number.isNaN(diff) && diff < 0;

      if (isOverdue) {
        overdue.push({ task: t, daysOverdue: Math.abs(diff) });
      } else {
        const isDueToday = t.dueDate === todayKey;
        const startsToday = t.startDate === todayKey;
        const spansToday = Boolean(
          t.startDate && t.dueDate && t.startDate <= todayKey && todayKey <= t.dueDate
        );
        const isActiveFocus = activePomodoro?.taskId === t.id;
        if (isDueToday || startsToday || spansToday || isActiveFocus) {
          dueOrActiveToday.push(t);
        }
      }

      const taskSubs = subtasksByTaskId[t.id] || [];
      taskSubs.forEach((sub) => {
        if (sub.completed || !sub.dueDate) return;
        const subDiff = diffDateKeysDays(todayKey, sub.dueDate);
        if (!Number.isNaN(subDiff) && subDiff <= 0) {
          subsForToday.push({
            subtask: sub,
            parentTask: t,
            isOverdue: subDiff < 0,
          });
        }
      });
    });

    overdue.sort((a, b) => {
      if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
      return QUADRANT_PRIORITY[a.task.quadrant] - QUADRANT_PRIORITY[b.task.quadrant];
    });

    dueOrActiveToday.sort((a, b) => {
      const aTime = sanitizeStartTime(a.startTime) || '99:99';
      const bTime = sanitizeStartTime(b.startTime) || '99:99';
      if (aTime !== bTime) return aTime.localeCompare(bTime);
      const aDueToday = a.dueDate === todayKey ? 0 : 1;
      const bDueToday = b.dueDate === todayKey ? 0 : 1;
      if (aDueToday !== bDueToday) return aDueToday - bDueToday;
      return QUADRANT_PRIORITY[a.quadrant] - QUADRANT_PRIORITY[b.quadrant];
    });

    subsForToday.sort((a, b) =>
      (a.subtask.dueDate || '').localeCompare(b.subtask.dueDate || '')
    );

    return {
      overdueTasks: overdue,
      todayTasks: dueOrActiveToday,
      todaySubtasks: subsForToday,
      completedTodayCount: completedToday,
    };
  }, [tasks, subtasksByTaskId, todayKey, activePomodoro?.taskId]);

  const todayGoogleEvents = useMemo(() => {
    return googleEvents
      .filter((ev) => getEventDateKeys(ev, timeZone).includes(todayKey))
      .sort((a, b) => {
        const aKey = a.start.dateTime || a.start.date || '';
        const bKey = b.start.dateTime || b.start.date || '';
        return aKey.localeCompare(bKey);
      });
  }, [googleEvents, timeZone, todayKey]);

  const todayBirthdays = useMemo(() => {
    return collaborators
      .map((col) => {
        const info = getBirthdayInfo(col.birthDate, todayKey);
        return info?.isToday ? { col, info } : null;
      })
      .filter(
        (
          item
        ): item is {
          col: Collaborator;
          info: NonNullable<ReturnType<typeof getBirthdayInfo>>;
        } => Boolean(item)
      );
  }, [collaborators, todayKey]);

  const todaySessions = useMemo(
    () => pomodoroSessions.filter((s) => s.dateKey === todayKey && s.mode === 'work'),
    [pomodoroSessions, todayKey]
  );
  const todayFocusMinutes = useMemo(
    () => todaySessions.reduce((acc, s) => acc + s.durationMinutes, 0),
    [todaySessions]
  );

  // Weekly 7 days chart data
  const last7Days = useMemo(() => {
    const days: Array<{ dateKey: string; label: string; pomodoros: number; minutes: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dateKey = getZonedDateParts(d, timeZone).dateKey;
      const label = d.toLocaleDateString('es-AR', {
        timeZone,
        weekday: 'short',
        day: '2-digit',
      });
      const dayWork = pomodoroSessions.filter((s) => s.dateKey === dateKey && s.mode === 'work');
      days.push({
        dateKey,
        label,
        pomodoros: dayWork.length,
        minutes: dayWork.reduce((acc, s) => acc + s.durationMinutes, 0),
      });
    }
    return days;
  }, [pomodoroSessions, timeZone]);

  const weeklyPomodoros = last7Days.reduce((acc, d) => acc + d.pomodoros, 0);
  const weeklyMinutes = last7Days.reduce((acc, d) => acc + d.minutes, 0);

  const completedTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'completed' || t.status === 'archived')
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')),
    [tasks]
  );

  const activeTotalCount =
    statusCounts.pending + statusCounts.in_progress + statusCounts.in_review;
  const completionRate =
    tasks.length > 0 ? Math.round((statusCounts.completed / tasks.length) * 100) : 0;

  const quadrantStats = useMemo(() => {
    const order: EisenhowerQuadrant[] = ['do', 'schedule', 'delegate', 'eliminate'];
    return order.map((q) => ({
      quadrant: q,
      name: QUADRANT_META[q].shortLabel,
      completadas: completedTasks.filter((t) => t.quadrant === q).length,
      activas: tasks.filter(
        (t) => t.quadrant === q && t.status !== 'completed' && t.status !== 'archived'
      ).length,
      color: QUADRANT_META[q].barColor,
    }));
  }, [tasks, completedTasks]);

  const handlePrepareWeeklyReport = () => {
    const lines = [
      `Resumen semanal de productividad en PomoTask`,
      `- Tareas activas: ${activeTotalCount} (${statusCounts.pending} pendientes, ${statusCounts.in_progress} en progreso, ${statusCounts.in_review} en revisión)`,
      `- Tareas completadas: ${statusCounts.completed} (${completionRate}%)`,
      `- Tareas para hoy: ${todayTasks.length} · Vencidas: ${overdueTasks.length}`,
      `- Bloques Pomodoro completados (últimos 7 días): ${weeklyPomodoros}`,
      `- Tiempo total de enfoque semanal: ${weeklyMinutes} minutos`,
      ``,
      `Distribución por Matriz de Eisenhower:`,
      ...quadrantStats.map(
        (q) => `  • ${q.name}: ${q.completadas} completadas / ${q.activas} pendientes`
      ),
    ];
    onSendWeeklyEmailReport(lines.join('\n'));
  };

  const visibleOverdue = todayFilter === 'today' ? [] : overdueTasks;
  const visibleTodayTasks = todayFilter === 'overdue' ? [] : todayTasks;
  const visibleTodaySubtasks =
    todayFilter === 'overdue'
      ? todaySubtasks.filter((s) => s.isOverdue)
      : todayFilter === 'today'
        ? todaySubtasks.filter((s) => !s.isOverdue)
        : todaySubtasks;

  const totalDisplayedTodayCount =
    visibleOverdue.length + visibleTodayTasks.length + visibleTodaySubtasks.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          <img
            src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
            alt="Logo de PomoTask"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 drop-shadow-[0_6px_14px_rgba(31,39,33,0.1)]"
          />
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#121814] dark:text-[#F1F4F1]">
              Resumen de hoy y estadísticas
            </h2>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5 flex flex-wrap items-center gap-1.5">
              <span>{todayHeadingLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{tasks.length}</span>
              <span>tareas totales</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeTotalCount}</span>
              <span>activas</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onCreateTaskModal && (
            <button
              type="button"
              onClick={onCreateTaskModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva tarea
            </button>
          )}
          <button
            type="button"
            onClick={handlePrepareWeeklyReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4]/70 dark:hover:bg-[#2A362E] transition-colors whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            Resumen por Gmail
          </button>
        </div>
      </div>

      {/* 1. Números de tareas por cada estado */}
      <section className="space-y-3" aria-label="Tareas por estado">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
            Tareas por estado
          </h3>
          <span className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2]">
            Tocá cualquier estado para ver su listado
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {STATUS_ORDER.map((statusKey) => {
            const meta = STATUS_META[statusKey];
            const count = statusCounts[statusKey];
            const pct = tasks.length > 0 ? Math.round((count / tasks.length) * 100) : 0;
            const isSelected = selectedStatusFilter === statusKey;
            return (
              <button
                key={statusKey}
                type="button"
                onClick={() =>
                  setSelectedStatusFilter((curr) => (curr === statusKey ? null : statusKey))
                }
                className={`text-left bg-white dark:bg-[#1C241F] rounded-2xl p-4 border transition-colors ${
                  isSelected
                    ? 'border-[#567A60] ring-2 ring-[#567A60]/20 bg-[#FAFDFB] dark:bg-[#1D2B22]'
                    : 'border-[#E4E0D5] dark:border-[#2C3730] hover:border-[#C8D9CB] dark:hover:border-[#496D55]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs sm:text-sm font-bold ${meta.colorClass}`}>
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                    {pct}%
                  </span>
                </div>
                <p className="font-mono text-3xl sm:text-4xl font-extrabold text-[#121814] dark:text-[#F1F4F1] tabular-nums mt-2">
                  {count}
                </p>
                <div className="mt-3 h-1 w-full bg-[#EFECE4] dark:bg-[#232D27] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(count > 0 ? 8 : 0, pct)}%`,
                      backgroundColor: meta.barColor,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Expanded status task drawer when user clicks one of the status numbers */}
        {selectedStatusFilter && (
          <div className="bg-white dark:bg-[#1C241F] border border-[#C8D9CB] dark:border-[#334D3C] rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-[#FAF8F3] dark:bg-[#171E1A] border-b border-[#EFECE4] dark:border-[#27322B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-display font-bold text-[#121814] dark:text-[#F1F4F1]">
                  Estado: {STATUS_META[selectedStatusFilter].label}
                </span>
                <span aria-hidden="true" className="text-[#455047] dark:text-[#A8B5AA]">·</span>
                <span className="font-mono tabular-nums text-[#364038] dark:text-[#B9C5BB]">
                  {statusFilteredTasks.length} tareas
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStatusFilter(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
              >
                <X className="w-3.5 h-3.5" />
                Cerrar
              </button>
            </div>
            {statusFilteredTasks.length === 0 ? (
              <p className="px-5 py-6 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                No hay tareas en estado {STATUS_META[selectedStatusFilter].label}.
              </p>
            ) : (
              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-64 overflow-y-auto">
                {statusFilteredTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTask?.(t)}
                    className="w-full text-left px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">{t.title}</p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                        {QUADRANT_META[t.quadrant].shortLabel} ·{' '}
                        {avatarMap[t.assigneeId]?.displayName || t.assigneeName || 'Sin asignar'}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-[#364038] dark:text-[#B9C5BB] tabular-nums shrink-0">
                      {t.dueDate || 'Sin fecha'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Qué tengo para el día de hoy (Dominant Focal Anchor) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-[#121814] dark:text-[#F1F4F1]">
                Qué tenés para hoy
              </h3>
              <p className="text-xs sm:text-sm font-medium text-[#3E4840] dark:text-[#B0BCB2] mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-semibold tabular-nums text-[#121814] dark:text-[#F1F4F1]">
                  {todayTasks.length + todaySubtasks.length}
                </span>
                <span>para hoy</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    overdueTasks.length > 0 ? 'text-[#9E3E2B] dark:text-[#F4A696]' : 'text-[#121814] dark:text-[#F1F4F1]'
                  }`}
                >
                  {overdueTasks.length}
                </span>
                <span className={overdueTasks.length > 0 ? 'text-[#9E3E2B] dark:text-[#F4A696] font-medium' : ''}>
                  vencidas
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold tabular-nums text-[#34593F] dark:text-[#9FD3AD]">
                  {completedTodayCount}
                </span>
                <span>completadas hoy</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold tabular-nums text-[#121814] dark:text-[#F1F4F1]">
                  {todaySessions.length}
                </span>
                <span>pomodoros hoy ({todayFocusMinutes} min)</span>
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setTodayFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  todayFilter === 'all' ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                }`}
              >
                Todo ({overdueTasks.length + todayTasks.length + todaySubtasks.length})
              </button>
              <button
                type="button"
                onClick={() => setTodayFilter('today')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  todayFilter === 'today' ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                }`}
              >
                Solo hoy ({todayTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setTodayFilter('overdue')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  todayFilter === 'overdue'
                    ? 'bg-white dark:bg-[#1C241F] text-[#9E3E2B] dark:text-[#F4A696] shadow-sm'
                    : overdueTasks.length > 0
                      ? 'text-[#9E3E2B] dark:text-[#F4A696]'
                      : 'text-[#364038] dark:text-[#B9C5BB]'
                }`}
              >
                Vencidas ({overdueTasks.length})
              </button>
            </div>
          </div>

          {totalDisplayedTodayCount === 0 ? (
            <div className="px-6 py-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1]">
                {todayFilter === 'overdue'
                  ? 'No tenés tareas vencidas pendientes.'
                  : 'No tenés tareas ni subtareas pendientes programadas para hoy.'}
              </p>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] max-w-md mx-auto">
                Podés crear una tarea con fecha de hoy o revisar tu Matriz Eisenhower y Planificador para asignar prioridades.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {onCreateTaskModal && (
                  <button
                    type="button"
                    onClick={onCreateTaskModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Crear tarea para hoy
                  </button>
                )}
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('eisenhower')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] whitespace-nowrap"
                  >
                    Ver Matriz Eisenhower
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-[480px] overflow-y-auto">
              {/* Overdue tasks first */}
              {visibleOverdue.map(({ task, daysOverdue }) => {
                const assigneeName =
                  avatarMap[task.assigneeId]?.displayName || task.assigneeName || 'Sin asignar';
                const cleanTime = sanitizeStartTime(task.startTime);
                const isRunningThis =
                  activePomodoro?.taskId === task.id && activePomodoro.isRunning;

                return (
                  <div
                    key={`overdue-${task.id}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 bg-[#FFFBF9] dark:bg-[#261917] hover:bg-[#FCEEEB]/40 dark:hover:bg-[#37211D] transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {onToggleTaskComplete && (
                        <button
                          type="button"
                          onClick={() => void onToggleTaskComplete(task)}
                          className="mt-0.5 text-[#9E3E2B] dark:text-[#F4A696] hover:text-[#567A60] dark:hover:text-[#9FD3AD] shrink-0"
                          title="Marcar completada"
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectTask?.(task)}
                            className="text-sm sm:text-[15.5px] font-bold text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate text-left"
                          >
                            {task.title}
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#9E3E2B] dark:text-[#F4A696]">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Vencida hace {daysOverdue}d ({task.dueDate})
                          </span>
                          <span aria-hidden="true">·</span>
                          {onChangeTaskStatus ? (
                            <TaskStatusSelect
                              value={task.status}
                              size="xs"
                              ariaLabel={`Cambiar estado de ${task.title}`}
                              onChange={(nextStatus) => onChangeTaskStatus(task, nextStatus)}
                            />
                          ) : (
                            <span>{STATUS_META[task.status].label}</span>
                          )}
                          {cleanTime && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{cleanTime} hs</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{assigneeName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <UserAvatar
                        uid={task.assigneeId}
                        name={assigneeName}
                        photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                        size="xs"
                      />
                      {onStartPomodoroForTask && (
                        <button
                          type="button"
                          onClick={() => onStartPomodoroForTask(task)}
                          title="Iniciar Pomodoro"
                          className={`p-1.5 rounded-lg transition-colors ${
                            isRunningThis
                              ? 'bg-[#567A60] text-white'
                              : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#567A60] dark:hover:text-[#9FD3AD] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onSendTaskWhatsApp && (
                        <button
                          type="button"
                          onClick={() => onSendTaskWhatsApp(task)}
                          title="Enviar recordatorio por WhatsApp"
                          className="p-1.5 text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C] rounded-lg transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onSendTaskEmail && (
                        <button
                          type="button"
                          onClick={() => onSendTaskEmail(task)}
                          title="Enviar recordatorio por Gmail"
                          className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Tasks for today */}
              {visibleTodayTasks.map((task) => {
                const assigneeName =
                  avatarMap[task.assigneeId]?.displayName || task.assigneeName || 'Sin asignar';
                const cleanTime = sanitizeStartTime(task.startTime);
                const isActiveFocus = activePomodoro?.taskId === task.id;
                const reasonText =
                  task.dueDate === todayKey
                    ? 'Vence hoy'
                    : task.startDate === todayKey
                      ? 'Inicia hoy'
                      : isActiveFocus
                        ? 'En Pomodoro activo'
                        : 'En curso hoy';

                return (
                  <div
                    key={`today-${task.id}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {onToggleTaskComplete && (
                        <button
                          type="button"
                          onClick={() => void onToggleTaskComplete(task)}
                          className="mt-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#567A60] dark:hover:text-[#9FD3AD] shrink-0"
                          title="Marcar completada"
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onSelectTask?.(task)}
                          className="text-sm sm:text-[15.5px] font-bold text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate block text-left max-w-full"
                        >
                          {task.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
                          <span className="font-medium text-[#34593F] dark:text-[#9FD3AD]">{reasonText}</span>
                          {cleanTime && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#121814] dark:text-[#F1F4F1] tabular-nums">
                                <Clock className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" />
                                {cleanTime} hs
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {onChangeTaskStatus ? (
                            <TaskStatusSelect
                              value={task.status}
                              size="xs"
                              ariaLabel={`Cambiar estado de ${task.title}`}
                              onChange={(nextStatus) => onChangeTaskStatus(task, nextStatus)}
                            />
                          ) : (
                            <span>{STATUS_META[task.status].label}</span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{QUADRANT_META[task.quadrant].shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {task.completedPomodoros}/{task.estimatedPomodoros} pomo (
                            {Math.max(1, task.estimatedPomodoros) * workMinutes}m)
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <UserAvatar
                        uid={task.assigneeId}
                        name={assigneeName}
                        photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                        size="xs"
                      />
                      {onStartPomodoroForTask && (
                        <button
                          type="button"
                          onClick={() => onStartPomodoroForTask(task)}
                          title="Iniciar Pomodoro"
                          className={`p-1.5 rounded-lg transition-colors ${
                            isActiveFocus
                              ? 'bg-[#567A60] text-white'
                              : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#567A60] dark:hover:text-[#9FD3AD] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onSendTaskWhatsApp && (
                        <button
                          type="button"
                          onClick={() => onSendTaskWhatsApp(task)}
                          title="Enviar recordatorio por WhatsApp"
                          className="p-1.5 text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C] rounded-lg transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onSendTaskEmail && (
                        <button
                          type="button"
                          onClick={() => onSendTaskEmail(task)}
                          title="Enviar recordatorio por Gmail"
                          className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Subtasks due today or overdue */}
              {visibleTodaySubtasks.map(({ subtask, parentTask, isOverdue }) => {
                const subAssigneeName =
                  avatarMap[subtask.assigneeId]?.displayName ||
                  subtask.assigneeName ||
                  'Sin asignar';
                const isMine = Boolean(currentUserId && subtask.assigneeId === currentUserId);

                return (
                  <div
                    key={`sub-${subtask.id}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 bg-[#FAF8F3]/60 dark:bg-[#212A24] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <CornerDownRight className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] mt-1 shrink-0" />
                      {onToggleSubtaskComplete && (
                        <button
                          type="button"
                          onClick={() => void onToggleSubtaskComplete(parentTask, subtask)}
                          className="mt-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#567A60] dark:hover:text-[#9FD3AD] shrink-0"
                          title="Marcar subtarea completada"
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onSelectTask?.(parentTask)}
                          className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate block text-left max-w-full"
                        >
                          {subtask.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
                          <span
                            className={`font-medium ${
                              isOverdue ? 'text-[#9E3E2B] dark:text-[#F4A696]' : 'text-[#34593F] dark:text-[#9FD3AD]'
                            }`}
                          >
                            {isOverdue
                              ? `Subtarea vencida (${subtask.dueDate})`
                              : 'Subtarea para hoy'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">De: {parentTask.title}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {subAssigneeName}
                            {isMine ? ' (Vos)' : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <UserAvatar
                        uid={subtask.assigneeId}
                        name={subAssigneeName}
                        photoUrl={avatarMap[subtask.assigneeId]?.photoUrl}
                        size="xs"
                      />
                      <button
                        type="button"
                        onClick={() => onSelectTask?.(parentTask)}
                        className="text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7] px-2 py-1"
                      >
                        Abrir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column: Calendar events today + Birthdays today + Quick shortcuts */}
        <div className="lg:col-span-4 space-y-4">
          {/* Today Google Calendar Events */}
          <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                  Agenda de hoy ({todayGoogleEvents.length})
                </h3>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('gcalendar')}
                  className="text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7] whitespace-nowrap shrink-0"
                >
                  Ver calendario
                </button>
              )}
            </div>

            {todayGoogleEvents.length === 0 ? (
              <p className="px-4 py-5 text-xs text-[#3E4840] dark:text-[#B0BCB2] text-center">
                Sin eventos pendientes de Google Calendar para hoy.
              </p>
            ) : (
              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-72 overflow-y-auto">
                {todayGoogleEvents.map((ev) => {
                  const timeLabel = ev.start.dateTime
                    ? getZonedDateParts(new Date(ev.start.dateTime), timeZone).hhmm
                    : 'Todo el día';
                  const meetUrl = getEventMeetingUrl(ev);
                  return (
                    <div key={ev.id} className="px-4 py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                            {ev.summary || '(Sin título)'}
                          </p>
                          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] font-mono tabular-nums mt-0.5">
                            {timeLabel}
                            {ev.calendarName ? ` · ${ev.calendarName}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {onConvertGoogleEventToTask && (
                          <button
                            type="button"
                            onClick={() => onConvertGoogleEventToTask(ev)}
                            className="text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] hover:bg-[#DCE9E0] dark:hover:bg-[#294031] px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Convertir en tarea
                          </button>
                        )}
                        {meetUrl && (
                          <a
                            href={meetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#39526A] bg-[#EBF0F5] dark:bg-[#1E2A36] hover:bg-[#DFE7EF] px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Video className="w-3 h-3" />
                            Unirse
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Today Birthdays */}
          {todayBirthdays.length > 0 && (
            <section className="bg-[#FAF3E5]/70 border border-[#EADAB8] dark:border-[#524227] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EADAB8] dark:border-[#524227] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cake className="w-4 h-4 text-[#9E3E2B] dark:text-[#F4A696]" />
                  <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    Cumpleaños hoy ({todayBirthdays.length})
                  </h3>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('collaborators')}
                    className="text-xs font-semibold text-[#7C5C29] dark:text-[#ECC788] hover:underline whitespace-nowrap shrink-0"
                  >
                    Colaboradores
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#EADAB8]">
                {todayBirthdays.map(({ col, info }) => {
                  const fullName = getCollaboratorFullName(col);
                  return (
                    <div
                      key={col.id}
                      className="px-4 py-3 flex items-center justify-between gap-2 bg-white/80 dark:bg-[#1C241F]/80"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar uid={col.id} name={fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1] truncate">{fullName}</p>
                          <p className="text-xs text-[#9E3E2B] dark:text-[#F4A696] font-medium">
                            ¡Hoy cumple{info.turningAge ? ` ${info.turningAge} años` : ''}!
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onSendBirthdayWhatsApp && (
                          <button
                            type="button"
                            onClick={() => onSendBirthdayWhatsApp(col)}
                            title="Saludar por WhatsApp"
                            className="p-1.5 rounded-lg bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#DCE9E0] dark:hover:bg-[#294031]"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onSendBirthdayEmail && (
                          <button
                            type="button"
                            onClick={() => onSendBirthdayEmail(col)}
                            title="Saludar por Gmail"
                            className="p-1.5 rounded-lg bg-[#EFECE4] dark:bg-[#232D27] text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#E4E0D5]"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Quick Navigation */}
          {onNavigateTab && (
            <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 space-y-2.5">
              <h3 className="font-display text-xs font-bold text-[#4D574F] dark:text-[#B4C0B6]">
                Ir directo a trabajar
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('eisenhower')}
                  className="px-3 py-2 text-xs font-medium text-left text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl transition-colors whitespace-nowrap truncate"
                >
                  Matriz Eisenhower
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('planner')}
                  className="px-3 py-2 text-xs font-medium text-left text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl transition-colors whitespace-nowrap truncate"
                >
                  Planificador
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('inbox')}
                  className="px-3 py-2 text-xs font-medium text-left text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl transition-colors whitespace-nowrap truncate"
                >
                  Bandeja GTD
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('collaborators')}
                  className="px-3 py-2 text-xs font-medium text-left text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl transition-colors whitespace-nowrap truncate"
                >
                  Colaboradores
                </button>
              </div>
            </section>
          )}
        </div>
      </section>

      {/* 3. Luego lo demás: Métricas Semanales, Gráficos e Historial */}
      <div className="pt-2 border-t border-[#E4E0D5] dark:border-[#2C3730] space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2]">Pomodoros (7 días)</p>
              <TomatoIcon className="w-4 h-4" variant="coral" />
            </div>
            <p className="font-mono text-3xl font-bold text-[#121814] dark:text-[#F1F4F1] tabular-nums mt-1.5">
              {weeklyPomodoros}
            </p>
          </div>
          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2]">Minutos de enfoque (7d)</p>
            <p className="font-mono text-3xl font-bold text-[#121814] dark:text-[#F1F4F1] tabular-nums mt-1.5">
              {weeklyMinutes}
            </p>
          </div>
          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2]">Tareas completadas</p>
            <p className="font-mono text-3xl font-bold text-[#121814] dark:text-[#F1F4F1] tabular-nums mt-1.5">
              {statusCounts.completed}
            </p>
          </div>
          <div className="bg-[#EDF3EE] dark:bg-[#1D2E23] border border-[#C8D9CB] dark:border-[#334D3C] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#3B5944] dark:text-[#9FD3AD]">Tasa de avance</p>
            <p className="font-mono text-3xl font-bold text-[#2E4836] dark:text-[#9FD3AD] tabular-nums mt-1.5">
              {completionRate}%
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Pomodoros completados por día (últimos 7 días)
              </h3>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">Sesiones de enfoque registradas en tu cuenta.</p>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7Days} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#2C3730' : '#EAE6DA'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: isDark ? '#B4C0B6' : '#3E4840' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: isDark ? '#B4C0B6' : '#3E4840' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: isDark ? '1px solid #344139' : '1px solid #E4E0D5',
                      backgroundColor: isDark ? '#1C241F' : '#FAF8F3',
                      color: isDark ? '#F1F4F1' : '#121814',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="pomodoros" name="Pomodoros" fill="#567A60" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Completadas por cuadrante Eisenhower
              </h3>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">Balance entre urgencia e importancia.</p>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={quadrantStats} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#2C3730' : '#EAE6DA'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: isDark ? '#B4C0B6' : '#3E4840' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: isDark ? '#B4C0B6' : '#3E4840' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: isDark ? '1px solid #344139' : '1px solid #E4E0D5',
                      backgroundColor: isDark ? '#1C241F' : '#FAF8F3',
                      color: isDark ? '#F1F4F1' : '#121814',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="completadas" name="Completadas" radius={[6, 6, 0, 0]}>
                    {quadrantStats.map((entry) => (
                      <Cell key={entry.quadrant} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex flex-wrap items-center justify-between gap-4">
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">Historial de actividad</h3>
            <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl">
              <button
                type="button"
                onClick={() => setHistoryTab('tasks')}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  historyTab === 'tasks' ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                }`}
              >
                Tareas finalizadas ({completedTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('pomodoros')}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  historyTab === 'pomodoros' ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                }`}
              >
                Sesiones Pomodoro ({pomodoroSessions.length})
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-[380px] overflow-y-auto">
            {historyTab === 'tasks' ? (
              completedTasks.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                  Todavía no hay tareas completadas en este espacio.
                </p>
              ) : (
                completedTasks.map((t) => (
                  <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-[#567A60] dark:text-[#86BF96] shrink-0" />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectTask?.(t)}
                          className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate block text-left"
                        >
                          {t.title}
                        </button>
                        <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                          {QUADRANT_META[t.quadrant].label} · {t.assigneeName} ·{' '}
                          <span className="font-mono tabular-nums">{t.completedPomodoros} pomo</span>
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums shrink-0">
                      {t.completedAt ? t.completedAt.slice(0, 10) : t.dueDate || 'Completada'}
                    </span>
                  </div>
                ))
              )
            ) : pomodoroSessions.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                Aún no registraste sesiones Pomodoro.
              </p>
            ) : (
              pomodoroSessions.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TomatoIcon className="w-4 h-4 shrink-0" variant={s.mode === 'work' ? 'coral' : 'sage'} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1] truncate">{s.taskTitle}</p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                        {s.mode === 'work'
                          ? 'Enfoque'
                          : s.mode === 'short_break'
                            ? 'Descanso corto'
                            : 'Descanso largo'}
                        {s.quadrant !== 'none' ? ` · ${QUADRANT_META[s.quadrant].label}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-[#364038] dark:text-[#B9C5BB] tabular-nums shrink-0">
                    {s.dateKey} · {s.durationMinutes} min
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

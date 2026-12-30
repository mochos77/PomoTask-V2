import React, { useMemo, useState } from 'react';
import {
  Table2,
  Columns3,
  Calendar as CalendarIcon,
  Plus,
  Play,
  Pause,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Mail,
  ListChecks,
  MessageSquare,
  Paperclip,
  CalendarPlus,
  GanttChart,
  Link as LinkIcon,
  Video,
  Tag,
  ListTodo,
  CornerDownRight,
  ChevronDown,
  CheckCircle2,
  Circle,
  Activity,
  Coffee,
  Repeat,
  Copy,
  Clock,
  MessageCircle,
} from 'lucide-react';
import { getEventDateKeys, getEventMeetingUrl } from './GoogleCalendarView';
import { formatRecurrenceLabel, isActiveRecurrence } from '../lib/recurrence';
import {
  addMinutesToTime,
  calculateEstimatedMinutes,
  formatCountdownMMSS,
  formatDurationMinutes,
  sanitizeStartTime,
} from '../lib/timeUtils';
import {
  QUADRANT_META,
  STATUS_META,
  TAG_COLOR_META,
  type ActivePomodoroState,
  type AssignablePerson,
  type EisenhowerQuadrant,
  type GoogleCalendarEvent,
  type GroupRole,
  type SubtaskItem,
  type TaskItem,
  type TaskStatus,
  type TaskTag,
} from '../types/pomotask';
import { UserAvatar } from './UserAvatar';
import { TaskTagList } from './TaskTagBadges';
import { TomatoIcon } from './TomatoIcon';
import { TaskStatusSelect } from './TaskStatusSelect';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface MondayPlannerViewProps {
  tasks: TaskItem[];
  subtasksByTaskId?: Record<string, SubtaskItem[]>;
  groupNameById?: Record<string, string>;
  groupRoleById?: Record<string, GroupRole>;
  isGlobalAdmin?: boolean;
  assignablePeople: AssignablePerson[];
  tags: TaskTag[];
  avatarMap: AvatarLookupMap;
  currentUserId: string;
  canManageAssignments: boolean;
  googleEvents: GoogleCalendarEvent[];
  hasGoogleToken: boolean;
  isLoadingGoogleEvents: boolean;
  googleEventsError: string | null;
  pomoSecondsLeft?: number;
  pomoTotalSeconds?: number;
  pomoIsRunning?: boolean;
  workMinutes?: number;
  activePomodoro?: ActivePomodoroState | null;
  completedSessionsToday?: number;
  onTogglePomoRun?: () => void;
  onSwitchShortBreak?: () => void;
  onRefreshGoogleEvents: (monthDate: Date) => Promise<void>;
  onReconnectGoogle: () => Promise<void>;
  onSyncTaskToGoogleCalendar: (task: TaskItem) => void;
  onSendTaskEmail: (task: TaskItem) => void;
  onSendTaskWhatsApp?: (task: TaskItem) => void;
  onCreateTaskModal: (
    defaultQuadrant?: EisenhowerQuadrant,
    defaultDate?: string,
    defaultTagId?: string
  ) => void;
  onConvertGoogleEventToTask: (ev: GoogleCalendarEvent) => void;
  onSelectTask: (task: TaskItem) => void;
  onToggleSubtaskComplete?: (task: TaskItem, sub: SubtaskItem) => Promise<void>;
  onUpdateTaskQuick: (
    task: TaskItem,
    patch: Partial<{
      status: TaskStatus;
      quadrant: EisenhowerQuadrant;
      assigneeId: string;
      assigneeName: string;
      startDate: string;
      startTime: string;
      dueDate: string;
    }>
  ) => Promise<void>;
  onStartPomodoroForTask: (task: TaskItem) => void;
  onDuplicateTask?: (task: TaskItem) => void;
  onOpenTagManager: () => void;
}

const KANBAN_COLUMNS: TaskStatus[] = ['pending', 'in_progress', 'in_review', 'completed'];
const QUADRANT_ORDER: EisenhowerQuadrant[] = ['do', 'schedule', 'delegate', 'eliminate'];
const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function computeTaskPercent(task: TaskItem): number {
  if (task.status === 'completed') return 100;
  if (task.subtasksCount > 0) {
    return Math.round((task.completedSubtasksCount / task.subtasksCount) * 100);
  }
  if (task.estimatedPomodoros > 0) {
    return Math.min(95, Math.round((task.completedPomodoros / task.estimatedPomodoros) * 100));
  }
  return task.status === 'in_review' ? 80 : task.status === 'in_progress' ? 45 : 0;
}

export const MondayPlannerView: React.FC<MondayPlannerViewProps> = ({
  tasks,
  subtasksByTaskId = {},
  groupNameById,
  groupRoleById,
  isGlobalAdmin = false,
  assignablePeople,
  tags,
  avatarMap,
  currentUserId,
  canManageAssignments,
  googleEvents,
  hasGoogleToken,
  isLoadingGoogleEvents,
  googleEventsError,
  pomoSecondsLeft = 25 * 60,
  pomoTotalSeconds = 25 * 60,
  pomoIsRunning = false,
  workMinutes = 25,
  activePomodoro = null,
  completedSessionsToday = 0,
  onTogglePomoRun,
  onSwitchShortBreak,
  onRefreshGoogleEvents,
  onReconnectGoogle,
  onSyncTaskToGoogleCalendar,
  onSendTaskEmail,
  onSendTaskWhatsApp,
  onCreateTaskModal,
  onConvertGoogleEventToTask,
  onSelectTask,
  onToggleSubtaskComplete,
  onUpdateTaskQuick,
  onStartPomodoroForTask,
  onDuplicateTask,
  onOpenTagManager,
}) => {
  const [subView, setSubView] = useState<'table' | 'kanban' | 'gantt' | 'calendar'>(() => {
    const view = new URLSearchParams(location.search).get('plan');
    return view === 'gantt' || view === 'calendar' ? view : 'kanban';
  });
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [hoveredGanttTaskId, setHoveredGanttTaskId] = useState<string | null>(null);
  const [ganttStart, setGanttStart] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - 2);
    return d;
  });
  const [ganttSpanDays, setGanttSpanDays] = useState<14 | 21>(14);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [showCompletedSection, setShowCompletedSection] = useState(true);

  const isTaskExpanded = (taskId: string, taskSubs: SubtaskItem[]) => {
    if (typeof expandedTaskIds[taskId] === 'boolean') return expandedTaskIds[taskId];
    return taskSubs.some((s) => s.assigneeId === currentUserId);
  };

  const toggleExpandTask = (taskId: string, currentExpanded: boolean) => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !currentExpanded }));
  };

  const memberScopedTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.status === 'archived') return false;
        if (memberFilter !== 'all') {
          const subs = subtasksByTaskId[t.id] || [];
          if (t.assigneeId !== memberFilter && !subs.some((s) => s.assigneeId === memberFilter)) {
            return false;
          }
        }
        return true;
      }),
    [tasks, memberFilter, subtasksByTaskId]
  );

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of memberScopedTasks) {
      for (const tid of t.tagIds || []) {
        counts[tid] = (counts[tid] || 0) + 1;
      }
    }
    return counts;
  }, [memberScopedTasks]);

  const selectedTag = useMemo(
    () => (tagFilter === 'all' ? null : tags.find((tg) => tg.id === tagFilter) || null),
    [tags, tagFilter]
  );

  const activeTasks = useMemo(() => {
    if (!selectedTag) return memberScopedTasks;
    return memberScopedTasks.filter((t) => (t.tagIds || []).includes(selectedTag.id));
  }, [memberScopedTasks, selectedTag]);

  const openTasks = useMemo(
    () => activeTasks.filter((t) => t.status !== 'completed'),
    [activeTasks]
  );

  const completedTasks = useMemo(
    () => activeTasks.filter((t) => t.status === 'completed'),
    [activeTasks]
  );

  const datedSubtasksByDate = useMemo(() => {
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

  const ganttDays = useMemo(() => {
    return Array.from({ length: ganttSpanDays }, (_, idx) => {
      const d = new Date(ganttStart);
      d.setDate(ganttStart.getDate() + idx);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      return {
        date: d,
        dateStr,
        dayNum: d.getDate(),
        weekday: d.toLocaleDateString('es-AR', { weekday: 'short' }).slice(0, 2),
        monthShort: d.toLocaleDateString('es-AR', { month: 'short' }),
      };
    });
  }, [ganttStart, ganttSpanDays]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateStr: string; dayNum: number; isCurrentMonth: boolean }> = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({
        dateStr: d.toISOString().slice(0, 10),
        dayNum: d.getDate(),
        isCurrentMonth: false,
      });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        dateStr: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        dayNum: day,
        isCurrentMonth: true,
      });
    }
    while (cells.length % 7 !== 0) {
      const nextIdx = cells.length - startOffset - daysInMonth + 1;
      const d = new Date(year, month + 1, nextIdx);
      cells.push({
        dateStr: d.toISOString().slice(0, 10),
        dayNum: d.getDate(),
        isCurrentMonth: false,
      });
    }
    return cells;
  }, [calendarMonth]);

  const handleChangeMonth = (delta: number) => {
    const next = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1);
    setCalendarMonth(next);
    if (hasGoogleToken) {
      void onRefreshGoogleEvents(next);
    }
  };

  const handleDropKanban = async (status: TaskStatus) => {
    setDragOverStatus(null);
    if (!dragTaskId) return;
    const task = activeTasks.find((t) => t.id === dragTaskId);
    setDragTaskId(null);
    if (!task || task.status === status) return;
    await onUpdateTaskQuick(task, { status });
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayIdxInGantt = ganttDays.findIndex((d) => d.dateStr === todayStr);

  // Mini Deep Work widget progress
  const miniProgress =
    pomoTotalSeconds > 0
      ? Math.min(1, Math.max(0, (pomoTotalSeconds - pomoSecondsLeft) / pomoTotalSeconds))
      : 0;
  const miniRadius = 26;
  const miniCirc = 2 * Math.PI * miniRadius;
  const miniOffset = miniCirc * (1 - miniProgress);
  const miniClock = `${String(Math.floor(pomoSecondsLeft / 60)).padStart(2, '0')}:${String(
    pomoSecondsLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div data-plan={subView} className="space-y-6">
      {/* ==================== TOP HEADER + DEEP WORK MODE WIDGET (MOCKUP #2) ==================== */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 pb-5 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div className="space-y-3.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
              Planificador de Proyectos
            </h2>
            {assignablePeople.length > 0 && (
              <div className="flex items-center -space-x-2">
                {assignablePeople.slice(0, 4).map((p) => (
                  <div key={p.uid} className="ring-2 ring-[#F7F5EE] rounded-full">
                    <UserAvatar
                      uid={p.uid}
                      name={p.displayName}
                      photoUrl={p.photoUrl}
                      size="sm"
                    />
                  </div>
                ))}
                {assignablePeople.length > 4 && (
                  <span className="w-7 h-7 rounded-full bg-[#EFECE4] dark:bg-[#232D27] border-2 border-[#F7F5EE] text-[11.5px] font-bold text-[#28312A] dark:text-[#D5DDD6] flex items-center justify-center">
                    +{assignablePeople.length - 4}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onCreateTaskModal(undefined, undefined, tagFilter === 'all' ? undefined : tagFilter)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors whitespace-nowrap shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              {selectedTag ? `Nueva en ${selectedTag.name}` : 'Nueva Tarea'}
            </button>

            <div className="plannerTabs flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl">
              {(
                [
                  { id: 'kanban', label: 'Kanban', icon: Columns3 },
                  { id: 'gantt', label: 'Gantt', icon: GanttChart },
                  { id: 'table', label: 'Tabla', icon: Table2 },
                  { id: 'calendar', label: 'Calendario', icon: CalendarIcon },
                ] as const
              ).map((view) => {
                const Icon = view.icon;
                const active = subView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => {
                      setSubView(view.id);
                      if (view.id === 'calendar' && hasGoogleToken && googleEvents.length === 0) {
                        void onRefreshGoogleEvents(calendarMonth);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] font-semibold shadow-sm'
                        : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {view.label}
                  </button>
                );
              })}
            </div>

            <select
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              className="px-2.5 py-2 text-xs text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none"
              aria-label="Filtrar por miembro"
            >
              <option value="all">Miembros: Todos</option>
              {assignablePeople.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenTagManager}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
              Etiquetas
            </button>
          </div>
        </div>

        {/* Compact Top-Right Deep Work Mode Card (Mockup #2) */}
        <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 shadow-[0_6px_22px_rgba(31,39,33,0.05)] flex items-center justify-between gap-5 min-w-[300px] sm:min-w-[340px]">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
              <Activity className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
              <span>Deep Work Mode</span>
            </div>
            <p className="font-mono text-3xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1] tabular-nums leading-none">
              {miniClock}
            </p>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
              Sesión de Enfoque · Pomodoro {(completedSessionsToday % 4) + 1} de 4
            </p>
            <div className="flex items-center gap-3 pt-1">
              {onTogglePomoRun && (
                <button
                  type="button"
                  onClick={onTogglePomoRun}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] hover:text-[#567A60] dark:hover:text-[#9FD3AD]"
                >
                  {pomoIsRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {pomoIsRunning ? 'Pausar' : 'Iniciar'}
                </button>
              )}
              {onSwitchShortBreak && (
                <button
                  type="button"
                  onClick={onSwitchShortBreak}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                >
                  <Coffee className="w-3 h-3" />
                  Descanso corto
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="relative w-16 h-16 flex items-center justify-center">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r={miniRadius}
                  stroke="#E7E4DA"
                  strokeWidth="5"
                  fill="none"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={miniRadius}
                  stroke="#567A60"
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={miniCirc}
                  strokeDashoffset={miniOffset}
                />
              </svg>
              {onTogglePomoRun && (
                <button
                  type="button"
                  onClick={onTogglePomoRun}
                  aria-label={pomoIsRunning ? 'Pausar enfoque' : 'Iniciar enfoque'}
                  className="absolute w-9 h-9 rounded-full bg-[#567A60] text-white flex items-center justify-center hover:bg-[#486851] transition-colors shadow-sm"
                >
                  {pomoIsRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>
              )}
            </div>
            <div className="w-20 h-1.5 bg-[#EFECE4] dark:bg-[#232D27] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#567A60] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(8, Math.round(miniProgress * 100))}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ==================== TAG BOARDS SWITCHER BAR ==================== */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl px-4 py-3 shadow-[0_2px_8px_rgba(31,39,33,0.03)]">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#3E4840] dark:text-[#B0BCB2] mr-1 inline-flex items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
          Tableros:
        </span>

        <button
          type="button"
          onClick={() => setTagFilter('all')}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
            tagFilter === 'all'
              ? 'bg-[#243B2B] text-white border-[#243B2B] shadow-xs'
              : 'bg-[#FAF8F3] dark:bg-[#171E1A] text-[#1E2720] dark:text-[#E2E8E3] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]'
          }`}
        >
          <span>Todas las tareas</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[11.5px] font-mono tabular-nums ${
              tagFilter === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-[#E4E0D5] dark:bg-[#2A352D] text-[#28312A] dark:text-[#D5DDD6]'
            }`}
          >
            {memberScopedTasks.length}
          </span>
        </button>

        {tags.map((tg) => {
          const tMeta = TAG_COLOR_META[tg.color] || TAG_COLOR_META.slate;
          const isSelected = tagFilter === tg.id;
          const count = tagCounts[tg.id] || 0;
          return (
            <button
              key={tg.id}
              type="button"
              onClick={() => setTagFilter(tg.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                isSelected
                  ? `${tMeta.solidBg} text-white border-transparent shadow-xs`
                  : `${tMeta.bg} ${tMeta.text} ${tMeta.border} hover:opacity-90`
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-white dark:bg-[#1C241F]' : tMeta.dot}`}
              />
              <span>{tg.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11.5px] font-mono tabular-nums ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-white/75 dark:bg-[#232D27]/85 text-[#1E2720] dark:text-[#E2E8E3]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ==================== MONDAY-STYLE TABLE VIEW ==================== */}
      {subView === 'table' && (() => {
        const renderTableRow = (task: TaskItem, showQuadrantControl = false) => {
          const canAssignGroup =
            isGlobalAdmin ||
            (groupRoleById ? Boolean(groupRoleById[task.groupId]) : canManageAssignments) ||
            task.creatorId === currentUserId ||
            task.assigneeId === currentUserId;
          const canAssign =
            task.status !== 'archived' &&
            (task.scope === 'personal' ||
              task.scope === 'shared' ||
              (task.scope === 'group' && canAssignGroup));
          const rowPeople: AssignablePerson[] = (() => {
            const list: AssignablePerson[] = [...assignablePeople];
            const seen = new Set(list.map((p) => p.uid));
            if (task.scope === 'shared' && task.participantIds?.length) {
              for (const uid of task.participantIds) {
                if (!uid || seen.has(uid)) continue;
                seen.add(uid);
                list.push({
                  uid,
                  displayName:
                    avatarMap[uid]?.displayName ||
                    (uid === task.creatorId ? task.creatorName : task.assigneeName),
                  photoUrl: avatarMap[uid]?.photoUrl,
                });
              }
            }
            if (task.assigneeId && !seen.has(task.assigneeId)) {
              list.push({
                uid: task.assigneeId,
                displayName: avatarMap[task.assigneeId]?.displayName || task.assigneeName,
                photoUrl: avatarMap[task.assigneeId]?.photoUrl,
              });
            }
            return list;
          })();
          const st = STATUS_META[task.status];
          const qMeta = QUADRANT_META[task.quadrant];
          const taskSubs = subtasksByTaskId[task.id] || [];
          const expanded = taskSubs.length > 0 && isTaskExpanded(task.id, taskSubs);
          const isPomoTask = activePomodoro?.taskId === task.id && activePomodoro.mode === 'work';
          const isPomoTaskRunning = Boolean(isPomoTask && activePomodoro?.isRunning);
          const cleanStart = sanitizeStartTime(task.startTime);
          const estMins = calculateEstimatedMinutes(task.estimatedPomodoros, workMinutes);
          const endTime = cleanStart ? addMinutesToTime(cleanStart, estMins) : '';

          return (
            <React.Fragment key={task.id}>
              <tr
                className={`transition-colors ${
                  isPomoTask
                    ? 'bg-[#E9F0EA]/60 dark:bg-[#1E2E24]/75 hover:bg-[#E9F0EA]/80'
                    : task.status === 'completed'
                      ? 'bg-[#F5F9F6]/65 dark:bg-[#1B2A20]/70 hover:bg-[#EBF3ED]/70 dark:hover:bg-[#213428]/80'
                      : 'hover:bg-[#FAF8F3]/75 dark:hover:bg-[#232D27]/75'
                }`}
              >
                <td className="py-2.5 px-5">
                  <div className="flex items-start gap-2">
                    {taskSubs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleExpandTask(task.id, expanded)}
                        title={expanded ? 'Ocultar subtareas' : 'Ver subtareas anidadas'}
                        className="mt-0.5 p-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded transition-colors shrink-0"
                      >
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectTask(task)}
                      className="text-left group block flex-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-sm sm:text-[15px] font-bold group-hover:text-[#567A60] transition-colors ${
                            task.status === 'completed'
                              ? 'line-through text-[#3E4840] dark:text-[#B0BCB2]'
                              : 'text-[#121814] dark:text-[#F1F4F1]'
                          }`}
                        >
                          {task.title}
                        </span>
                        {showQuadrantControl && (
                          <span
                            className={`text-[11.5px] font-semibold px-1.5 py-0.5 rounded-full border ${qMeta.accentBg} ${qMeta.accentText} ${qMeta.accentBorder}`}
                          >
                            {qMeta.shortLabel}
                          </span>
                        )}
                        {isPomoTask && activePomodoro && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11.5px] font-mono font-semibold bg-white dark:bg-[#1C241F] border border-[#567A60] text-[#243B2B] dark:text-[#BFE3C8]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isPomoTaskRunning
                                  ? 'bg-[#567A60] animate-pulse'
                                  : 'bg-[#B37E34]'
                              }`}
                            />
                            {isPomoTaskRunning ? 'En curso' : 'Pausado'} ·{' '}
                            {formatCountdownMMSS(activePomodoro.secondsLeft)}
                          </span>
                        )}
                        {groupNameById && task.scope === 'group' && (
                          <span className="text-[11.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[#EFECE4] dark:bg-[#232D27] text-[#28312A] dark:text-[#D5DDD6] border border-[#DDD8CA] dark:border-[#344139]">
                            {groupNameById[task.groupId] || 'Grupo'}
                          </span>
                        )}
                        {groupNameById && task.scope === 'personal' && (
                          <span className="text-[11.5px] font-medium px-1.5 py-0.5 rounded-full bg-[#FAF8F3] dark:bg-[#171E1A] text-[#3E4840] dark:text-[#B0BCB2] border border-[#E4E0D5] dark:border-[#2C3730]">
                            Personal
                          </span>
                        )}
                        {isActiveRecurrence(task.recurrence) && (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2E4836] dark:text-[#9FD3AD] border border-[#C7DEC9] dark:border-[#334D3C]">
                            <Repeat className="w-2.5 h-2.5 text-[#567A60] dark:text-[#86BF96]" />
                            {formatRecurrenceLabel(task.recurrence)}
                          </span>
                        )}
                      </div>
                      {task.tagIds && task.tagIds.length > 0 && (
                        <div className="mt-1">
                          <TaskTagList tags={tags} tagIds={task.tagIds} maxVisible={3} />
                        </div>
                      )}
                      {(task.subtasksCount > 0 ||
                        task.commentsCount > 0 ||
                        task.attachmentsCount > 0) && (
                        <div className="mt-1 flex items-center gap-2.5 text-xs text-[#455047] dark:text-[#A8B5AA] font-mono tabular-nums">
                          {task.subtasksCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <ListChecks className="w-3 h-3" />
                              {task.completedSubtasksCount}/{task.subtasksCount}
                            </span>
                          )}
                          {task.commentsCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="w-3 h-3" />
                              {task.commentsCount}
                            </span>
                          )}
                          {task.attachmentsCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Paperclip className="w-3 h-3" />
                              {task.attachmentsCount}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  </div>
                </td>

                <td className="py-2.5 px-3">
                  <TaskStatusSelect
                    value={task.status}
                    size="sm"
                    fullWidth
                    disabled={task.status === 'archived' && !isGlobalAdmin}
                    ariaLabel={`Cambiar estado de ${task.title}`}
                    onChange={(nextStatus) => onUpdateTaskQuick(task, { status: nextStatus })}
                  />
                </td>

                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      uid={task.assigneeId}
                      name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                      photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                      size="sm"
                    />
                    {canAssign && rowPeople.length > 1 ? (
                      <select
                        value={task.assigneeId}
                        onChange={(e) => {
                          const person = rowPeople.find((m) => m.uid === e.target.value);
                          if (person && person.uid !== task.assigneeId) {
                            void onUpdateTaskQuick(task, {
                              assigneeId: person.uid,
                              assigneeName: person.displayName,
                            }).catch(() => {});
                          }
                        }}
                        className="flex-1 min-w-0 px-2 py-1 text-xs text-[#2F3730] dark:text-[#D5DDD6] bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none"
                      >
                        {rowPeople.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-medium text-[#2F3730] dark:text-[#D5DDD6] truncate">
                        {avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                      </span>
                    )}
                  </div>
                </td>

                <td className="py-2.5 px-3 font-mono text-xs text-[#364038] dark:text-[#B9C5BB] tabular-nums">
                  <div>{task.dueDate || 'Sin fecha'}</div>
                  {cleanStart && (
                    <div className="text-[11.5px] text-[#34593F] dark:text-[#9FD3AD] font-semibold inline-flex items-center gap-1 mt-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {cleanStart}→{endTime}
                    </div>
                  )}
                </td>

                <td className="py-2.5 px-3 text-right font-mono text-xs text-[#2F3730] dark:text-[#D5DDD6] tabular-nums">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <TomatoIcon variant="coral" size={13} />
                    {task.completedPomodoros}/{task.estimatedPomodoros}
                  </span>
                  <div className="text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2]">
                    {formatDurationMinutes(estMins)}
                  </div>
                </td>

                <td className="py-2.5 px-4">
                  <div className="flex items-center justify-end gap-1">
                    {isPomoTask && onTogglePomoRun ? (
                      <button
                        type="button"
                        onClick={onTogglePomoRun}
                        title={isPomoTaskRunning ? 'Pausar Pomodoro' : 'Reanudar Pomodoro'}
                        className="p-1.5 text-[#243B2B] dark:text-[#BFE3C8] bg-white dark:bg-[#1C241F] border border-[#567A60] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-lg transition-colors"
                      >
                        {isPomoTaskRunning ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onStartPomodoroForTask(task)}
                        title="Iniciar Pomodoro"
                        className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#567A60] dark:hover:text-[#9FD3AD] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-lg transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSyncTaskToGoogleCalendar(task)}
                      title="Agendar en Google Calendar"
                      className={`p-1.5 rounded-lg transition-colors ${
                        task.googleEventId
                          ? 'text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23]'
                          : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#39526A] hover:bg-[#EEF2F4]'
                      }`}
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                    </button>
                    {onDuplicateTask && (
                      <button
                        type="button"
                        onClick={() => onDuplicateTask(task)}
                        title="Duplicar tarea"
                        className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSendTaskEmail(task)}
                      title="Enviar aviso por Gmail"
                      className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                    {onSendTaskWhatsApp && (
                      <button
                        type="button"
                        onClick={() => onSendTaskWhatsApp(task)}
                        title="Enviar recordatorio por WhatsApp"
                        className="p-1.5 text-[#2D5238] dark:text-[#9FD3AD] hover:text-[#235437] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C] rounded-lg transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>

              {expanded &&
                taskSubs.map((sub) => {
                  const isMine = sub.assigneeId === currentUserId;
                  const subAssigneeName =
                    avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                  return (
                    <tr
                      key={sub.id}
                      className={`transition-colors ${
                        isMine
                          ? 'bg-[#E9F0EA]/60 dark:bg-[#1E2E24]/75 hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                          : 'bg-[#FAF8F3]/70 dark:bg-[#171E1A]/75 hover:bg-[#EFECE4]/50 dark:hover:bg-[#2A362E]/60'
                      }`}
                    >
                      <td className="py-2 pl-10 pr-5">
                        <div className="flex items-center gap-2 min-w-0">
                          <CornerDownRight className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                          {onToggleSubtaskComplete && (
                            <button
                              type="button"
                              onClick={() => void onToggleSubtaskComplete(task, sub)}
                              className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#567A60] dark:hover:text-[#9FD3AD] shrink-0"
                              aria-label={
                                sub.completed
                                  ? 'Marcar subtarea pendiente'
                                  : 'Marcar subtarea completada'
                              }
                            >
                              {sub.completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                              ) : (
                                <Circle className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectTask(task)}
                            className="text-left min-w-0 flex-1 group"
                          >
                            <span
                              className={`text-xs font-semibold group-hover:text-[#567A60] ${
                                sub.completed
                                  ? 'line-through text-[#455047] dark:text-[#A8B5AA]'
                                  : 'text-[#121814] dark:text-[#F1F4F1]'
                              }`}
                            >
                              {sub.title}
                            </span>
                            {isMine && (
                              <span className="ml-1.5 text-[11.5px] font-semibold text-[#34593F] dark:text-[#9FD3AD]">
                                · Tu subtarea
                              </span>
                            )}
                            <span className="block text-[11.5px] text-[#455047] dark:text-[#A8B5AA] truncate">
                              Subtarea de: {task.title}
                            </span>
                          </button>
                        </div>
                      </td>

                      <td className="py-2 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-lg border ${
                            sub.completed
                              ? 'bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2D5238] dark:text-[#9FD3AD] border-[#C7DEC9] dark:border-[#334D3C]'
                              : 'bg-white dark:bg-[#1C241F] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139]'
                          }`}
                        >
                          {sub.completed ? 'Completada' : 'Pendiente'}
                        </span>
                      </td>

                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            uid={sub.assigneeId}
                            name={subAssigneeName}
                            photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                            size="xs"
                          />
                          <span
                            className={`text-xs truncate ${
                              isMine
                                ? 'font-semibold text-[#34593F] dark:text-[#9FD3AD]'
                                : 'font-medium text-[#2F3730] dark:text-[#D5DDD6]'
                            }`}
                          >
                            {subAssigneeName}
                          </span>
                        </div>
                      </td>

                      <td className="py-2 px-3 font-mono text-xs text-[#364038] dark:text-[#B9C5BB] tabular-nums">
                        {sub.dueDate || 'Sin fecha'}
                      </td>

                      <td className="py-2 px-3 text-right text-xs text-[#455047] dark:text-[#A8B5AA]">
                        Subtarea
                      </td>

                      <td className="py-2 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className="text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7] underline"
                        >
                          Ver detalle
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </React.Fragment>
          );
        };

        const tableHeaders = (
          <thead>
            <tr className="border-b border-[#EFECE4] dark:border-[#27322B] text-xs font-semibold text-[#3E4840] dark:text-[#B0BCB2]">
              <th className="py-2.5 px-5 w-[30%]">Tarea</th>
              <th className="py-2.5 px-3 w-[16%]">Estado</th>
              <th className="py-2.5 px-3 w-[17%]">Responsable</th>
              <th className="py-2.5 px-3 w-[12%]">Entrega</th>
              <th className="py-2.5 px-3 w-[11%] text-right">Pomodoros</th>
              <th className="py-2.5 px-4 w-[14%] text-right">Acciones</th>
            </tr>
          </thead>
        );

        const completedSection = (
          <section className="bg-white dark:bg-[#1C241F] border border-[#C7DEC9] dark:border-[#334D3C] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
            <div className="px-5 py-3.5 border-b border-[#DCE9DE] flex items-center justify-between bg-[#EEF5EF]">
              <button
                type="button"
                onClick={() => setShowCompletedSection((prev) => !prev)}
                className="flex items-center gap-2 text-left"
              >
                <CheckCircle2 className="w-4 h-4 text-[#2D5238] dark:text-[#9FD3AD] shrink-0" />
                <h3 className="font-display text-sm font-bold text-[#243B2B] dark:text-[#BFE3C8]">
                  Tareas completadas
                  {selectedTag ? ` · ${selectedTag.name}` : ''}
                </h3>
                <span className="text-xs text-[#A3BCA7]">·</span>
                <span className="text-xs text-[#4E6953]">
                  Salieron de su cuadrante al completarse
                </span>
                <span className="text-xs text-[#A3BCA7]">·</span>
                <span className="font-mono text-xs font-semibold text-[#2D5238] dark:text-[#9FD3AD] tabular-nums">
                  {completedTasks.length} tareas
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowCompletedSection((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2D5238] dark:text-[#9FD3AD] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
              >
                {showCompletedSection ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Ocultar
                  </>
                ) : (
                  <>
                    <ChevronRight className="w-3.5 h-3.5" />
                    Mostrar
                  </>
                )}
              </button>
            </div>

            {showCompletedSection && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[780px]">
                  {tableHeaders}
                  <tbody className="divide-y divide-[#EFECE4] dark:divide-[#27322B] text-sm">
                    {completedTasks.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 px-5 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                          Todavía no hay tareas completadas en esta vista. Al completar una tarea pasará automáticamente aquí.
                        </td>
                      </tr>
                    ) : (
                      completedTasks.map((task) => renderTableRow(task, true))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );

        return (
          <div className="space-y-6">
            {selectedTag ? (
              <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
                <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F3] dark:bg-[#171E1A]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        (TAG_COLOR_META[selectedTag.color] || TAG_COLOR_META.slate).dot
                      }`}
                    />
                    <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                      Tablero · {selectedTag.name}
                    </h3>
                    <span className="text-xs text-[#C0BCB0]">·</span>
                    <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">Tareas activas de esta etiqueta</span>
                    <span className="text-xs text-[#C0BCB0]">·</span>
                    <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                      {openTasks.length} activas
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setTagFilter('all')}
                      className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] underline"
                    >
                      Ver todas las tareas
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateTaskModal('do', undefined, selectedTag.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir en {selectedTag.name}
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    {tableHeaders}
                    <tbody className="divide-y divide-[#EFECE4] dark:divide-[#27322B] text-sm">
                      {openTasks.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 px-5 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                            No hay tareas activas con la etiqueta {selectedTag.name}.
                          </td>
                        </tr>
                      ) : (
                        openTasks.map((task) => renderTableRow(task, true))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : (
              QUADRANT_ORDER.map((quadrant) => {
                const qMeta = QUADRANT_META[quadrant];
                const rows = openTasks.filter((t) => t.quadrant === quadrant);

                return (
                  <section
                    key={quadrant}
                    className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]"
                  >
                    <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] flex items-center justify-between bg-[#FAF8F3] dark:bg-[#171E1A]">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: qMeta.barColor }}
                        />
                        <h3 className={`font-display text-sm font-bold ${qMeta.accentText}`}>
                          {qMeta.label}
                        </h3>
                        <span className="text-xs text-[#C0BCB0]">·</span>
                        <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">{qMeta.subtitle}</span>
                        <span className="text-xs text-[#C0BCB0]">·</span>
                        <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                          {rows.length} tareas
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCreateTaskModal(quadrant)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir fila
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[780px]">
                        {tableHeaders}
                        <tbody className="divide-y divide-[#EFECE4] dark:divide-[#27322B] text-sm">
                          {rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                className="py-6 px-5 text-center text-xs text-[#455047] dark:text-[#A8B5AA]"
                              >
                                Sin tareas activas en {qMeta.label}.
                              </td>
                            </tr>
                          ) : (
                            rows.map((task) => renderTableRow(task, false))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })
            )}

            {completedSection}
          </div>
        );
      })()}

      {/* ==================== KANBAN BOARD VIEW (MOCKUP #2) ==================== */}
      {subView === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((status) => {
            const stMeta = STATUS_META[status];
            const colTasks = activeTasks.filter((t) => t.status === status);
            const isTarget = dragOverStatus === status;
            const isDoneCol = status === 'completed';

            return (
              <div
                key={status}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStatus !== status) setDragOverStatus(status);
                }}
                onDragLeave={() => {
                  if (dragOverStatus === status) setDragOverStatus(null);
                }}
                onDrop={() => void handleDropKanban(status)}
                className={`border rounded-2xl min-h-[480px] flex flex-col transition-colors ${
                  isTarget
                    ? 'border-[#567A60] bg-[#E9F0EA]/60 dark:bg-[#1E2E24]/75'
                    : 'border-[#E4E0D5] dark:border-[#2C3730] bg-[#EFECE4]/55'
                }`}
              >
                <div className="px-4 py-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: stMeta.barColor }}
                    />
                    <span className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                      {stMeta.label}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#364038] dark:text-[#B9C5BB] bg-[#E3DFD3] px-2 py-0.5 rounded-full tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                <div className="px-3 pb-3 space-y-2.5 flex-1">
                  {colTasks.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#455047] dark:text-[#A8B5AA] border border-dashed border-[#DDD8CA] dark:border-[#344139] rounded-xl bg-white/40">
                      Arrastrá tareas aquí
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const qMeta = QUADRANT_META[task.quadrant];
                      const isPomoTask =
                        activePomodoro?.taskId === task.id && activePomodoro.mode === 'work';
                      const isPomoTaskRunning = Boolean(isPomoTask && activePomodoro?.isRunning);
                      const cleanStart = sanitizeStartTime(task.startTime);
                      const estMins = calculateEstimatedMinutes(
                        task.estimatedPomodoros,
                        workMinutes
                      );
                      const endTime = cleanStart ? addMinutesToTime(cleanStart, estMins) : '';
                      const pct =
                        task.estimatedPomodoros > 0
                          ? Math.min(
                              100,
                              Math.round((task.completedPomodoros / task.estimatedPomodoros) * 100)
                            )
                          : 0;
                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={() => setDragTaskId(task.id)}
                          onDragEnd={() => {
                            setDragTaskId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => onSelectTask(task)}
                          className={`p-3.5 rounded-xl border cursor-pointer space-y-2.5 transition-all shadow-[0_1px_3px_rgba(31,39,33,0.04)] hover:shadow-md ${
                            isPomoTask
                              ? 'bg-[#E9F0EA]/60 dark:bg-[#1E2E24]/75 border-[#567A60] ring-1 ring-[#567A60]/25'
                              : isDoneCol
                                ? 'bg-[#EDF3EE] dark:bg-[#1D2E23] border-[#C7DEC9] dark:border-[#334D3C]'
                                : status === 'in_progress'
                                  ? 'bg-white dark:bg-[#1C241F] border-[#829D89] ring-1 ring-[#567A60]/15'
                                  : 'bg-white dark:bg-[#1C241F] border-[#E4E0D5] dark:border-[#2C3730]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              {isDoneCol && (
                                <CheckCircle2 className="w-4 h-4 text-[#567A60] dark:text-[#86BF96] shrink-0 mt-0.5" />
                              )}
                              <h4 className="text-sm sm:text-[15px] font-bold text-[#121814] dark:text-[#F1F4F1] leading-snug">
                                {task.title}
                              </h4>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPomoTask && activePomodoro && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onStartPomodoroForTask(task);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11.5px] font-mono font-semibold rounded-full bg-white dark:bg-[#1C241F] border border-[#567A60] text-[#243B2B] dark:text-[#BFE3C8]"
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isPomoTaskRunning
                                      ? 'bg-[#567A60] animate-pulse'
                                      : 'bg-[#B37E34]'
                                  }`}
                                />
                                {isPomoTaskRunning ? 'En curso' : 'Pausado'} ·{' '}
                                {formatCountdownMMSS(activePomodoro.secondsLeft)}
                              </button>
                            )}
                            <span
                              className={`px-2 py-0.5 text-[11.5px] font-semibold rounded-full border ${qMeta.accentBg} ${qMeta.accentText} ${qMeta.accentBorder}`}
                            >
                              {qMeta.shortLabel}
                            </span>
                            {cleanStart && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11.5px] font-mono font-semibold rounded-full bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#243B2B] dark:text-[#BFE3C8] border border-[#C8D9CB] dark:border-[#334D3C]">
                                <Clock className="w-2.5 h-2.5 text-[#567A60] dark:text-[#86BF96]" />
                                {cleanStart}→{endTime}
                              </span>
                            )}
                            {groupNameById && task.scope === 'group' && (
                              <span className="px-2 py-0.5 text-[11.5px] font-semibold rounded-full bg-[#EFECE4] dark:bg-[#232D27] text-[#28312A] dark:text-[#D5DDD6] border border-[#DDD8CA] dark:border-[#344139]">
                                {groupNameById[task.groupId] || 'Grupo'}
                              </span>
                            )}
                            {isActiveRecurrence(task.recurrence) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11.5px] font-semibold rounded-full bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2E4836] dark:text-[#9FD3AD] border border-[#C7DEC9] dark:border-[#334D3C]">
                                <Repeat className="w-2.5 h-2.5 text-[#567A60] dark:text-[#86BF96]" />
                                {formatRecurrenceLabel(task.recurrence)}
                              </span>
                            )}
                          </div>

                          {task.tagIds && task.tagIds.length > 0 && (
                            <TaskTagList tags={tags} tagIds={task.tagIds} maxVisible={3} />
                          )}

                          {/* Tomato Pomodoro Row + Assignees */}
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F3730] dark:text-[#D5DDD6] tabular-nums">
                              <TomatoIcon variant="coral" size={14} />
                              <span>
                                {task.completedPomodoros}/{task.estimatedPomodoros} ·{' '}
                                {formatDurationMinutes(estMins)}
                              </span>
                            </span>

                            <div className="flex items-center gap-1.5">
                              <UserAvatar
                                uid={task.assigneeId}
                                name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                                photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                                size="xs"
                              />
                            </div>
                          </div>

                          {/* Subtle progress line */}
                          {!isDoneCol && (
                            <div className="h-1.5 w-full bg-[#EFECE4] dark:bg-[#232D27] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#567A60] rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}

                          {/* Nested Subtasks Preview */}
                          {(() => {
                            const taskSubs = subtasksByTaskId[task.id] || [];
                            if (taskSubs.length === 0) return null;
                            const ordered = [...taskSubs].sort((a, b) => {
                              const aMine = a.assigneeId === currentUserId ? 0 : 1;
                              const bMine = b.assigneeId === currentUserId ? 0 : 1;
                              return aMine - bMine;
                            });
                            return (
                              <div className="pl-2 border-l-2 border-[#DDD8CA] dark:border-[#344139] space-y-1 pt-0.5">
                                {ordered.slice(0, 3).map((sub) => {
                                  const isMine = sub.assigneeId === currentUserId;
                                  const subName =
                                    avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                                  return (
                                    <div
                                      key={sub.id}
                                      className={`flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-lg text-xs border ${
                                        isMine
                                          ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] border-[#C8D9CB] dark:border-[#334D3C] text-[#243B2B] dark:text-[#BFE3C8]'
                                          : 'bg-[#FAF8F3] dark:bg-[#171E1A] border-[#E4E0D5] dark:border-[#2C3730] text-[#28312A] dark:text-[#D5DDD6]'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1 min-w-0 truncate">
                                        <CornerDownRight className="w-2.5 h-2.5 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                                        <span
                                          className={`truncate font-medium ${
                                            sub.completed ? 'line-through text-[#455047] dark:text-[#A8B5AA]' : ''
                                          }`}
                                        >
                                          {sub.title}
                                        </span>
                                      </span>
                                      <span className="flex items-center gap-1 shrink-0">
                                        {sub.dueDate && (
                                          <span className="font-mono text-[9px] text-[#3E4840] dark:text-[#B0BCB2]">
                                            {sub.dueDate.slice(5)}
                                          </span>
                                        )}
                                        <UserAvatar
                                          uid={sub.assigneeId}
                                          name={subName}
                                          photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                                          size="xs"
                                        />
                                      </span>
                                    </div>
                                  );
                                })}
                                {ordered.length > 3 && (
                                  <p className="text-[11.5px] text-[#455047] dark:text-[#A8B5AA] pl-1">
                                    +{ordered.length - 3} subtareas más
                                  </p>
                                )}
                              </div>
                            );
                          })()}

                          <div className="flex items-center justify-between pt-1.5 border-t border-[#EFECE4] dark:border-[#27322B] text-xs text-[#3E4840] dark:text-[#B0BCB2] font-mono tabular-nums">
                            <span>
                              {task.dueDate || 'Sin fecha'} ·{' '}
                              {avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                            </span>
                            <div className="flex items-center gap-1">
                              {onDuplicateTask && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDuplicateTask(task);
                                  }}
                                  title="Duplicar tarea"
                                  className="p-1 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-md transition-colors"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isPomoTask && onTogglePomoRun ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePomoRun();
                                  }}
                                  title={isPomoTaskRunning ? 'Pausar Pomodoro' : 'Reanudar Pomodoro'}
                                  className="p-1 text-[#243B2B] dark:text-[#BFE3C8] bg-white dark:bg-[#1C241F] border border-[#567A60] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-md transition-colors"
                                >
                                  {isPomoTaskRunning ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStartPomodoroForTask(task);
                                  }}
                                  title="Iniciar Pomodoro"
                                  className="p-1 text-[#567A60] dark:text-[#86BF96] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-md transition-colors"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>

                {status === 'pending' && (
                  <div className="p-3 pt-0">
                    <button
                      type="button"
                      onClick={() =>
                        onCreateTaskModal('do', undefined, tagFilter === 'all' ? undefined : tagFilter)
                      }
                      className="w-full py-2 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] bg-white/80 dark:bg-[#1C241F]/80 hover:bg-white dark:hover:bg-[#242F28] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir Tarea
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== GANTT / TIMELINE VIEW (MOCKUP #3) ==================== */}
      {subView === 'gantt' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_2px_8px_rgba(31,39,33,0.03)]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = new Date(ganttStart);
                  next.setDate(next.getDate() - 7);
                  setGanttStart(next);
                }}
                className="p-1.5 border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                aria-label="Semana anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setHours(0, 0, 0, 0);
                  d.setDate(d.getDate() - 2);
                  setGanttStart(d);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE7DE] dark:hover:bg-[#294031]"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = new Date(ganttStart);
                  next.setDate(next.getDate() + 7);
                  setGanttStart(next);
                }}
                className="p-1.5 border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                aria-label="Semana siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-[#28312A] dark:text-[#D5DDD6] ml-2 font-mono tabular-nums">
                {ganttDays[0]?.dateStr} → {ganttDays[ganttDays.length - 1]?.dateStr}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#364038] dark:text-[#B9C5BB]">
                {(['pending', 'in_progress', 'in_review', 'completed'] as TaskStatus[]).map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: STATUS_META[st].barColor }}
                    />
                    <span>{STATUS_META[st].label}</span>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setGanttSpanDays(14)}
                  className={`px-3 py-1 rounded-lg font-medium ${
                    ganttSpanDays === 14 ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                  }`}
                >
                  14 días
                </button>
                <button
                  type="button"
                  onClick={() => setGanttSpanDays(21)}
                  className={`px-3 py-1 rounded-lg font-medium ${
                    ganttSpanDays === 21 ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm' : 'text-[#364038] dark:text-[#B9C5BB]'
                  }`}
                >
                  21 días
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-x-auto shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
            <div className="min-w-[1040px]">
              {/* Structured Header Row (Mockup #3) */}
              <div className="flex border-b border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A]">
                <div className="w-[464px] shrink-0 grid grid-cols-12 items-center gap-1 px-4 py-3 text-xs font-semibold text-[#364038] dark:text-[#B9C5BB] border-r border-[#E4E0D5] dark:border-[#2C3730]">
                  <span className="col-span-5">Tareas y Proyectos</span>
                  <span className="col-span-2 text-center">Equipo</span>
                  <span className="col-span-3 text-center">Estado</span>
                  <span className="col-span-2 text-right">Pomo</span>
                </div>
                <div
                  className="flex-1 grid relative"
                  style={{ gridTemplateColumns: `repeat(${ganttSpanDays}, minmax(0, 1fr))` }}
                >
                  {ganttDays.map((day) => {
                    const isToday = day.dateStr === todayStr;
                    return (
                      <div
                        key={day.dateStr} data-sea-day={isToday}
                        className={`py-2 text-center border-r border-[#EFECE4] dark:border-[#27322B] last:border-r-0 relative ${
                          isToday ? 'bg-[#E9F0EA]/70 text-[#263B2D] dark:text-[#BFE3C8]' : 'text-[#3E4840] dark:text-[#B0BCB2]'
                        }`}
                      >
                        <p className="text-[11.5px] uppercase font-medium">{day.weekday}</p>
                        <p className="font-mono text-xs font-bold tabular-nums">{day.dayNum}</p>
                        {isToday && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.2 bg-[#567A60] text-white text-[9px] font-semibold rounded">
                            Hoy
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Task Rows */}
              {activeTasks.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                  No hay tareas activas para graficar en el cronograma Gantt.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] relative">
                  {activeTasks.map((task) => {
                    const stMeta = STATUS_META[task.status];
                    const depTask = task.dependsOnTaskId
                      ? activeTasks.find((other) => other.id === task.dependsOnTaskId)
                      : null;

                    const rawStart = task.startDate || task.dueDate || todayStr;
                    const rawEnd = task.dueDate && task.dueDate >= rawStart ? task.dueDate : rawStart;

                    const winStartMs = new Date(`${ganttDays[0].dateStr}T00:00:00`).getTime();
                    const dayMs = 24 * 60 * 60 * 1000;
                    const sIdx = Math.round(
                      (new Date(`${rawStart}T00:00:00`).getTime() - winStartMs) / dayMs
                    );
                    const eIdx = Math.round(
                      (new Date(`${rawEnd}T00:00:00`).getTime() - winStartMs) / dayMs
                    );

                    const visible = eIdx >= 0 && sIdx < ganttSpanDays;
                    const clampedStart = Math.max(0, sIdx);
                    const clampedEnd = Math.min(ganttSpanDays - 1, eIdx);
                    const leftPct = (clampedStart / ganttSpanDays) * 100;
                    const widthPct = ((clampedEnd - clampedStart + 1) / ganttSpanDays) * 100;
                    const pct = computeTaskPercent(task);
                    const taskSubs = subtasksByTaskId[task.id] || [];
                    const isHovered = hoveredGanttTaskId === task.id;

                    return (
                      <React.Fragment key={task.id}>
                        <div className="flex items-center hover:bg-[#FAF8F3]/70 dark:hover:bg-[#232D27]/70">
                          {/* Structured Left Columns */}
                          <div className="w-[464px] shrink-0 grid grid-cols-12 items-center gap-1 px-4 py-2.5 border-r border-[#E4E0D5] dark:border-[#2C3730] min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectTask(task)}
                              className="col-span-5 text-left group min-w-0 pr-1"
                            >
                              <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] group-hover:text-[#567A60] truncate">
                                {task.isProject ? '◆ ' : ''}
                                {task.title}
                              </p>
                              {depTask && (
                                <p className="text-[11.5px] text-[#7C5C29] dark:text-[#ECC788] truncate inline-flex items-center gap-1 max-w-full">
                                  <LinkIcon className="w-2.5 h-2.5 shrink-0" />
                                  {depTask.title}
                                </p>
                              )}
                            </button>

                            <div className="col-span-2 flex justify-center">
                              <UserAvatar
                                uid={task.assigneeId}
                                name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                                photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                                size="xs"
                              />
                            </div>

                            <div className="col-span-3 flex justify-center min-w-0">
                              <TaskStatusSelect
                                value={task.status}
                                size="xs"
                                fullWidth
                                disabled={task.status === 'archived' && !isGlobalAdmin}
                                ariaLabel={`Cambiar estado de ${task.title}`}
                                onChange={(nextStatus) =>
                                  onUpdateTaskQuick(task, { status: nextStatus })
                                }
                              />
                            </div>

                            <div className="col-span-2 flex items-center justify-end gap-1 font-mono text-xs font-semibold text-[#28312A] dark:text-[#D5DDD6] tabular-nums">
                              <TomatoIcon variant="coral" size={12} />
                              <span>{task.estimatedPomodoros}</span>
                            </div>
                          </div>

                          {/* Right Timeline Canvas */}
                          <div className="flex-1 relative h-14">
                            <div
                              className="absolute inset-0 grid pointer-events-none"
                              style={{
                                gridTemplateColumns: `repeat(${ganttSpanDays}, minmax(0, 1fr))`,
                              }}
                            >
                              {ganttDays.map((day, dIdx) => (
                                <div
                                  key={day.dateStr}
                                  className={`border-r border-[#EFECE4] dark:border-[#27322B] last:border-r-0 relative ${
                                    day.dateStr === todayStr ? 'bg-[#E9F0EA]/35' : ''
                                  }`}
                                >
                                  {dIdx === todayIdxInGantt && (
                                    <div className="absolute inset-y-0 left-1/2 border-l-2 border-dashed border-[#567A60]/45" />
                                  )}
                                </div>
                              ))}
                            </div>

                            {visible ? (
                              <div
                                data-sea-bar={task.status} className="absolute top-3 h-8 flex items-center"
                                style={{
                                  left: `calc(${leftPct}% + 3px)`,
                                  width: `calc(${widthPct}% - 6px)`,
                                }}
                                onMouseEnter={() => setHoveredGanttTaskId(task.id)}
                                onMouseLeave={() =>
                                  setHoveredGanttTaskId((curr) => (curr === task.id ? null : curr))
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectTask(task)}
                                  style={{ backgroundColor: stMeta.barColor }}
                                  className="w-full h-full rounded-lg px-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-white transition-all hover:brightness-105 shadow-xs overflow-hidden"
                                >
                                  <span className="truncate">
                                    {task.status === 'completed' ? `✓ ${task.title}` : task.title}
                                  </span>
                                  <span className="font-mono text-[11.5px] opacity-90 shrink-0 tabular-nums">
                                    {pct}%
                                  </span>
                                </button>

                                {task.isProject && (
                                  <span
                                    className="w-2.5 h-2.5 rotate-45 bg-[#567A60] border border-white ml-1 shrink-0"
                                    title="Hito de proyecto"
                                  />
                                )}

                                {isHovered && (
                                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-20 w-52 p-2.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl shadow-lg text-left pointer-events-none">
                                    <p className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1] truncate">
                                      {task.title}
                                    </p>
                                    <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5 tabular-nums">
                                      • {pct}% completado
                                    </p>
                                    <p className="text-xs text-[#364038] dark:text-[#B9C5BB] tabular-nums">
                                      • {task.completedPomodoros}/{task.estimatedPomodoros} Pomodoros (
                                      {formatDurationMinutes(
                                        calculateEstimatedMinutes(
                                          task.estimatedPomodoros,
                                          workMinutes
                                        )
                                      )}
                                      )
                                    </p>
                                    {task.startTime && (
                                      <p className="text-xs font-mono text-[#34593F] dark:text-[#9FD3AD] tabular-nums">
                                        • Inicio: {task.startTime}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="absolute inset-0 flex items-center justify-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                                Fuera del rango ({rawStart} → {rawEnd})
                              </div>
                            )}
                          </div>
                        </div>

                        {taskSubs.map((sub) => {
                          const isMine = sub.assigneeId === currentUserId;
                          const subAssigneeName =
                            avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                          const subDate = sub.dueDate || rawEnd;
                          const subIdx = Math.round(
                            (new Date(`${subDate}T00:00:00`).getTime() - winStartMs) / dayMs
                          );
                          const subVisible = subIdx >= 0 && subIdx < ganttSpanDays;
                          const subLeftPct = (Math.max(0, subIdx) / ganttSpanDays) * 100;
                          const subWidthPct = (1 / ganttSpanDays) * 100;

                          return (
                            <div
                              key={sub.id}
                              className={`flex items-center ${
                                isMine
                                  ? 'bg-[#E9F0EA]/45 hover:bg-[#E9F0EA]/70'
                                  : 'bg-[#FAF8F3]/60 dark:bg-[#212A24] hover:bg-[#EFECE4]/60 dark:hover:bg-[#2A362E]'
                              }`}
                            >
                              <div className="w-[410px] shrink-0 grid grid-cols-12 items-center gap-1 pl-8 pr-4 py-2 border-r border-[#E4E0D5] dark:border-[#2C3730] min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onSelectTask(task)}
                                  className="col-span-6 text-left flex items-center gap-1.5 min-w-0"
                                >
                                  <CornerDownRight className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                                  <span
                                    className={`text-xs font-semibold truncate ${
                                      sub.completed
                                        ? 'line-through text-[#455047] dark:text-[#A8B5AA]'
                                        : isMine
                                          ? 'text-[#34593F] dark:text-[#9FD3AD]'
                                          : 'text-[#2F3730] dark:text-[#D5DDD6]'
                                    }`}
                                  >
                                    {sub.title}
                                  </span>
                                </button>
                                <div className="col-span-2 flex justify-center">
                                  <UserAvatar
                                    uid={sub.assigneeId}
                                    name={subAssigneeName}
                                    photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                                    size="xs"
                                  />
                                </div>
                                <div className="col-span-2 text-center text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2]">
                                  {sub.completed ? 'Hecho' : 'Activa'}
                                </div>
                                <div className="col-span-2 text-right font-mono text-[11.5px] text-[#455047] dark:text-[#A8B5AA]">
                                  {sub.dueDate ? sub.dueDate.slice(5) : '—'}
                                </div>
                              </div>

                              <div className="flex-1 relative h-10">
                                <div
                                  className="absolute inset-0 grid pointer-events-none"
                                  style={{
                                    gridTemplateColumns: `repeat(${ganttSpanDays}, minmax(0, 1fr))`,
                                  }}
                                >
                                  {ganttDays.map((day, dIdx) => (
                                    <div
                                      key={day.dateStr}
                                      className={`border-r border-[#EFECE4] dark:border-[#27322B] last:border-r-0 relative ${
                                        day.dateStr === todayStr ? 'bg-[#E9F0EA]/25' : ''
                                      }`}
                                    >
                                      {dIdx === todayIdxInGantt && (
                                        <div className="absolute inset-y-0 left-1/2 border-l-2 border-dashed border-[#567A60]/35" />
                                      )}
                                    </div>
                                  ))}
                                </div>
                                {subVisible ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectTask(task)}
                                    title={`Subtarea: ${sub.title} (${subAssigneeName}) · en "${task.title}"`}
                                    style={{
                                      left: `calc(${subLeftPct}% + 3px)`,
                                      width: `calc(${Math.max(subWidthPct, 9)}% - 6px)`,
                                    }}
                                    className={`absolute top-2 h-6 rounded-md px-2 text-left text-[11.5px] font-semibold truncate border ${
                                      sub.completed
                                        ? 'bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2D5238] dark:text-[#9FD3AD] border-[#C7DEC9] dark:border-[#334D3C] line-through'
                                        : isMine
                                          ? 'bg-[#DCE5DC] dark:bg-[#233529] text-[#243B2B] dark:text-[#BFE3C8] border-[#B4C8B6]'
                                          : 'bg-[#FAF3E5] dark:bg-[#2E2518] text-[#7C5C29] dark:text-[#ECC788] border-[#EADAB8] dark:border-[#524227]'
                                    }`}
                                  >
                                    {sub.completed ? '✓ ' : '↳ '}
                                    {sub.title}
                                  </button>
                                ) : (
                                  <div className="absolute inset-0 flex items-center justify-center text-[11.5px] text-[#455047] dark:text-[#A8B5AA]">
                                    Subtarea ({sub.dueDate || 'sin fecha'})
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CALENDAR + GOOGLE CALENDAR VIEW ==================== */}
      {subView === 'calendar' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_2px_8px_rgba(31,39,33,0.03)]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleChangeMonth(-1)}
                className="p-1.5 border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                aria-label="Mes anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1] capitalize min-w-[160px] text-center">
                {calendarMonth.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}
              </h3>
              <button
                type="button"
                onClick={() => handleChangeMonth(1)}
                className="p-1.5 border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                aria-label="Mes siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasGoogleToken ? (
                <button
                  type="button"
                  onClick={() => void onRefreshGoogleEvents(calendarMonth)}
                  disabled={isLoadingGoogleEvents}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingGoogleEvents ? 'animate-spin' : ''}`} />
                  {isLoadingGoogleEvents ? 'Sincronizando Google Calendar...' : 'Actualizar Google Calendar'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onReconnectGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  Conectar Google Calendar y Gmail
                </button>
              )}
            </div>
          </div>

          {googleEventsError && (
            <div className="p-3.5 bg-[#FAF3E5] dark:bg-[#2E2518] border border-[#EADAB8] dark:border-[#524227] rounded-xl text-xs text-[#7C5C29] dark:text-[#ECC788] flex items-center justify-between gap-3">
              <span>{googleEventsError}</span>
              <button
                type="button"
                onClick={() => void onReconnectGoogle()}
                className="px-3 py-1 bg-[#B98D49] text-white rounded-lg font-medium whitespace-nowrap"
              >
                Reconectar Google
              </button>
            </div>
          )}

          <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
            <div className="grid grid-cols-7 border-b border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A]">
              {WEEKDAYS_ES.map((d) => (
                <div key={d} className="py-2.5 px-3 text-xs font-semibold text-[#364038] dark:text-[#B9C5BB] text-center">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-[#EFECE4] dark:divide-[#27322B]">
              {calendarDays.map((cell) => {
                const dayTasks = activeTasks.filter((t) => t.dueDate === cell.dateStr);
                const daySubtasks = datedSubtasksByDate.get(cell.dateStr) || [];
                const dayGoogleEvents = googleEvents.filter(
                  (ev) =>
                    !tasks.some((t) => t.googleEventId === ev.id) &&
                    getEventDateKeys(ev).includes(cell.dateStr)
                );
                const isToday = cell.dateStr === todayStr;

                return (
                  <div
                    key={cell.dateStr} data-sea-day={isToday} data-ink-today={isToday}
                    className={`min-h-[124px] p-2 flex flex-col gap-1 ${
                      cell.isCurrentMonth ? 'bg-white dark:bg-[#1C241F]' : 'bg-[#FAF8F3]/75 dark:bg-[#171E1A]/75 text-[#9BA098]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isToday
                            ? 'font-bold text-white bg-[#567A60] px-1.5 py-0.5 rounded-md'
                            : cell.isCurrentMonth
                              ? 'text-[#2F3730] dark:text-[#D5DDD6]'
                              : 'text-[#9BA098]'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCreateTaskModal('schedule', cell.dateStr)}
                        title={`Nueva tarea para ${cell.dateStr}`}
                        className="opacity-0 hover:opacity-100 focus:opacity-100 p-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      {dayTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectTask(t)}
                          title={`${t.title} — ${avatarMap[t.assigneeId]?.displayName || t.assigneeName}`}
                          className={`w-full text-left px-1.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${QUADRANT_META[t.quadrant].accentBg} ${QUADRANT_META[t.quadrant].accentText} ${QUADRANT_META[t.quadrant].accentBorder}`}
                        >
                          <UserAvatar
                            uid={t.assigneeId}
                            name={avatarMap[t.assigneeId]?.displayName || t.assigneeName}
                            photoUrl={avatarMap[t.assigneeId]?.photoUrl}
                            size="xs"
                          />
                          <span className="truncate">{t.title}</span>
                        </button>
                      ))}

                      {daySubtasks.map(({ sub, parent }) => {
                        const isMine = sub.assigneeId === currentUserId;
                        const subAssigneeName =
                          avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => onSelectTask(parent)}
                            title={`Subtarea: ${sub.title} (${subAssigneeName}) · Tarea principal: ${parent.title}`}
                            className={`w-full text-left px-1.5 py-1 rounded-lg text-xs border border-dashed transition-colors ${
                              isMine
                                ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] border-[#567A60]/50 text-[#243B2B] dark:text-[#BFE3C8] hover:bg-[#DCE7DE] dark:hover:bg-[#294031]'
                                : 'bg-[#FAF3E5] dark:bg-[#2E2518] border-[#EADAB8] dark:border-[#524227] text-[#7C5C29] dark:text-[#ECC788] hover:bg-[#F5EBD4]'
                            }`}
                          >
                            <div className="flex items-center gap-1 min-w-0">
                              <UserAvatar
                                uid={sub.assigneeId}
                                name={subAssigneeName}
                                photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                                size="xs"
                              />
                              <span
                                className={`font-semibold truncate ${
                                  sub.completed ? 'line-through opacity-60' : ''
                                }`}
                              >
                                ↳ {sub.title}
                              </span>
                            </div>
                            <p className="text-[9px] opacity-75 truncate pl-5">
                              en: {parent.title}
                            </p>
                          </button>
                        );
                      })}

                      {dayGoogleEvents.map((ev) => {
                        const meetUrl = getEventMeetingUrl(ev);
                        const color = ev.calendarColor || '#567A60';
                        const linkedTask = tasks.find((t) => t.googleEventId === ev.id);
                        return (
                          <div
                            key={`${ev.calendarId || 'primary'}_${ev.id}_${cell.dateStr}`}
                            className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg text-xs font-medium bg-[#FAF8F3] dark:bg-[#171E1A] text-[#121814] dark:text-[#F1F4F1] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                            title={`${ev.calendarName || 'Google Calendar'}: ${ev.summary || '(Sin título)'}`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                linkedTask
                                  ? onSelectTask(linkedTask)
                                  : onConvertGoogleEventToTask(ev)
                              }
                              className="flex items-center gap-1 min-w-0 flex-1 text-left truncate"
                              title={
                                linkedTask
                                  ? 'Abrir tarea vinculada'
                                  : 'Convertir evento de Google Calendar en tarea'
                              }
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              {meetUrl && <Video className="w-2.5 h-2.5 text-[#567A60] dark:text-[#86BF96] shrink-0" />}
                              <span className="truncate">{ev.summary || '(Sin título)'}</span>
                            </button>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  linkedTask
                                    ? onSelectTask(linkedTask)
                                    : onConvertGoogleEventToTask(ev)
                                }
                                title={linkedTask ? 'Ver tarea vinculada' : 'Convertir en tarea'}
                                className={`p-0.5 rounded ${
                                  linkedTask
                                    ? 'text-[#34593F] dark:text-[#9FD3AD] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C]'
                                    : 'text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#567A60] dark:hover:text-[#9FD3AD] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                                }`}
                              >
                                <ListTodo className="w-2.5 h-2.5" />
                              </button>
                              {(meetUrl || ev.htmlLink) && (
                                <a
                                  href={meetUrl || ev.htmlLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Abrir en Google Calendar"
                                  className="p-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                                >
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

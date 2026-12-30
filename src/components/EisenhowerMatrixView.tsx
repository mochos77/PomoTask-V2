import React, { useState } from 'react';
import {
  Plus,
  Play,
  CheckCircle2,
  Circle,
  Calendar,
  Paperclip,
  MessageSquare,
  ListChecks,
  Search,
  Filter,
  Tag,
  Settings2,
  CornerDownRight,
  Repeat,
  Copy,
  Clock,
  Pause,
} from 'lucide-react';
import {
  GTD_CONTEXTS,
  QUADRANT_META,
  STATUS_META,
  type ActivePomodoroState,
  type AssignablePerson,
  type EisenhowerQuadrant,
  type SubtaskItem,
  type TaskItem,
  type TaskStatus,
  type TaskTag,
} from '../types/pomotask';
import { formatRecurrenceLabel, isActiveRecurrence } from '../lib/recurrence';
import {
  addMinutesToTime,
  calculateEstimatedMinutes,
  formatCountdownMMSS,
  formatDurationMinutes,
  sanitizeStartTime,
} from '../lib/timeUtils';
import { UserAvatar } from './UserAvatar';
import { TaskTagList } from './TaskTagBadges';
import { TomatoIcon } from './TomatoIcon';
import { TaskStatusSelect } from './TaskStatusSelect';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface EisenhowerMatrixViewProps {
  tasks: TaskItem[];
  subtasksByTaskId?: Record<string, SubtaskItem[]>;
  groupNameById?: Record<string, string>;
  assignablePeople: AssignablePerson[];
  gtdContextOptions: Array<{ id: string; label: string }>;
  tags: TaskTag[];
  avatarMap: AvatarLookupMap;
  currentUserId: string;
  canManageAssignments: boolean;
  workMinutes?: number;
  activePomodoro?: ActivePomodoroState | null;
  onTogglePomodoroRun?: () => void;
  onQuickCreate: (title: string, quadrant: EisenhowerQuadrant) => Promise<void>;
  onSelectTask: (task: TaskItem) => void;
  onMoveQuadrant: (task: TaskItem, quadrant: EisenhowerQuadrant) => Promise<void>;
  onToggleComplete: (task: TaskItem) => Promise<void>;
  onChangeTaskStatus?: (task: TaskItem, status: TaskStatus) => Promise<void>;
  onToggleSubtaskComplete?: (task: TaskItem, sub: SubtaskItem) => Promise<void>;
  onStartPomodoroForTask: (task: TaskItem) => void;
  onDuplicateTask?: (task: TaskItem) => void;
  onOpenTagManager: () => void;
  onOpenContextManager: () => void;
}

const QUADRANTS: EisenhowerQuadrant[] = ['do', 'schedule', 'delegate', 'eliminate'];

export const EisenhowerMatrixView: React.FC<EisenhowerMatrixViewProps> = ({
  tasks,
  subtasksByTaskId = {},
  groupNameById,
  assignablePeople,
  gtdContextOptions,
  tags,
  avatarMap,
  currentUserId,
  canManageAssignments,
  workMinutes = 25,
  activePomodoro = null,
  onTogglePomodoroRun,
  onQuickCreate,
  onSelectTask,
  onMoveQuadrant,
  onToggleComplete,
  onChangeTaskStatus,
  onToggleSubtaskComplete,
  onStartPomodoroForTask,
  onDuplicateTask,
  onOpenTagManager,
  onOpenContextManager,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [contextFilter, setContextFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'action' | 'project'>('all');
  const [quickTitles, setQuickTitles] = useState<Record<EisenhowerQuadrant, string>>({
    do: '',
    schedule: '',
    delegate: '',
    eliminate: '',
  });
  const [submittingQuadrant, setSubmittingQuadrant] = useState<EisenhowerQuadrant | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverQuadrant, setDragOverQuadrant] = useState<EisenhowerQuadrant | null>(null);

  const visibleTasks = tasks.filter((t) => {
    if (t.status === 'archived') return false;
    if (!showCompleted && t.status === 'completed') return false;
    const taskSubs = subtasksByTaskId[t.id] || [];
    if (
      assigneeFilter === 'mine' &&
      t.assigneeId !== currentUserId &&
      !taskSubs.some((s) => s.assigneeId === currentUserId)
    ) {
      return false;
    }
    if (
      assigneeFilter !== 'all' &&
      assigneeFilter !== 'mine' &&
      t.assigneeId !== assigneeFilter &&
      !taskSubs.some((s) => s.assigneeId === assigneeFilter)
    ) {
      return false;
    }
    if (contextFilter !== 'all' && (t.context || '') !== contextFilter) return false;
    if (tagFilter !== 'all' && !(t.tagIds || []).includes(tagFilter)) return false;
    if (kindFilter === 'project' && !t.isProject) return false;
    if (kindFilter === 'action' && t.isProject) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const taskTagNames = (t.tagIds || [])
        .map((id) => tags.find((tg) => tg.id === id)?.name || '')
        .join(' ')
        .toLowerCase();
      const subMatch = taskSubs.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.assigneeName || '').toLowerCase().includes(q)
      );
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.assigneeName.toLowerCase().includes(q) ||
        (t.context || '').toLowerCase().includes(q) ||
        taskTagNames.includes(q) ||
        subMatch
      );
    }
    return true;
  });

  const handleQuickAdd = async (quadrant: EisenhowerQuadrant, e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitles[quadrant].trim();
    if (!title) return;
    setSubmittingQuadrant(quadrant);
    try {
      await onQuickCreate(title, quadrant);
      setQuickTitles((prev) => ({ ...prev, [quadrant]: '' }));
    } finally {
      setSubmittingQuadrant(null);
    }
  };

  const contextOptions = gtdContextOptions.length > 0 ? gtdContextOptions : GTD_CONTEXTS;

  const handleDropOnQuadrant = async (quadrant: EisenhowerQuadrant) => {
    setDragOverQuadrant(null);
    if (!draggedTaskId) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    if (!task || task.quadrant === quadrant) return;
    const canEdit =
      canManageAssignments ||
      task.creatorId === currentUserId ||
      task.assigneeId === currentUserId ||
      task.scope === 'personal' ||
      task.scope === 'shared';
    if (!canEdit) return;
    await onMoveQuadrant(task, quadrant);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
            Matriz de Eisenhower
          </h2>
          <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5">
            Organizá cada tarea por urgencia e importancia. Arrastrá tarjetas entre cuadrantes o iniciá un bloque Pomodoro directo.
          </p>
        </div>

        <div className="matrixFilters flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tareas..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#455047] focus:outline-none focus:border-[#567A60] w-44"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl px-2.5 py-1.5">
            <Filter className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA]" />
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="text-xs text-[#1E2720] dark:text-[#E2E8E3] bg-transparent focus:outline-none"
              aria-label="Filtrar por responsable"
            >
              <option value="all">Todos los responsables</option>
              <option value="mine">Solo mis tareas</option>
              {assignablePeople.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>

          <select
            value={contextFilter}
            onChange={(e) => setContextFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none"
            aria-label="Filtrar por contexto GTD"
          >
            <option value="all">Todos los contextos</option>
            {contextOptions.filter((c) => c.id !== '').map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenContextManager}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            Contextos
          </button>

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none"
            aria-label="Filtrar por etiqueta"
          >
            <option value="all">Todas las etiquetas</option>
            {tags.map((tg) => (
              <option key={tg.id} value={tg.id}>
                {tg.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenTagManager}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
          >
            <Tag className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            Etiquetas
          </button>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'action' | 'project')}
            className="px-2.5 py-1.5 text-xs text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none"
            aria-label="Filtrar proyectos o acciones"
          >
            <option value="all">Acciones y Proyectos</option>
            <option value="action">Solo Acciones</option>
            <option value="project">Solo Proyectos</option>
          </select>

          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
              showCompleted
                ? 'bg-[#567A60] text-white border-[#567A60]'
                : 'bg-white dark:bg-[#1C241F] text-[#1E2720] dark:text-[#E2E8E3] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
            }`}
          >
            {showCompleted ? 'Ocultar completadas' : 'Mostrar completadas'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {QUADRANTS.map((quadrant) => {
          const meta = QUADRANT_META[quadrant];
          const qTasks = visibleTasks.filter((t) => t.quadrant === quadrant);
          const isDropTarget = dragOverQuadrant === quadrant;

          return (
            <section
              key={quadrant}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverQuadrant !== quadrant) setDragOverQuadrant(quadrant);
              }}
              onDragLeave={() => {
                if (dragOverQuadrant === quadrant) setDragOverQuadrant(null);
              }}
              onDrop={() => void handleDropOnQuadrant(quadrant)}
              className={`bg-white dark:bg-[#1C241F] border rounded-2xl flex flex-col min-h-[350px] transition-colors shadow-[0_2px_10px_rgba(31,39,33,0.03)] overflow-hidden ${
                isDropTarget ? 'border-[#567A60] bg-[#E9F0EA]/30' : 'border-[#E4E0D5] dark:border-[#2C3730]'
              }`}
            >
              <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3]/75 dark:bg-[#171E1A]/75 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.barColor }}
                  />
                  <h3 className={`font-display text-sm font-bold ${meta.accentText}`}>
                    {meta.label}
                  </h3>
                  <span className="text-xs text-[#C0BCB0]">·</span>
                  <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">{meta.subtitle}</span>
                </div>
                <span className="font-mono text-xs font-semibold text-[#364038] dark:text-[#B9C5BB] bg-[#EFECE4] dark:bg-[#232D27] px-2 py-0.5 rounded-full tabular-nums">
                  {qTasks.length}
                </span>
              </div>

              <form
                onSubmit={(e) => void handleQuickAdd(quadrant, e)}
                className="px-4 py-3 border-b border-[#EFECE4] dark:border-[#27322B] flex items-center gap-2 bg-[#FAF8F3]/40 dark:bg-[#171E1A]/60"
              >
                <input
                  type="text"
                  value={quickTitles[quadrant]}
                  onChange={(e) =>
                    setQuickTitles((prev) => ({ ...prev, [quadrant]: e.target.value }))
                  }
                  placeholder={`Agregar tarea en ${meta.label.toLowerCase()}...`}
                  maxLength={200}
                  className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#455047] focus:outline-none focus:border-[#567A60]"
                />
                <button
                  type="submit"
                  disabled={submittingQuadrant === quadrant || !quickTitles[quadrant].trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar
                </button>
              </form>

              <div className="flex-1 divide-y divide-[#EFECE4] dark:divide-[#27322B] overflow-y-auto max-h-[430px]">
                {qTasks.length === 0 ? (
                  <div className="px-5 py-12 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                    Sin tareas activas en este cuadrante.
                  </div>
                ) : (
                  qTasks.map((task) => {
                    const isDone = task.status === 'completed';
                    const isPomoTask =
                      activePomodoro?.taskId === task.id && activePomodoro.mode === 'work';
                    const isPomoRunning = Boolean(isPomoTask && activePomodoro?.isRunning);
                    const cleanStartTime = sanitizeStartTime(task.startTime);
                    const estMins = calculateEstimatedMinutes(task.estimatedPomodoros, workMinutes);
                    const endTime = cleanStartTime ? addMinutesToTime(cleanStartTime, estMins) : '';
                    const canDrag =
                      canManageAssignments ||
                      task.creatorId === currentUserId ||
                      task.assigneeId === currentUserId ||
                      task.scope === 'personal' ||
                      task.scope === 'shared';

                    return (
                      <div
                        key={task.id}
                        draggable={canDrag}
                        onDragStart={() => setDraggedTaskId(task.id)}
                        onDragEnd={() => {
                          setDraggedTaskId(null);
                          setDragOverQuadrant(null);
                        }}
                        className={`px-4 py-3.5 hover:bg-[#FAF8F3]/80 dark:hover:bg-[#232D27]/80 transition-colors group ${
                          isPomoTask
                            ? 'bg-[#E9F0EA]/65 border-l-4 border-l-[#567A60]'
                            : isDone
                              ? 'bg-[#E8F1EB]/40'
                              : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void onToggleComplete(task)}
                            className="mt-0.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#567A60] dark:hover:text-[#9FD3AD] transition-colors shrink-0"
                            aria-label={isDone ? 'Marcar como pendiente' : 'Marcar como completada'}
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>

                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => onSelectTask(task)}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p
                                className={`text-sm sm:text-[15px] font-bold leading-snug ${
                                  isDone ? 'line-through text-[#455047] dark:text-[#A8B5AA]' : 'text-[#121814] dark:text-[#F1F4F1]'
                                }`}
                              >
                                {task.title}
                              </p>
                              {isPomoTask && activePomodoro && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStartPomodoroForTask(task);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-mono font-semibold bg-white dark:bg-[#1C241F] border border-[#567A60] text-[#243B2B] dark:text-[#BFE3C8] shadow-2xs shrink-0"
                                  title="Abrir Pomodoro de esta tarea"
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      isPomoRunning ? 'bg-[#567A60] animate-pulse' : 'bg-[#B37E34]'
                                    }`}
                                  />
                                  {isPomoRunning ? 'En curso' : 'Pausado'} ·{' '}
                                  {formatCountdownMMSS(activePomodoro.secondsLeft)}
                                </button>
                              )}
                            </div>

                            {task.tagIds && task.tagIds.length > 0 && (
                              <div className="mt-1.5">
                                <TaskTagList tags={tags} tagIds={task.tagIds} maxVisible={4} />
                              </div>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                              <span
                                className="inline-flex items-center gap-1.5 pr-2 py-0.5 pl-0.5 rounded-full bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] text-[#2F3730] dark:text-[#D5DDD6] font-medium"
                                title={`Asignado a ${avatarMap[task.assigneeId]?.displayName || task.assigneeName}`}
                              >
                                <UserAvatar
                                  uid={task.assigneeId}
                                  name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                                  photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                                  size="xs"
                                />
                                <span className="truncate max-w-[120px] text-xs">
                                  {avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                                </span>
                              </span>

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
                              {groupNameById && task.scope === 'group' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                                    {groupNameById[task.groupId] || 'Equipo'}
                                  </span>
                                </>
                              )}
                              {groupNameById && task.scope === 'personal' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-[#3E4840] dark:text-[#B0BCB2]">Personal</span>
                                </>
                              )}
                              {task.scope === 'shared' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#39526A]">Delegada</span>
                                </>
                              )}
                              {task.isProject && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#34593F] dark:text-[#9FD3AD]">Proyecto</span>
                                </>
                              )}
                              {task.context && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[#567A60] dark:text-[#86BF96]">{task.context}</span>
                                </>
                              )}
                              {task.dueDate && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                    <Calendar className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA]" />
                                    {task.dueDate}
                                  </span>
                                </>
                              )}
                              {cleanStartTime && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E9F0EA]/75 dark:bg-[#1E2E24]/85 text-[#243B2B] dark:text-[#BFE3C8] font-mono text-xs tabular-nums">
                                    <Clock className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" />
                                    {cleanStartTime}→{endTime}
                                  </span>
                                </>
                              )}
                              {isActiveRecurrence(task.recurrence) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2E4836] dark:text-[#9FD3AD] border border-[#C7DEC9] dark:border-[#334D3C] text-[11.5px] font-semibold">
                                    <Repeat className="w-2.5 h-2.5 text-[#567A60] dark:text-[#86BF96]" />
                                    {formatRecurrenceLabel(task.recurrence)}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <TomatoIcon variant="coral" size={13} />
                                {task.completedPomodoros}/{task.estimatedPomodoros} (
                                {formatDurationMinutes(estMins)})
                              </span>
                              {task.subtasksCount > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                  <ListChecks className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA]" />
                                  {task.completedSubtasksCount}/{task.subtasksCount}
                                </span>
                              )}
                              {task.commentsCount > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                  <MessageSquare className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA]" />
                                  {task.commentsCount}
                                </span>
                              )}
                              {task.attachmentsCount > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                  <Paperclip className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA]" />
                                  {task.attachmentsCount}
                                </span>
                              )}
                            </div>

                            {(() => {
                              const taskSubs = subtasksByTaskId[task.id] || [];
                              if (taskSubs.length === 0) return null;
                              const orderedSubs = [...taskSubs].sort((a, b) => {
                                const aMine = a.assigneeId === currentUserId ? 0 : 1;
                                const bMine = b.assigneeId === currentUserId ? 0 : 1;
                                if (aMine !== bMine) return aMine - bMine;
                                return Number(a.completed) - Number(b.completed);
                              });
                              const previewSubs = orderedSubs.slice(0, 4);
                              const remaining = orderedSubs.length - previewSubs.length;

                              return (
                                <div
                                  className="mt-2.5 pl-2.5 border-l-2 border-[#DDD8CA] dark:border-[#344139] space-y-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {previewSubs.map((sub) => {
                                    const isMine = sub.assigneeId === currentUserId;
                                    const subAssigneeName =
                                      avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                                    return (
                                      <div
                                        key={sub.id}
                                        onClick={() => onSelectTask(task)}
                                        className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                                          isMine
                                            ? 'bg-[#E9F0EA]/80 border-[#C8D9CB] dark:border-[#334D3C] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                                            : 'bg-[#FAF8F3] dark:bg-[#171E1A] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-white dark:hover:bg-[#242F28]'
                                        }`}
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <CornerDownRight className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                                          {onToggleSubtaskComplete && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void onToggleSubtaskComplete(task, sub);
                                              }}
                                              className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#567A60] dark:hover:text-[#9FD3AD] shrink-0"
                                              aria-label={
                                                sub.completed
                                                  ? 'Marcar subtarea como pendiente'
                                                  : 'Marcar subtarea como completada'
                                              }
                                            >
                                              {sub.completed ? (
                                                <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                                              ) : (
                                                <Circle className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          )}
                                          <span
                                            className={`truncate font-medium ${
                                              sub.completed
                                                ? 'line-through text-[#455047] dark:text-[#A8B5AA]'
                                                : 'text-[#121814] dark:text-[#F1F4F1]'
                                            }`}
                                          >
                                            {sub.title}
                                          </span>
                                          {isMine && (
                                            <span className="text-[11.5px] font-semibold text-[#34593F] dark:text-[#9FD3AD] shrink-0">
                                              · Tu subtarea
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {sub.dueDate && (
                                            <span className="font-mono text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                                              {sub.dueDate}
                                            </span>
                                          )}
                                          <span
                                            className="inline-flex items-center gap-1 text-[11.5px] text-[#364038] dark:text-[#B9C5BB]"
                                            title={`Subtarea asignada a ${subAssigneeName}`}
                                          >
                                            <UserAvatar
                                              uid={sub.assigneeId}
                                              name={subAssigneeName}
                                              photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                                              size="xs"
                                            />
                                            <span className="hidden sm:inline truncate max-w-[78px]">
                                              {subAssigneeName}
                                            </span>
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                  {remaining > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectTask(task)}
                                      className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] pl-1"
                                    >
                                      + {remaining} subtarea{remaining === 1 ? '' : 's'} más...
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {onDuplicateTask && (
                              <button
                                type="button"
                                onClick={() => onDuplicateTask(task)}
                                title="Duplicar tarea"
                                className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isPomoTask && onTogglePomodoroRun ? (
                              <button
                                type="button"
                                onClick={onTogglePomodoroRun}
                                title={isPomoRunning ? 'Pausar Pomodoro' : 'Reanudar Pomodoro'}
                                className="p-1.5 text-[#243B2B] dark:text-[#BFE3C8] bg-white dark:bg-[#1C241F] border border-[#567A60] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-lg transition-colors"
                              >
                                {isPomoRunning ? (
                                  <Pause className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onStartPomodoroForTask(task)}
                                title="Enfocar con Pomodoro"
                                className="p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#567A60] dark:hover:text-[#9FD3AD] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] rounded-lg transition-colors"
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};

import { WheelField } from './WheelField';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Inbox,
  Plus,
  Mail,
  RefreshCw,
  Timer,
  CheckCircle2,
  ArrowRight,
  Trash2,
  FolderKanban,
  Zap,
  Play,
  Pause,
  RotateCcw,
  Tag,
  Settings2,
  Users,
  CalendarDays,
  Sparkles,
  Clock,
  Video,
} from 'lucide-react';
import { fetchRecentGmailMessages, WorkspaceAuthError } from '../lib/workspaceApi';
import { getEventDateKeys, getEventMeetingUrl } from './GoogleCalendarView';
import {
  GTD_CONTEXTS,
  QUADRANT_META,
  STATUS_META,
  type ActivePomodoroState,
  type AssignablePerson,
  type EisenhowerQuadrant,
  type GmailPreviewMessage,
  type GoogleCalendarEvent,
  type InboxItem,
  type InitialSubtaskDraft,
  type SubtaskItem,
  type TaskItem,
  type TaskScope,
  type TaskStatus,
  type TaskTag,
} from '../types/pomotask';
import {
  addMinutesToTime,
  calculateEstimatedMinutes,
  formatCountdownMMSS,
  formatDurationMinutes,
  sanitizeStartTime,
} from '../lib/timeUtils';
import { UserAvatar } from './UserAvatar';
import { TaskTagBadge, TaskTagList } from './TaskTagBadges';
import { InitialSubtasksBuilder } from './InitialSubtasksBuilder';
import { TomatoIcon } from './TomatoIcon';
import { TaskStatusSelect } from './TaskStatusSelect';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface GtdInboxViewProps {
  inboxItems: InboxItem[];
  tasks: TaskItem[];
  subtasksByTaskId?: Record<string, SubtaskItem[]>;
  googleEvents?: GoogleCalendarEvent[];
  canUseAi?: boolean;
  scope: TaskScope;
  assignablePeople: AssignablePerson[];
  gtdContextOptions: Array<{ id: string; label: string }>;
  tags: TaskTag[];
  avatarMap: AvatarLookupMap;
  currentUserId: string;
  currentUserName: string;
  workMinutes?: number;
  activePomodoro?: ActivePomodoroState | null;
  onTogglePomodoroRun?: () => void;
  googleToken: string | null;
  onReconnectGoogle: () => Promise<void>;
  onCaptureItem: (text: string, notes?: string, source?: 'manual' | 'gmail', emailSender?: string) => Promise<void>;
  onDeleteInboxItem: (itemId: string) => Promise<void>;
  onConvertInboxToTask: (
    itemId: string,
    payload: {
      title: string;
      description: string;
      quadrant: EisenhowerQuadrant;
      dueDate: string;
      startDate: string;
      startTime: string;
      estimatedPomodoros: number;
      assigneeId: string;
      assigneeName: string;
      context: string;
      isProject: boolean;
      tagIds?: string[];
      initialSubtasks?: InitialSubtaskDraft[];
    }
  ) => Promise<void>;
  onQuickWinTwoMinutes: (itemId: string, title: string) => Promise<void>;
  onSelectTask: (task: TaskItem) => void;
  onChangeTaskStatus?: (task: TaskItem, status: TaskStatus) => Promise<void>;
  onStartPomodoroForTask: (task: TaskItem) => void;
  onOpenTagManager: () => void;
  onOpenContextManager: () => void;
  onOpenCreateTaskForDate?: (dateStr: string) => void;
  onConvertGoogleEventToTask?: (ev: GoogleCalendarEvent) => void;
  onOpenAiAssistant?: () => void;
}

const WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function getUpcomingWeekDays(): Array<{ dateStr: string; label: string; fullLabel: string }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Start from Monday of current week
  const day = today.getDay();
  const diffToMon = (day + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - diffToMon);

  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const label = WEEKDAYS_ES[d.getDay()];
    const fullLabel = d.toLocaleDateString('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    });
    return { dateStr, label, fullLabel };
  });
}

export const GtdInboxView: React.FC<GtdInboxViewProps> = ({
  inboxItems,
  tasks,
  subtasksByTaskId = {},
  googleEvents = [],
  canUseAi = false,
  scope,
  assignablePeople,
  gtdContextOptions,
  tags,
  avatarMap,
  currentUserId,
  currentUserName,
  workMinutes = 25,
  activePomodoro,
  onTogglePomodoroRun,
  googleToken,
  onReconnectGoogle,
  onCaptureItem,
  onDeleteInboxItem,
  onConvertInboxToTask,
  onQuickWinTwoMinutes,
  onSelectTask,
  onChangeTaskStatus,
  onStartPomodoroForTask,
  onOpenTagManager,
  onOpenContextManager,
  onOpenCreateTaskForDate,
  onConvertGoogleEventToTask,
  onOpenAiAssistant,
}) => {
  const [captureText, setCaptureText] = useState('');
  const [captureNotes, setCaptureNotes] = useState('');
  const [submittingCapture, setSubmittingCapture] = useState(false);
  const [inboxSourceFilter, setInboxSourceFilter] = useState<'all' | 'manual' | 'gmail'>('all');

  // Right pane mode: Today Timebox vs Guided GTD Processor
  const [rightPaneMode, setRightPaneMode] = useState<'today' | 'process'>('today');
  const weekDays = useMemo(() => getUpcomingWeekDays(), []);
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedDayStr, setSelectedDayStr] = useState(todayStr);

  // Guided processing state
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [twoMinSeconds, setTwoMinSeconds] = useState(120);
  const [twoMinRunning, setTwoMinRunning] = useState(false);

  const [procTitle, setProcTitle] = useState('');
  const [procDesc, setProcDesc] = useState('');
  const [procIsProject, setProcIsProject] = useState(false);
  const [procContext, setProcContext] = useState('@compu');
  const [procQuadrant, setProcQuadrant] = useState<EisenhowerQuadrant>('do');
  const [procStartDate, setProcStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [procDueDate, setProcDueDate] = useState('');
  const [procStartTime, setProcStartTime] = useState('');
  const [procPomos, setProcPomos] = useState(2);
  const [procAssigneeId, setProcAssigneeId] = useState(currentUserId);
  const [procTagIds, setProcTagIds] = useState<string[]>([]);
  const [procSubtasks, setProcSubtasks] = useState<InitialSubtaskDraft[]>([]);
  const [converting, setConverting] = useState(false);

  const contextOptions = gtdContextOptions.length > 0 ? gtdContextOptions : GTD_CONTEXTS;

  // Gmail import state
  const [showGmailImport, setShowGmailImport] = useState(false);
  const [gmailMessages, setGmailMessages] = useState<GmailPreviewMessage[]>([]);
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [importedEmailIds, setImportedEmailIds] = useState<Set<string>>(new Set());

  // GTD lists filter
  const [contextFilter, setContextFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'action' | 'project'>('all');

  const processingItem = useMemo(
    () => inboxItems.find((i) => i.id === processingId) || null,
    [inboxItems, processingId]
  );

  useEffect(() => {
    if (!twoMinRunning) return;
    const id = window.setInterval(() => {
      setTwoMinSeconds((prev) => {
        if (prev <= 1) {
          setTwoMinRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [twoMinRunning]);

  const openProcessor = (item: InboxItem) => {
    setProcessingId(item.id);
    setRightPaneMode('process');
    setProcTitle(item.text);
    setProcDesc(item.notes || (item.emailSender ? `Origen Gmail: ${item.emailSender}` : ''));
    setProcIsProject(false);
    const defaultCtx = contextOptions.find((c) => c.id !== '')?.id || '';
    setProcContext(defaultCtx);
    setProcQuadrant('do');
    setProcStartDate(new Date().toISOString().slice(0, 10));
    setProcDueDate('');
    setProcStartTime('');
    setProcPomos(2);
    setProcAssigneeId(currentUserId);
    setProcTagIds([]);
    setProcSubtasks([]);
    setTwoMinSeconds(120);
    setTwoMinRunning(false);
  };

  const handleCaptureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captureText.trim()) return;
    setSubmittingCapture(true);
    try {
      await onCaptureItem(captureText.trim(), captureNotes.trim(), 'manual', '');
      setCaptureText('');
      setCaptureNotes('');
    } finally {
      setSubmittingCapture(false);
    }
  };

  const handleLoadGmail = async () => {
    if (!googleToken) {
      setGmailError('Conectá tu cuenta de Google para leer correos de Gmail y convertirlos en tareas.');
      return;
    }
    setLoadingGmail(true);
    setGmailError(null);
    try {
      const msgs = await fetchRecentGmailMessages(googleToken, 10);
      setGmailMessages(msgs);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setGmailError(err.message);
      } else {
        setGmailError(err instanceof Error ? err.message : 'No se pudieron cargar los correos.');
      }
    } finally {
      setLoadingGmail(false);
    }
  };

  const handleImportEmail = async (msg: GmailPreviewMessage) => {
    await onCaptureItem(msg.subject, msg.snippet, 'gmail', msg.from);
    setImportedEmailIds((prev) => new Set(prev).add(msg.id));
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processingItem || !procTitle.trim()) return;
    setConverting(true);
    try {
      const person =
        assignablePeople.find((p) => p.uid === procAssigneeId) ||
        assignablePeople.find((p) => p.uid === currentUserId);
      await onConvertInboxToTask(processingItem.id, {
        title: procTitle.trim(),
        description: procDesc.trim(),
        quadrant: procQuadrant,
        dueDate: procDueDate,
        startDate: procStartDate,
        startTime: sanitizeStartTime(procStartTime),
        estimatedPomodoros: procPomos,
        assigneeId: person ? person.uid : currentUserId,
        assigneeName: person ? person.displayName : currentUserName,
        context: procContext,
        isProject: procIsProject || procSubtasks.length > 0,
        tagIds: procTagIds,
        initialSubtasks: procSubtasks,
      });
      setProcessingId(null);
      setRightPaneMode('today');
      setProcSubtasks([]);
      setTwoMinRunning(false);
    } finally {
      setConverting(false);
    }
  };

  const toggleProcTag = (tagId: string) => {
    setProcTagIds((prev) => {
      if (prev.includes(tagId)) return prev.filter((id) => id !== tagId);
      if (prev.length >= 8) return prev;
      return [...prev, tagId];
    });
  };

  const filteredInboxItems = useMemo(() => {
    return inboxItems.filter((item) => {
      if (inboxSourceFilter === 'gmail') return item.source === 'gmail';
      if (inboxSourceFilter === 'manual') return item.source !== 'gmail';
      return true;
    });
  }, [inboxItems, inboxSourceFilter]);

  const dayScheduleTasks = useMemo(() => {
    return tasks.filter(
      (t) =>
        t.status !== 'archived' &&
        (t.dueDate === selectedDayStr ||
          (t.startDate && t.dueDate && t.startDate <= selectedDayStr && t.dueDate >= selectedDayStr))
    );
  }, [tasks, selectedDayStr]);

  const daySubtasks = useMemo(() => {
    const items: Array<{ sub: SubtaskItem; parent: TaskItem }> = [];
    for (const t of tasks) {
      if (t.status === 'archived') continue;
      for (const s of subtasksByTaskId[t.id] || []) {
        if (s.dueDate === selectedDayStr) {
          items.push({ sub: s, parent: t });
        }
      }
    }
    return items;
  }, [tasks, subtasksByTaskId, selectedDayStr]);

  const dayGoogleEvents = useMemo(() => {
    return googleEvents.filter(
      (ev) =>
        !tasks.some((t) => t.googleEventId === ev.id) &&
        getEventDateKeys(ev).includes(selectedDayStr)
    );
  }, [googleEvents, tasks, selectedDayStr]);

  const organizedTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.status === 'archived' || t.status === 'completed') return false;
      if (contextFilter !== 'all') {
        const ctx = t.context || '';
        if (contextFilter === 'none' && ctx !== '') return false;
        if (contextFilter !== 'none' && ctx !== contextFilter) return false;
      }
      if (tagFilter !== 'all' && !(t.tagIds || []).includes(tagFilter)) return false;
      if (kindFilter === 'project' && !t.isProject) return false;
      if (kindFilter === 'action' && t.isProject) return false;
      return true;
    });
  }, [tasks, contextFilter, tagFilter, kindFilter]);

  const twoMinDisplay = `${String(Math.floor(twoMinSeconds / 60)).padStart(2, '0')}:${String(
    twoMinSeconds % 60
  ).padStart(2, '0')}`;

  const selectedDayMeta = weekDays.find((w) => w.dateStr === selectedDayStr);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
            Cubo Inbox &amp; Agenda del Día
          </h2>
          <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5">
            Capturá todo al instante, procesá con la Regla de los 2 minutos y organizá tu bloque horario de hoy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenContextManager}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            Contextos GTD
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !showGmailImport;
              setShowGmailImport(next);
              if (next && gmailMessages.length === 0 && googleToken) {
                void handleLoadGmail();
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE7DE] dark:hover:bg-[#294031] transition-colors whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            {showGmailImport ? 'Ocultar Gmail' : 'Importar desde Gmail'}
          </button>
        </div>
      </div>

      {/* ==================== GMAIL TO INBOX IMPORTER ==================== */}
      {showGmailImport && (
        <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(31,39,33,0.03)]">
          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] flex items-center justify-between gap-3 bg-[#FAF8F3] dark:bg-[#171E1A]">
            <div>
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Convertir correos de Gmail en capturas GTD
              </h3>
              <p className="text-xs text-[#364038] dark:text-[#B9C5BB]">
                Seleccioná correos recientes de tu bandeja de entrada para enviarlos al Cubo y procesarlos.
              </p>
            </div>
            {googleToken ? (
              <button
                type="button"
                onClick={() => void handleLoadGmail()}
                disabled={loadingGmail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingGmail ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onReconnectGoogle()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
              >
                Conectar Gmail
              </button>
            )}
          </div>

          {gmailError && (
            <div className="px-5 py-3 bg-[#FAF3E5] dark:bg-[#2E2518] border-b border-[#EADAB8] dark:border-[#524227] flex items-center justify-between gap-3 text-xs text-[#7C5C29] dark:text-[#ECC788]">
              <span>{gmailError}</span>
              <button
                type="button"
                onClick={() => void onReconnectGoogle()}
                className="px-3 py-1 bg-[#B98D49] text-white font-medium rounded-lg whitespace-nowrap"
              >
                Reconectar Google
              </button>
            </div>
          )}

          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-72 overflow-y-auto">
            {loadingGmail ? (
              <p className="px-5 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                Consultando últimos correos de Gmail...
              </p>
            ) : gmailMessages.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                {googleToken
                  ? 'No hay correos cargados. Hacé clic en "Actualizar".'
                  : 'Conectá tu cuenta de Google para listar tus correos recientes.'}
              </p>
            ) : (
              gmailMessages.map((msg) => {
                const alreadyAdded = importedEmailIds.has(msg.id);
                return (
                  <div
                    key={msg.id}
                    className="px-5 py-3 flex items-start justify-between gap-4 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">{msg.subject}</p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate mt-0.5">{msg.from}</p>
                      {msg.snippet && (
                        <p className="text-xs text-[#364038] dark:text-[#B9C5BB] line-clamp-1 mt-1">{msg.snippet}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => void handleImportEmail(msg)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#DDD8CA] dark:border-[#344139] bg-white dark:bg-[#1C241F] text-[#2F3730] dark:text-[#D5DDD6] hover:bg-[#567A60] hover:text-white hover:border-[#567A60] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {alreadyAdded ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                          En el Cubo
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          Enviar al Cubo
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* ==================== SPLIT WORKSPACE: CUBO INBOX (LEFT) + TIMEBOX / PROCESSOR (RIGHT) ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: CUBO INBOX */}
        <section className="lg:col-span-6 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-bold text-[#121814] dark:text-[#F1F4F1]">Cubo Inbox</h3>
                <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                  ({inboxItems.length} {inboxItems.length === 1 ? 'pendiente' : 'pendientes'})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl text-xs">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'manual', label: 'Notas' },
                  { id: 'gmail', label: 'Gmail' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setInboxSourceFilter(chip.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    inboxSourceFilter === chip.id
                      ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                      : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleCaptureSubmit} className="space-y-2">
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Plus className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={captureText}
                  onChange={(e) => setCaptureText(e.target.value)}
                  placeholder="Captura rápida de idea o pendiente... [Enter para capturar]"
                  maxLength={1000}
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#455047] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingCapture || !captureText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50 whitespace-nowrap shadow-sm"
              >
                Capturar
              </button>
            </div>
            {captureText.trim().length > 0 && (
              <input
                type="text"
                value={captureNotes}
                onChange={(e) => setCaptureNotes(e.target.value)}
                placeholder="Notas breves opcionales..."
                maxLength={2000}
                className="w-full px-3.5 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl focus:outline-none focus:border-[#567A60]"
              />
            )}
          </form>

          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5">
            {filteredInboxItems.length === 0 ? (
              <div className="py-14 text-center space-y-1.5 border border-dashed border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl bg-[#FAF8F3]/60 dark:bg-[#212A24]">
                <Inbox className="w-6 h-6 mx-auto text-[#455047] dark:text-[#A8B5AA]" />
                <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1]">Mente despejada · Cubo en cero</p>
                <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  Capturá nuevas ideas arriba o importá correos desde Gmail.
                </p>
              </div>
            ) : (
              filteredInboxItems.map((item) => {
                const isSelected = processingId === item.id && rightPaneMode === 'process';
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl border transition-all ${
                      isSelected
                        ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] border-[#567A60] shadow-sm'
                        : 'bg-[#FAF8F3]/65 border-[#E4E0D5] dark:border-[#2C3730] hover:bg-white dark:hover:bg-[#242F28] hover:border-[#CFCAC0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1] leading-snug">
                          {item.text}
                        </p>
                        {(item.notes || item.source === 'gmail') && (
                          <p className="text-xs text-[#364038] dark:text-[#B9C5BB] line-clamp-2">
                            {item.source === 'gmail' ? `Gmail (${item.emailSender}) · ` : ''}
                            {item.notes}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span
                            className={`px-2 py-0.5 text-xs font-medium rounded-full border ${
                              item.source === 'gmail'
                                ? 'bg-[#EEF2F4] dark:bg-[#1D282E] text-[#445C68] border-[#D2DCE1]'
                                : 'bg-[#EFECE4] dark:bg-[#232D27] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139]'
                            }`}
                          >
                            {item.source === 'gmail' ? 'Gmail' : 'Captura'}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#34593F] dark:text-[#9FD3AD] border border-[#C7DEC9] dark:border-[#334D3C]">
                            &lt;2 min disponible
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openProcessor(item)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'bg-[#263B2D] text-white'
                              : 'bg-[#567A60] text-white hover:bg-[#486851]'
                          }`}
                        >
                          Procesar
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (processingId === item.id) {
                              setProcessingId(null);
                              setRightPaneMode('today');
                            }
                            void onDeleteInboxItem(item.id);
                          }}
                          className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#D45B43] hover:bg-[#FCEEEB] rounded-lg transition-colors"
                          aria-label="Descartar del Cubo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT PANE: HOY · TIME BLOCKING & MINI TIMELINE OR GUIDED PROCESSOR */}
        <section className="lg:col-span-6 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          {/* Right Pane Mode Switcher */}
          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setRightPaneMode('today')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  rightPaneMode === 'today'
                    ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                    : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                Agenda &amp; Time Blocking
              </button>
              <button
                type="button"
                onClick={() => setRightPaneMode('process')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  rightPaneMode === 'process'
                    ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                    : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-[#C89E5D]" />
                Procesamiento Guiado
              </button>
            </div>

            {rightPaneMode === 'today' && onOpenCreateTaskForDate && (
              <button
                type="button"
                onClick={() => onOpenCreateTaskForDate(selectedDayStr)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE7DE] dark:hover:bg-[#294031]"
              >
                <Plus className="w-3.5 h-3.5" />
                Agendar bloque
              </button>
            )}
          </div>

          {rightPaneMode === 'today' ? (
            <div className="p-5 space-y-5">
              {/* Day Header + Weekday Selector */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#121814] dark:text-[#F1F4F1] capitalize">
                    {selectedDayStr === todayStr ? 'Hoy · ' : ''}
                    {selectedDayMeta?.fullLabel || selectedDayStr}
                  </h3>
                  <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                    {dayScheduleTasks.length} tareas · {daySubtasks.length} subtareas ·{' '}
                    {dayGoogleEvents.length} eventos Google Calendar
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl">
                  {weekDays.map((w) => {
                    const active = w.dateStr === selectedDayStr;
                    return (
                      <button
                        key={w.dateStr}
                        type="button"
                        onClick={() => setSelectedDayStr(w.dateStr)}
                        className={`px-2 py-1 text-xs font-medium rounded-lg transition-colors ${
                          active
                            ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] font-semibold shadow-sm'
                            : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mini Timeline Strip */}
              <div className="p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2]">
                  <span>Mini Cronograma del Día</span>
                  <span className="font-mono tabular-nums">
                    {dayScheduleTasks.length + dayGoogleEvents.length} bloques
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#DCE5DC] dark:bg-[#233529] text-[#243B2B] dark:text-[#BFE3C8] text-xs font-medium truncate">
                    Mañana · Enfoque ({dayScheduleTasks.filter((t) => t.quadrant === 'do').length})
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#EFECE4] dark:bg-[#232D27] text-[#28312A] dark:text-[#D5DDD6] text-xs font-medium truncate">
                    Mediodía · Agenda ({dayGoogleEvents.length})
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#EEF2F4] dark:bg-[#1D282E] text-[#3E5866] text-xs font-medium truncate">
                    Tarde · Avance ({dayScheduleTasks.filter((t) => t.quadrant !== 'do').length})
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11.5px] font-mono text-[#455047] dark:text-[#A8B5AA] pt-0.5">
                  <span>09:00</span>
                  <span>11:00</span>
                  <span>13:00</span>
                  <span>15:00</span>
                  <span>18:00</span>
                </div>
              </div>

              {/* Time Blocking Vertical Cards */}
              <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-0.5">
                <p className="text-xs font-semibold text-[#28312A] dark:text-[#D5DDD6]">
                  Bloques programados para esta jornada
                </p>

                {dayScheduleTasks.length === 0 &&
                daySubtasks.length === 0 &&
                dayGoogleEvents.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl bg-[#FAF8F3]/50 space-y-2">
                    <Clock className="w-5 h-5 text-[#455047] dark:text-[#A8B5AA] mx-auto" />
                    <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                      Sin bloques asignados para esta fecha.
                    </p>
                    {onOpenCreateTaskForDate && (
                      <button
                        type="button"
                        onClick={() => onOpenCreateTaskForDate(selectedDayStr)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
                      >
                        + Programar tarea para este día
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {dayGoogleEvents.map((ev) => {
                      const meetUrl = getEventMeetingUrl(ev);
                      const timeLabel = ev.start.dateTime
                        ? new Date(ev.start.dateTime).toLocaleTimeString('es-AR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Todo el día';
                      return (
                        <div
                          key={ev.id}
                          className="p-3 bg-[#E9F0EA]/70 border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] tabular-nums">
                                {timeLabel}
                              </span>
                              {meetUrl && <Video className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" />}
                              <span className="text-[11.5px] font-medium text-[#364038] dark:text-[#B9C5BB] truncate">
                                {ev.calendarName || 'Google Calendar'}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate mt-0.5">
                              {ev.summary || '(Evento sin título)'}
                            </p>
                          </div>
                          {onConvertGoogleEventToTask && (
                            <button
                              type="button"
                              onClick={() => onConvertGoogleEventToTask(ev)}
                              className="px-2.5 py-1 text-xs font-semibold bg-white dark:bg-[#1C241F] border border-[#C8D9CB] dark:border-[#334D3C] text-[#263B2D] dark:text-[#BFE3C8] rounded-lg hover:bg-[#567A60] hover:text-white transition-colors shrink-0"
                            >
                              + Tarea
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {dayScheduleTasks.map((task) => {
                      const isDone = task.status === 'completed';
                      const isPomoTask = activePomodoro?.taskId === task.id;
                      const isPomoActive = Boolean(isPomoTask && activePomodoro?.isRunning);
                      const estMins = calculateEstimatedMinutes(task.estimatedPomodoros, workMinutes);
                      return (
                        <div
                          key={task.id}
                          onClick={() => onSelectTask(task)}
                          className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                            isPomoTask
                              ? 'bg-[#E9F0EA]/75 dark:bg-[#1E2E24]/85 border-[#567A60]'
                              : isDone
                                ? 'bg-[#E8F1EB]/70 border-[#C7DEC9] dark:border-[#334D3C]'
                                : 'bg-[#FAF8F3] dark:bg-[#171E1A] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-white dark:hover:bg-[#242F28]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <UserAvatar
                              uid={task.assigneeId}
                              name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                              photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p
                                  className={`text-xs font-semibold truncate ${
                                    isDone ? 'line-through text-[#455047] dark:text-[#A8B5AA]' : 'text-[#121814] dark:text-[#F1F4F1]'
                                  }`}
                                >
                                  {task.title}
                                </p>
                                {isPomoTask && activePomodoro && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11.5px] font-mono font-bold rounded-full bg-[#567A60] text-white shrink-0 tabular-nums">
                                    {isPomoActive ? 'En curso' : 'Pausado'} ·{' '}
                                    {formatCountdownMMSS(activePomodoro.secondsLeft)}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                                {task.startTime ? `${task.startTime} · ` : ''}
                                {formatDurationMinutes(estMins)} · {QUADRANT_META[task.quadrant].label}
                                {!onChangeTaskStatus ? ` · ${STATUS_META[task.status].label}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {onChangeTaskStatus && (
                              <TaskStatusSelect
                                value={task.status}
                                size="xs"
                                ariaLabel={`Cambiar estado de ${task.title}`}
                                onChange={(nextStatus) => onChangeTaskStatus(task, nextStatus)}
                              />
                            )}
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#28312A] dark:text-[#D5DDD6] tabular-nums">
                              {task.completedPomodoros}/{task.estimatedPomodoros}
                              <TomatoIcon variant="coral" size={14} />
                            </span>
                            {isPomoTask && onTogglePomodoroRun ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePomodoroRun();
                                }}
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  isPomoActive
                                    ? 'bg-[#567A60] border-[#567A60] text-white hover:bg-[#486851]'
                                    : 'bg-white dark:bg-[#1C241F] border-[#567A60] text-[#567A60] dark:text-[#86BF96] hover:bg-[#E9F0EA] dark:hover:bg-[#24382B]'
                                }`}
                                title={isPomoActive ? 'Pausar Pomodoro' : 'Reanudar Pomodoro'}
                              >
                                {isPomoActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onStartPomodoroForTask(task);
                                }}
                                className="p-1.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] text-[#567A60] dark:text-[#86BF96] hover:bg-[#567A60] hover:text-white rounded-lg transition-colors"
                                title="Iniciar Pomodoro"
                              >
                                <Play className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {daySubtasks.map(({ sub, parent }) => (
                      <div
                        key={sub.id}
                        onClick={() => onSelectTask(parent)}
                        className="p-2.5 bg-[#EEF2F4]/70 border border-[#D2DCE1] rounded-xl cursor-pointer flex items-center justify-between gap-2.5 hover:bg-[#EEF2F4]"
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs font-semibold truncate ${
                              sub.completed ? 'line-through text-[#455047] dark:text-[#A8B5AA]' : 'text-[#121814] dark:text-[#F1F4F1]'
                            }`}
                          >
                            ↳ {sub.title}
                          </p>
                          <p className="text-[11.5px] text-[#364038] dark:text-[#B9C5BB] truncate">
                            En: {parent.title} ·{' '}
                            {avatarMap[sub.assigneeId]?.displayName || sub.assigneeName}
                          </p>
                        </div>
                        <UserAvatar
                          uid={sub.assigneeId}
                          name={avatarMap[sub.assigneeId]?.displayName || sub.assigneeName}
                          photoUrl={avatarMap[sub.assigneeId]?.photoUrl}
                          size="xs"
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          ) : !processingItem ? (
            <div className="p-12 text-center text-xs text-[#455047] dark:text-[#A8B5AA] space-y-2">
              <Zap className="w-6 h-6 mx-auto text-[#C89E5D]" />
              <p className="text-[#364038] dark:text-[#B9C5BB] font-medium">
                Seleccioná &quot;Procesar&quot; en cualquier captura del Cubo para iniciar el flujo guiado.
              </p>
            </div>
          ) : (
            <div className="p-6 space-y-6">
              {/* Step 1: 2-Minute Rule */}
              <div className="p-4 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Timer className="w-4 h-4 text-[#D45B43]" />
                    <span className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">
                      Paso 1 · Regla de los 2 minutos
                    </span>
                  </div>
                  <span className="font-mono text-base font-bold text-[#121814] dark:text-[#F1F4F1] tabular-nums">
                    {twoMinDisplay}
                  </span>
                </div>
                <p className="text-xs text-[#364038] dark:text-[#B9C5BB]">
                  ¿Podés resolverlo ahora en menos de 2 minutos? Si es así, ejecutalo ya en lugar de archivarlo.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTwoMinRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#263B2D] rounded-xl hover:bg-[#1F2721]"
                  >
                    {twoMinRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {twoMinRunning ? 'Pausar 2 min' : 'Correr 2 min'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoMinRunning(false);
                      setTwoMinSeconds(120);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#28312A] dark:text-[#D5DDD6] bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reiniciar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setTwoMinRunning(false);
                      await onQuickWinTwoMinutes(processingItem.id, processingItem.text);
                      setProcessingId(null);
                      setRightPaneMode('today');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2D5238] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE8DF] ml-auto"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Hecho en &lt;2 min
                  </button>
                </div>
              </div>

              {/* Step 2: Convert to Action or Project */}
              <form onSubmit={handleConvertSubmit} className="space-y-4">
                <div className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">
                  Paso 2 · Convertir en Acción próxima o Proyecto
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setProcIsProject(false)}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border text-left transition-colors ${
                      !procIsProject
                        ? 'bg-[#567A60] text-white border-[#567A60]'
                        : 'bg-[#FAF8F3] dark:bg-[#171E1A] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139] hover:bg-white dark:hover:bg-[#242F28]'
                    }`}
                  >
                    Acción próxima (1 paso)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcIsProject(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border text-left transition-colors ${
                      procIsProject
                        ? 'bg-[#567A60] text-white border-[#567A60]'
                        : 'bg-[#FAF8F3] dark:bg-[#171E1A] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139] hover:bg-white dark:hover:bg-[#242F28]'
                    }`}
                  >
                    <FolderKanban className="w-3.5 h-3.5" />
                    Proyecto (múltiples pasos)
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Título accionable</label>
                  <input
                    type="text"
                    required
                    value={procTitle}
                    onChange={(e) => setProcTitle(e.target.value)}
                    maxLength={200}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                    Notas / resultado esperado
                  </label>
                  <textarea
                    rows={2}
                    value={procDesc}
                    onChange={(e) => setProcDesc(e.target.value)}
                    maxLength={3000}
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Contexto GTD</label>
                      <button
                        type="button"
                        onClick={onOpenContextManager}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                      >
                        <Settings2 className="w-3 h-3" />
                        Editar
                      </button>
                    </div>
                    <select
                      value={procContext}
                      onChange={(e) => setProcContext(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                    >
                      {procContext && !contextOptions.some((c) => c.id === procContext) && (
                        <option value={procContext}>{procContext}</option>
                      )}
                      {contextOptions.map((c) => (
                        <option key={c.id || 'none'} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                      Cuadrante Eisenhower
                    </label>
                    <select
                      value={procQuadrant}
                      onChange={(e) => setProcQuadrant(e.target.value as EisenhowerQuadrant)}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                    >
                      {(Object.keys(QUADRANT_META) as EisenhowerQuadrant[]).map((q) => (
                        <option key={q} value={q}>
                          {QUADRANT_META[q].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Fecha inicio</label>
                    <input
                      type="date"
                      value={procStartDate}
                      onChange={(e) => setProcStartDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Fecha límite</label>
                    <input
                      type="date"
                      value={procDueDate}
                      onChange={(e) => setProcDueDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                        Pomodoros estimados
                      </label>
                      <span className="font-mono text-xs font-semibold text-[#567A60] dark:text-[#86BF96] tabular-nums">
                        ≈ {formatDurationMinutes(calculateEstimatedMinutes(procPomos, workMinutes))}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={procPomos}
                      onChange={(e) => setProcPomos(Number(e.target.value))}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                      Hora de inicio (opcional)
                    </label>
                    <div className="flex items-center gap-2">
                      <WheelField label="Hora de inicio"
                        type="time"
                        value={procStartTime}
                        onChange={(next) => setProcStartTime(next)}
                        className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                      />
                      {procStartTime && (
                        <span className="font-mono text-[11.5px] font-semibold text-[#34593F] dark:text-[#9FD3AD] whitespace-nowrap tabular-nums">
                          →{' '}
                          {addMinutesToTime(
                            procStartTime,
                            calculateEstimatedMinutes(procPomos, workMinutes)
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                      <Users className="w-3 h-3 text-[#3E4840] dark:text-[#B0BCB2]" />
                      Asignar / Delegar a
                    </label>
                    <div className="flex items-center gap-2">
                      <UserAvatar
                        uid={procAssigneeId}
                        name={
                          avatarMap[procAssigneeId]?.displayName ||
                          assignablePeople.find((p) => p.uid === procAssigneeId)?.displayName ||
                          currentUserName
                        }
                        photoUrl={
                          avatarMap[procAssigneeId]?.photoUrl ||
                          assignablePeople.find((p) => p.uid === procAssigneeId)?.photoUrl
                        }
                        size="sm"
                      />
                      <select
                        value={procAssigneeId}
                        onChange={(e) => setProcAssigneeId(e.target.value)}
                        className="flex-1 px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
                      >
                        {assignablePeople.map((p) => (
                          <option key={p.uid} value={p.uid}>
                            {p.displayName}
                            {p.badge ? ` (${p.badge})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {scope !== 'group' && assignablePeople.length <= 1 && (
                  <p className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                    Para delegar desde tu espacio personal, agregá compañeros en &quot;Grupos y Roles&quot;.
                  </p>
                )}

                {/* Tags picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                      <Tag className="w-3 h-3 text-[#3E4840] dark:text-[#B0BCB2]" />
                      Etiquetas
                    </label>
                    <button
                      type="button"
                      onClick={onOpenTagManager}
                      className="text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                    >
                      Gestionar etiquetas
                    </button>
                  </div>
                  {tags.length === 0 ? (
                    <p className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                      Creá etiquetas (ej. Administrativas, Depósito, Horeca) para clasificar esta tarea.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tg) => (
                        <TaskTagBadge
                          key={tg.id}
                          tag={tg}
                          selected={procTagIds.includes(tg.id)}
                          onClick={() => toggleProcTag(tg.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Initial subtasks builder */}
                <InitialSubtasksBuilder
                  subtasks={procSubtasks}
                  onChange={setProcSubtasks}
                  assignablePeople={assignablePeople}
                  defaultAssigneeId={procAssigneeId}
                  avatarMap={avatarMap}
                  compact
                />

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProcessingId(null);
                      setRightPaneMode('today');
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={converting || !procTitle.trim()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50"
                  >
                    {converting ? 'Convirtiendo...' : 'Mover al tablero y vaciar del Cubo'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>

      {/* ==================== CONTEXTS & PROJECTS VS ACTIONS ==================== */}
      <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3]/60 dark:bg-[#212A24] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
              Listas por Contexto y Proyectos vs. Acciones
            </h3>
            <p className="text-xs text-[#364038] dark:text-[#B9C5BB]">
              Filtrá tus compromisos activos según el entorno donde te encontrás o su complejidad.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={contextFilter}
              onChange={(e) => setContextFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            >
              <option value="all">Todos los contextos</option>
              <option value="none">Sin contexto asignado</option>
              {contextOptions.filter((c) => c.id !== '').map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
            >
              <option value="all">Todas las etiquetas</option>
              {tags.map((tg) => (
                <option key={tg.id} value={tg.id}>
                  {tg.name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl text-xs">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'action', label: 'Acciones' },
                  { id: 'project', label: 'Proyectos' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKindFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    kindFilter === opt.id
                      ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                      : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
          {organizedTasks.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
              No hay tareas activas para el contexto o tipo seleccionado.
            </p>
          ) : (
            organizedTasks.map((task) => (
              <div
                key={task.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8F3]/70 dark:hover:bg-[#232D27]/70 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectTask(task)}
                  className="text-left min-w-0 flex-1 flex items-start gap-3"
                >
                  <UserAvatar
                    uid={task.assigneeId}
                    name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                    photoUrl={avatarMap[task.assigneeId]?.photoUrl}
                    size="sm"
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">{task.title}</p>
                    {task.tagIds && task.tagIds.length > 0 && (
                      <div className="mt-1">
                        <TaskTagList tags={tags} tagIds={task.tagIds} maxVisible={3} />
                      </div>
                    )}
                    <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-1 flex flex-wrap items-center gap-x-2">
                      <span className="font-medium text-[#2F3730] dark:text-[#D5DDD6]">
                        {avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                      </span>
                      <span>·</span>
                      <span className="font-semibold text-[#28312A] dark:text-[#D5DDD6]">
                        {task.isProject ? 'Proyecto' : 'Acción'}
                      </span>
                      {task.context && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[#34593F] dark:text-[#9FD3AD]">{task.context}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className={QUADRANT_META[task.quadrant].accentText}>
                        {QUADRANT_META[task.quadrant].shortLabel}
                      </span>
                      {!onChangeTaskStatus && (
                        <>
                          <span>·</span>
                          <span>{STATUS_META[task.status].label}</span>
                        </>
                      )}
                      {task.dueDate && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{task.dueDate}</span>
                        </>
                      )}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  {onChangeTaskStatus && (
                    <TaskStatusSelect
                      value={task.status}
                      size="xs"
                      ariaLabel={`Cambiar estado de ${task.title}`}
                      onChange={(nextStatus) => onChangeTaskStatus(task, nextStatus)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onStartPomodoroForTask(task)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#567A60] hover:text-white transition-colors shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    Enfocar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* PomoTask AI Contextual Bar (ONLY for authorized AI users) */}
      {canUseAi && onOpenAiAssistant && (
        <div className="bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-2xl px-4 py-3 shadow-[0_6px_20px_rgba(38,59,45,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#567A60] dark:text-[#86BF96] shrink-0" />
            <p className="text-xs font-medium text-[#243B2B] dark:text-[#BFE3C8]">
              <strong className="font-semibold">PomoTask AI:</strong>{' '}
              {inboxItems.length > 0
                ? `Tenés ${inboxItems.length} captura${
                    inboxItems.length === 1 ? '' : 's'
                  } en tu Cubo. ¿Querés ayuda para priorizarlas y planificar tu semana?`
                : 'Tu Cubo está limpio. Podés pedirle a PomoTask AI un plan inteligente para hoy.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiAssistant}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Preguntar a PomoTask AI
          </button>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  UserCheck,
  Plus,
  Search,
  Mail,
  MessageCircle,
  Cake,
  Briefcase,
  Phone,
  Bell,
  Edit3,
  Trash2,
  X,
  Check,
  Clock,
  CheckSquare,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import {
  diffDateKeysDays,
  getBirthdayInfo,
  getCollaboratorFullName,
} from '../lib/collaboratorUtils';
import { getZonedTodayDateKey } from '../lib/timeUtils';
import type {
  Collaborator,
  SubtaskItem,
  TaskItem,
  UserPrivateSettings,
} from '../types/pomotask';

export interface CollaboratorFormPayload {
  firstName: string;
  lastName: string;
  position: string;
  phone: string;
  email: string;
  birthDate: string;
  notes: string;
  autoRemindTasks: boolean;
  autoRemindBirthdays: boolean;
}

interface CollaboratorsViewProps {
  collaborators: Collaborator[];
  tasks: TaskItem[];
  subtasksByTaskId: Record<string, SubtaskItem[]>;
  settings: UserPrivateSettings;
  timeZone: string;
  hasGoogleToken: boolean;
  onCreateCollaborator: (payload: CollaboratorFormPayload) => Promise<void>;
  onUpdateCollaborator: (
    collaboratorId: string,
    payload: CollaboratorFormPayload
  ) => Promise<void>;
  onDeleteCollaborator: (collaboratorId: string) => Promise<void>;
  onSaveReminderSettings: (
    patch: Partial<{
      autoTaskReminderEnabled: boolean;
      autoTaskReminderDaysBefore: number;
      autoBirthdayReminderEnabled: boolean;
      autoBirthdayDaysBefore: number;
      autoGmailReminderEnabled: boolean;
    }>
  ) => Promise<void>;
  onAssignTaskToCollaborator: (collaborator: Collaborator) => void;
  onSendTaskEmail: (task: TaskItem, collaborator?: Collaborator) => void;
  onSendTaskWhatsApp: (task: TaskItem, collaborator?: Collaborator) => void;
  onSendCollaboratorEmail: (collaborator: Collaborator) => void;
  onSendCollaboratorWhatsApp: (collaborator: Collaborator) => void;
  onSendBirthdayEmail: (collaborator: Collaborator) => void;
  onSendBirthdayWhatsApp: (collaborator: Collaborator) => void;
  onSelectTask: (task: TaskItem) => void;
}

const EMPTY_FORM: CollaboratorFormPayload = {
  firstName: '',
  lastName: '',
  position: '',
  phone: '',
  email: '',
  birthDate: '',
  notes: '',
  autoRemindTasks: true,
  autoRemindBirthdays: true,
};

export const CollaboratorsView: React.FC<CollaboratorsViewProps> = ({
  collaborators,
  tasks,
  subtasksByTaskId,
  settings,
  timeZone,
  hasGoogleToken,
  onCreateCollaborator,
  onUpdateCollaborator,
  onDeleteCollaborator,
  onSaveReminderSettings,
  onAssignTaskToCollaborator,
  onSendTaskEmail,
  onSendTaskWhatsApp,
  onSendCollaboratorEmail,
  onSendCollaboratorWhatsApp,
  onSendBirthdayEmail,
  onSendBirthdayWhatsApp,
  onSelectTask,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCol, setEditingCol] = useState<Collaborator | null>(null);
  const [form, setForm] = useState<CollaboratorFormPayload>(EMPTY_FORM);
  const [savingCol, setSavingCol] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Reminder settings draft state
  const [autoTaskEnabled, setAutoTaskEnabled] = useState(
    settings.autoTaskReminderEnabled !== false
  );
  const [autoTaskDays, setAutoTaskDays] = useState(
    settings.autoTaskReminderDaysBefore ?? 1
  );
  const [autoBdayEnabled, setAutoBdayEnabled] = useState(
    settings.autoBirthdayReminderEnabled !== false
  );
  const [autoBdayDays, setAutoBdayDays] = useState(
    settings.autoBirthdayDaysBefore ?? 3
  );
  const [autoGmailEnabled, setAutoGmailEnabled] = useState(
    Boolean(settings.autoGmailReminderEnabled)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);

  useEffect(() => {
    setAutoTaskEnabled(settings.autoTaskReminderEnabled !== false);
    setAutoTaskDays(settings.autoTaskReminderDaysBefore ?? 1);
    setAutoBdayEnabled(settings.autoBirthdayReminderEnabled !== false);
    setAutoBdayDays(settings.autoBirthdayDaysBefore ?? 3);
    setAutoGmailEnabled(Boolean(settings.autoGmailReminderEnabled));
  }, [
    settings.autoTaskReminderEnabled,
    settings.autoTaskReminderDaysBefore,
    settings.autoBirthdayReminderEnabled,
    settings.autoBirthdayDaysBefore,
    settings.autoGmailReminderEnabled,
  ]);

  const todayKey = getZonedTodayDateKey(timeZone);

  const collaboratorById = useMemo(() => {
    const map: Record<string, Collaborator> = {};
    collaborators.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [collaborators]);

  // Assigned open tasks and subtasks mapped per collaborator
  const assignmentsByColId = useMemo(() => {
    const map: Record<
      string,
      {
        tasks: TaskItem[];
        subtasks: Array<{ subtask: SubtaskItem; parentTask: TaskItem }>;
      }
    > = {};
    collaborators.forEach((c) => {
      map[c.id] = { tasks: [], subtasks: [] };
    });

    tasks.forEach((task) => {
      if (task.status === 'archived' || task.status === 'completed') return;
      if (map[task.assigneeId]) {
        map[task.assigneeId].tasks.push(task);
      }
      const subs = subtasksByTaskId[task.id] || [];
      subs.forEach((sub) => {
        if (!sub.completed && map[sub.assigneeId]) {
          map[sub.assigneeId].subtasks.push({ subtask: sub, parentTask: task });
        }
      });
    });

    return map;
  }, [collaborators, tasks, subtasksByTaskId]);

  const birthdayMatches = useMemo(() => {
    const windowDays = Math.max(7, autoBdayDays);
    return collaborators
      .map((col) => {
        const info = getBirthdayInfo(col.birthDate, todayKey);
        return info ? { collaborator: col, info } : null;
      })
      .filter(
        (item): item is { collaborator: Collaborator; info: NonNullable<ReturnType<typeof getBirthdayInfo>> } =>
          Boolean(item && item.info.daysUntil <= windowDays)
      )
      .sort((a, b) => a.info.daysUntil - b.info.daysUntil);
  }, [collaborators, todayKey, autoBdayDays]);

  const dueSoonTasks = useMemo(() => {
    const windowDays = Math.max(3, autoTaskDays);
    const results: Array<{
      task: TaskItem;
      collaborator: Collaborator;
      daysUntilDue: number;
    }> = [];

    tasks.forEach((task) => {
      if (task.status === 'completed' || task.status === 'archived' || !task.dueDate) return;
      const col = collaboratorById[task.assigneeId];
      if (!col) return;
      const diff = diffDateKeysDays(todayKey, task.dueDate);
      if (!Number.isNaN(diff) && diff <= windowDays) {
        results.push({ task, collaborator: col, daysUntilDue: diff });
      }
    });

    return results.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  }, [tasks, collaboratorById, todayKey, autoTaskDays]);

  const filteredCollaborators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return collaborators;
    return collaborators.filter((c) => {
      const full = getCollaboratorFullName(c).toLowerCase();
      return (
        full.includes(q) ||
        (c.position || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q)
      );
    });
  }, [collaborators, searchQuery]);

  const openCreateModal = () => {
    setEditingCol(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (col: Collaborator) => {
    setEditingCol(col);
    setForm({
      firstName: col.firstName || '',
      lastName: col.lastName || '',
      position: col.position || '',
      phone: col.phone || '',
      email: col.email || '',
      birthDate: col.birthDate || '',
      notes: col.notes || '',
      autoRemindTasks: col.autoRemindTasks !== false,
      autoRemindBirthdays: col.autoRemindBirthdays !== false,
    });
    setModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName.trim()) return;
    setSavingCol(true);
    try {
      const cleanPayload: CollaboratorFormPayload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        position: form.position.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        birthDate: form.birthDate.trim(),
        notes: form.notes.trim(),
        autoRemindTasks: form.autoRemindTasks,
        autoRemindBirthdays: form.autoRemindBirthdays,
      };
      if (editingCol) {
        await onUpdateCollaborator(editingCol.id, cleanPayload);
      } else {
        await onCreateCollaborator(cleanPayload);
      }
      setModalOpen(false);
      setEditingCol(null);
    } finally {
      setSavingCol(false);
    }
  };

  const handleConfirmDelete = async (colId: string) => {
    setDeletingId(colId);
    try {
      await onDeleteCollaborator(colId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onSaveReminderSettings({
        autoTaskReminderEnabled: autoTaskEnabled,
        autoTaskReminderDaysBefore: autoTaskDays,
        autoBirthdayReminderEnabled: autoBdayEnabled,
        autoBirthdayDaysBefore: autoBdayDays,
        autoGmailReminderEnabled: autoGmailEnabled,
      });
      setSettingsSavedMsg(true);
      setTimeout(() => setSettingsSavedMsg(false), 2200);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] text-[#34593F] dark:text-[#9FD3AD] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#121814] dark:text-[#F1F4F1]">
              Colaboradores y Recordatorios
            </h2>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5 max-w-2xl">
              Creá contactos con su cargo, celular, correo y cumpleaños para asignarles tareas directamente sin necesidad de vincular cuentas, y enviá avisos por Gmail o WhatsApp.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettingsPanel((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors ${
              showSettingsPanel
                ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] border-[#B8D0BC] text-[#243B2B] dark:text-[#BFE3C8]'
                : 'bg-white dark:bg-[#1C241F] border-[#E4E0D5] dark:border-[#2C3730] text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Recordatorios automáticos
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo colaborador
          </button>
        </div>
      </div>

      {/* Auto-Reminder Configuration Panel */}
      {showSettingsPanel && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-[#1C241F] border border-[#C8D9CB] dark:border-[#334D3C] rounded-2xl p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] dark:border-[#27322B] pb-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Configuración de recordatorios automáticos
              </h3>
            </div>
            <span
              className={`text-xs font-medium px-2.5 py-0.5 rounded-lg border ${
                hasGoogleToken
                  ? 'bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2D5238] dark:text-[#9FD3AD] border-[#C7DEC9] dark:border-[#334D3C]'
                  : 'bg-[#FAF3E5] dark:bg-[#2E2518] text-[#7C5C29] dark:text-[#ECC788] border-[#EADAB8] dark:border-[#524227]'
              }`}
            >
              {hasGoogleToken
                ? 'Sesión Google / Gmail activa'
                : 'Conectá Google si querés envíos automáticos por Gmail'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Task Reminders */}
            <div className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">
                  Avisos de vencimiento de tareas
                </span>
                <input
                  type="checkbox"
                  checked={autoTaskEnabled}
                  onChange={(e) => setAutoTaskEnabled(e.target.checked)}
                  className="rounded accent-[#567A60] w-4 h-4"
                />
              </label>
              <div className="space-y-1">
                <label className="block text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  Anticipación para notificar en la app
                </label>
                <select
                  value={autoTaskDays}
                  disabled={!autoTaskEnabled}
                  onChange={(e) => setAutoTaskDays(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg text-[#121814] dark:text-[#F1F4F1] disabled:opacity-50"
                >
                  <option value={0}>El mismo día de vencimiento</option>
                  <option value={1}>1 día antes (y vencidas)</option>
                  <option value={2}>2 días antes</option>
                  <option value={3}>3 días antes</option>
                  <option value={7}>7 días antes</option>
                </select>
              </div>
            </div>

            {/* Birthday Reminders */}
            <div className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">
                  Recordatorios de cumpleaños
                </span>
                <input
                  type="checkbox"
                  checked={autoBdayEnabled}
                  onChange={(e) => setAutoBdayEnabled(e.target.checked)}
                  className="rounded accent-[#567A60] w-4 h-4"
                />
              </label>
              <div className="space-y-1">
                <label className="block text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  Avisar con anticipación de
                </label>
                <select
                  value={autoBdayDays}
                  disabled={!autoBdayEnabled}
                  onChange={(e) => setAutoBdayDays(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg text-[#121814] dark:text-[#F1F4F1] disabled:opacity-50"
                >
                  <option value={0}>El mismo día del cumpleaños</option>
                  <option value={1}>1 día antes</option>
                  <option value={3}>3 días antes</option>
                  <option value={7}>7 días antes</option>
                  <option value={15}>15 días antes</option>
                </select>
              </div>
            </div>

            {/* Auto Gmail */}
            <div className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">
                  Envío automático por Gmail
                </span>
                <input
                  type="checkbox"
                  checked={autoGmailEnabled}
                  onChange={(e) => setAutoGmailEnabled(e.target.checked)}
                  className="rounded accent-[#567A60] w-4 h-4"
                />
              </label>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] leading-relaxed">
                Cuando esté activo y tengas sesión de Google iniciada, enviará automáticamente un correo recordatorio al colaborador una vez al día por sus tareas próximas a vencer.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            {settingsSavedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#2D5238] dark:text-[#9FD3AD]">
                <Check className="w-3.5 h-3.5" />
                Preferencias guardadas
              </span>
            )}
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl disabled:opacity-60"
            >
              {savingSettings ? 'Guardando...' : 'Guardar configuración'}
            </button>
          </div>
        </form>
      )}

      {/* Upcoming / Today Birthdays Strip */}
      {birthdayMatches.length > 0 && (
        <section className="bg-[#FAF3E5]/70 border border-[#EADAB8] dark:border-[#524227] rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Cake className="w-4 h-4 text-[#9E3E2B] dark:text-[#F4A696]" />
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
              Cumpleaños hoy y próximos
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {birthdayMatches.map(({ collaborator, info }) => {
              const fullName = getCollaboratorFullName(collaborator);
              return (
                <div
                  key={collaborator.id}
                  className="bg-white dark:bg-[#1C241F] border border-[#EADAB8] dark:border-[#524227] rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar uid={collaborator.id} name={fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1] truncate">{fullName}</p>
                      <p className="text-xs font-medium text-[#9E3E2B] dark:text-[#F4A696] truncate">
                        {info.isToday
                          ? `¡Hoy cumple${info.turningAge ? ` ${info.turningAge} años` : ''}!`
                          : `En ${info.daysUntil} día${info.daysUntil === 1 ? '' : 's'} · ${info.formattedMonthDay}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSendBirthdayWhatsApp(collaborator)}
                      title="Saludar por WhatsApp"
                      className="p-1.5 rounded-lg bg-[#E8F1EB] dark:bg-[#1D2E23] text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#DCE9E0] dark:hover:bg-[#294031] transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendBirthdayEmail(collaborator)}
                      title="Saludar por Gmail"
                      className="p-1.5 rounded-lg bg-[#EFECE4] dark:bg-[#232D27] text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#E4E0D5] transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Due Soon Collaborator Tasks */}
      {dueSoonTasks.length > 0 && (
        <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D45B43]" />
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Tareas próximas o vencidas de colaboradores ({dueSoonTasks.length})
              </h3>
            </div>
          </div>
          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
            {dueSoonTasks.slice(0, 8).map(({ task, collaborator, daysUntilDue }) => {
              const colName = getCollaboratorFullName(collaborator);
              const badgeClass =
                daysUntilDue < 0
                  ? 'bg-[#FCEEEB] dark:bg-[#321E1B] text-[#9E3E2B] dark:text-[#F4A696] border-[#F2CEC6] dark:border-[#5D332D]'
                  : daysUntilDue === 0
                    ? 'bg-[#FAF3E5] dark:bg-[#2E2518] text-[#7C5C29] dark:text-[#ECC788] border-[#EADAB8] dark:border-[#524227]'
                    : 'bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#34593F] dark:text-[#9FD3AD] border-[#C8D9CB] dark:border-[#334D3C]';
              const badgeText =
                daysUntilDue < 0
                  ? `Vencida (${Math.abs(daysUntilDue)}d)`
                  : daysUntilDue === 0
                    ? 'Vence hoy'
                    : `En ${daysUntilDue}d`;

              return (
                <div
                  key={task.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar uid={collaborator.id} name={colName} size="xs" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectTask(task)}
                        className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate block text-left"
                      >
                        {task.title}
                      </button>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                        {colName}
                        {collaborator.position ? ` · ${collaborator.position}` : ''} · Entrega{' '}
                        {task.dueDate}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 text-[11.5px] font-semibold rounded-lg border ${badgeClass}`}
                    >
                      {badgeText}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSendTaskEmail(task, collaborator)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg text-[#121814] dark:text-[#F1F4F1]"
                    >
                      <Mail className="w-3 h-3" />
                      Correo
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendTaskWhatsApp(task, collaborator)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] hover:bg-[#DCE9E0] dark:hover:bg-[#294031] rounded-lg text-[#2D5238] dark:text-[#9FD3AD]"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre, cargo, mail o celular..."
            className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
          />
        </div>
        <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
          {filteredCollaborators.length} de {collaborators.length} colaborador
          {collaborators.length === 1 ? '' : 'es'}
        </p>
      </div>

      {/* Collaborators Directory */}
      {collaborators.length === 0 ? (
        <div className="bg-white dark:bg-[#1C241F] border border-dashed border-[#D8D3C6] rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#567A60] dark:text-[#86BF96] flex items-center justify-center">
            <UserCheck className="w-6 h-6" />
          </div>
          <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
            Todavía no cargaste colaboradores
          </h3>
          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] max-w-md mx-auto">
            Agregá a tus colaboradores con su cargo, celular, mail y cumpleaños. Vas a poder asignarles tareas y subtareas desde cualquier vista sin que tengan cuenta en PomoTask.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            Crear primer colaborador
          </button>
        </div>
      ) : filteredCollaborators.length === 0 ? (
        <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-8 text-center text-xs text-[#3E4840] dark:text-[#B0BCB2]">
          No se encontraron colaboradores que coincidan con &quot;{searchQuery}&quot;.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCollaborators.map((col) => {
            const fullName = getCollaboratorFullName(col);
            const bday = getBirthdayInfo(col.birthDate, todayKey);
            const assigned = assignmentsByColId[col.id] || { tasks: [], subtasks: [] };
            const totalAssignedCount = assigned.tasks.length + assigned.subtasks.length;

            return (
              <article
                key={col.id}
                className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 shadow-[0_2px_10px_rgba(31,39,33,0.03)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar uid={col.id} name={fullName} size="md" />
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1] truncate">
                          {fullName}
                        </h3>
                        {col.position && (
                          <p className="inline-flex items-center gap-1 text-xs font-medium text-[#567A60] dark:text-[#86BF96] truncate">
                            <Briefcase className="w-3 h-3 shrink-0" />
                            {col.position}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(col)}
                        title="Editar colaborador"
                        className="p-1.5 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] rounded-lg transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === col.id ? (
                        <div className="flex items-center gap-1 bg-[#FCEEEB] dark:bg-[#321E1B] border border-[#F2CEC6] dark:border-[#5D332D] px-2 py-1 rounded-lg">
                          <button
                            type="button"
                            disabled={deletingId === col.id}
                            onClick={() => void handleConfirmDelete(col.id)}
                            className="text-xs font-semibold text-[#9E3E2B] dark:text-[#F4A696] hover:underline"
                          >
                            {deletingId === col.id ? '...' : 'Borrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(col.id)}
                          title="Eliminar colaborador"
                          className="p-1.5 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#D45B43] hover:bg-[#FCEEEB] rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Contact & Birthday Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#4D574F] dark:text-[#B4C0B6]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Phone className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                      <span className="truncate font-mono text-xs">
                        {col.phone || 'Sin celular cargado'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                      <span className="truncate text-xs">
                        {col.email || 'Sin correo cargado'}
                      </span>
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-0.5">
                      {bday ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium border ${
                            bday.isToday
                              ? 'bg-[#FCEEEB] dark:bg-[#321E1B] text-[#9E3E2B] dark:text-[#F4A696] border-[#F2CEC6] dark:border-[#5D332D]'
                              : bday.daysUntil <= 7
                                ? 'bg-[#FAF3E5] dark:bg-[#2E2518] text-[#7C5C29] dark:text-[#ECC788] border-[#EADAB8] dark:border-[#524227]'
                                : 'bg-[#FAF8F3] dark:bg-[#171E1A] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730]'
                          }`}
                        >
                          <Cake className="w-3 h-3" />
                          {bday.isToday
                            ? `¡Hoy cumple${bday.turningAge ? ` ${bday.turningAge} años` : ''}!`
                            : `Cumpleaños: ${bday.formattedMonthDay} (en ${bday.daysUntil}d)`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[#455047] dark:text-[#A8B5AA]">
                          <Cake className="w-3 h-3" />
                          Sin fecha de nacimiento
                        </span>
                      )}

                      {col.autoRemindTasks && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11.5px] font-medium bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#34593F] dark:text-[#9FD3AD] border border-[#C8D9CB] dark:border-[#334D3C]">
                          <Sparkles className="w-2.5 h-2.5" />
                          Auto-aviso tareas
                        </span>
                      )}
                    </div>
                  </div>

                  {col.notes && (
                    <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#EFECE4] dark:border-[#27322B] rounded-xl px-3 py-2">
                      {col.notes}
                    </p>
                  )}

                  {/* Active Tasks Assigned */}
                  <div className="pt-2 border-t border-[#EFECE4] dark:border-[#27322B] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D574F] dark:text-[#B4C0B6]">
                        <CheckSquare className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                        Tareas pendientes asignadas ({totalAssignedCount})
                      </span>
                    </div>
                    {totalAssignedCount === 0 ? (
                      <p className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                        Sin tareas pendientes asignadas actualmente.
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {assigned.tasks.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#EFECE4] dark:border-[#27322B] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectTask(t)}
                              className="text-xs font-medium text-[#121814] dark:text-[#F1F4F1] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate text-left flex-1"
                            >
                              {t.title}
                              {t.dueDate ? ` · ${t.dueDate}` : ''}
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onSendTaskEmail(t, col)}
                                title="Enviar recordatorio por Gmail"
                                className="p-1 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded"
                              >
                                <Mail className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onSendTaskWhatsApp(t, col)}
                                title="Enviar recordatorio por WhatsApp"
                                className="p-1 text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C] rounded"
                              >
                                <MessageCircle className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                        {assigned.subtasks.map(({ subtask, parentTask }) => (
                          <div
                            key={subtask.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#FAF8F3]/70 dark:bg-[#171E1A]/75 border border-[#EFECE4] dark:border-[#27322B] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectTask(parentTask)}
                              className="text-xs text-[#4D574F] dark:text-[#B4C0B6] hover:text-[#567A60] dark:hover:text-[#9FD3AD] truncate text-left flex-1"
                            >
                              Subtarea: <strong className="font-semibold">{subtask.title}</strong> ({parentTask.title})
                              {subtask.dueDate ? ` · ${subtask.dueDate}` : ''}
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onSendTaskEmail(parentTask, col)}
                                title="Enviar recordatorio por Gmail"
                                className="p-1 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded"
                              >
                                <Mail className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onSendTaskWhatsApp(parentTask, col)}
                                title="Enviar recordatorio por WhatsApp"
                                className="p-1 text-[#2D5238] dark:text-[#9FD3AD] hover:bg-[#E8F1EB] dark:hover:bg-[#24392C] rounded"
                              >
                                <MessageCircle className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-[#EFECE4] dark:border-[#27322B] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onAssignTaskToCollaborator(col)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Asignar tarea
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSendCollaboratorEmail(col)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-xl transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Gmail
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendCollaboratorWhatsApp(col)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#2D5238] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] hover:bg-[#DCE9E0] dark:hover:bg-[#294031] rounded-xl transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Collaborator Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingCol) setModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
                {editingCol ? 'Editar colaborador' : 'Nuevo colaborador'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] p-1"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="px-6 py-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Nombre *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={80}
                    value={form.firstName}
                    onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                    placeholder="Ej. Laura"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Apellido</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.lastName}
                    onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                    placeholder="Ej. Fernández"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
                    Posición / Cargo
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.position}
                    onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                    placeholder="Ej. Responsable de Depósito / Ejecutiva Horeca"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
                    Número de celular (WhatsApp)
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+54 9 381 555 1234"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Correo electrónico</label>
                  <input
                    type="email"
                    maxLength={160}
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="nombre@empresa.com"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
                    Fecha de nacimiento (recordatorio de cumpleaños)
                  </label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => setForm((p) => ({ ...p, birthDate: e.target.value }))}
                    className="w-full px-3.5 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Notas (opcional)</label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Sucursal, horario de atención o referencias útiles..."
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
              </div>

              <div className="p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-[#121814] dark:text-[#F1F4F1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.autoRemindTasks}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, autoRemindTasks: e.target.checked }))
                    }
                    className="rounded accent-[#567A60]"
                  />
                  Incluir en recordatorios automáticos de tareas por vencer
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-[#121814] dark:text-[#F1F4F1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.autoRemindBirthdays}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, autoRemindBirthdays: e.target.checked }))
                    }
                    className="rounded accent-[#567A60]"
                  />
                  Activar recordatorio automático de cumpleaños
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#EFECE4] dark:border-[#27322B]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCol || !form.firstName.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl disabled:opacity-60"
                >
                  {savingCol
                    ? 'Guardando...'
                    : editingCol
                      ? 'Guardar cambios'
                      : 'Crear colaborador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

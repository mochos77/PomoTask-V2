import type { Timestamp } from 'firebase/firestore';

export type EisenhowerQuadrant = 'do' | 'schedule' | 'delegate' | 'eliminate';

export type TaskStatus = 'pending' | 'in_progress' | 'in_review' | 'completed' | 'archived';

export type TaskScope = 'personal' | 'group' | 'shared';

export type GroupRole = 'leader' | 'member';

export type AppRole = 'admin' | 'member';

export type PomodoroMode = 'work' | 'short_break' | 'long_break';

export type NotificationType =
  | 'task_assigned'
  | 'comment'
  | 'role_changed'
  | 'group_invite'
  | 'pomodoro'
  | 'message'
  | 'companion_added'
  | 'task_reminder'
  | 'birthday_reminder';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoUrl: string;
  appRole: AppRole;
  isDiscoverable: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPrivateSettings {
  uid: string;
  email: string;
  pushEnabled: boolean;
  emailAlertsEnabled: boolean;
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  timeZone?: string;
  autoTaskReminderEnabled?: boolean;
  autoTaskReminderDaysBefore?: number;
  autoBirthdayReminderEnabled?: boolean;
  autoBirthdayDaysBefore?: number;
  autoGmailReminderEnabled?: boolean;
  updatedAt?: Timestamp | null;
}

export interface Collaborator {
  id: string;
  ownerId: string;
  firstName: string;
  lastName: string;
  position: string;
  phone: string;
  email: string;
  birthDate: string;
  notes: string;
  autoRemindTasks: boolean;
  autoRemindBirthdays: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ActivePomodoroState {
  taskId: string | null;
  mode: PomodoroMode;
  isRunning: boolean;
  secondsLeft: number;
}

export interface GroupRef {
  userId: string;
  groupId: string;
  groupName: string;
  role: GroupRole;
  joinedAt?: Timestamp | null;
}

export interface ExternalTaskRef {
  id: string;
  userId: string;
  groupId: string;
  groupName: string;
  taskId: string;
  grantedBy: string;
  createdAt?: Timestamp | null;
}

export interface WorkGroup {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GroupMember {
  uid: string;
  groupId: string;
  displayName: string;
  photoUrl: string;
  role: GroupRole;
  inviteCode: string;
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CompanionConnection {
  id: string;
  participants: [string, string];
  participantAName: string;
  participantBName: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface AssignablePerson {
  uid: string;
  displayName: string;
  photoUrl?: string;
  badge?: string;
  position?: string;
  email?: string;
  phone?: string;
}

export interface GtdContextItem {
  id: string;
  scope: 'personal' | 'group';
  ownerOrGroupId: string;
  name: string;
  description: string;
  creatorId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InitialSubtaskDraft {
  tempId: string;
  title: string;
  description: string;
  dueDate: string;
  assigneeId: string;
  assigneeName: string;
}

export type TagColor =
  | 'rose'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'sky'
  | 'violet'
  | 'teal'
  | 'orange'
  | 'pink'
  | 'slate';

export interface TaskTag {
  id: string;
  scope: TaskScope;
  ownerOrGroupId: string;
  name: string;
  color: TagColor;
  creatorId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const TAG_COLOR_META: Record<
  TagColor,
  {
    label: string;
    bg: string;
    text: string;
    border: string;
    dot: string;
    solidBg: string;
  }
> = {
  indigo: {
    label: 'Azul pizarra',
    bg: 'bg-[#EBF0F5] dark:bg-[#1E2A36]',
    text: 'text-[#39526A] dark:text-[#AFC9E0]',
    border: 'border-[#CFDCE8] dark:border-[#324658]',
    dot: 'bg-[#5A7A96]',
    solidBg: 'bg-[#5A7A96]',
  },
  emerald: {
    label: 'Salvia',
    bg: 'bg-[#E8F1EB] dark:bg-[#1D2E23]',
    text: 'text-[#34593F] dark:text-[#9FD3AD]',
    border: 'border-[#C7DEC9] dark:border-[#324C3A]',
    dot: 'bg-[#567A60]',
    solidBg: 'bg-[#567A60]',
  },
  amber: {
    label: 'Arena cálida',
    bg: 'bg-[#FAF3E5] dark:bg-[#2E2518]',
    text: 'text-[#7C5C29] dark:text-[#ECC788]',
    border: 'border-[#EADAB8] dark:border-[#524227]',
    dot: 'bg-[#C89E5D]',
    solidBg: 'bg-[#B98D49]',
  },
  rose: {
    label: 'Tomate coral',
    bg: 'bg-[#FCEEEB] dark:bg-[#321E1B]',
    text: 'text-[#9E3E2B] dark:text-[#F4B4A7]',
    border: 'border-[#F2CEC6] dark:border-[#5A322C]',
    dot: 'bg-[#D45B43]',
    solidBg: 'bg-[#D45B43]',
  },
  sky: {
    label: 'Niebla azul',
    bg: 'bg-[#EEF2F4] dark:bg-[#1D282E]',
    text: 'text-[#445C68] dark:text-[#B4CEDB]',
    border: 'border-[#D2DCE1] dark:border-[#32454E]',
    dot: 'bg-[#738A96]',
    solidBg: 'bg-[#637C89]',
  },
  violet: {
    label: 'Lavanda seca',
    bg: 'bg-[#F2EEF6] dark:bg-[#272131]',
    text: 'text-[#5A4771] dark:text-[#CFC0E4]',
    border: 'border-[#DDD4E8] dark:border-[#433853]',
    dot: 'bg-[#826D9C]',
    solidBg: 'bg-[#745F8F]',
  },
  teal: {
    label: 'Eucalipto',
    bg: 'bg-[#E8F2F0] dark:bg-[#1B2D2A]',
    text: 'text-[#2D5D56] dark:text-[#98D2C9]',
    border: 'border-[#C5DDD8] dark:border-[#304D48]',
    dot: 'bg-[#4B857C]',
    solidBg: 'bg-[#447A72]',
  },
  orange: {
    label: 'Terracota',
    bg: 'bg-[#FBF0E9] dark:bg-[#312219]',
    text: 'text-[#8C4D27] dark:text-[#F1B68F]',
    border: 'border-[#F0D5C3] dark:border-[#573A29]',
    dot: 'bg-[#C97542]',
    solidBg: 'bg-[#BA6735]',
  },
  pink: {
    label: 'Malva suave',
    bg: 'bg-[#F8EEF1] dark:bg-[#2F1F25]',
    text: 'text-[#7D4356] dark:text-[#E7B1C3]',
    border: 'border-[#EBD2DA] dark:border-[#543640]',
    dot: 'bg-[#B56D84]',
    solidBg: 'bg-[#A65F76]',
  },
  slate: {
    label: 'Piedra',
    bg: 'bg-[#EFECE4] dark:bg-[#252D27]',
    text: 'text-[#313932] dark:text-[#CED6CF]',
    border: 'border-[#D4CFC1] dark:border-[#3A463D]',
    dot: 'bg-[#5E675F]',
    solidBg: 'bg-[#4A534B]',
  },
};

export const STARTER_TAG_SUGGESTIONS: Array<{ name: string; color: TagColor }> = [
  { name: 'Administrativas', color: 'indigo' },
  { name: 'Depósito', color: 'amber' },
  { name: 'Horeca', color: 'emerald' },
  { name: 'Logística', color: 'sky' },
  { name: 'Comercial', color: 'rose' },
  { name: 'Finanzas', color: 'violet' },
];

export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export type RecurrenceCustomUnit = 'days' | 'weeks' | 'months' | 'years';

export interface TaskRecurrence {
  frequency: RecurrenceFrequency;
  interval: number;
  customUnit: RecurrenceCustomUnit;
  daysOfWeek: number[];
  endDate: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  quadrant: EisenhowerQuadrant;
  isUrgent: boolean;
  isImportant: boolean;
  status: TaskStatus;
  scope: TaskScope;
  groupId: string;
  creatorId: string;
  creatorName: string;
  assigneeId: string;
  assigneeName: string;
  dueDate: string;
  estimatedPomodoros: number;
  completedPomodoros: number;
  subtasksCount: number;
  completedSubtasksCount: number;
  commentsCount: number;
  attachmentsCount: number;
  googleEventId: string;
  completedAt: string;
  context?: string;
  isProject?: boolean;
  startDate?: string;
  startTime?: string;
  dependsOnTaskId?: string;
  tagIds?: string[];
  participantIds?: string[];
  recurrence?: TaskRecurrence;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InboxItem {
  id: string;
  userId: string;
  text: string;
  notes: string;
  source: 'manual' | 'gmail';
  emailSender: string;
  createdAt?: Timestamp | null;
}

export type AutomationTriggerType = 'status_changed' | 'quadrant_changed';
export type AutomationActionType =
  | 'notify_user'
  | 'notify_creator'
  | 'notify_leaders'
  | 'prompt_gmail';

export interface AutomationRule {
  id: string;
  scope: TaskScope;
  ownerOrGroupId: string;
  name: string;
  triggerType: AutomationTriggerType;
  triggerValue: string;
  actionType: AutomationActionType;
  targetUserId: string;
  targetUserName: string;
  enabled: boolean;
  creatorId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GmailPreviewMessage {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export const GTD_CONTEXTS = [
  { id: '', label: 'Sin contexto' },
  { id: '@oficina', label: '@oficina' },
  { id: '@compu', label: '@compu' },
  { id: '@reuniones', label: '@reuniones' },
  { id: '@llamadas', label: '@llamadas' },
  { id: '@casa', label: '@casa' },
  { id: '@recados', label: '@recados' },
];

export interface SubtaskItem {
  id: string;
  taskId: string;
  title: string;
  description?: string;
  dueDate?: string;
  completed: boolean;
  assigneeId: string;
  assigneeName: string;
  creatorId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface TaskAttachment {
  id: string;
  taskId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  kind: 'link' | 'file';
  uploaderId: string;
  uploaderName: string;
  createdAt?: Timestamp | null;
}

export interface PomodoroSession {
  id: string;
  userId: string;
  taskId: string;
  taskTitle: string;
  quadrant: EisenhowerQuadrant | 'none';
  groupId: string;
  durationMinutes: number;
  mode: PomodoroMode;
  dateKey: string;
  completedAt?: Timestamp | null;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderPhotoUrl: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface DirectChat {
  id: string;
  participants: [string, string];
  participantAName: string;
  participantBName: string;
  lastMessage: string;
  updatedAt?: Timestamp | null;
}

export interface DirectMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  taskId: string;
  groupId: string;
  createdAt?: Timestamp | null;
}

export interface GoogleCalendarListEntry {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole?: string;
  selected?: boolean;
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  status?: string;
  eventType?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType?: string;
      uri?: string;
      label?: string;
    }>;
  };
  attendees?: Array<{
    email: string;
    displayName?: string;
    responseStatus?: string;
    self?: boolean;
  }>;
  organizer?: {
    email?: string;
    displayName?: string;
    self?: boolean;
  };
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  htmlLink?: string;
  calendarId?: string;
  calendarName?: string;
  calendarColor?: string;
  canEdit?: boolean;
}

export interface AiSuggestedTask {
  title: string;
  description: string;
  quadrant: EisenhowerQuadrant;
  estimatedPomodoros: number;
  dueDate: string;
}

export interface AiReclassification {
  taskId: string;
  taskTitle: string;
  recommendedQuadrant: EisenhowerQuadrant;
  reason: string;
}

export interface AiAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedTasks?: AiSuggestedTask[];
  reclassifications?: AiReclassification[];
  timestamp: string;
}

export const QUADRANT_META: Record<
  EisenhowerQuadrant,
  {
    label: string;
    shortLabel: string;
    subtitle: string;
    urgent: boolean;
    important: boolean;
    accentText: string;
    accentBg: string;
    accentBorder: string;
    barColor: string;
  }
> = {
  do: {
    label: 'Hacer ahora',
    shortLabel: 'Q1 · Hacer',
    subtitle: 'Urgente e Importante',
    urgent: true,
    important: true,
    accentText: 'text-[#9E3E2B] dark:text-[#F4B4A7]',
    accentBg: 'bg-[#FCEEEB] dark:bg-[#321E1B]',
    accentBorder: 'border-[#F2CEC6] dark:border-[#5D332D]',
    barColor: '#D45B43',
  },
  schedule: {
    label: 'Planificar',
    shortLabel: 'Q2 · Planificar',
    subtitle: 'No Urgente e Importante',
    urgent: false,
    important: true,
    accentText: 'text-[#34593F] dark:text-[#9FD3AD]',
    accentBg: 'bg-[#E9F0EA] dark:bg-[#1D2E23]',
    accentBorder: 'border-[#C8D9CB] dark:border-[#324C3A]',
    barColor: '#567A60',
  },
  delegate: {
    label: 'Delegar',
    shortLabel: 'Q3 · Delegar',
    subtitle: 'Urgente y No Importante',
    urgent: true,
    important: false,
    accentText: 'text-[#7C5C29] dark:text-[#ECC788]',
    accentBg: 'bg-[#FAF3E5] dark:bg-[#2E2518]',
    accentBorder: 'border-[#EADAB8] dark:border-[#524227]',
    barColor: '#C89E5D',
  },
  eliminate: {
    label: 'Posponer / Eliminar',
    shortLabel: 'Q4 · Posponer',
    subtitle: 'No Urgente y No Importante',
    urgent: false,
    important: false,
    accentText: 'text-[#2E3730] dark:text-[#CED6CF]',
    accentBg: 'bg-[#EFECE4] dark:bg-[#252D27]',
    accentBorder: 'border-[#D4CFC1] dark:border-[#3A463D]',
    barColor: '#637A86',
  },
};

export const STATUS_META: Record<
  TaskStatus,
  { label: string; colorClass: string; bgClass: string; borderClass: string; barColor: string }
> = {
  pending: {
    label: 'Pendiente',
    colorClass: 'text-[#2E3730] dark:text-[#CED6CF]',
    bgClass: 'bg-[#EFECE4] dark:bg-[#252D27]',
    borderClass: 'border-[#D4CFC1] dark:border-[#3A463D]',
    barColor: '#757E74',
  },
  in_progress: {
    label: 'En progreso',
    colorClass: 'text-[#2B4350] dark:text-[#B4CEDB]',
    bgClass: 'bg-[#EEF2F4] dark:bg-[#1D282E]',
    borderClass: 'border-[#C8D4DA] dark:border-[#32454E]',
    barColor: '#5D7684',
  },
  in_review: {
    label: 'En revisión',
    colorClass: 'text-[#6A4C1E] dark:text-[#ECC788]',
    bgClass: 'bg-[#FAF3E5] dark:bg-[#2E2518]',
    borderClass: 'border-[#E6D2A8] dark:border-[#524227]',
    barColor: '#C29248',
  },
  completed: {
    label: 'Completada',
    colorClass: 'text-[#22462E] dark:text-[#9FD3AD]',
    bgClass: 'bg-[#E8F1EB] dark:bg-[#1D2E23]',
    borderClass: 'border-[#BBD6BE] dark:border-[#324C3A]',
    barColor: '#4E7358',
  },
  archived: {
    label: 'Archivada',
    colorClass: 'text-[#424B43] dark:text-[#AAB7AC]',
    bgClass: 'bg-[#F2EFE8] dark:bg-[#202722]',
    borderClass: 'border-[#D8D3C6] dark:border-[#344037]',
    barColor: '#8B9187',
  },
};

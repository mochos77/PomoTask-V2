import { useBackNavigation, type NavTab } from './hooks/useBackNavigation';
import { EisenhowerMatrixView, PomodoroView, MondayPlannerView, MessagingView, GroupsRolesView, AnalyticsHistoryView, AiAssistantView, GtdInboxView, AutomationsView } from './views';
import { useGoogleCalendar } from './hooks/useGoogleCalendar';
import { formatFirebaseAuthError } from './lib/authErrors';
import { type StoredPomodoroTimer, getPomoStorageKey, getTzStorageKey, readStoredPomodoro, writeStoredPomodoro } from './lib/timerStorage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  LayoutGrid,
  Timer,
  Kanban,
  MessageSquare,
  Users,
  BarChart3,
  Sparkles,
  Bell,
  LogOut,
  Plus,
  Menu,
  PanelLeftClose,
  X,
  CheckCheck,
  MailWarning,
  Pause,
  Play,
  Calendar,
  Inbox,
  CalendarDays,
  Workflow,
  Focus,
  Tag,
  Pencil,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  clearCachedGoogleToken,
  db,
  getCachedGoogleToken,
  handleFirestoreError,
  isAiAssistantAllowed,
  logoutAccount,
  OperationType,
  registerWithEmailAccount,
  resendVerificationEmail,
  signInWithEmailAccount,
  signInWithGoogleWorkspace,
  subscribeAuth,
} from './lib/firebase';
import {
  addCompanionConnection,
  addInboxCaptureItem,
  addTeammateToGroup,
  createAutomationRule,
  createCollaborator,
  createGtdContext,
  createTaskItem,
  createTaskTag,
  createWorkGroup,
  deleteAutomationRule,
  deleteCollaborator,
  deleteGtdContext,
  deleteInboxCaptureItem,
  deleteTaskItem,
  deleteTaskTag,
  duplicateTaskItem,
  ensureDirectChatThread,
  ensureUserProfileAndSettings,
  getAutomationRulesCollectionPath,
  getGtdContextsCollectionPath,
  getTagsCollectionPath,
  getTaskCollectionPath,
  importStarterGtdContexts,
  isCollaboratorId,
  joinGroupByInviteCode,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  moveTaskToWorkspace,
  recordPomodoroSession,
  removeCompanionConnection,
  removeMemberFromGroup,
  sendInAppNotification,
  setGlobalAdminRole,
  spawnNextRecurringTask,
  toggleAutomationRule,
  toggleSubtaskCompleted,
  updateCollaborator,
  updateGtdContext,
  updateMemberRoleInGroup,
  updateTaskItem,
  updateTaskTag,
  updateUserPrivateSettings,
  updateUserProfileInfo,
} from './lib/firestoreService';
import {
  buildBirthdayGreetingText,
  buildTaskReminderText,
  diffDateKeysDays,
  getBirthdayInfo,
  getCollaboratorFullName,
} from './lib/collaboratorUtils';
import { isActiveRecurrence, sanitizeRecurrence } from './lib/recurrence';
import {
  DEFAULT_TIMEZONE,
  getZonedDateParts,
  sanitizeStartTime,
  sanitizeTimeZone,
} from './lib/timeUtils';
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  playPomodoroChime,
  requestBrowserPushPermission,
  sendGmailNotification,
  triggerBrowserPushNotification,
  WorkspaceAuthError,
} from './lib/workspaceApi';
import {
  GTD_CONTEXTS,
  QUADRANT_META,
  STATUS_META,
  type ActivePomodoroState,
  type AiReclassification,
  type AiSuggestedTask,
  type AssignablePerson,
  type AutomationRule,
  type Collaborator,
  type CompanionConnection,
  type EisenhowerQuadrant,
  type ExternalTaskRef,
  type GoogleCalendarEvent,
  type GroupMember,
  type GroupRef,
  type GroupRole,
  type GtdContextItem,
  type InboxItem,
  type InitialSubtaskDraft,
  type NotificationItem,
  type PomodoroMode,
  type PomodoroSession,
  type SubtaskItem,
  type TagColor,
  type TaskItem,
  type TaskRecurrence,
  type TaskScope,
  type TaskStatus,
  type TaskTag,
  type UserPrivateSettings,
  type UserProfile,
  type WorkGroup,
} from './types/pomotask';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmDialog, type ConfirmDialogProps } from './components/ConfirmDialog';
import { TaskDetailDrawer, type AvatarLookupMap } from './components/TaskDetailDrawer';
import { TaskCreateModal, type TaskCreateInitialDraft } from './components/TaskCreateModal';
import { EmailComposeModal } from './components/EmailComposeModal';
import { WhatsAppComposeModal } from './components/WhatsAppComposeModal';
import {
  CollaboratorsView,
  type CollaboratorFormPayload,
} from './components/CollaboratorsView';
import { DeepWorkOverlay } from './components/DeepWorkOverlay';
import {
  GoogleCalendarView,
  getEventDateKeys,
  getEventMeetingUrl,
  isMeetingEvent,
} from './components/GoogleCalendarView';
import { UserAvatar } from './components/UserAvatar';
import { ProfileAvatarModal } from './components/ProfileAvatarModal';
import { TagManagerModal } from './components/TagManagerModal';
import { GtdContextManagerModal } from './components/GtdContextManagerModal';
import { DuplicateTaskModal } from './components/DuplicateTaskModal';
import { ThemeSelector } from './components/ThemeSelector';
import { useThemePreference } from './lib/theme';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'analytics', label: 'Inicio y Estadísticas', icon: BarChart3 },
  { id: 'inbox', label: 'Bandeja GTD', icon: Inbox },
  { id: 'eisenhower', label: 'Matriz Eisenhower', icon: LayoutGrid },
  { id: 'planner', label: 'Planificador', icon: Kanban },
  { id: 'gcalendar', label: 'Google Calendar', icon: CalendarDays },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'automations', label: 'Automatizaciones', icon: Workflow },
  { id: 'chat', label: 'Mensajería', icon: MessageSquare },
  { id: 'groups', label: 'Grupos y Roles', icon: Users },
  { id: 'collaborators', label: 'Colaboradores', icon: UserCheck },
  { id: 'assistant', label: 'Asistente IA', icon: Sparkles },
];

const DEFAULT_SETTINGS: UserPrivateSettings = {
  uid: '',
  email: '',
  pushEnabled: false,
  emailAlertsEnabled: true,
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  timeZone: DEFAULT_TIMEZONE,
};

export default function App() {
  const { preference: themePreference, setPreference: setThemePreference } = useThemePreference();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserPrivateSettings>(DEFAULT_SETTINGS);
  const [isGlobalAdmin, setIsGlobalAdmin] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('analytics');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);

  // Workspace scope: 'all', 'personal', or a specific groupId
  const [workspaceMode, setWorkspaceMode] = useState<'all' | 'personal' | string>('personal');
  const [groupRefs, setGroupRefs] = useState<GroupRef[]>([]);
  const [activeGroup, setActiveGroup] = useState<WorkGroup | null>(null);
  const [activeGroupMembers, setActiveGroupMembers] = useState<GroupMember[]>([]);
  const [allGroupTasksById, setAllGroupTasksById] = useState<Record<string, TaskItem[]>>({});
  const [allGroupMembersById, setAllGroupMembersById] = useState<Record<string, GroupMember[]>>({});
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);

  // Live domain collections
  const [workspaceTasks, setWorkspaceTasks] = useState<TaskItem[]>([]);
  const [sharedTasks, setSharedTasks] = useState<TaskItem[]>([]);
  const [externalTaskRefs, setExternalTaskRefs] = useState<ExternalTaskRef[]>([]);
  const [externalGroupTasksById, setExternalGroupTasksById] = useState<Record<string, TaskItem>>({});
  const externalTaskUnsubsRef = useRef<Map<string, () => void>>(new Map());
  const [subtasksByTaskId, setSubtasksByTaskId] = useState<Record<string, SubtaskItem[]>>({});
  const subtaskUnsubsRef = useRef<Map<string, () => void>>(new Map());
  const [connections, setConnections] = useState<CompanionConnection[]>([]);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [tags, setTags] = useState<TaskTag[]>([]);
  const [gtdContexts, setGtdContexts] = useState<GtdContextItem[]>([]);
  const [inboxItems, setInboxItems] = useState<InboxItem[]>([]);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>([]);
  const [pomodoroSessions, setPomodoroSessions] = useState<PomodoroSession[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const {
    googleEvents, setGoogleEvents, googleCalendars, needsCalendarListReconnect,
    isLoadingGoogleEvents, googleEventsError, setGoogleEventsError,
    handleRefreshGoogleEvents, resetCalendar,
  } = useGoogleCalendar(googleToken, setGoogleToken);

  // Selected task drawer, create modal, tag manager, GTD context manager & profile avatar studio
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createDefaultQuadrant, setCreateDefaultQuadrant] = useState<EisenhowerQuadrant>('do');
  const [createDefaultDate, setCreateDefaultDate] = useState('');
  const [createInitialDraft, setCreateInitialDraft] = useState<TaskCreateInitialDraft | null>(null);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [contextManagerOpen, setContextManagerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [duplicateTargetTask, setDuplicateTargetTask] = useState<TaskItem | null>(null);

  // Email modal & confirmation modal
  const [emailModal, setEmailModal] = useState<{
    open: boolean;
    to: string;
    subject: string;
    body: string;
  }>({ open: false, to: '', subject: '', body: '' });

  const [whatsAppModal, setWhatsAppModal] = useState<{
    open: boolean;
    recipientName: string;
    phone: string;
    message: string;
    contextLabel?: string;
  }>({ open: false, recipientName: '', phone: '', message: '' });

  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(
    null
  );
  const [toast, setToast] = useState<string | null>(null);

  // Pomodoro global timer state & Deep Work Mode
  const [pomoMode, setPomoMode] = useState<PomodoroMode>('work');
  const [pomoSecondsLeft, setPomoSecondsLeft] = useState(25 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoTaskId, setPomoTaskId] = useState<string | null>(null);
  const pomoEndsAtMsRef = useRef<number | null>(null);
  const pomoHydratedUidRef = useRef<string | null>(null);
  const [deepWorkActive, setDeepWorkActive] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  const deepWorkRef = useRef(false);
  useEffect(() => {
    deepWorkRef.current = deepWorkActive;
  }, [deepWorkActive]);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifsLoadedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    if (deepWorkRef.current) return;
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  // Order matches the visual stacking of dialogs.
  useBackNavigation(activeTab, setActiveTab, showToast, [
    !!confirmState?.open && (() => setConfirmState(null)),
    !!duplicateTargetTask && (() => setDuplicateTargetTask(null)),
    whatsAppModal.open && (() => setWhatsAppModal(prev => ({ ...prev, open: false }))),
    emailModal.open && (() => setEmailModal(prev => ({ ...prev, open: false }))),
    tagManagerOpen && (() => setTagManagerOpen(false)),
    contextManagerOpen && (() => setContextManagerOpen(false)),
    profileModalOpen && (() => setProfileModalOpen(false)),
    createModalOpen && (() => { setCreateModalOpen(false); setCreateInitialDraft(null); }),
    !!selectedTaskId && (() => setSelectedTaskId(null)),
    deepWorkActive && (() => setDeepWorkActive(false)),
    notifOpen && (() => setNotifOpen(false)),
    mobileMenuOpen && (() => setMobileMenuOpen(false)),
  ]);

  // Auth listener
  useEffect(() => {
    const unsub = subscribeAuth((signedInUser, token) => {
      setUser(signedInUser);
      setGoogleToken(token);
      setIsCheckingAuth(false);
    });
    return unsub;
  }, []);

  // Bootstrap user profile & private settings when signed in & verified
  useEffect(() => {
    if (!user) {
      setProfile(null);
      setSettings(DEFAULT_SETTINGS);
      setIsGlobalAdmin(false);
      setGroupRefs([]);
      setWorkspaceTasks([]);
      setSharedTasks([]);
      setExternalTaskRefs([]);
      setExternalGroupTasksById({});
      setAllGroupTasksById({});
      setAllGroupMembersById({});
      setSubtasksByTaskId({});
      setConnections([]);
      setCollaborators([]);
      setTags([]);
      setGtdContexts([]);
      setInboxItems([]);
      setAutomationRules([]);
      setPomodoroSessions([]);
      setNotifications([]);
      resetCalendar();
      pomoEndsAtMsRef.current = null;
      pomoHydratedUidRef.current = null;
      setPomoRunning(false);
      setPomoTaskId(null);
      return;
    }

    if (!user.emailVerified) {
      return;
    }

    // Hydrate Pomodoro state immediately so switching screens or reloading never loses active timer
    if (pomoHydratedUidRef.current !== user.uid) {
      const storedPomo = readStoredPomodoro(user.uid);
      pomoHydratedUidRef.current = user.uid;
      if (storedPomo) {
        setPomoMode(storedPomo.mode);
        setPomoTaskId(storedPomo.taskId);
        if (storedPomo.isRunning && storedPomo.endsAtMs) {
          const remaining = Math.max(0, Math.ceil((storedPomo.endsAtMs - Date.now()) / 1000));
          if (remaining > 0) {
            pomoEndsAtMsRef.current = storedPomo.endsAtMs;
            setPomoSecondsLeft(remaining);
            setPomoRunning(true);
          } else {
            pomoEndsAtMsRef.current = null;
            setPomoSecondsLeft(0);
            setPomoRunning(false);
          }
        } else {
          pomoEndsAtMsRef.current = null;
          setPomoSecondsLeft(storedPomo.secondsLeft);
          setPomoRunning(false);
        }
      }
    }

    let cancelled = false;
    void ensureUserProfileAndSettings(user)
      .then((res) => {
        if (cancelled) return;
        let localTz = '';
        if (typeof window !== 'undefined') {
          localTz = window.localStorage.getItem(getTzStorageKey(user.uid)) || '';
        }
        const resolvedTz = sanitizeTimeZone(res.settings.timeZone || localTz || DEFAULT_TIMEZONE);
        setProfile(res.profile);
        setSettings({ ...res.settings, timeZone: resolvedTz });
        setIsGlobalAdmin(res.isAdmin);
        const existingStored = readStoredPomodoro(user.uid);
        if (!existingStored) {
          setPomoSecondsLeft((prev) =>
            pomoRunning ? prev : res.settings.workMinutes * 60
          );
        }
      })
      .catch((err) => {
        console.error('Error al inicializar perfil:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [user, user?.emailVerified]);

  const uid = user?.uid;
  const emailVerified = Boolean(user?.emailVerified);
  const activeTimeZone = useMemo(() => {
    let localTz = '';
    if (uid && typeof window !== 'undefined') {
      localTz = window.localStorage.getItem(getTzStorageKey(uid)) || '';
    }
    return sanitizeTimeZone(settings.timeZone || localTz || DEFAULT_TIMEZONE);
  }, [settings.timeZone, uid]);

  // Keep Pomodoro timer synchronized across browser tabs & routes via storage events
  useEffect(() => {
    if (!uid || !emailVerified || typeof window === 'undefined') return;
    const key = getPomoStorageKey(uid);
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== key || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as StoredPomodoroTimer;
        setPomoMode(parsed.mode);
        setPomoTaskId(parsed.taskId || null);
        if (parsed.isRunning && parsed.endsAtMs) {
          const remaining = Math.max(0, Math.ceil((parsed.endsAtMs - Date.now()) / 1000));
          pomoEndsAtMsRef.current = remaining > 0 ? parsed.endsAtMs : null;
          setPomoSecondsLeft(remaining);
          setPomoRunning(remaining > 0);
        } else {
          pomoEndsAtMsRef.current = null;
          setPomoSecondsLeft(parsed.secondsLeft);
          setPomoRunning(false);
        }
      } catch {
        // Ignore malformed payloads
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [uid, emailVerified]);

  // Persist Pomodoro transitions into localStorage
  useEffect(() => {
    if (!uid || !emailVerified || pomoHydratedUidRef.current !== uid) return;
    writeStoredPomodoro(uid, {
      mode: pomoMode,
      taskId: pomoTaskId,
      isRunning: pomoRunning,
      secondsLeft: pomoSecondsLeft,
      endsAtMs: pomoRunning ? pomoEndsAtMsRef.current : null,
      updatedAtMs: Date.now(),
    });
  }, [uid, emailVerified, pomoMode, pomoTaskId, pomoRunning]);

  // Subscribe to user's groupRefs, pomodoroSessions, notifications, and public directory
  useEffect(() => {
    if (!uid || !emailVerified) return;

    const unsubGroups = onSnapshot(
      query(collection(db, 'users', uid, 'groupRefs'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as GroupRef);
        setGroupRefs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/groupRefs`)
    );

    const unsubSessions = onSnapshot(
      query(
        collection(db, 'users', uid, 'pomodoroSessions'),
        where('userId', '==', uid),
        limit(120)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PomodoroSession, 'id'>) }))
          .sort((a, b) => (b.completedAt?.toMillis() || 0) - (a.completedAt?.toMillis() || 0));
        setPomodoroSessions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/pomodoroSessions`)
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'users', uid, 'notifications'),
        where('recipientId', '==', uid),
        limit(40)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));

        if (initialNotifsLoadedRef.current && !deepWorkRef.current) {
          for (const item of list) {
            if (!item.read && !seenNotifIdsRef.current.has(item.id)) {
              triggerBrowserPushNotification(item.title, item.body);
            }
          }
        }
        list.forEach((item) => seenNotifIdsRef.current.add(item.id));
        initialNotifsLoadedRef.current = true;
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`)
    );

    const unsubInbox = onSnapshot(
      query(collection(db, 'users', uid, 'inbox'), where('userId', '==', uid), limit(80)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<InboxItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setInboxItems(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/inbox`)
    );

    const unsubDirectory = onSnapshot(
      query(collection(db, 'userProfiles'), where('isDiscoverable', '==', true), limit(80)),
      (snap) => {
        setDirectoryUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'userProfiles')
    );

    const unsubConnections = onSnapshot(
      query(collection(db, 'connections'), where('participants', 'array-contains', uid), limit(80)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CompanionConnection, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setConnections(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'connections')
    );

    const unsubSharedTasks = onSnapshot(
      query(collection(db, 'sharedTasks'), where('participantIds', 'array-contains', uid), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setSharedTasks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sharedTasks')
    );

    const unsubExternalRefs = onSnapshot(
      query(collection(db, 'users', uid, 'externalTaskRefs'), where('userId', '==', uid), limit(60)),
      (snap) => {
        setExternalTaskRefs(snap.docs.map((d) => d.data() as ExternalTaskRef));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/externalTaskRefs`)
    );

    const unsubCollaborators = onSnapshot(
      query(collection(db, 'users', uid, 'collaborators'), where('ownerId', '==', uid), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Collaborator, 'id'>) }))
          .sort((a, b) =>
            getCollaboratorFullName(a).localeCompare(getCollaboratorFullName(b), 'es')
          );
        setCollaborators(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/collaborators`)
    );

    return () => {
      unsubGroups();
      unsubSessions();
      unsubNotifs();
      unsubInbox();
      unsubDirectory();
      unsubConnections();
      unsubSharedTasks();
      unsubExternalRefs();
      unsubCollaborators();
    };
  }, [uid, emailVerified]);

  // Subscribe to active workspace tasks (personal/all OR active group)
  useEffect(() => {
    if (!uid || !emailVerified) return;

    const scope: 'personal' | 'group' =
      workspaceMode === 'personal' || workspaceMode === 'all' ? 'personal' : 'group';
    const ownerOrGroupId = scope === 'personal' ? uid : workspaceMode;
    const tasksPath = getTaskCollectionPath(scope, ownerOrGroupId);

    const q =
      scope === 'personal'
        ? query(collection(db, tasksPath), where('creatorId', '==', uid), limit(150))
        : query(collection(db, tasksPath), where('groupId', '==', ownerOrGroupId), limit(150));

    const unsubTasks = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setWorkspaceTasks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, tasksPath)
    );

    const rulesPath = getAutomationRulesCollectionPath(scope, ownerOrGroupId);
    const unsubRules = onSnapshot(
      query(collection(db, rulesPath), where('ownerOrGroupId', '==', ownerOrGroupId), limit(40)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AutomationRule, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setAutomationRules(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, rulesPath)
    );

    const tagsPath = getTagsCollectionPath(scope, ownerOrGroupId);
    const unsubTags = onSnapshot(
      query(collection(db, tagsPath), where('ownerOrGroupId', '==', ownerOrGroupId), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskTag, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setTags(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, tagsPath)
    );

    const contextsPath = getGtdContextsCollectionPath(scope, ownerOrGroupId);
    const unsubContexts = onSnapshot(
      query(collection(db, contextsPath), where('ownerOrGroupId', '==', ownerOrGroupId), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GtdContextItem, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setGtdContexts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, contextsPath)
    );

    if (scope === 'personal') {
      setActiveGroup(null);
      setActiveGroupMembers([]);
      return () => {
        unsubTasks();
        unsubRules();
        unsubTags();
        unsubContexts();
      };
    }

    const unsubGroupDoc = onSnapshot(
      doc(db, 'groups', ownerOrGroupId),
      (snap) => {
        if (snap.exists()) {
          setActiveGroup(snap.data() as WorkGroup);
        } else {
          setActiveGroup(null);
          setWorkspaceMode('personal');
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `groups/${ownerOrGroupId}`)
    );

    const unsubMembers = onSnapshot(
      query(
        collection(db, 'groups', ownerOrGroupId, 'members'),
        where('groupId', '==', ownerOrGroupId),
        limit(80)
      ),
      (snap) => {
        setActiveGroupMembers(snap.docs.map((d) => d.data() as GroupMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${ownerOrGroupId}/members`)
    );

    return () => {
      unsubTasks();
      unsubRules();
      unsubTags();
      unsubContexts();
      unsubGroupDoc();
      unsubMembers();
    };
  }, [uid, emailVerified, workspaceMode]);

  // Always subscribe to members of ALL user's groups so cross-group assignment works from any space
  useEffect(() => {
    if (!uid || !emailVerified || groupRefs.length === 0) {
      setAllGroupMembersById({});
      return;
    }

    const activeIds = new Set(groupRefs.map((g) => g.groupId));
    setAllGroupMembersById((prev) => {
      const next: Record<string, GroupMember[]> = {};
      for (const k of Object.keys(prev)) {
        if (activeIds.has(k)) next[k] = prev[k];
      }
      return next;
    });

    const unsubs: Array<() => void> = [];
    for (const grp of groupRefs) {
      const gid = grp.groupId;
      const membersPath = `groups/${gid}/members`;
      const unsubM = onSnapshot(
        query(collection(db, membersPath), where('groupId', '==', gid), limit(80)),
        (snap) => {
          const members = snap.docs.map((d) => d.data() as GroupMember);
          setAllGroupMembersById((prev) => ({ ...prev, [gid]: members }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, membersPath)
      );
      unsubs.push(unsubM);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [uid, emailVerified, groupRefs]);

  // Subscribe to ALL group tasks simultaneously only when workspaceMode === 'all'
  useEffect(() => {
    if (!uid || !emailVerified || workspaceMode !== 'all') {
      setAllGroupTasksById({});
      return;
    }

    const activeIds = new Set(groupRefs.map((g) => g.groupId));
    setAllGroupTasksById((prev) => {
      const next: Record<string, TaskItem[]> = {};
      for (const k of Object.keys(prev)) {
        if (activeIds.has(k)) next[k] = prev[k];
      }
      return next;
    });

    const unsubs: Array<() => void> = [];
    for (const grp of groupRefs) {
      const gid = grp.groupId;
      const tasksPath = getTaskCollectionPath('group', gid);
      const unsubT = onSnapshot(
        query(collection(db, tasksPath), where('groupId', '==', gid), limit(150)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
          setAllGroupTasksById((prev) => ({ ...prev, [gid]: list }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, tasksPath)
      );
      unsubs.push(unsubT);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [uid, emailVerified, workspaceMode, groupRefs]);

  // Subscribe to group tasks delegated to this user from groups they are not a member of
  const externalTaskRefsKey = useMemo(
    () =>
      externalTaskRefs
        .map((r) => `${r.groupId}:${r.taskId}`)
        .sort()
        .join('|'),
    [externalTaskRefs]
  );

  useEffect(() => {
    const map = externalTaskUnsubsRef.current;
    if (!uid || !emailVerified) {
      map.forEach((u) => u());
      map.clear();
      setExternalGroupTasksById({});
      return;
    }

    const activeKeys = new Set(externalTaskRefsKey ? externalTaskRefsKey.split('|') : []);
    for (const [key, unsub] of map.entries()) {
      if (!activeKeys.has(key)) {
        unsub();
        map.delete(key);
        const taskId = key.split(':')[1];
        if (taskId) {
          setExternalGroupTasksById((prev) => {
            if (!(taskId in prev)) return prev;
            const copy = { ...prev };
            delete copy[taskId];
            return copy;
          });
        }
      }
    }

    for (const key of activeKeys) {
      if (map.has(key)) continue;
      const [groupId, taskId] = key.split(':');
      if (!groupId || !taskId) continue;
      const taskRef = doc(db, 'groups', groupId, 'tasks', taskId);
      const unsub = onSnapshot(
        taskRef,
        (snap) => {
          if (snap.exists()) {
            const item = { id: snap.id, ...(snap.data() as Omit<TaskItem, 'id'>) };
            setExternalGroupTasksById((prev) => ({ ...prev, [taskId]: item }));
          } else {
            setExternalGroupTasksById((prev) => {
              if (!(taskId in prev)) return prev;
              const copy = { ...prev };
              delete copy[taskId];
              return copy;
            });
          }
        },
        () => {
          // Gracefully drop if external access was revoked or task removed
          setExternalGroupTasksById((prev) => {
            if (!(taskId in prev)) return prev;
            const copy = { ...prev };
            delete copy[taskId];
            return copy;
          });
        }
      );
      map.set(key, unsub);
    }
  }, [uid, emailVerified, externalTaskRefsKey]);

  useEffect(() => {
    const map = externalTaskUnsubsRef.current;
    return () => {
      map.forEach((u) => u());
      map.clear();
    };
  }, []);

  // Merge personal tasks + bidirectional shared companion tasks + externally delegated group tasks (+ all groups when in "Todos")
  const tasks = useMemo<TaskItem[]>(() => {
    if (workspaceMode !== 'personal' && workspaceMode !== 'all') return workspaceTasks;
    const byId = new Map<string, TaskItem>();
    for (const t of workspaceTasks) byId.set(t.id, t);
    for (const t of sharedTasks) byId.set(t.id, t);
    for (const t of Object.values(externalGroupTasksById)) byId.set(t.id, t);
    if (workspaceMode === 'all') {
      for (const groupList of Object.values(allGroupTasksById)) {
        for (const t of groupList) byId.set(t.id, t);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
    );
  }, [workspaceMode, workspaceTasks, sharedTasks, externalGroupTasksById, allGroupTasksById]);

  // All Google Calendar event IDs already converted into any PomoTask task (prevents duplicates across views & refreshes)
  const linkedGoogleEventIds = useMemo(() => {
    const ids = new Set<string>();
    const collect = (list: TaskItem[]) => {
      for (const t of list) {
        if (t.googleEventId) ids.add(t.googleEventId);
      }
    };
    collect(workspaceTasks);
    collect(sharedTasks);
    collect(Object.values(externalGroupTasksById));
    for (const grpList of Object.values(allGroupTasksById)) collect(grpList);
    return ids;
  }, [workspaceTasks, sharedTasks, externalGroupTasksById, allGroupTasksById]);

  const visibleGoogleEvents = useMemo(
    () => googleEvents.filter((ev) => !linkedGoogleEventIds.has(ev.id)),
    [googleEvents, linkedGoogleEventIds]
  );

  // Live subtasks subscription for visible tasks that have subtasks (quota-friendly, stable diff)
  const tasksWithSubtasksKey = useMemo(() => {
    return tasks
      .filter((t) => (t.subtasksCount || 0) > 0)
      .slice(0, 60)
      .map((t) => `${t.scope}:${t.scope === 'group' ? t.groupId : t.creatorId}:${t.id}`)
      .sort()
      .join('|');
  }, [tasks]);

  useEffect(() => {
    const map = subtaskUnsubsRef.current;
    if (!uid || !emailVerified) {
      map.forEach((unsub) => unsub());
      map.clear();
      setSubtasksByTaskId({});
      return;
    }

    const activeKeys = new Set(tasksWithSubtasksKey ? tasksWithSubtasksKey.split('|') : []);

    // Remove stale listeners
    for (const [key, unsub] of map.entries()) {
      if (!activeKeys.has(key)) {
        unsub();
        map.delete(key);
        const taskId = key.split(':')[2];
        if (taskId) {
          setSubtasksByTaskId((prev) => {
            if (!(taskId in prev)) return prev;
            const copy = { ...prev };
            delete copy[taskId];
            return copy;
          });
        }
      }
    }

    // Add new listeners
    for (const key of activeKeys) {
      if (map.has(key)) continue;
      const parts = key.split(':');
      const scope = parts[0] as TaskScope;
      const ownerOrGroupId = parts[1];
      const taskId = parts[2];
      if (!scope || !ownerOrGroupId || !taskId) continue;

      const subPath = `${getTaskCollectionPath(scope, ownerOrGroupId)}/${taskId}/subtasks`;
      const unsub = onSnapshot(
        query(collection(db, subPath), where('taskId', '==', taskId), limit(50)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<SubtaskItem, 'id'>) }))
            .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
          setSubtasksByTaskId((prev) => ({ ...prev, [taskId]: list }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, subPath)
      );
      map.set(key, unsub);
    }
  }, [uid, emailVerified, tasksWithSubtasksKey]);

  useEffect(() => {
    const map = subtaskUnsubsRef.current;
    return () => {
      map.forEach((unsub) => unsub());
      map.clear();
    };
  }, []);

  const canUseAi = isAiAssistantAllowed(user?.email);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.id !== 'assistant' || canUseAi),
    [canUseAi]
  );

  useEffect(() => {
    if (activeTab === 'assistant' && !canUseAi) {
      setActiveTab('analytics');
    }
  }, [activeTab, canUseAi]);

  const currentUserName =
    profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Usuario';
  const currentUserPhoto = profile?.photoUrl || user?.photoURL || '';
  const workspaceScope: 'personal' | 'group' =
    workspaceMode === 'personal' || workspaceMode === 'all' ? 'personal' : 'group';
  const currentScope: TaskScope = workspaceScope;
  const currentWorkspaceName =
    workspaceMode === 'all'
      ? 'Todos los espacios'
      : workspaceMode === 'personal'
        ? 'Espacio Personal'
        : activeGroup?.name ||
          groupRefs.find((g) => g.groupId === workspaceMode)?.groupName ||
          'Grupo';

  const groupNameById = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const grp of groupRefs) {
      map[grp.groupId] = grp.groupName;
    }
    for (const ref of externalTaskRefs) {
      if (!map[ref.groupId]) {
        map[ref.groupId] = ref.groupName || 'Grupo';
      }
    }
    return map;
  }, [groupRefs, externalTaskRefs]);

  const companionUids = useMemo<string[]>(() => {
    if (!uid) return [];
    const list: string[] = [];
    for (const conn of connections) {
      const peer = conn.participants.find((p) => p !== uid);
      if (peer) list.push(peer);
    }
    return list;
  }, [connections, uid]);

  const groupRoleById = useMemo<Record<string, GroupRole>>(() => {
    const map: Record<string, GroupRole> = {};
    for (const grp of groupRefs) {
      map[grp.groupId] = grp.role;
    }
    return map;
  }, [groupRefs]);

  const currentGroupRole = activeGroupMembers.find((m) => m.uid === uid)?.role;
  const canManageAssignments =
    isGlobalAdmin || currentScope === 'personal' || currentGroupRole === 'leader';

  const avatarMap = useMemo<AvatarLookupMap>(() => {
    const map: AvatarLookupMap = {};
    for (const conn of connections) {
      const [uidA, uidB] = conn.participants;
      if (uidA && !map[uidA]) {
        map[uidA] = { displayName: conn.participantAName, photoUrl: '' };
      }
      if (uidB && !map[uidB]) {
        map[uidB] = { displayName: conn.participantBName, photoUrl: '' };
      }
    }
    for (const u of directoryUsers) {
      map[u.uid] = { displayName: u.displayName, photoUrl: u.photoUrl || '' };
    }
    const mergedGroupMembers = [
      ...activeGroupMembers,
      ...Object.values(allGroupMembersById).flat(),
    ];
    for (const m of mergedGroupMembers) {
      const existing = map[m.uid];
      map[m.uid] = {
        displayName: existing?.displayName || m.displayName,
        photoUrl: existing?.photoUrl || m.photoUrl || '',
      };
    }
    for (const col of collaborators) {
      map[col.id] = {
        displayName: getCollaboratorFullName(col),
        photoUrl: '',
      };
    }
    if (uid) {
      map[uid] = {
        displayName: currentUserName,
        photoUrl: currentUserPhoto,
      };
    }
    return map;
  }, [
    connections,
    collaborators,
    directoryUsers,
    activeGroupMembers,
    allGroupMembersById,
    uid,
    currentUserName,
    currentUserPhoto,
  ]);

  // People eligible to receive delegated tasks & subtasks in any workspace
  // Always includes members across all groups, connected companions, PomoTask directory users, and custom collaborators
  const assignablePeople = useMemo<AssignablePerson[]>(() => {
    if (!uid) return [];
    const list: AssignablePerson[] = [];
    const seen = new Set<string>();

    const addPerson = (person: AssignablePerson) => {
      if (!person.uid || seen.has(person.uid)) return;
      seen.add(person.uid);
      list.push(person);
    };

    // Current user is always first
    addPerson({
      uid,
      displayName: currentUserName,
      photoUrl: currentUserPhoto,
      badge: 'Vos',
    });

    if (workspaceScope === 'group') {
      for (const m of activeGroupMembers) {
        addPerson({
          uid: m.uid,
          displayName: avatarMap[m.uid]?.displayName || m.displayName,
          photoUrl: avatarMap[m.uid]?.photoUrl || m.photoUrl || '',
          badge: m.role === 'leader' ? 'Jefe' : 'Equipo',
        });
      }
    }

    // Include members across ALL groups regardless of the active workspaceMode
    for (const [gid, members] of Object.entries(allGroupMembersById)) {
      if (workspaceScope === 'group' && gid === workspaceMode) continue;
      const gName = groupNameById[gid];
      for (const m of members) {
        addPerson({
          uid: m.uid,
          displayName: avatarMap[m.uid]?.displayName || m.displayName,
          photoUrl: avatarMap[m.uid]?.photoUrl || m.photoUrl || '',
          badge: gName
            ? `${m.role === 'leader' ? 'Jefe' : 'Equipo'} · ${gName}`
            : m.role === 'leader'
              ? 'Jefe'
              : 'Equipo',
        });
      }
    }

    // Always include ALL connected companions so tasks & subtasks can be assigned across groups
    for (const conn of connections) {
      const peerUid = conn.participants.find((p) => p !== uid);
      if (!peerUid) continue;
      const fallbackName =
        conn.participants[0] === peerUid ? conn.participantAName : conn.participantBName;
      addPerson({
        uid: peerUid,
        displayName: avatarMap[peerUid]?.displayName || fallbackName,
        photoUrl: avatarMap[peerUid]?.photoUrl || '',
        badge: 'Compañero',
      });
    }

    // Always include discoverable registered PomoTask users independently of group membership
    for (const dirUser of directoryUsers) {
      addPerson({
        uid: dirUser.uid,
        displayName: avatarMap[dirUser.uid]?.displayName || dirUser.displayName,
        photoUrl: avatarMap[dirUser.uid]?.photoUrl || dirUser.photoUrl || '',
        badge: 'Usuario PomoTask',
      });
    }

    // Always include custom collaborators (no account/connection required)
    for (const col of collaborators) {
      addPerson({
        uid: col.id,
        displayName: getCollaboratorFullName(col),
        photoUrl: '',
        badge: col.position || 'Colaborador',
        position: col.position,
        email: col.email,
        phone: col.phone,
      });
    }

    return list;
  }, [
    uid,
    currentUserName,
    currentUserPhoto,
    workspaceScope,
    workspaceMode,
    activeGroupMembers,
    allGroupMembersById,
    groupNameById,
    connections,
    directoryUsers,
    collaborators,
    avatarMap,
  ]);

  // Custom GTD contexts (falls back to default GTD_CONTEXTS if user hasn't customized yet)
  const gtdContextOptions = useMemo<Array<{ id: string; label: string }>>(() => {
    if (gtdContexts.length === 0) return GTD_CONTEXTS;
    return [
      { id: '', label: 'Sin contexto' },
      ...gtdContexts.map((ctx) => ({ id: ctx.name, label: ctx.name })),
    ];
  }, [gtdContexts]);

  const promotingTaskIdsRef = useRef<Set<string>>(new Set());
  const lastSelectedTaskRef = useRef<TaskItem | null>(null);

  const selectedTask = useMemo(() => {
    if (!selectedTaskId) {
      lastSelectedTaskRef.current = null;
      return null;
    }
    const found = tasks.find((t) => t.id === selectedTaskId) || null;
    if (found) {
      lastSelectedTaskRef.current = found;
      return found;
    }
    if (promotingTaskIdsRef.current.has(selectedTaskId) && lastSelectedTaskRef.current?.id === selectedTaskId) {
      return lastSelectedTaskRef.current;
    }
    lastSelectedTaskRef.current = null;
    return null;
  }, [tasks, selectedTaskId]);

  // Scope-aware assignable people & permissions for TaskDetailDrawer (always exposes every group member, companion, user, and collaborator)
  const drawerAssignablePeople = useMemo<AssignablePerson[]>(() => {
    if (!uid || !selectedTask) return assignablePeople;
    const baseList: AssignablePerson[] = [];
    const seen = new Set<string>();
    const push = (p: AssignablePerson) => {
      if (!p.uid || seen.has(p.uid)) return;
      seen.add(p.uid);
      baseList.push(p);
    };

    push({ uid, displayName: currentUserName, photoUrl: currentUserPhoto, badge: 'Vos' });

    if (selectedTask.scope === 'group' && selectedTask.groupId) {
      const grpMembers = allGroupMembersById[selectedTask.groupId] || [];
      for (const m of grpMembers) {
        push({
          uid: m.uid,
          displayName: avatarMap[m.uid]?.displayName || m.displayName,
          photoUrl: avatarMap[m.uid]?.photoUrl || m.photoUrl || '',
          badge: m.role === 'leader' ? 'Jefe' : 'Equipo',
        });
      }
    }

    for (const person of assignablePeople) {
      push(person);
    }

    if (selectedTask.scope === 'shared' && selectedTask.participantIds?.length) {
      for (const pUid of selectedTask.participantIds) {
        push({
          uid: pUid,
          displayName:
            avatarMap[pUid]?.displayName ||
            (pUid === selectedTask.creatorId ? selectedTask.creatorName : selectedTask.assigneeName) ||
            'Participante',
          photoUrl: avatarMap[pUid]?.photoUrl || '',
          badge: 'Compartida',
        });
      }
    }

    return baseList;
  }, [
    uid,
    selectedTask,
    allGroupMembersById,
    assignablePeople,
    currentUserName,
    currentUserPhoto,
    avatarMap,
  ]);

  const drawerCanManageAssignments = useMemo(() => {
    if (!selectedTask) return canManageAssignments;
    if (isGlobalAdmin) return true;
    if (selectedTask.scope === 'group' && selectedTask.groupId) {
      return (
        Boolean(groupRoleById[selectedTask.groupId]) ||
        selectedTask.creatorId === uid ||
        selectedTask.assigneeId === uid
      );
    }
    return true;
  }, [selectedTask, canManageAssignments, isGlobalAdmin, groupRoleById, uid]);

  const pomoTask = useMemo(
    () => tasks.find((t) => t.id === pomoTaskId) || null,
    [tasks, pomoTaskId]
  );

  const getModeDurationMinutes = useCallback(
    (m: PomodoroMode) => {
      if (m === 'work') return settings.workMinutes || 25;
      if (m === 'short_break') return settings.shortBreakMinutes || 5;
      return settings.longBreakMinutes || 15;
    },
    [settings.workMinutes, settings.shortBreakMinutes, settings.longBreakMinutes]
  );

  const completePomodoroCycle = useCallback(async () => {
    pomoEndsAtMsRef.current = null;
    setPomoRunning(false);
    playPomodoroChime();
    const duration = getModeDurationMinutes(pomoMode);

    if (uid && emailVerified) {
      await recordPomodoroSession({
        userId: uid,
        task: pomoTask,
        durationMinutes: duration,
        mode: pomoMode,
      });
    }

    const notifTitle =
      pomoMode === 'work' ? 'Pomodoro completado' : 'Descanso finalizado';
    const notifBody =
      pomoMode === 'work'
        ? `Completaste ${duration} min de enfoque${pomoTask ? ` en "${pomoTask.title}"` : ''}.`
        : 'Es momento de volver al siguiente bloque de enfoque.';

    if (settings.pushEnabled) {
      triggerBrowserPushNotification(notifTitle, notifBody);
    }
    showToast(`${notifTitle}: ${notifBody}`);

    const nextMode: PomodoroMode = pomoMode === 'work' ? 'short_break' : 'work';
    const nextSeconds = getModeDurationMinutes(nextMode) * 60;
    setPomoMode(nextMode);
    setPomoSecondsLeft(nextSeconds);
    if (uid && emailVerified) {
      writeStoredPomodoro(uid, {
        mode: nextMode,
        taskId: pomoTaskId,
        isRunning: false,
        secondsLeft: nextSeconds,
        endsAtMs: null,
        updatedAtMs: Date.now(),
      });
    }
  }, [uid, emailVerified, pomoMode, pomoTask, pomoTaskId, getModeDurationMinutes, settings.pushEnabled, showToast]);

  // Accurate wall-clock Pomodoro tick effect (unaffected by view changes or tab backgrounding)
  useEffect(() => {
    if (!pomoRunning) return;
    if (!pomoEndsAtMsRef.current) {
      pomoEndsAtMsRef.current = Date.now() + pomoSecondsLeft * 1000;
    }
    const interval = window.setInterval(() => {
      const endsAt = pomoEndsAtMsRef.current;
      if (!endsAt) return;
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setPomoSecondsLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        void completePomodoroCycle();
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [pomoRunning, completePomodoroCycle]);

  // Auth handlers
  const handleGoogleSignIn = async () => {
    setIsAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setUser(res.user);
      setGoogleToken(res.accessToken);
      if (res.accessToken) {
        void handleRefreshGoogleEvents(new Date());
      }
    } catch (err) {
      setAuthNotice(formatFirebaseAuthError(err));
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setIsAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const u = await signInWithEmailAccount(email, password);
      setUser(u);
    } catch (err) {
      setAuthNotice(formatFirebaseAuthError(err));
      throw err;
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleEmailRegister = async (email: string, password: string, displayName: string) => {
    setIsAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const u = await registerWithEmailAccount(email, password, displayName);
      setUser(u);
    } catch (err) {
      setAuthNotice(formatFirebaseAuthError(err));
      throw err;
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleReconnectGoogle = async () => {
    try {
      const res = await signInWithGoogleWorkspace();
      setUser(res.user);
      setGoogleToken(res.accessToken);
      setGoogleEventsError(null);
      showToast('Google Calendar y Gmail conectados correctamente.');
      if (res.accessToken) {
        void handleRefreshGoogleEvents(new Date());
      }
    } catch (err) {
      showToast(formatFirebaseAuthError(err));
    }
  };

  // Mandatory confirmed Google Calendar Sync
  const requestSyncTaskToGoogleCalendar = (task: TaskItem) => {
    const token = googleToken || getCachedGoogleToken();
    if (!token) {
      showToast('Conectá tu cuenta con Google primero para agendar en Google Calendar.');
      void handleReconnectGoogle();
      return;
    }
    const targetDate =
      task.dueDate || getZonedDateParts(new Date(), activeTimeZone).dateKey;
    const targetStartTime = sanitizeStartTime(task.startTime) || '09:00';
    const estMinutes = Math.max(25, task.estimatedPomodoros * (settings.workMinutes || 25));

    setConfirmState({
      open: true,
      title: 'Confirmar creación de evento en Google Calendar',
      description:
        'Se creará un nuevo evento en tu calendario principal de Google Calendar con recordatorios configurados:',
      details: [
        `Evento: [Pomotask] ${task.title}`,
        `Fecha: ${targetDate} (${targetStartTime} · ${estMinutes} min)`,
        `Cuadrante: ${QUADRANT_META[task.quadrant].label} (${QUADRANT_META[task.quadrant].subtitle})`,
      ],
      confirmLabel: 'Crear evento en Google Calendar',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          const created = await createGoogleCalendarEvent(token, {
            summary: `[Pomotask] ${task.title}`,
            description: `${task.description || 'Tarea gestionada en Pomotask'}\n\nCuadrante Eisenhower: ${QUADRANT_META[task.quadrant].label}\nPomodoros estimados: ${task.estimatedPomodoros}`,
            dateStr: targetDate,
            startTime: targetStartTime,
            durationMinutes: estMinutes,
            timeZone: activeTimeZone,
          });
          await updateTaskItem(task, { googleEventId: created.id });
          setGoogleEvents((prev) => [...prev, created]);
          showToast('Evento agendado en Google Calendar.');
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearCachedGoogleToken();
            setGoogleToken(null);
          }
          showToast(err instanceof Error ? err.message : 'Error al sincronizar con Google Calendar.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  // Mandatory confirmed custom Google Calendar Event / Meeting creation
  const requestCreateGoogleCalendarEvent = (draft: {
    summary: string;
    description: string;
    dateStr: string;
    startTime: string;
    durationMinutes: number;
    calendarId?: string;
    location?: string;
    attendeesEmails?: string[];
    addGoogleMeet?: boolean;
  }) => {
    const token = googleToken || getCachedGoogleToken();
    if (!token) {
      showToast('Conectá tu cuenta de Google primero para crear eventos en Google Calendar.');
      void handleReconnectGoogle();
      return;
    }
    const calName =
      googleCalendars.find((c) => c.id === draft.calendarId)?.summary || 'Calendario principal';
    setConfirmState({
      open: true,
      title: 'Confirmar nuevo evento en Google Calendar',
      description: 'Se creará el siguiente evento en tu cuenta de Google Calendar:',
      details: [
        `Evento: ${draft.summary}`,
        `Calendario: ${calName}`,
        `Fecha y hora: ${draft.dateStr} · ${draft.startTime} (${draft.durationMinutes} min)`,
        ...(draft.location ? [`Ubicación: ${draft.location}`] : []),
        ...(draft.attendeesEmails && draft.attendeesEmails.length > 0
          ? [`Invitados: ${draft.attendeesEmails.join(', ')}`]
          : []),
        ...(draft.addGoogleMeet ? ['Videollamada: se generará enlace de Google Meet'] : []),
        ...(draft.description ? [`Notas: ${draft.description.slice(0, 120)}`] : []),
      ],
      confirmLabel: 'Crear evento',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          const created = await createGoogleCalendarEvent(token, {
            ...draft,
            timeZone: activeTimeZone,
          });
          setGoogleEvents((prev) => [...prev, created]);
          showToast('Evento creado en Google Calendar.');
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearCachedGoogleToken();
            setGoogleToken(null);
          }
          showToast(err instanceof Error ? err.message : 'No se pudo crear el evento.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  // Mandatory confirmed Google Calendar Event deletion
  const requestDeleteGoogleCalendarEvent = (ev: GoogleCalendarEvent) => {
    const token = googleToken || getCachedGoogleToken();
    if (!token) {
      void handleReconnectGoogle();
      return;
    }
    setConfirmState({
      open: true,
      title: 'Eliminar evento de Google Calendar',
      description: `¿Confirmás eliminar permanentemente "${ev.summary || '(Sin título)'}" de ${
        ev.calendarName || 'tu Google Calendar'
      }?`,
      confirmLabel: 'Eliminar evento',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          await deleteGoogleCalendarEvent(token, ev.id, ev.calendarId || 'primary');
          setGoogleEvents((prev) =>
            prev.filter((item) => !(item.id === ev.id && item.calendarId === ev.calendarId))
          );
          showToast('Evento eliminado de Google Calendar.');
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearCachedGoogleToken();
            setGoogleToken(null);
          }
          showToast(err instanceof Error ? err.message : 'No se pudo eliminar el evento.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  // Mandatory confirmed Time Blocking for a PomoTask task
  const requestTimeBlockTask = (
    task: TaskItem,
    slot: { dateStr: string; startTime: string; durationMinutes: number }
  ) => {
    const token = googleToken || getCachedGoogleToken();
    if (!token) {
      showToast('Conectá tu cuenta de Google para reservar bloques de tiempo en Calendar.');
      void handleReconnectGoogle();
      return;
    }
    setConfirmState({
      open: true,
      title: 'Confirmar Time Blocking en Google Calendar',
      description: 'Se reservará este bloque de trabajo enfocado en tu calendario principal:',
      details: [
        `Bloque: [Time Block] ${task.title}`,
        `Horario: ${slot.dateStr} a las ${slot.startTime} (${slot.durationMinutes} min)`,
        `Prioridad: ${QUADRANT_META[task.quadrant].label}`,
      ],
      confirmLabel: 'Reservar bloque',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          const created = await createGoogleCalendarEvent(token, {
            summary: `[Time Block] ${task.title}`,
            description: `${task.description || 'Bloque de enfoque reservado desde PomoTask'}\n\nCuadrante: ${QUADRANT_META[task.quadrant].label}${task.context ? `\nContexto: ${task.context}` : ''}`,
            dateStr: slot.dateStr,
            startTime: slot.startTime,
            durationMinutes: slot.durationMinutes,
            timeZone: activeTimeZone,
          });
          await updateTaskItem(task, { googleEventId: created.id });
          setGoogleEvents((prev) => [...prev, created]);
          showToast(`Bloque reservado para "${task.title}" en Google Calendar.`);
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearCachedGoogleToken();
            setGoogleToken(null);
          }
          showToast(err instanceof Error ? err.message : 'No se pudo reservar el bloque.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  // Invite external user via Gmail (pre-fills compose modal -> flows through ConfirmDialog)
  const requestSendInviteEmail = (email: string, groupName: string, inviteCode: string) => {
    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    setEmailModal({
      open: true,
      to: email,
      subject: `[PomoTask] Te invitaron al equipo "${groupName}"`,
      body: `Hola,\n\n${currentUserName} te invitó a sumarte al grupo de trabajo "${groupName}" en PomoTask.\n\n1. Ingresá a PomoTask: ${appOrigin}\n2. Creá tu cuenta o iniciá sesión con Google.\n3. En la sección "Grupos y Roles", pegá este código de invitación:\n\n   ${inviteCode}\n\n¡Te esperamos en el equipo!`,
    });
  };

  const todayBirthdayCount = useMemo(() => {
    const todayKey = getZonedDateParts(new Date(), activeTimeZone).dateKey;
    return collaborators.filter((c) => getBirthdayInfo(c.birthDate, todayKey)?.isToday).length;
  }, [collaborators, activeTimeZone]);

  const resolveCollaboratorForTask = useCallback(
    (task: TaskItem, explicitCol?: Collaborator): Collaborator | undefined => {
      if (explicitCol) return explicitCol;
      if (isCollaboratorId(task.assigneeId)) {
        const direct = collaborators.find((c) => c.id === task.assigneeId);
        if (direct) return direct;
      }
      const subs = subtasksByTaskId[task.id] || [];
      for (const sub of subs) {
        if (isCollaboratorId(sub.assigneeId)) {
          const found = collaborators.find((c) => c.id === sub.assigneeId);
          if (found) return found;
        }
      }
      return undefined;
    },
    [collaborators, subtasksByTaskId]
  );

  // Open Email Composer -> Mandatory Confirmed Gmail Send
  const openEmailForTask = (task: TaskItem, explicitCol?: Collaborator) => {
    const col = resolveCollaboratorForTask(task, explicitCol);
    const recipientName = col ? getCollaboratorFullName(col) : task.assigneeName || 'equipo';
    const todayKey = getZonedDateParts(new Date(), activeTimeZone).dateKey;
    const daysUntilDue = task.dueDate ? diffDateKeysDays(todayKey, task.dueDate) : undefined;
    const workspaceLabel =
      task.scope === 'group' && task.groupId
        ? groupNameById[task.groupId] || currentWorkspaceName
        : currentWorkspaceName;
    setEmailModal({
      open: true,
      to: col?.email?.trim() || user?.email || '',
      subject: `[PomoTask] Recordatorio: ${task.title}`,
      body: buildTaskReminderText({
        recipientName,
        task,
        workspaceName: workspaceLabel,
        daysUntilDue,
      }),
    });
  };

  const openWhatsAppForTask = (task: TaskItem, explicitCol?: Collaborator) => {
    const col = resolveCollaboratorForTask(task, explicitCol);
    const recipientName = col ? getCollaboratorFullName(col) : task.assigneeName || 'equipo';
    const todayKey = getZonedDateParts(new Date(), activeTimeZone).dateKey;
    const daysUntilDue = task.dueDate ? diffDateKeysDays(todayKey, task.dueDate) : undefined;
    const workspaceLabel =
      task.scope === 'group' && task.groupId
        ? groupNameById[task.groupId] || currentWorkspaceName
        : currentWorkspaceName;
    setWhatsAppModal({
      open: true,
      recipientName,
      phone: col?.phone || '',
      contextLabel: `Recordatorio de tarea · ${recipientName}`,
      message: buildTaskReminderText({
        recipientName,
        task,
        workspaceName: workspaceLabel,
        daysUntilDue,
      }),
    });
  };

  const openEmailForCollaborator = (col: Collaborator) => {
    const fullName = getCollaboratorFullName(col);
    const pendingTasks = tasks.filter(
      (t) =>
        t.assigneeId === col.id &&
        t.status !== 'completed' &&
        t.status !== 'archived'
    );
    const taskListText =
      pendingTasks.length > 0
        ? `\n\nTareas pendientes asignadas:\n${pendingTasks
            .map((t) => `- ${t.title}${t.dueDate ? ` (Entrega: ${t.dueDate})` : ''}`)
            .join('\n')}`
        : '';
    setEmailModal({
      open: true,
      to: col.email || '',
      subject: `[PomoTask] Seguimiento de pendientes · ${fullName}`,
      body: `Hola ${col.firstName || fullName},\n\nTe escribo para hacer seguimiento de nuestras tareas en curso.${taskListText}\n\nSaludos,\n${currentUserName}`,
    });
  };

  const openWhatsAppForCollaborator = (col: Collaborator) => {
    const fullName = getCollaboratorFullName(col);
    const pendingTasks = tasks.filter(
      (t) =>
        t.assigneeId === col.id &&
        t.status !== 'completed' &&
        t.status !== 'archived'
    );
    const taskListText =
      pendingTasks.length > 0
        ? `\n\nPendientes:\n${pendingTasks
            .map((t) => `• ${t.title}${t.dueDate ? ` (${t.dueDate})` : ''}`)
            .join('\n')}`
        : '';
    setWhatsAppModal({
      open: true,
      recipientName: fullName,
      phone: col.phone || '',
      contextLabel: `Mensaje directo a ${fullName}`,
      message: `Hola ${col.firstName || fullName}, ¿cómo estás? Te escribo por seguimiento desde PomoTask.${taskListText}`,
    });
  };

  const openBirthdayEmail = (col: Collaborator) => {
    const fullName = getCollaboratorFullName(col);
    setEmailModal({
      open: true,
      to: col.email || '',
      subject: `¡Feliz cumpleaños, ${col.firstName || fullName}!`,
      body: buildBirthdayGreetingText({
        collaborator: col,
        senderName: currentUserName,
      }),
    });
  };

  const openBirthdayWhatsApp = (col: Collaborator) => {
    const fullName = getCollaboratorFullName(col);
    setWhatsAppModal({
      open: true,
      recipientName: fullName,
      phone: col.phone || '',
      contextLabel: `Saludo de cumpleaños · ${fullName}`,
      message: buildBirthdayGreetingText({
        collaborator: col,
        senderName: currentUserName,
      }),
    });
  };

  const handleCreateCollaborator = async (payload: CollaboratorFormPayload) => {
    if (!uid) return;
    await createCollaborator({ ownerId: uid, ...payload });
    const fullName = `${payload.firstName} ${payload.lastName}`.trim();
    showToast(`Colaborador "${fullName}" creado.`);
  };

  const handleUpdateCollaborator = async (
    collaboratorId: string,
    payload: CollaboratorFormPayload
  ) => {
    if (!uid) return;
    await updateCollaborator(uid, collaboratorId, payload);
    showToast('Datos del colaborador actualizados.');
  };

  const handleDeleteCollaborator = async (collaboratorId: string) => {
    if (!uid) return;
    await deleteCollaborator(uid, collaboratorId);
    showToast('Colaborador eliminado.');
  };

  const handleSaveReminderSettings = async (
    patch: Partial<{
      autoTaskReminderEnabled: boolean;
      autoTaskReminderDaysBefore: number;
      autoBirthdayReminderEnabled: boolean;
      autoBirthdayDaysBefore: number;
      autoGmailReminderEnabled: boolean;
    }>
  ) => {
    if (!uid) return;
    await updateUserPrivateSettings(uid, patch);
    setSettings((prev) => ({ ...prev, ...patch }));
    showToast('Configuración de recordatorios automáticos guardada.');
  };

  const handleAssignTaskToCollaborator = (col: Collaborator) => {
    setCreateInitialDraft({ assigneeId: col.id });
    setCreateDefaultQuadrant('do');
    setCreateDefaultDate('');
    setCreateModalOpen(true);
  };

  // Automatic daily in-app (+ optional Gmail) task deadline & birthday reminder engine
  const autoReminderLockRef = useRef(false);
  useEffect(() => {
    if (!uid || !emailVerified || (collaborators.length === 0 && tasks.length === 0)) return;

    const timer = window.setTimeout(() => {
      if (autoReminderLockRef.current) return;
      autoReminderLockRef.current = true;

      const run = async () => {
        try {
          const todayKey = getZonedDateParts(new Date(), activeTimeZone).dateKey;
          const storageKey = `pomotask_auto_rem_sent_v1_${uid}_${todayKey}`;
          let sentSet = new Set<string>();
          if (typeof window !== 'undefined') {
            try {
              const raw = window.localStorage.getItem(storageKey);
              if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                  sentSet = new Set(parsed.filter((x): x is string => typeof x === 'string'));
                }
              }
            } catch {
              sentSet = new Set();
            }
          }
          const saveSent = () => {
            if (typeof window === 'undefined') return;
            try {
              window.localStorage.setItem(storageKey, JSON.stringify(Array.from(sentSet)));
            } catch {
              // Ignore quota errors
            }
          };

          const colById = new Map<string, Collaborator>();
          collaborators.forEach((c) => colById.set(c.id, c));

          if (settings.autoTaskReminderEnabled !== false) {
            const daysBefore = settings.autoTaskReminderDaysBefore ?? 1;
            for (const t of tasks) {
              if (t.status === 'completed' || t.status === 'archived' || !t.dueDate) continue;
              const col = colById.get(t.assigneeId);
              const isAssignedToMe = t.assigneeId === uid;
              if (!col && !isAssignedToMe) continue;
              if (col && col.autoRemindTasks === false) continue;

              const diff = diffDateKeysDays(todayKey, t.dueDate);
              if (Number.isNaN(diff) || diff > daysBefore) continue;

              const notifKey = `task:${t.id}`;
              if (!sentSet.has(notifKey)) {
                sentSet.add(notifKey);
                saveSent();

                const who = col ? getCollaboratorFullName(col) : currentUserName;
                const title =
                  diff < 0
                    ? `Tarea vencida (${Math.abs(diff)}d)`
                    : diff === 0
                      ? 'Tarea vence hoy'
                      : `Tarea vence en ${diff} día${diff === 1 ? '' : 's'}`;
                const body = `${t.title} · Responsable: ${who} · Entrega: ${t.dueDate}`;

                await sendInAppNotification({
                  recipientId: uid,
                  senderId: uid,
                  senderName: who,
                  type: 'task_reminder',
                  title,
                  body,
                  taskId: t.id,
                  groupId: t.groupId || '',
                });
                if (settings.pushEnabled) {
                  triggerBrowserPushNotification(title, body);
                }
              }

              const gmailKey = `gmail_task:${t.id}`;
              const token = googleToken || getCachedGoogleToken();
              if (
                settings.autoGmailReminderEnabled &&
                token &&
                col?.email?.trim() &&
                !sentSet.has(gmailKey)
              ) {
                sentSet.add(gmailKey);
                saveSent();
                try {
                  await sendGmailNotification(token, {
                    to: col.email.trim(),
                    subject: `[PomoTask] Recordatorio: ${t.title}`,
                    body: buildTaskReminderText({
                      recipientName: getCollaboratorFullName(col),
                      task: t,
                      workspaceName:
                        t.scope === 'group' && t.groupId
                          ? groupNameById[t.groupId] || ''
                          : 'Espacio Personal',
                      daysUntilDue: diff,
                    }),
                  });
                } catch {
                  // Skip gracefully if Gmail token expired or quota hit
                }
              }
            }
          }

          if (settings.autoBirthdayReminderEnabled !== false) {
            const bdayDays = settings.autoBirthdayDaysBefore ?? 3;
            for (const col of collaborators) {
              if (!col.birthDate || col.autoRemindBirthdays === false) continue;
              const info = getBirthdayInfo(col.birthDate, todayKey);
              if (!info || info.daysUntil > bdayDays) continue;

              const bdayKey = `bday:${col.id}`;
              if (!sentSet.has(bdayKey)) {
                sentSet.add(bdayKey);
                saveSent();

                const fullName = getCollaboratorFullName(col);
                const title = info.isToday
                  ? `¡Hoy cumple años ${fullName}!`
                  : `Próximo cumpleaños: ${fullName}`;
                const body = info.isToday
                  ? `Podés saludar a ${fullName}${info.turningAge ? ` (${info.turningAge} años)` : ''} por WhatsApp o Gmail.`
                  : `Cumple el ${info.formattedMonthDay} (en ${info.daysUntil} día${info.daysUntil === 1 ? '' : 's'}).`;

                await sendInAppNotification({
                  recipientId: uid,
                  senderId: uid,
                  senderName: fullName,
                  type: 'birthday_reminder',
                  title,
                  body,
                  taskId: '',
                  groupId: '',
                });
                if (settings.pushEnabled) {
                  triggerBrowserPushNotification(title, body);
                }
              }
            }
          }
        } finally {
          autoReminderLockRef.current = false;
        }
      };

      void run();
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    uid,
    emailVerified,
    collaborators,
    tasks,
    activeTimeZone,
    currentUserName,
    groupNameById,
    googleToken,
    settings.autoTaskReminderEnabled,
    settings.autoTaskReminderDaysBefore,
    settings.autoBirthdayReminderEnabled,
    settings.autoBirthdayDaysBefore,
    settings.autoGmailReminderEnabled,
    settings.pushEnabled,
  ]);

  const openEmailForWeeklyReport = (summaryText: string) => {
    setEmailModal({
      open: true,
      to: user?.email || '',
      subject: '[Pomotask] Resumen semanal de productividad',
      body: summaryText,
    });
  };

  const handleReviewEmailAndConfirm = (draft: { to: string; subject: string; body: string }) => {
    setEmailModal((prev) => ({ ...prev, open: false }));
    const token = googleToken || getCachedGoogleToken();
    if (!token) {
      showToast('Necesitás iniciar sesión con Google para enviar correos a través de Gmail.');
      void handleReconnectGoogle();
      return;
    }

    setConfirmState({
      open: true,
      title: 'Confirmar envío de correo por Gmail',
      description:
        'Revisá los datos antes de enviar este correo electrónico desde tu cuenta de Gmail:',
      details: [
        `Para: ${draft.to}`,
        `Asunto: ${draft.subject}`,
        `Vista previa: ${draft.body.slice(0, 180)}${draft.body.length > 180 ? '...' : ''}`,
      ],
      confirmLabel: 'Enviar correo por Gmail',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          await sendGmailNotification(token, draft);
          showToast(`Correo enviado por Gmail a ${draft.to}.`);
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearCachedGoogleToken();
            setGoogleToken(null);
          }
          showToast(err instanceof Error ? err.message : 'No se pudo enviar el correo.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  // Task operations
  const handleQuickCreateTask = async (title: string, quadrant: EisenhowerQuadrant) => {
    if (!uid) return;
    await createTaskItem({
      scope: currentScope,
      ownerOrGroupId: currentScope === 'group' ? workspaceMode : uid,
      creatorId: uid,
      creatorName: currentUserName,
      assigneeId: uid,
      assigneeName: currentUserName,
      title,
      description: '',
      quadrant,
      dueDate: '',
      estimatedPomodoros: 2,
    });
  };

  const resolveGroupMeta = useCallback(
    (groupId: string): { groupName: string; groupMemberIds?: string[] } => {
      const name =
        groupNameById[groupId] ||
        (activeGroup?.id === groupId ? activeGroup.name : '') ||
        groupRefs.find((g) => g.groupId === groupId)?.groupName ||
        'Grupo';
      const members =
        workspaceMode === groupId
          ? activeGroupMembers
          : allGroupMembersById[groupId] || undefined;
      return {
        groupName: name,
        groupMemberIds: members && members.length > 0 ? members.map((m) => m.uid) : undefined,
      };
    },
    [groupNameById, activeGroup, groupRefs, workspaceMode, activeGroupMembers, allGroupMembersById]
  );

  const handleCreateDetailedTask = async (payload: {
    title: string;
    description: string;
    quadrant: EisenhowerQuadrant;
    dueDate: string;
    startDate?: string;
    startTime?: string;
    estimatedPomodoros: number;
    assigneeId: string;
    assigneeName: string;
    context?: string;
    isProject?: boolean;
    tagIds?: string[];
    recurrence?: TaskRecurrence;
    googleEventId?: string;
    initialSubtasks?: InitialSubtaskDraft[];
    targetScope?: 'personal' | 'group';
    targetGroupId?: string;
    deleteSourceCalendarEvent?: boolean;
    sourceGoogleEvent?: GoogleCalendarEvent;
  }) => {
    if (!uid) return;
    const {
      targetScope,
      targetGroupId,
      deleteSourceCalendarEvent,
      sourceGoogleEvent,
      ...taskFields
    } = payload;

    const effectiveScope: 'personal' | 'group' =
      targetScope === 'group' && targetGroupId
        ? 'group'
        : targetScope === 'personal'
          ? 'personal'
          : currentScope === 'group'
            ? 'group'
            : 'personal';
    const ownerOrGroupId =
      effectiveScope === 'group' ? targetGroupId || workspaceMode : uid;
    const grpMeta =
      effectiveScope === 'group' ? resolveGroupMeta(ownerOrGroupId) : undefined;

    await createTaskItem({
      scope: effectiveScope,
      ownerOrGroupId,
      groupName: grpMeta?.groupName,
      groupMemberIds: grpMeta?.groupMemberIds,
      creatorId: uid,
      creatorName: currentUserName,
      ...taskFields,
    });

    // Remove converted event from local Google Calendar events immediately so it is never duplicated
    if (taskFields.googleEventId) {
      setGoogleEvents((prev) => prev.filter((item) => item.id !== taskFields.googleEventId));
    }

    const isDelegated = taskFields.assigneeId && taskFields.assigneeId !== uid;
    showToast(
      effectiveScope === 'group' && grpMeta
        ? `Tarea creada en "${grpMeta.groupName}".`
        : isDelegated
          ? `Tarea creada y delegada a ${taskFields.assigneeName}.`
          : 'Tarea creada en PomoTask.'
    );

    // If user opted to also remove the original event from Google Calendar, show mandatory confirmation dialog
    if (deleteSourceCalendarEvent && sourceGoogleEvent && sourceGoogleEvent.canEdit !== false) {
      requestDeleteGoogleCalendarEvent(sourceGoogleEvent);
    }
  };

  // Move an already-created task between Personal/Shared and any Group
  const handleMoveTaskToWorkspace = async (
    task: TaskItem,
    target: { scope: 'personal' | 'group'; groupId?: string }
  ) => {
    if (!uid) return;
    const grpMeta =
      target.scope === 'group' && target.groupId ? resolveGroupMeta(target.groupId) : undefined;
    await moveTaskToWorkspace({
      task,
      targetScope: target.scope,
      targetGroupId: target.groupId,
      targetGroupName: grpMeta?.groupName,
      targetGroupMemberIds: grpMeta?.groupMemberIds,
      companionUids,
      actor: { uid, name: currentUserName },
    });

    if (workspaceMode !== 'all') {
      const nextMode = target.scope === 'group' && target.groupId ? target.groupId : 'personal';
      if (nextMode !== workspaceMode) {
        setWorkspaceMode(nextMode);
      }
    }

    showToast(
      target.scope === 'group' && grpMeta
        ? `Tarea movida al grupo "${grpMeta.groupName}".`
        : 'Tarea movida a tu Espacio Personal.'
    );
  };

  // Convert a Google Calendar event into a PomoTask task (pre-fills TaskCreateModal or opens existing linked task)
  const handleConvertGoogleEventToTask = (ev: GoogleCalendarEvent) => {
    const existingTask = tasks.find((t) => t.googleEventId && t.googleEventId === ev.id);
    if (existingTask) {
      setSelectedTaskId(existingTask.id);
      showToast('Este evento ya tiene una tarea vinculada. Abriendo detalle.');
      return;
    }

    const dateKeys = getEventDateKeys(ev, activeTimeZone);
    const todayStr = getZonedDateParts(new Date(), activeTimeZone).dateKey;
    const eventDate = dateKeys[0] || todayStr;
    const eventStartTime = ev.start.dateTime
      ? getZonedDateParts(new Date(ev.start.dateTime), activeTimeZone).hhmm
      : '';
    let suggestedPomos = 2;
    if (ev.start.dateTime && ev.end.dateTime) {
      const diffMins = Math.round(
        (new Date(ev.end.dateTime).getTime() - new Date(ev.start.dateTime).getTime()) / 60000
      );
      if (diffMins > 0) {
        suggestedPomos = Math.min(20, Math.max(1, Math.round(diffMins / (settings.workMinutes || 25))));
      }
    }
    const meetingUrl = getEventMeetingUrl(ev);
    const isMeeting = isMeetingEvent(ev);

    const descParts: string[] = [];
    if (ev.description?.trim()) {
      const plain = ev.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (plain) descParts.push(plain);
    }
    if (ev.location?.trim()) {
      descParts.push(`Ubicación: ${ev.location.trim()}`);
    }
    if (meetingUrl) {
      descParts.push(`Enlace de reunión: ${meetingUrl}`);
    }
    if (ev.attendees && ev.attendees.length > 0) {
      const names = ev.attendees
        .slice(0, 8)
        .map((a) => a.displayName || a.email || '')
        .filter(Boolean);
      if (names.length > 0) {
        descParts.push(`Participantes: ${names.join(', ')}`);
      }
    }

    const defaultContext = isMeeting
      ? gtdContextOptions.find((c) => c.id.toLowerCase().includes('reuni'))?.id || '@reuniones'
      : '';

    setCreateDefaultQuadrant(eventDate === todayStr ? 'do' : 'schedule');
    setCreateDefaultDate(eventDate);
    setCreateInitialDraft({
      title: (ev.summary || 'Evento de Google Calendar').replace(/^\[(Pomotask|Time Block)\]\s*/i, ''),
      description: descParts.join('\n\n').slice(0, 3500),
      quadrant: eventDate === todayStr ? 'do' : 'schedule',
      startDate: eventDate,
      dueDate: dateKeys[dateKeys.length - 1] || eventDate,
      startTime: eventStartTime,
      estimatedPomodoros: suggestedPomos,
      context: defaultContext,
      googleEventId: ev.id,
      sourceLabel: `Google Calendar · ${ev.calendarName || 'Calendario principal'}`,
      sourceGoogleEvent: ev,
    });
    setCreateModalOpen(true);
  };

  const handleSaveProfile = async (payload: { displayName: string; photoUrl: string }) => {
    if (!uid) return;
    const saved = await updateUserProfileInfo({
      uid,
      displayName: payload.displayName,
      photoUrl: payload.photoUrl,
      groupIds: groupRefs.map((g) => g.groupId),
    });
    setProfile((prev) =>
      prev
        ? { ...prev, displayName: saved.displayName, photoUrl: saved.photoUrl }
        : {
            uid,
            displayName: saved.displayName,
            photoUrl: saved.photoUrl,
            appRole: isGlobalAdmin ? 'admin' : 'member',
            isDiscoverable: true,
          }
    );
    showToast('Perfil y avatar actualizados en todas tus tareas y grupos.');
  };

  const handleCreateTag = async (name: string, color: TagColor) => {
    if (!uid) return;
    const ownerOrGroupId = currentScope === 'group' ? workspaceMode : uid;
    await createTaskTag({
      scope: currentScope,
      ownerOrGroupId,
      creatorId: uid,
      name,
      color,
    });
    showToast(`Etiqueta "${name}" creada.`);
  };

  const handleUpdateTag = async (tagId: string, name: string, color: TagColor) => {
    if (!uid) return;
    const ownerOrGroupId = currentScope === 'group' ? workspaceMode : uid;
    await updateTaskTag({
      scope: currentScope,
      ownerOrGroupId,
      tagId,
      name,
      color,
    });
    showToast(`Etiqueta "${name}" actualizada.`);
  };

  const handleDeleteTag = async (tagId: string) => {
    if (!uid) return;
    const ownerOrGroupId = currentScope === 'group' ? workspaceMode : uid;
    await deleteTaskTag(currentScope, ownerOrGroupId, tagId);
    showToast('Etiqueta eliminada.');
  };

  // GTD Contexts CRUD
  const handleCreateGtdContext = async (name: string, description: string) => {
    if (!uid) return;
    const ownerOrGroupId = workspaceScope === 'group' ? workspaceMode : uid;
    await createGtdContext({
      scope: workspaceScope,
      ownerOrGroupId,
      creatorId: uid,
      name,
      description,
    });
    showToast(`Contexto GTD "${name.startsWith('@') ? name : `@${name}`}" creado.`);
  };

  const handleUpdateGtdContext = async (contextId: string, name: string, description: string) => {
    if (!uid) return;
    const ownerOrGroupId = workspaceScope === 'group' ? workspaceMode : uid;
    await updateGtdContext({
      scope: workspaceScope,
      ownerOrGroupId,
      contextId,
      name,
      description,
    });
    showToast('Contexto GTD actualizado.');
  };

  const handleDeleteGtdContext = async (contextId: string) => {
    if (!uid) return;
    const ownerOrGroupId = workspaceScope === 'group' ? workspaceMode : uid;
    await deleteGtdContext(workspaceScope, ownerOrGroupId, contextId);
    showToast('Contexto GTD eliminado.');
  };

  const handleImportStarterGtdContexts = async (
    items: Array<{ name: string; description: string }>
  ) => {
    if (!uid) return;
    const ownerOrGroupId = workspaceScope === 'group' ? workspaceMode : uid;
    await importStarterGtdContexts({
      scope: workspaceScope,
      ownerOrGroupId,
      creatorId: uid,
      items,
    });
    showToast('Contextos GTD base importados.');
  };

  // Bidirectional Companions (Amigos / Compañeros)
  const handleAddCompanion = async (target: UserProfile) => {
    if (!uid) return;
    await addCompanionConnection(
      { uid, displayName: currentUserName },
      { uid: target.uid, displayName: target.displayName }
    );
    showToast(
      `¡Conectado con ${target.displayName}! Ahora ambos pueden asignarse tareas mutuamente.`
    );
  };

  const handleRemoveCompanion = async (connectionId: string) => {
    await removeCompanionConnection(connectionId);
    showToast('Conexión de compañero eliminada.');
  };

  const handleUpdateTask = async (
    task: TaskItem,
    patch: Partial<{
      title: string;
      description: string;
      quadrant: EisenhowerQuadrant;
      status: TaskStatus;
      assigneeId: string;
      assigneeName: string;
      dueDate: string;
      estimatedPomodoros: number;
      context: string;
      isProject: boolean;
      startDate: string;
      startTime: string;
      dependsOnTaskId: string;
      tagIds: string[];
      recurrence: TaskRecurrence;
    }>
  ) => {
    if (!uid) return;
    const grpMeta =
      task.scope === 'group' && task.groupId ? resolveGroupMeta(task.groupId) : undefined;
    const wasPromotedToShared =
      task.scope === 'personal' &&
      Boolean(patch.assigneeId) &&
      Boolean(patch.assigneeName) &&
      patch.assigneeId !== task.creatorId &&
      !isCollaboratorId(patch.assigneeId);

    if (wasPromotedToShared) {
      promotingTaskIdsRef.current.add(task.id);
    }
    try {
      await updateTaskItem(task, patch, {
        uid,
        name: currentUserName,
        groupName: grpMeta?.groupName,
        groupMemberIds: grpMeta?.groupMemberIds,
      });
      if (patch.assigneeId && patch.assigneeId !== task.assigneeId) {
        showToast(
          `Responsable actualizado a ${patch.assigneeName || 'nuevo responsable'}.`
        );
      }
    } catch (err) {
      let msg = 'No se pudo guardar el cambio en la tarea.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as {
            error?: string;
            operationType?: string;
            path?: string | null;
          };
          if (
            parsed.error?.includes('permission-denied') ||
            parsed.error?.includes('Missing or insufficient permissions')
          ) {
            const diagMatch = parsed.error.match(/\[diag:[^\]]+\]/);
            const detail = parsed.path ? ` (${parsed.operationType || 'write'} en ${parsed.path})` : '';
            const diagSuffix = diagMatch ? ` ${diagMatch[0]}` : '';
            msg = `Sin permisos para guardar esta tarea${detail}.${diagSuffix}`;
          } else if (parsed.error) {
            msg = `Error al guardar: ${parsed.error}`;
          }
        } catch {
          if (
            err.message.includes('permission-denied') ||
            err.message.includes('Missing or insufficient permissions')
          ) {
            msg = 'No tenés permisos para guardar cambios en esta tarea.';
          }
        }
      }
      showToast(msg);
      throw err;
    } finally {
      if (wasPromotedToShared) {
        setTimeout(() => {
          promotingTaskIdsRef.current.delete(task.id);
        }, 1200);
      }
    }

    const isTransitionToCompleted =
      patch.status === 'completed' && task.status !== 'completed';
    const effectiveRecurrence =
      patch.recurrence !== undefined ? patch.recurrence : task.recurrence;

    if (isTransitionToCompleted && isActiveRecurrence(effectiveRecurrence)) {
      const effectiveTask: TaskItem = {
        ...task,
        ...patch,
        scope: wasPromotedToShared ? 'shared' : task.scope,
        recurrence: sanitizeRecurrence(effectiveRecurrence),
      };
      try {
        const spawned = await spawnNextRecurringTask(effectiveTask, {
          uid,
          name: currentUserName,
          groupName: grpMeta?.groupName,
          groupMemberIds: grpMeta?.groupMemberIds,
        });
        if (spawned) {
          showToast(
            spawned.nextDueDate
              ? `Tarea completada. Próxima repetición programada para el ${spawned.nextDueDate}.`
              : 'Tarea completada. Se generó la siguiente repetición.'
          );
        } else {
          showToast('Tarea completada. Fin de la serie repetitiva.');
        }
      } catch (err) {
        console.error('Error spawning recurring task:', err);
      }
    }

    // Evaluate Custom No-Code Automation Rules
    const statusChanged = Boolean(patch.status && patch.status !== task.status);
    const quadrantChanged = Boolean(patch.quadrant && patch.quadrant !== task.quadrant);
    if (!statusChanged && !quadrantChanged) return;

    const matchingRules = automationRules.filter((rule) => {
      if (!rule.enabled) return false;
      if (rule.triggerType === 'status_changed' && statusChanged && patch.status === rule.triggerValue) {
        return true;
      }
      if (
        rule.triggerType === 'quadrant_changed' &&
        quadrantChanged &&
        patch.quadrant === rule.triggerValue
      ) {
        return true;
      }
      return false;
    });

    for (const rule of matchingRules) {
      const eventDesc =
        rule.triggerType === 'status_changed'
          ? `cambió a "${STATUS_META[patch.status as TaskStatus]?.label || patch.status}"`
          : `pasó a "${QUADRANT_META[patch.quadrant as EisenhowerQuadrant]?.label || patch.quadrant}"`;
      const notifTitle = `Automatización: ${rule.name}`;
      const notifBody = `La tarea "${task.title}" ${eventDesc} (por ${currentUserName}).`;

      if (rule.actionType === 'notify_user' && rule.targetUserId) {
        await sendInAppNotification({
          recipientId: rule.targetUserId,
          senderId: uid,
          senderName: currentUserName,
          type: 'task_assigned',
          title: notifTitle,
          body: notifBody,
          taskId: task.id,
          groupId: task.groupId,
        });
      } else if (rule.actionType === 'notify_creator' && task.creatorId) {
        await sendInAppNotification({
          recipientId: task.creatorId,
          senderId: uid,
          senderName: currentUserName,
          type: 'task_assigned',
          title: notifTitle,
          body: notifBody,
          taskId: task.id,
          groupId: task.groupId,
        });
      } else if (rule.actionType === 'notify_leaders') {
        const leaders = activeGroupMembers.filter((m) => m.role === 'leader');
        for (const leader of leaders) {
          await sendInAppNotification({
            recipientId: leader.uid,
            senderId: uid,
            senderName: currentUserName,
            type: 'task_assigned',
            title: notifTitle,
            body: notifBody,
            taskId: task.id,
            groupId: task.groupId,
          });
        }
      } else if (rule.actionType === 'prompt_gmail') {
        setEmailModal({
          open: true,
          to: user?.email || '',
          subject: `[PomoTask · Regla] ${task.title} ${eventDesc}`,
          body: `Hola,\n\nSe disparó la regla automática "${rule.name}" en ${currentWorkspaceName}:\n\n- Tarea: ${task.title}\n- Cambio: ${eventDesc}\n- Ejecutado por: ${currentUserName}\n\nEnviado desde PomoTask.`,
        });
      }
    }
  };

  const handleToggleSubtaskComplete = async (task: TaskItem, sub: SubtaskItem) => {
    await toggleSubtaskCompleted(task, sub.id, !sub.completed);
  };

  const handleDeleteTask = async (task: TaskItem) => {
    setConfirmState({
      open: true,
      title: 'Eliminar tarea',
      description: `¿Seguro que querés eliminar "${task.title}" de forma permanente?`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          await deleteTaskItem(task);
          setSelectedTaskId(null);
          showToast('Tarea eliminada.');
        } finally {
          setConfirmState(null);
        }
      },
    });
  };

  const handleConfirmDuplicateTask = async (
    task: TaskItem,
    options: {
      customTitle: string;
      includeSubtasks: boolean;
      includeRecurrence: boolean;
    }
  ) => {
    if (!uid) return;
    const grpMeta =
      task.scope === 'group' && task.groupId ? resolveGroupMeta(task.groupId) : undefined;
    const newTaskId = await duplicateTaskItem(
      task,
      {
        uid,
        name: currentUserName,
        groupName: grpMeta?.groupName,
        groupMemberIds: grpMeta?.groupMemberIds,
      },
      options
    );
    setDuplicateTargetTask(null);
    setSelectedTaskId(newTaskId);
    showToast('Tarea duplicada. Podés seguir editándola.');
  };

  const ensureTaskInProgress = (targetTaskId: string | null) => {
    if (!targetTaskId) return;
    const found = tasks.find((t) => t.id === targetTaskId);
    if (!found) return;
    if (found.status === 'pending' || found.status === 'in_review') {
      void handleUpdateTask(found, { status: 'in_progress' });
    }
  };

  const togglePomodoroRun = () => {
    if (pomoRunning) {
      const remaining = pomoEndsAtMsRef.current
        ? Math.max(0, Math.ceil((pomoEndsAtMsRef.current - Date.now()) / 1000))
        : pomoSecondsLeft;
      pomoEndsAtMsRef.current = null;
      setPomoSecondsLeft(remaining);
      setPomoRunning(false);
      if (uid && emailVerified) {
        writeStoredPomodoro(uid, {
          mode: pomoMode,
          taskId: pomoTaskId,
          isRunning: false,
          secondsLeft: remaining,
          endsAtMs: null,
          updatedAtMs: Date.now(),
        });
      }
      return;
    }

    const baseSecs =
      pomoSecondsLeft > 0 ? pomoSecondsLeft : getModeDurationMinutes(pomoMode) * 60;
    const endsAt = Date.now() + baseSecs * 1000;
    pomoEndsAtMsRef.current = endsAt;
    setPomoSecondsLeft(baseSecs);
    setPomoRunning(true);
    if (pomoMode === 'work' && pomoTaskId) {
      ensureTaskInProgress(pomoTaskId);
    }
  };

  const handleChangePomoMode = (m: PomodoroMode) => {
    const secs = getModeDurationMinutes(m) * 60;
    pomoEndsAtMsRef.current = null;
    setPomoRunning(false);
    setPomoMode(m);
    setPomoSecondsLeft(secs);
    if (uid && emailVerified) {
      writeStoredPomodoro(uid, {
        mode: m,
        taskId: pomoTaskId,
        isRunning: false,
        secondsLeft: secs,
        endsAtMs: null,
        updatedAtMs: Date.now(),
      });
    }
  };

  const handleResetPomo = () => {
    const secs = getModeDurationMinutes(pomoMode) * 60;
    pomoEndsAtMsRef.current = null;
    setPomoRunning(false);
    setPomoSecondsLeft(secs);
    if (uid && emailVerified) {
      writeStoredPomodoro(uid, {
        mode: pomoMode,
        taskId: pomoTaskId,
        isRunning: false,
        secondsLeft: secs,
        endsAtMs: null,
        updatedAtMs: Date.now(),
      });
    }
  };

  const handleSelectActivePomoTask = (t: TaskItem | null) => {
    const nextId = t ? t.id : null;
    setPomoTaskId(nextId);
    if (nextId && pomoRunning && pomoMode === 'work') {
      ensureTaskInProgress(nextId);
    }
  };

  const handleStartPomodoroForTask = (task: TaskItem) => {
    const fullWorkSeconds = getModeDurationMinutes('work') * 60;
    const alreadyActiveForTask =
      pomoTaskId === task.id &&
      pomoMode === 'work' &&
      (pomoRunning || (pomoSecondsLeft > 0 && pomoSecondsLeft < fullWorkSeconds));

    if (alreadyActiveForTask) {
      if (!pomoRunning) {
        pomoEndsAtMsRef.current = Date.now() + pomoSecondsLeft * 1000;
        setPomoRunning(true);
      }
      ensureTaskInProgress(task.id);
      setSelectedTaskId(null);
      setActiveTab('pomodoro');
      return;
    }

    const endsAt = Date.now() + fullWorkSeconds * 1000;
    pomoEndsAtMsRef.current = endsAt;
    setPomoTaskId(task.id);
    setPomoMode('work');
    setPomoSecondsLeft(fullWorkSeconds);
    setPomoRunning(true);
    ensureTaskInProgress(task.id);
    setSelectedTaskId(null);
    setActiveTab('pomodoro');
  };

  const handleChangeTimeZone = async (nextTz: string) => {
    const cleanTz = sanitizeTimeZone(nextTz);
    setSettings((prev) => ({ ...prev, timeZone: cleanTz }));
    if (uid) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(getTzStorageKey(uid), cleanTz);
        } catch {
          // ignore
        }
      }
      await updateUserPrivateSettings(uid, { timeZone: cleanTz });
    }
    showToast(`Zona horaria configurada: ${cleanTz}`);
  };

  const handleRequestPush = async () => {
    const perm = await requestBrowserPushPermission();
    setPushPermission(perm);
    if (uid) {
      await updateUserPrivateSettings(uid, { pushEnabled: perm === 'granted' });
      setSettings((prev) => ({ ...prev, pushEnabled: perm === 'granted' }));
    }
    showToast(
      perm === 'granted'
        ? 'Notificaciones Push del navegador activadas.'
        : 'Permiso de notificaciones bloqueado por el navegador.'
    );
  };

  const handleApplyAiTask = async (suggested: AiSuggestedTask) => {
    if (!uid) return;
    await createTaskItem({
      scope: currentScope,
      ownerOrGroupId: currentScope === 'group' ? workspaceMode : uid,
      creatorId: uid,
      creatorName: currentUserName,
      assigneeId: uid,
      assigneeName: currentUserName,
      title: suggested.title,
      description: suggested.description,
      quadrant: suggested.quadrant,
      dueDate: suggested.dueDate || '',
      estimatedPomodoros: suggested.estimatedPomodoros || 2,
    });
    showToast(`Tarea "${suggested.title}" agregada desde el asistente IA.`);
  };

  const handleApplyAiReclassification = async (rec: AiReclassification) => {
    const target = tasks.find((t) => t.id === rec.taskId);
    if (!target) return;
    await handleUpdateTask(target, { quadrant: rec.recommendedQuadrant });
    showToast(`"${target.title}" movida a ${QUADRANT_META[rec.recommendedQuadrant].label}.`);
  };

  // Computed metrics for views
  const todayKey = new Date().toISOString().slice(0, 10);
  const todaySessions = useMemo(
    () => pomodoroSessions.filter((s) => s.dateKey === todayKey),
    [pomodoroSessions, todayKey]
  );

  const weeklyPomodorosCount = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffKey = cutoff.toISOString().slice(0, 10);
    return pomodoroSessions.filter((s) => s.mode === 'work' && s.dateKey >= cutoffKey).length;
  }, [pomodoroSessions]);

  const unreadNotifications = notifications.filter((n) => !n.read);

  const globalSearchMatches = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return tasks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.assigneeName || '').toLowerCase().includes(q) ||
          (t.context || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [tasks, globalSearchQuery]);

  // Loading auth gate
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <img
            src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
            alt="Logo de PomoTask"
            className="w-32 h-32 sm:w-36 sm:h-36 object-contain mx-auto drop-shadow-[0_12px_26px_rgba(31,39,33,0.12)]"
          />
          <p className="text-sm font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Cargando PomoTask...</p>
        </div>
      </div>
    );
  }

  // Signed-out gate
  if (!user) {
    return (
      <AuthScreen
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        isSubmitting={isAuthSubmitting}
        errorNotice={authNotice}
      />
    );
  }

  // Unverified email/password gate (required by hardened Firestore rules)
  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-8 space-y-5 text-center shadow-[0_8px_28px_rgba(31,39,33,0.06)]">
          <img
            src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
            alt="Logo de PomoTask"
            className="w-24 h-24 object-contain mx-auto drop-shadow-sm"
          />
          <MailWarning className="w-9 h-9 text-[#C89E5D] mx-auto" />
          <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">
            Verificá tu correo electrónico
          </h2>
          <p className="text-sm text-[#364038] dark:text-[#B9C5BB] leading-relaxed">
            Enviamos un enlace de confirmación a <span className="font-semibold text-[#121814] dark:text-[#F1F4F1]">{user.email}</span>.
            Verificá tu casilla para habilitar el guardado seguro en PomoTask.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await user.reload();
                if (user.emailVerified) {
                  window.location.reload();
                } else {
                  showToast('Todavía no figura verificado. Revisá tu correo o carpeta de spam.');
                }
              }}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors"
            >
              Ya verifiqué mi correo, entrar
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                showToast('Reenviamos el enlace de verificación.');
              }}
              className="w-full px-4 py-2 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
            >
              Reenviar correo de verificación
            </button>
            <button
              type="button"
              onClick={() => void logoutAccount()}
              className="text-xs text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] pt-2"
            >
              Cerrar sesión
            </button>
          </div>
          {toast && <p className="text-xs text-[#9E3E2B] dark:text-[#F4A696]">{toast}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5EE] dark:bg-[#111613] text-[#121814] dark:text-[#F1F4F1] flex">
      {/* ==================== BOTANICAL SAGE SIDEBAR ==================== */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-[272px] bg-[#EFF1EC] dark:bg-[#151B17] border-r border-[#DFE2D9] dark:border-[#28332C] flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          desktopSidebarOpen
            ? 'lg:static lg:translate-x-0'
            : 'lg:fixed lg:-translate-x-full'
        }`}
      >
        <div className="relative px-4 pt-4 pb-3.5 border-b border-[#E1E4DB] dark:border-[#28332C]">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden absolute top-3 right-3 p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#E4E7DF] dark:hover:bg-[#232E27] rounded-lg"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen(false)}
            className="hidden lg:inline-flex absolute top-3 right-3 p-1.5 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#E4E7DF] dark:hover:bg-[#232E27] rounded-lg transition-colors"
            title="Ocultar menú lateral"
            aria-label="Ocultar menú lateral"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('analytics');
              setMobileMenuOpen(false);
            }}
            className="w-full flex flex-col items-center text-center gap-1.5 group cursor-pointer"
            title="Ir a Inicio y Estadísticas"
          >
            <img
              src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
              alt="Logo de PomoTask"
              className="w-24 h-24 object-contain drop-shadow-[0_8px_18px_rgba(31,39,33,0.12)] transition-transform group-hover:scale-[1.03]"
            />
            <div>
              <span className="font-display text-xl font-extrabold tracking-tight text-[#121814] dark:text-[#F1F4F1] block leading-tight">
                PomoTask
              </span>
              <span className="text-xs font-semibold text-[#364038] dark:text-[#B9C5BB] block">
                Colaboración &amp; Enfoque
              </span>
            </div>
          </button>
        </div>

        {/* Workspace Switcher: All vs Personal vs Groups */}
        <div className="px-4 py-3.5 border-b border-[#E1E4DB] dark:border-[#28332C] space-y-1.5">
          <label htmlFor="workspace-switcher" className="block text-xs font-bold text-[#2E3830]">
            Espacio de trabajo
          </label>
          <select
            id="workspace-switcher"
            value={workspaceMode}
            onChange={(e) => setWorkspaceMode(e.target.value)}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold text-[#121814] dark:text-[#F1F4F1] bg-white/90 dark:bg-[#1C241F]/90 border border-[#D8DCD2] dark:border-[#324036] rounded-xl focus:outline-none focus:border-[#567A60]"
          >
            <option value="all">Todos los espacios (Personal + Grupos)</option>
            <option value="personal">Espacio Personal</option>
            {groupRefs.map((grp) => (
              <option key={grp.groupId} value={grp.groupId}>
                Grupo: {grp.groupName}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 px-3 py-3.5 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                  if (item.id === 'gcalendar' && googleToken && googleEvents.length === 0) {
                    void handleRefreshGoogleEvents(new Date());
                  }
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#DCE5DC] dark:bg-[#233529] text-[#1C3323] dark:text-[#D8EFE0] font-bold shadow-[inset_0_0_0_1px_rgba(86,122,96,0.24)]'
                    : 'text-[#222B24] dark:text-[#DDE4DE] font-semibold hover:bg-[#E4E8DF] dark:hover:bg-[#202B24] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4.5 h-4.5 shrink-0 ${active ? 'text-[#2B5237]' : 'text-[#364038] dark:text-[#B9C5BB]'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'inbox' && inboxItems.length > 0 && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${
                      active
                        ? 'bg-[#567A60] text-white'
                        : 'bg-[#DCE3D7] text-[#24432D]'
                    }`}
                  >
                    {inboxItems.length}
                  </span>
                )}
                {item.id === 'collaborators' && todayBirthdayCount > 0 && (
                  <span
                    title="Cumpleaños hoy"
                    className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-full bg-[#D45B43] text-white"
                  >
                    {todayBirthdayCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Theme Switcher: Light / Dark / System */}
        <div className="px-4 py-3 border-t border-[#E1E4DB] dark:border-[#28332C] space-y-1.5">
          <span className="block text-xs font-bold text-[#2E3830] dark:text-[#C5D1C7]">
            Apariencia
          </span>
          <ThemeSelector
            preference={themePreference}
            onChange={setThemePreference}
            className="w-full"
          />
        </div>

        {/* Google Workspace Connection Status */}
        <div className="px-4 py-3 border-t border-[#E1E4DB] dark:border-[#28332C]">
          {googleToken ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2B4E36] dark:text-[#9FD3AD]">
              <span className="w-2 h-2 rounded-full bg-[#567A60] shrink-0" />
              <span className="truncate">Calendar, Gmail y Drive activos</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleReconnectGoogle()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#D8DCD2] dark:border-[#324036] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] rounded-xl transition-colors"
            >
              <Calendar className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
              Conectar Google Workspace
            </button>
          )}
        </div>

        {/* Account footer */}
        <div className="px-3.5 py-3 border-t border-[#DFE2D9] dark:border-[#28332C] bg-[#E8EBE4]/55 dark:bg-[#121814]/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            title="Editar perfil, avatar o foto"
            className="flex items-center gap-2.5 min-w-0 flex-1 p-1.5 -m-1.5 rounded-xl hover:bg-[#DFE4DA] dark:hover:bg-[#232E27] transition-colors text-left group"
          >
            <div className="relative shrink-0">
              <UserAvatar
                uid={user.uid}
                name={currentUserName}
                photoUrl={currentUserPhoto}
                size="md"
                className="ring-2 ring-white dark:ring-[#1C241F] group-hover:ring-[#567A60]/50 transition-all"
              />
              {pomoRunning && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#567A60] ring-2 ring-[#EFF1EC]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#121814] dark:text-[#F1F4F1] truncate flex items-center gap-1">
                <span className="truncate">{currentUserName}</span>
                <Pencil className="w-3 h-3 text-[#3E4840] dark:text-[#B0BCB2] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
              </p>
              <p className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB] truncate">
                {pomoRunning
                  ? 'En modo enfoque'
                  : isGlobalAdmin
                    ? 'Administrador'
                    : currentGroupRole === 'leader'
                      ? 'Jefe de grupo'
                      : 'Miembro'}{' '}
                · Perfil
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void logoutAccount()}
            title="Cerrar sesión"
            className="p-2 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#DFE4DA] dark:hover:bg-[#232E27] rounded-xl transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-20 bg-[#1F2721]/25 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* ==================== MAIN SHELL ==================== */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 bg-[#FAF8F3]/95 dark:bg-[#171E1A]/95 backdrop-blur-sm border-b border-[#E4E0D5] dark:border-[#2C3730] px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#28312A] dark:text-[#D5DDD6] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((o) => !o)}
              className="hidden lg:inline-flex p-1.5 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
              title={desktopSidebarOpen ? 'Ocultar menú lateral' : 'Mostrar menú lateral'}
              aria-label={desktopSidebarOpen ? 'Ocultar menú lateral' : 'Mostrar menú lateral'}
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`items-center gap-2 shrink-0 pr-1.5 hover:opacity-90 transition-opacity ${
                desktopSidebarOpen ? 'inline-flex lg:hidden' : 'inline-flex'
              }`}
              title="PomoTask · Ir al inicio"
            >
              <img
                src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
                alt="Logo de PomoTask"
                className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0 drop-shadow-sm"
              />
              <span className="font-display text-base font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1] hidden sm:inline">
                PomoTask
              </span>
            </button>
            <div className="text-sm sm:text-base text-[#3E4840] dark:text-[#B0BCB2] truncate flex items-center gap-2">
              <span className="font-bold text-[#121814] dark:text-[#F1F4F1] truncate">{currentWorkspaceName}</span>
              <span aria-hidden="true" className="text-[#7D857C]">/</span>
              <span className="truncate font-semibold text-[#1E2720] dark:text-[#E2E8E3]">
                {visibleNavItems.find((i) => i.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Compact Focus Session Timer Pill */}
            <div className="hidden md:flex items-center gap-2 pl-3 pr-1.5 py-1 bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl text-xs">
              <button
                type="button"
                onClick={() => {
                  if (pomoTask) setSelectedTaskId(pomoTask.id);
                  else setActiveTab('pomodoro');
                }}
                className="text-[#34593F] dark:text-[#9FD3AD] font-medium whitespace-nowrap flex items-center gap-1.5 hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                title={pomoTask ? `Tarea en foco: ${pomoTask.title}` : 'Abrir Estudio Pomodoro'}
              >
                {pomoRunning && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#567A60] animate-pulse shrink-0" />
                )}
                <span>
                  {pomoTask ? (
                    <span className="max-w-[130px] truncate inline-block align-bottom">
                      {pomoTask.title}
                    </span>
                  ) : (
                    'Sesión'
                  )}{' '}
                  ·{' '}
                  <strong className="font-mono font-bold tabular-nums text-[#121814] dark:text-[#F1F4F1]">
                    {String(Math.floor(pomoSecondsLeft / 60)).padStart(2, '0')}:
                    {String(pomoSecondsLeft % 60).padStart(2, '0')}
                  </strong>
                </span>
              </button>
              <button
                type="button"
                onClick={togglePomodoroRun}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white dark:bg-[#1C241F] border border-[#D4E0D6] dark:border-[#334D3C] text-[#263B2D] dark:text-[#BFE3C8] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] rounded-lg transition-colors"
                aria-label={pomoRunning ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
              >
                {pomoRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {pomoRunning ? 'Pausar' : 'Iniciar'}
              </button>
            </div>

            {/* Global Task Quick Search */}
            <div className="relative hidden xl:block w-56">
              <Search className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearchQuery}
                onChange={(e) => setGlobalSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setGlobalSearchQuery('');
                }}
                placeholder="Buscar tareas..."
                aria-label="Buscar tareas"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#455047] focus:outline-none focus:border-[#567A60]"
              />
              {globalSearchQuery.trim() && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl shadow-xl overflow-hidden z-30">
                  {globalSearchMatches.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-[#455047] dark:text-[#A8B5AA]">Sin coincidencias.</p>
                  ) : (
                    <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-72 overflow-y-auto">
                      {globalSearchMatches.map((match) => (
                        <button
                          key={match.id}
                          type="button"
                          onClick={() => {
                            setSelectedTaskId(match.id);
                            setGlobalSearchQuery('');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                        >
                          <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                            {match.title}
                          </p>
                          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                            {QUADRANT_META[match.quadrant].shortLabel} · {match.assigneeName || 'Sin asignar'}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Tags Manager button */}
            <button
              type="button"
              onClick={() => setTagManagerOpen(true)}
              title="Crear, editar o eliminar etiquetas de tareas"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4]/60 dark:hover:bg-[#2A362E] transition-colors whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
              Etiquetas
              {tags.length > 0 && (
                <span className="font-mono text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                  ({tags.length})
                </span>
              )}
            </button>

            {/* Quick Deep Work toggle */}
            <button
              type="button"
              onClick={() => setDeepWorkActive(true)}
              title="Activar Modo Enfoque / Deep Work"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2E4836] dark:text-[#9FD3AD] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#E9F0EA] dark:hover:bg-[#24382B] hover:border-[#C8D9CB] dark:hover:border-[#496D55] transition-colors whitespace-nowrap"
            >
              <Focus className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
              Deep Work
            </button>

            {/* Theme Selector (Light / Dark / System) */}
            <ThemeSelector
              preference={themePreference}
              onChange={setThemePreference}
              compact
            />

            {/* Real-time Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-xl transition-colors"
                aria-label="Notificaciones"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#D45B43] text-white text-[11.5px] font-mono font-bold rounded-full flex items-center justify-center tabular-nums">
                    {unreadNotifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed inset-x-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 sm:w-80 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-xl overflow-hidden z-30">
                    <div className="px-4 py-3 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-[#121814] dark:text-[#F1F4F1] truncate">
                        Notificaciones en tiempo real
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {unreadNotifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              void markAllNotificationsAsRead(
                                user.uid,
                                unreadNotifications.map((n) => n.id)
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            Marcar leídas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="p-1 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded"
                          aria-label="Cerrar notificaciones"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="max-h-[70vh] sm:max-h-80 overflow-y-auto divide-y divide-[#EFECE4] dark:divide-[#27322B]">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                          Sin notificaciones nuevas.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              if (!n.read) void markNotificationAsRead(user.uid, n.id);
                              if (n.type === 'companion_added') {
                                setActiveTab('groups');
                              } else if (
                                n.type === 'birthday_reminder' ||
                                (n.type === 'task_reminder' && !n.taskId)
                              ) {
                                setActiveTab('collaborators');
                              } else if (workspaceMode !== 'all') {
                                if (
                                  n.groupId &&
                                  groupRefs.some((g) => g.groupId === n.groupId)
                                ) {
                                  if (n.groupId !== workspaceMode) setWorkspaceMode(n.groupId);
                                } else if (n.taskId && workspaceMode !== 'personal') {
                                  setWorkspaceMode('personal');
                                }
                              }
                              if (n.taskId) {
                                setSelectedTaskId(n.taskId);
                              }
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors ${
                              n.read ? 'bg-white dark:bg-[#1C241F]' : 'bg-[#E9F0EA]/60 dark:bg-[#1E2E24]/75'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">{n.title}</p>
                            <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5 line-clamp-2">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              title="Personalizar mi perfil y avatar"
              className="rounded-full ring-2 ring-[#E4E0D5] hover:ring-[#567A60] transition-all shrink-0"
              aria-label="Personalizar perfil y avatar"
            >
              <UserAvatar
                uid={user.uid}
                name={currentUserName}
                photoUrl={currentUserPhoto}
                size="sm"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setCreateInitialDraft(null);
                setCreateDefaultQuadrant('do');
                setCreateDefaultDate('');
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva tarea
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'inbox' && (
            <GtdInboxView
              inboxItems={inboxItems}
              tasks={tasks}
              subtasksByTaskId={subtasksByTaskId}
              googleEvents={visibleGoogleEvents}
              canUseAi={canUseAi}
              scope={currentScope}
              assignablePeople={assignablePeople}
              gtdContextOptions={gtdContextOptions}
              tags={tags}
              avatarMap={avatarMap}
              currentUserId={user.uid}
              currentUserName={currentUserName}
              workMinutes={settings.workMinutes || 25}
              activePomodoro={{
                taskId: pomoTaskId,
                mode: pomoMode,
                isRunning: pomoRunning,
                secondsLeft: pomoSecondsLeft,
              }}
              onTogglePomodoroRun={togglePomodoroRun}
              googleToken={googleToken}
              onReconnectGoogle={handleReconnectGoogle}
              onCaptureItem={async (text, notes, source, emailSender) => {
                await addInboxCaptureItem({
                  userId: user.uid,
                  text,
                  notes,
                  source,
                  emailSender,
                });
                showToast('Guardado en el Cubo GTD.');
              }}
              onDeleteInboxItem={async (itemId) => {
                await deleteInboxCaptureItem(user.uid, itemId);
              }}
              onConvertInboxToTask={async (itemId, payload) => {
                const grpMeta =
                  currentScope === 'group' ? resolveGroupMeta(workspaceMode) : undefined;
                await createTaskItem({
                  scope: currentScope,
                  ownerOrGroupId: currentScope === 'group' ? workspaceMode : user.uid,
                  groupName: grpMeta?.groupName,
                  groupMemberIds: grpMeta?.groupMemberIds,
                  creatorId: user.uid,
                  creatorName: currentUserName,
                  ...payload,
                });
                await deleteInboxCaptureItem(user.uid, itemId);
                const delegated = payload.assigneeId && payload.assigneeId !== user.uid;
                showToast(
                  delegated
                    ? `"${payload.title}" delegada a ${payload.assigneeName}.`
                    : `"${payload.title}" movida al espacio activo.`
                );
              }}
              onQuickWinTwoMinutes={async (itemId, titleText) => {
                await deleteInboxCaptureItem(user.uid, itemId);
                showToast(`¡Regla de 2 min cumplida! "${titleText}" resuelta.`);
              }}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onChangeTaskStatus={async (t, nextStatus) => {
                await handleUpdateTask(t, { status: nextStatus });
              }}
              onStartPomodoroForTask={handleStartPomodoroForTask}
              onOpenTagManager={() => setTagManagerOpen(true)}
              onOpenContextManager={() => setContextManagerOpen(true)}
              onOpenCreateTaskForDate={(dateStr) => {
                setCreateInitialDraft(null);
                setCreateDefaultQuadrant('schedule');
                setCreateDefaultDate(dateStr);
                setCreateModalOpen(true);
              }}
              onConvertGoogleEventToTask={handleConvertGoogleEventToTask}
              onOpenAiAssistant={() => setActiveTab('assistant')}
            />
          )}

          {activeTab === 'eisenhower' && (
            <EisenhowerMatrixView
              tasks={tasks}
              subtasksByTaskId={subtasksByTaskId}
              groupNameById={
                workspaceMode === 'all' || externalTaskRefs.length > 0 ? groupNameById : undefined
              }
              assignablePeople={assignablePeople}
              gtdContextOptions={gtdContextOptions}
              tags={tags}
              avatarMap={avatarMap}
              currentUserId={user.uid}
              canManageAssignments={canManageAssignments}
              workMinutes={settings.workMinutes || 25}
              activePomodoro={{
                taskId: pomoTaskId,
                mode: pomoMode,
                isRunning: pomoRunning,
                secondsLeft: pomoSecondsLeft,
              }}
              onTogglePomodoroRun={togglePomodoroRun}
              onQuickCreate={handleQuickCreateTask}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onMoveQuadrant={async (t, q) => {
                await handleUpdateTask(t, { quadrant: q });
              }}
              onToggleComplete={async (t) => {
                const nextStatus: TaskStatus = t.status === 'completed' ? 'pending' : 'completed';
                await handleUpdateTask(t, { status: nextStatus });
              }}
              onChangeTaskStatus={async (t, nextStatus) => {
                await handleUpdateTask(t, { status: nextStatus });
              }}
              onToggleSubtaskComplete={handleToggleSubtaskComplete}
              onStartPomodoroForTask={handleStartPomodoroForTask}
              onDuplicateTask={(t) => setDuplicateTargetTask(t)}
              onOpenTagManager={() => setTagManagerOpen(true)}
              onOpenContextManager={() => setContextManagerOpen(true)}
            />
          )}

          {activeTab === 'planner' && (
            <MondayPlannerView
              tasks={tasks}
              subtasksByTaskId={subtasksByTaskId}
              groupNameById={
                workspaceMode === 'all' || externalTaskRefs.length > 0 ? groupNameById : undefined
              }
              groupRoleById={groupRoleById}
              isGlobalAdmin={isGlobalAdmin}
              assignablePeople={assignablePeople}
              tags={tags}
              avatarMap={avatarMap}
              currentUserId={user.uid}
              canManageAssignments={canManageAssignments}
              googleEvents={visibleGoogleEvents}
              hasGoogleToken={Boolean(googleToken)}
              isLoadingGoogleEvents={isLoadingGoogleEvents}
              googleEventsError={googleEventsError}
              pomoSecondsLeft={pomoSecondsLeft}
              pomoTotalSeconds={getModeDurationMinutes(pomoMode) * 60}
              pomoIsRunning={pomoRunning}
              workMinutes={settings.workMinutes || 25}
              activePomodoro={{
                taskId: pomoTaskId,
                mode: pomoMode,
                isRunning: pomoRunning,
                secondsLeft: pomoSecondsLeft,
              }}
              completedSessionsToday={todaySessions.filter((s) => s.mode === 'work').length}
              onTogglePomoRun={togglePomodoroRun}
              onSwitchShortBreak={() => handleChangePomoMode('short_break')}
              onRefreshGoogleEvents={handleRefreshGoogleEvents}
              onReconnectGoogle={handleReconnectGoogle}
              onSyncTaskToGoogleCalendar={requestSyncTaskToGoogleCalendar}
              onSendTaskEmail={openEmailForTask}
              onSendTaskWhatsApp={openWhatsAppForTask}
              onCreateTaskModal={(q, dateStr, defaultTagId) => {
                setCreateInitialDraft(defaultTagId ? { tagIds: [defaultTagId] } : null);
                setCreateDefaultQuadrant(q || 'do');
                setCreateDefaultDate(dateStr || '');
                setCreateModalOpen(true);
              }}
              onConvertGoogleEventToTask={handleConvertGoogleEventToTask}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onUpdateTaskQuick={handleUpdateTask}
              onToggleSubtaskComplete={handleToggleSubtaskComplete}
              onStartPomodoroForTask={handleStartPomodoroForTask}
              onDuplicateTask={(t) => setDuplicateTargetTask(t)}
              onOpenTagManager={() => setTagManagerOpen(true)}
            />
          )}

          {activeTab === 'gcalendar' && (
            <GoogleCalendarView
              tasks={tasks}
              subtasksByTaskId={subtasksByTaskId}
              currentUserId={user.uid}
              avatarMap={avatarMap}
              googleEvents={visibleGoogleEvents}
              googleCalendars={googleCalendars}
              needsCalendarListReconnect={needsCalendarListReconnect}
              hasGoogleToken={Boolean(googleToken)}
              isLoadingEvents={isLoadingGoogleEvents}
              eventsError={googleEventsError}
              workMinutes={settings.workMinutes || 25}
              timeZone={activeTimeZone}
              activePomodoro={{
                taskId: pomoTaskId,
                mode: pomoMode,
                isRunning: pomoRunning,
                secondsLeft: pomoSecondsLeft,
              }}
              onChangeTimeZone={handleChangeTimeZone}
              onRefreshEvents={handleRefreshGoogleEvents}
              onReconnectGoogle={handleReconnectGoogle}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onRequestCreateEvent={requestCreateGoogleCalendarEvent}
              onRequestDeleteEvent={requestDeleteGoogleCalendarEvent}
              onRequestTimeBlockTask={requestTimeBlockTask}
              onConvertEventToTask={handleConvertGoogleEventToTask}
            />
          )}

          {activeTab === 'pomodoro' && (
            <PomodoroView
              mode={pomoMode}
              secondsLeft={pomoSecondsLeft}
              totalSeconds={getModeDurationMinutes(pomoMode) * 60}
              isRunning={pomoRunning}
              activeTask={pomoTask}
              tasks={tasks}
              todaySessions={todaySessions}
              settings={settings}
              pushPermission={pushPermission}
              onChangeMode={handleChangePomoMode}
              onToggleRun={togglePomodoroRun}
              onReset={handleResetPomo}
              onCompleteEarly={completePomodoroCycle}
              onSelectActiveTask={handleSelectActivePomoTask}
              onSaveSettings={async (patch) => {
                await updateUserPrivateSettings(user.uid, patch);
                setSettings((prev) => {
                  const next = { ...prev, ...patch };
                  if (!pomoRunning) {
                    const mins =
                      pomoMode === 'work'
                        ? next.workMinutes
                        : pomoMode === 'short_break'
                          ? next.shortBreakMinutes
                          : next.longBreakMinutes;
                    setPomoSecondsLeft(mins * 60);
                  }
                  return next;
                });
                showToast('Configuración Pomodoro guardada.');
              }}
              onRequestPush={handleRequestPush}
              onEnterDeepWork={() => setDeepWorkActive(true)}
            />
          )}

          {activeTab === 'automations' && (
            <AutomationsView
              rules={automationRules}
              scope={currentScope}
              workspaceName={currentWorkspaceName}
              members={activeGroupMembers}
              currentUserId={user.uid}
              currentUserName={currentUserName}
              canManageRules={canManageAssignments}
              onCreateRule={async (payload) => {
                await createAutomationRule({
                  scope: currentScope,
                  ownerOrGroupId: currentScope === 'group' ? workspaceMode : user.uid,
                  creatorId: user.uid,
                  ...payload,
                });
                showToast('Automatización creada.');
              }}
              onToggleRule={async (ruleId, enabled) => {
                await toggleAutomationRule(
                  currentScope,
                  currentScope === 'group' ? workspaceMode : user.uid,
                  ruleId,
                  enabled
                );
              }}
              onDeleteRule={async (ruleId) => {
                await deleteAutomationRule(
                  currentScope,
                  currentScope === 'group' ? workspaceMode : user.uid,
                  ruleId
                );
                showToast('Regla eliminada.');
              }}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsHistoryView
              tasks={tasks}
              pomodoroSessions={pomodoroSessions}
              subtasksByTaskId={subtasksByTaskId}
              collaborators={collaborators}
              googleEvents={visibleGoogleEvents}
              avatarMap={avatarMap}
              currentUserId={user.uid}
              timeZone={activeTimeZone}
              workMinutes={settings.workMinutes || 25}
              activePomodoro={{
                taskId: pomoTaskId,
                mode: pomoMode,
                isRunning: pomoRunning,
                secondsLeft: pomoSecondsLeft,
              }}
              onSendWeeklyEmailReport={openEmailForWeeklyReport}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onToggleTaskComplete={async (t) => {
                const nextStatus: TaskStatus = t.status === 'completed' ? 'pending' : 'completed';
                await handleUpdateTask(t, { status: nextStatus });
              }}
              onChangeTaskStatus={async (t, nextStatus) => {
                await handleUpdateTask(t, { status: nextStatus });
              }}
              onToggleSubtaskComplete={handleToggleSubtaskComplete}
              onStartPomodoroForTask={handleStartPomodoroForTask}
              onSendTaskEmail={openEmailForTask}
              onSendTaskWhatsApp={openWhatsAppForTask}
              onConvertGoogleEventToTask={handleConvertGoogleEventToTask}
              onSendBirthdayEmail={openBirthdayEmail}
              onSendBirthdayWhatsApp={openBirthdayWhatsApp}
              onCreateTaskModal={() => {
                const todayStr = getZonedDateParts(new Date(), activeTimeZone).dateKey;
                setCreateInitialDraft({ startDate: todayStr, dueDate: todayStr, quadrant: 'do' });
                setCreateDefaultQuadrant('do');
                setCreateDefaultDate(todayStr);
                setCreateModalOpen(true);
              }}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'chat' && (
            <MessagingView
              currentUserId={user.uid}
              currentUserName={currentUserName}
              currentUserPhoto={currentUserPhoto}
              groupRefs={groupRefs}
              directoryUsers={directoryUsers}
              avatarMap={avatarMap}
            />
          )}

          {activeTab === 'groups' && (
            <GroupsRolesView
              currentUserId={user.uid}
              isGlobalAdmin={isGlobalAdmin}
              groupRefs={groupRefs}
              activeGroup={activeGroup}
              activeGroupMembers={activeGroupMembers}
              directoryUsers={directoryUsers}
              connections={connections}
              avatarMap={avatarMap}
              onOpenProfileEditor={() => setProfileModalOpen(true)}
              onSelectGroupWorkspace={(gid) => setWorkspaceMode(gid)}
              onCreateGroup={async (name, desc) => {
                const created = await createWorkGroup(user, name, desc, {
                  displayName: currentUserName,
                  photoUrl: currentUserPhoto,
                });
                setWorkspaceMode(created.groupId);
              }}
              onJoinGroupByCode={async (code) => {
                const joined = await joinGroupByInviteCode(user, code, {
                  displayName: currentUserName,
                  photoUrl: currentUserPhoto,
                });
                setWorkspaceMode(joined.groupId);
              }}
              onAddTeammate={async (target, role) => {
                if (!activeGroup) return;
                await addTeammateToGroup(
                  activeGroup.id,
                  activeGroup.name,
                  target,
                  role,
                  user.uid,
                  currentUserName
                );
                showToast(`${target.displayName} sumado al grupo.`);
              }}
              onChangeMemberRole={async (memberUid, role) => {
                if (!activeGroup) return;
                await updateMemberRoleInGroup(
                  activeGroup.id,
                  activeGroup.name,
                  memberUid,
                  role,
                  user.uid,
                  currentUserName
                );
                showToast('Rol actualizado en el grupo.');
              }}
              onRemoveMember={async (memberUid) => {
                if (!activeGroup) return;
                await removeMemberFromGroup(activeGroup.id, memberUid);
                showToast('Miembro removido del grupo.');
              }}
              onToggleGlobalAdmin={async (targetUid, makeAdmin) => {
                await setGlobalAdminRole(targetUid, makeAdmin, user.uid, currentUserName);
                showToast(
                  makeAdmin
                    ? 'Usuario designado como Administrador global.'
                    : 'Rol de Administrador global revocado.'
                );
              }}
              onRequestSendInviteEmail={requestSendInviteEmail}
              onStartDirectChatWithUser={async (target) => {
                await ensureDirectChatThread(
                  { uid: user.uid, displayName: currentUserName },
                  { uid: target.uid, displayName: target.displayName }
                );
                setActiveTab('chat');
                showToast(`Conversación directa lista con ${target.displayName}.`);
              }}
              onAddCompanion={handleAddCompanion}
              onRemoveCompanion={handleRemoveCompanion}
            />
          )}

          {activeTab === 'collaborators' && (
            <CollaboratorsView
              collaborators={collaborators}
              tasks={tasks}
              subtasksByTaskId={subtasksByTaskId}
              settings={settings}
              timeZone={activeTimeZone}
              hasGoogleToken={Boolean(googleToken)}
              onCreateCollaborator={handleCreateCollaborator}
              onUpdateCollaborator={handleUpdateCollaborator}
              onDeleteCollaborator={handleDeleteCollaborator}
              onSaveReminderSettings={handleSaveReminderSettings}
              onAssignTaskToCollaborator={handleAssignTaskToCollaborator}
              onSendTaskEmail={openEmailForTask}
              onSendTaskWhatsApp={openWhatsAppForTask}
              onSendCollaboratorEmail={openEmailForCollaborator}
              onSendCollaboratorWhatsApp={openWhatsAppForCollaborator}
              onSendBirthdayEmail={openBirthdayEmail}
              onSendBirthdayWhatsApp={openBirthdayWhatsApp}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
            />
          )}

          {activeTab === 'assistant' && canUseAi && (
            <AiAssistantView
              workspaceName={currentWorkspaceName}
              tasks={tasks}
              weeklyPomodoros={weeklyPomodorosCount}
              onApplySuggestedTask={handleApplyAiTask}
              onApplyReclassification={handleApplyAiReclassification}
            />
          )}
        </main>
      </div>

      {/* ==================== DEEP WORK OVERLAY ==================== */}
      <DeepWorkOverlay
        open={deepWorkActive}
        mode={pomoMode}
        secondsLeft={pomoSecondsLeft}
        totalSeconds={getModeDurationMinutes(pomoMode) * 60}
        isRunning={pomoRunning}
        activeTask={pomoTask}
        tasks={tasks}
        completedSessionsToday={todaySessions.filter((s) => s.mode === 'work').length}
        onChangeMode={handleChangePomoMode}
        onToggleRun={togglePomodoroRun}
        onReset={handleResetPomo}
        onCompleteEarly={completePomodoroCycle}
        onSelectActiveTask={handleSelectActivePomoTask}
        onToggleTaskComplete={async (t) => {
          const nextStatus: TaskStatus = t.status === 'completed' ? 'pending' : 'completed';
          await handleUpdateTask(t, { status: nextStatus });
        }}
        onExit={() => setDeepWorkActive(false)}
      />

      {/* ==================== MODALS & DRAWERS ==================== */}
      <TaskDetailDrawer
        task={selectedTask}
        allTasks={tasks}
        assignablePeople={drawerAssignablePeople}
        gtdContextOptions={gtdContextOptions}
        tags={tags}
        avatarMap={avatarMap}
        currentUserId={user.uid}
        currentUserName={currentUserName}
        canManageAssignments={drawerCanManageAssignments}
        canUseAi={canUseAi}
        isGlobalAdmin={isGlobalAdmin}
        googleToken={googleToken}
        onReconnectGoogle={handleReconnectGoogle}
        onOpenTagManager={() => setTagManagerOpen(true)}
        onOpenContextManager={() => setContextManagerOpen(true)}
        onClose={() => setSelectedTaskId(null)}
        onUpdateTask={handleUpdateTask}
        workMinutes={settings.workMinutes || 25}
        activePomodoro={{
          taskId: pomoTaskId,
          mode: pomoMode,
          isRunning: pomoRunning,
          secondsLeft: pomoSecondsLeft,
        }}
        onTogglePomodoroRun={togglePomodoroRun}
        groupRefs={groupRefs}
        groupName={
          selectedTask?.scope === 'group' && selectedTask.groupId
            ? resolveGroupMeta(selectedTask.groupId).groupName
            : undefined
        }
        groupMemberIds={
          selectedTask?.scope === 'group' && selectedTask.groupId
            ? resolveGroupMeta(selectedTask.groupId).groupMemberIds
            : undefined
        }
        onMoveTaskToWorkspace={handleMoveTaskToWorkspace}
        onDuplicateTask={(t) => setDuplicateTargetTask(t)}
        onDeleteTask={handleDeleteTask}
        onStartPomodoro={handleStartPomodoroForTask}
        onSyncCalendar={requestSyncTaskToGoogleCalendar}
        onSendEmail={openEmailForTask}
        onSendWhatsApp={openWhatsAppForTask}
      />

      <DuplicateTaskModal
        task={duplicateTargetTask}
        onClose={() => setDuplicateTargetTask(null)}
        onConfirm={handleConfirmDuplicateTask}
      />

      <TaskCreateModal
        open={createModalOpen}
        scope={currentScope}
        groupRefs={groupRefs}
        defaultWorkspaceTarget={workspaceScope === 'group' ? workspaceMode : 'personal'}
        defaultQuadrant={createDefaultQuadrant}
        defaultDate={createDefaultDate}
        workMinutes={settings.workMinutes || 25}
        initialDraft={createInitialDraft}
        assignablePeople={assignablePeople}
        gtdContextOptions={gtdContextOptions}
        tags={tags}
        avatarMap={avatarMap}
        currentUserId={user.uid}
        currentUserName={currentUserName}
        onOpenTagManager={() => setTagManagerOpen(true)}
        onOpenContextManager={() => setContextManagerOpen(true)}
        onClose={() => {
          setCreateModalOpen(false);
          setCreateInitialDraft(null);
        }}
        onCreate={handleCreateDetailedTask}
      />

      <ProfileAvatarModal
        open={profileModalOpen}
        displayName={currentUserName}
        photoUrl={currentUserPhoto}
        googlePhotoUrl={user.photoURL}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
      />

      <TagManagerModal
        open={tagManagerOpen}
        workspaceName={currentWorkspaceName}
        tags={tags}
        tasks={tasks}
        currentUserId={user.uid}
        canDeleteAnyTag={canManageAssignments}
        onClose={() => setTagManagerOpen(false)}
        onCreateTag={handleCreateTag}
        onUpdateTag={handleUpdateTag}
        onDeleteTag={handleDeleteTag}
      />

      <GtdContextManagerModal
        open={contextManagerOpen}
        workspaceLabel={currentWorkspaceName}
        contexts={gtdContexts}
        tasks={tasks}
        onClose={() => setContextManagerOpen(false)}
        onCreateContext={handleCreateGtdContext}
        onUpdateContext={handleUpdateGtdContext}
        onDeleteContext={handleDeleteGtdContext}
        onImportStarters={handleImportStarterGtdContexts}
      />

      <EmailComposeModal
        open={emailModal.open}
        defaultTo={emailModal.to}
        defaultSubject={emailModal.subject}
        defaultBody={emailModal.body}
        onClose={() => setEmailModal((prev) => ({ ...prev, open: false }))}
        onReviewAndConfirm={handleReviewEmailAndConfirm}
      />

      <WhatsAppComposeModal
        open={whatsAppModal.open}
        recipientName={whatsAppModal.recipientName}
        defaultPhone={whatsAppModal.phone}
        defaultMessage={whatsAppModal.message}
        contextLabel={whatsAppModal.contextLabel}
        onClose={() => setWhatsAppModal((prev) => ({ ...prev, open: false }))}
      />

      {confirmState && (
        <ConfirmDialog
          {...confirmState}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {toast && !deepWorkActive && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#263B2D] text-[#FAF8F3] border border-[#567A60]/40 text-xs font-medium px-4 py-3 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

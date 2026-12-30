import { Ocean } from './Ocean';
import { WheelField } from './WheelField';
import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Play,
  CalendarPlus,
  Mail,
  Trash2,
  Plus,
  CheckSquare,
  Square,
  Paperclip,
  Link2,
  Upload,
  Send,
  Archive,
  ExternalLink,
  Sparkles,
  HardDrive,
  Search,
  AtSign,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileText,
  Tag,
  Save,
  Settings2,
  FolderInput,
  CheckCircle2,
  Copy,
  Clock,
  Pause,
  MessageCircle,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, getCurrentIdToken, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addAttachmentToTask,
  addCommentToTask,
  addSubtaskToTask,
  deleteAttachmentFromTask,
  deleteCommentFromTask,
  deleteSubtaskFromTask,
  getTaskCollectionPath,
  isCollaboratorId,
  toggleSubtaskCompleted,
  updateSubtaskItem,
} from '../lib/firestoreService';
import { searchGoogleDriveFiles, WorkspaceAuthError } from '../lib/workspaceApi';
import { DEFAULT_RECURRENCE, sanitizeRecurrence } from '../lib/recurrence';
import { RecurrenceConfigControl } from './RecurrenceConfigControl';
import { UserAvatar } from './UserAvatar';
import { TaskTagBadge } from './TaskTagBadges';
import { TomatoIcon } from './TomatoIcon';
import {
  addMinutesToTime,
  calculateEstimatedMinutes,
  formatCountdownMMSS,
  formatDurationMinutes,
  sanitizeStartTime,
} from '../lib/timeUtils';
import {
  GTD_CONTEXTS,
  QUADRANT_META,
  type ActivePomodoroState,
  type AssignablePerson,
  type EisenhowerQuadrant,
  type GoogleDriveFile,
  type GroupRef,
  type SubtaskItem,
  type TaskAttachment,
  type TaskComment,
  type TaskItem,
  type TaskRecurrence,
  type TaskStatus,
  type TaskTag,
} from '../types/pomotask';

export type AvatarLookupMap = Record<string, { displayName: string; photoUrl: string }>;

interface TaskDetailDrawerProps {
  historyControls?: React.ReactNode;
  task: TaskItem | null;
  allTasks?: TaskItem[];
  assignablePeople: AssignablePerson[];
  gtdContextOptions: Array<{ id: string; label: string }>;
  tags: TaskTag[];
  avatarMap: AvatarLookupMap;
  currentUserId: string;
  currentUserName: string;
  canManageAssignments: boolean;
  isGlobalAdmin: boolean;
  canUseAi?: boolean;
  googleToken?: string | null;
  onReconnectGoogle?: () => Promise<void>;
  onOpenTagManager: () => void;
  onOpenContextManager: () => void;
  onClose: () => void;
  onUpdateTask: (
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
  ) => Promise<void>;
  workMinutes?: number;
  activePomodoro?: ActivePomodoroState | null;
  onTogglePomodoroRun?: () => void;
  groupRefs?: GroupRef[];
  groupName?: string;
  groupMemberIds?: string[];
  onMoveTaskToWorkspace?: (
    task: TaskItem,
    target: { scope: 'personal' | 'group'; groupId?: string }
  ) => Promise<void>;
  onDuplicateTask?: (task: TaskItem) => void;
  onDeleteTask: (task: TaskItem) => Promise<void>;
  onStartPomodoro: (task: TaskItem) => void;
  onSyncCalendar: (task: TaskItem) => void;
  onSendEmail: (task: TaskItem) => void;
  onSendWhatsApp?: (task: TaskItem) => void;
}

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  historyControls,
  task,
  allTasks = [],
  assignablePeople,
  gtdContextOptions,
  tags,
  avatarMap,
  currentUserId,
  currentUserName,
  canManageAssignments,
  isGlobalAdmin,
  canUseAi = false,
  googleToken,
  onReconnectGoogle,
  onOpenTagManager,
  onOpenContextManager,
  onClose,
  onUpdateTask,
  workMinutes = 25,
  activePomodoro = null,
  onTogglePomodoroRun,
  groupRefs = [],
  groupName,
  groupMemberIds,
  onMoveTaskToWorkspace,
  onDuplicateTask,
  onDeleteTask,
  onStartPomodoro,
  onSyncCalendar,
  onSendEmail,
  onSendWhatsApp,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quadrant, setQuadrant] = useState<EisenhowerQuadrant>('do');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [context, setContext] = useState('');
  const [isProject, setIsProject] = useState(false);
  const [dependsOnTaskId, setDependsOnTaskId] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [recurrence, setRecurrence] = useState<TaskRecurrence>({ ...DEFAULT_RECURRENCE });
  const [estimatedPomodoros, setEstimatedPomodoros] = useState(1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [targetWorkspace, setTargetWorkspace] = useState('personal');
  const [movingWorkspace, setMovingWorkspace] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const syncedTaskIdRef = useRef<string | null>(null);
  const dirtyFieldsRef = useRef<Set<string>>(new Set());

  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);

  // New subtask creation fields
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDescription, setNewSubtaskDescription] = useState('');
  const [newSubtaskDueDate, setNewSubtaskDueDate] = useState('');
  const [newSubtaskAssignee, setNewSubtaskAssignee] = useState('');
  const [showNewSubtaskDetails, setShowNewSubtaskDetails] = useState(false);

  // Expanded subtask detail / edit state
  const [expandedSubtaskId, setExpandedSubtaskId] = useState<string | null>(null);
  const [editSubTitle, setEditSubTitle] = useState('');
  const [editSubDesc, setEditSubDesc] = useState('');
  const [editSubDueDate, setEditSubDueDate] = useState('');
  const [editSubAssigneeId, setEditSubAssigneeId] = useState('');
  const [savingSubtaskId, setSavingSubtaskId] = useState<string | null>(null);

  const [newCommentText, setNewCommentText] = useState('');
  const [selectedMentionIds, setSelectedMentionIds] = useState<string[]>([]);
  const [linkName, setLinkName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  // PomoTask AI Card Assistants
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [summarizingComments, setSummarizingComments] = useState(false);
  const [commentsSummary, setCommentsSummary] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Google Drive Explorer
  const [showDrivePicker, setShowDrivePicker] = useState(false);
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFile[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const markDirty = (field: string) => {
    dirtyFieldsRef.current.add(field);
    setSaveError(null);
    setSaveSuccess(null);
  };

  useEffect(() => {
    if (!task) {
      syncedTaskIdRef.current = null;
      dirtyFieldsRef.current.clear();
      setSaveError(null);
      setSaveSuccess(null);
      return;
    }

    const isDifferentTask = syncedTaskIdRef.current !== task.id;
    if (isDifferentTask) {
      syncedTaskIdRef.current = task.id;
      dirtyFieldsRef.current.clear();
      setTitle(task.title || '');
      setDescription(task.description || '');
      setQuadrant(task.quadrant);
      setStatus(task.status);
      setAssigneeId(task.assigneeId || '');
      setDueDate(task.dueDate || '');
      setStartDate(task.startDate || '');
      setStartTime(task.startTime || '');
      setContext(task.context || '');
      setIsProject(Boolean(task.isProject));
      setDependsOnTaskId(task.dependsOnTaskId || '');
      setSelectedTagIds(task.tagIds || []);
      setRecurrence(sanitizeRecurrence(task.recurrence));
      setEstimatedPomodoros(
        typeof task.estimatedPomodoros === 'number' && Number.isFinite(task.estimatedPomodoros) && task.estimatedPomodoros >= 1
          ? task.estimatedPomodoros
          : 1
      );
      setNewSubtaskAssignee(task.assigneeId || '');
      setNewSubtaskTitle('');
      setNewSubtaskDescription('');
      setNewSubtaskDueDate('');
      setShowNewSubtaskDetails(false);
      setExpandedSubtaskId(null);
      setAttachmentError(null);
      setCommentsSummary(null);
      setAiError(null);
      setSaveError(null);
      setSaveSuccess(null);
      setSelectedMentionIds([]);
      setShowDrivePicker(false);
      setTargetWorkspace(task.scope === 'group' && task.groupId ? task.groupId : 'personal');
      setMovingWorkspace(false);
      return;
    }

    // Same task updated in background: only sync untouched fields so local edits are never wiped
    const dirty = dirtyFieldsRef.current;
    if (!dirty.has('title')) setTitle(task.title || '');
    if (!dirty.has('description')) setDescription(task.description || '');
    if (!dirty.has('quadrant')) setQuadrant(task.quadrant);
    if (!dirty.has('status')) setStatus(task.status);
    if (!dirty.has('assigneeId')) setAssigneeId(task.assigneeId || '');
    if (!dirty.has('dueDate')) setDueDate(task.dueDate || '');
    if (!dirty.has('startDate')) setStartDate(task.startDate || '');
    if (!dirty.has('startTime')) setStartTime(task.startTime || '');
    if (!dirty.has('context')) setContext(task.context || '');
    if (!dirty.has('isProject')) setIsProject(Boolean(task.isProject));
    if (!dirty.has('dependsOnTaskId')) setDependsOnTaskId(task.dependsOnTaskId || '');
    if (!dirty.has('tagIds')) setSelectedTagIds(task.tagIds || []);
    if (!dirty.has('recurrence')) setRecurrence(sanitizeRecurrence(task.recurrence));
    if (!dirty.has('estimatedPomodoros')) {
      setEstimatedPomodoros(
        typeof task.estimatedPomodoros === 'number' && Number.isFinite(task.estimatedPomodoros) && task.estimatedPomodoros >= 1
          ? task.estimatedPomodoros
          : 1
      );
    }
    setTargetWorkspace(task.scope === 'group' && task.groupId ? task.groupId : 'personal');
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [task, onClose]);

  const taskId = task?.id;
  const taskScope = task?.scope;
  const taskOwnerOrGroup = task ? (task.scope === 'group' ? task.groupId : task.creatorId) : '';

  useEffect(() => {
    if (!taskId || !taskScope || !taskOwnerOrGroup) {
      setSubtasks([]);
      setComments([]);
      setAttachments([]);
      return;
    }

    const basePath = `${getTaskCollectionPath(taskScope, taskOwnerOrGroup)}/${taskId}`;

    const unsubSubtasks = onSnapshot(
      query(collection(db, `${basePath}/subtasks`), where('taskId', '==', taskId), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SubtaskItem, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setSubtasks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePath}/subtasks`)
    );

    const unsubComments = onSnapshot(
      query(collection(db, `${basePath}/comments`), where('taskId', '==', taskId), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskComment, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setComments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePath}/comments`)
    );

    const unsubAttachments = onSnapshot(
      query(collection(db, `${basePath}/attachments`), where('taskId', '==', taskId), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskAttachment, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setAttachments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePath}/attachments`)
    );

    return () => {
      unsubSubtasks();
      unsubComments();
      unsubAttachments();
    };
  }, [taskId, taskScope, taskOwnerOrGroup]);

  if (!task) return null;

  const isArchived = task.status === 'archived';
  const isSharedParticipant =
    task.scope === 'shared' && Boolean(task.participantIds?.includes(currentUserId));
  const isTier1 =
    isGlobalAdmin ||
    task.scope === 'personal' ||
    isSharedParticipant ||
    task.creatorId === currentUserId ||
    task.assigneeId === currentUserId ||
    canManageAssignments;
  const isGroupLeaderForTask =
    task.scope === 'group' &&
    groupRefs.some((g) => g.groupId === task.groupId && g.role === 'leader');
  const canDeleteTask =
    isGlobalAdmin ||
    task.scope === 'personal' ||
    task.creatorId === currentUserId ||
    isGroupLeaderForTask;
  const canEditFields = isTier1 && (!isArchived || isGlobalAdmin);
  const canEditStatusOnly = !isArchived || isGlobalAdmin;

  const contextOptions = gtdContextOptions.length > 0 ? gtdContextOptions : GTD_CONTEXTS;

  const taskAssignableOptions: AssignablePerson[] = (() => {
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

  const otherTasks = allTasks.filter((other) => other.id !== task.id && other.status !== 'archived');
  const todayKey = new Date().toISOString().slice(0, 10);

  const toggleTagId = (tagId: string) => {
    markDirty('tagIds');
    setSelectedTagIds((prev) => {
      if (prev.includes(tagId)) return prev.filter((id) => id !== tagId);
      if (prev.length >= 8) return prev;
      return [...prev, tagId];
    });
  };

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      if (canEditFields) {
        const selectedPerson = taskAssignableOptions.find((p) => p.uid === assigneeId);
        await onUpdateTask(task, {
          title: title.trim(),
          description: description.trim(),
          quadrant,
          status,
          dueDate,
          startDate,
          startTime: sanitizeStartTime(startTime),
          context,
          isProject,
          dependsOnTaskId,
          tagIds: selectedTagIds,
          recurrence: sanitizeRecurrence(recurrence),
          estimatedPomodoros,
          ...(selectedPerson && selectedPerson.uid !== task.assigneeId
            ? { assigneeId: selectedPerson.uid, assigneeName: selectedPerson.displayName }
            : {}),
        });
      } else if (canEditStatusOnly) {
        await onUpdateTask(task, { status, tagIds: selectedTagIds });
      }
      dirtyFieldsRef.current.clear();
      setSaveSuccess('Cambios guardados.');
      setTimeout(() => {
        setSaveSuccess((curr) => (curr === 'Cambios guardados.' ? null : curr));
      }, 3000);
    } catch (err) {
      let friendly = 'No se pudieron guardar los cambios. Intentá nuevamente.';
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
            friendly = `Sin permisos suficientes para guardar esta tarea${detail}.${diagSuffix}`;
          } else if (parsed.error) {
            friendly = `Error al guardar: ${parsed.error}`;
          }
        } catch {
          if (
            err.message.includes('permission-denied') ||
            err.message.includes('Missing or insufficient permissions')
          ) {
            friendly = 'Sin permisos suficientes para guardar los cambios en esta tarea.';
          } else if (err.message) {
            friendly = `Error al guardar: ${err.message}`;
          }
        }
      }
      setSaveError(friendly);
    } finally {
      setSaving(false);
    }
  };

  const handleAiGenerateDescription = async () => {
    if (!canUseAi || !title.trim() || !canEditFields) return;
    setGeneratingDesc(true);
    setAiError(null);
    try {
      const idToken = await getCurrentIdToken();
      const res = await fetch('/api/ai/task-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          action: 'generate_description',
          title: title.trim(),
          description: description.trim(),
          quadrant: QUADRANT_META[quadrant].label,
          context,
        }),
      });
      const data = (await res.json()) as { result?: string; error?: string };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'No se pudo generar la descripción con IA.');
      }
      setDescription(data.result.slice(0, 3000));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al consultar PomoTask AI.');
    } finally {
      setGeneratingDesc(false);
    }
  };

  const handleAiSummarizeComments = async () => {
    if (!canUseAi || comments.length === 0) return;
    setSummarizingComments(true);
    setAiError(null);
    try {
      const idToken = await getCurrentIdToken();
      const res = await fetch('/api/ai/task-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          action: 'summarize_comments',
          title: title.trim(),
          comments: comments.map((c) => ({ authorName: c.authorName, text: c.text })),
        }),
      });
      const data = (await res.json()) as { result?: string; error?: string };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'No se pudo resumir el hilo de comentarios.');
      }
      setCommentsSummary(data.result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al resumir comentarios con IA.');
    } finally {
      setSummarizingComments(false);
    }
  };

  const handleSearchDrive = async (queryOverride?: string) => {
    if (!googleToken) {
      setDriveError('Conectá tu cuenta de Google para explorar y adjuntar archivos de Google Drive.');
      return;
    }
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const files = await searchGoogleDriveFiles(googleToken, queryOverride ?? driveQuery);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Error al consultar Google Drive.');
      }
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleAttachDriveFile = async (file: GoogleDriveFile) => {
    const fileUrl = file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`;
    await addAttachmentToTask(task, {
      name: `${file.name} (Google Drive)`,
      mimeType: file.mimeType || 'application/vnd.google-apps.file',
      sizeBytes: Number(file.size || 0),
      url: fileUrl,
      kind: 'link',
      uploaderId: currentUserId,
      uploaderName: currentUserName,
    });
    setShowDrivePicker(false);
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    const assignedPerson = taskAssignableOptions.find((m) => m.uid === newSubtaskAssignee);
    await addSubtaskToTask(task, {
      title: newSubtaskTitle.trim(),
      description: newSubtaskDescription.trim(),
      dueDate: newSubtaskDueDate,
      assigneeId: assignedPerson?.uid || currentUserId,
      assigneeName: assignedPerson?.displayName || currentUserName,
      creatorId: currentUserId,
      creatorName: currentUserName,
      groupName,
      groupMemberIds,
    });
    setNewSubtaskTitle('');
    setNewSubtaskDescription('');
    setNewSubtaskDueDate('');
    setShowNewSubtaskDetails(false);
  };

  const handleExpandSubtask = (sub: SubtaskItem) => {
    if (expandedSubtaskId === sub.id) {
      setExpandedSubtaskId(null);
      return;
    }
    setExpandedSubtaskId(sub.id);
    setEditSubTitle(sub.title);
    setEditSubDesc(sub.description || '');
    setEditSubDueDate(sub.dueDate || '');
    setEditSubAssigneeId(sub.assigneeId || currentUserId);
  };

  const handleSaveSubtaskDetails = async (sub: SubtaskItem) => {
    if (!editSubTitle.trim()) return;
    setSavingSubtaskId(sub.id);
    try {
      const canReassignSub =
        isGlobalAdmin ||
        task.scope === 'personal' ||
        isSharedParticipant ||
        canManageAssignments ||
        sub.creatorId === currentUserId ||
        sub.assigneeId === currentUserId;
      const chosenPerson = taskAssignableOptions.find((m) => m.uid === editSubAssigneeId);
      await updateSubtaskItem(
        task,
        sub.id,
        {
          title: editSubTitle.trim(),
          description: editSubDesc.trim(),
          dueDate: editSubDueDate,
          ...(canReassignSub && chosenPerson
            ? { assigneeId: chosenPerson.uid, assigneeName: chosenPerson.displayName }
            : {}),
        },
        undefined,
        {
          uid: currentUserId,
          name: currentUserName,
          previousAssigneeId: sub.assigneeId,
          groupName,
          groupMemberIds,
        }
      );
      setExpandedSubtaskId(null);
    } finally {
      setSavingSubtaskId(null);
    }
  };

  const handleInsertMention = (person: AssignablePerson) => {
    const tag = `@${person.displayName} `;
    setNewCommentText((prev) =>
      prev.includes(`@${person.displayName}`)
        ? prev
        : `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${tag}`
    );
    setSelectedMentionIds((prev) => (prev.includes(person.uid) ? prev : [...prev, person.uid]));
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCommentText.trim();
    if (!trimmed) return;

    const detectedIds = new Set<string>(selectedMentionIds);
    taskAssignableOptions.forEach((m) => {
      if (trimmed.toLowerCase().includes(`@${m.displayName.toLowerCase()}`)) {
        detectedIds.add(m.uid);
      }
    });

    await addCommentToTask(task, {
      authorId: currentUserId,
      authorName: currentUserName,
      text: trimmed,
      mentionedUserIds: Array.from(detectedIds),
    });
    setNewCommentText('');
    setSelectedMentionIds([]);
  };

  const handleAddLinkAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttachmentError(null);
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
      setAttachmentError('Ingresá un enlace válido que comience con https:// o http://.');
      return;
    }
    await addAttachmentToTask(task, {
      name: linkName.trim() || trimmedUrl.slice(0, 60),
      mimeType: 'text/uri-list',
      sizeBytes: 0,
      url: trimmedUrl,
      kind: 'link',
      uploaderId: currentUserId,
      uploaderName: currentUserName,
    });
    setLinkName('');
    setLinkUrl('');
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setAttachmentError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
      setAttachmentError(
        'El archivo supera 200 KB. Para archivos grandes, adjuntá desde Google Drive o por enlace.'
      );
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        await addAttachmentToTask(task, {
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          url: dataUrl,
          kind: 'file',
          uploaderId: currentUserId,
          uploaderName: currentUserName,
        });
      } catch (err) {
        setAttachmentError(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const effectiveWorkMinutes = Math.max(1, Math.round(workMinutes || 25));
  const totalPoms = Math.max(1, estimatedPomodoros);
  const completedPoms = task.completedPomodoros;
  const estimatedTotalMinutes = calculateEstimatedMinutes(totalPoms, effectiveWorkMinutes);
  const cleanStartTime = sanitizeStartTime(startTime);
  const estimatedEndTime = cleanStartTime
    ? addMinutesToTime(cleanStartTime, estimatedTotalMinutes)
    : '';
  const isTaskActivePomo =
    activePomodoro?.taskId === task.id && activePomodoro.mode === 'work';
  const isTaskRunningPomo = Boolean(isTaskActivePomo && activePomodoro?.isRunning);
  const pomoPercent = Math.min(100, Math.round((completedPoms / totalPoms) * 100));
  const tomatoIconsCount = Math.min(10, Math.max(totalPoms, completedPoms));

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[#1F2721]/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropMouseDownRef.current) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        className="taskPage w-full max-w-5xl bg-[#FAF8F3] dark:bg-[#171E1A] h-full border-l border-[#E4E0D5] dark:border-[#2C3730] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <Ocean />
        {/* Top Drawer Bar (Mockup #1) */}
        <header className="px-6 py-4 bg-white dark:bg-[#1C241F] border-b border-[#E4E0D5] dark:border-[#2C3730] flex flex-wrap items-center justify-between gap-3 shrink-0">
          {historyControls}
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              name={avatarMap[task.assigneeId]?.displayName || task.assigneeName}
              photoUrl={avatarMap[task.assigneeId]?.photoUrl}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                {task.scope === 'group'
                  ? `Grupo ${groupName || ''}`
                  : task.scope === 'shared'
                    ? 'Tarea delegada'
                    : 'Espacio Personal'}{' '}
                / <span className="font-semibold text-[#121814] dark:text-[#F1F4F1]">Detalle de Tarea</span>
              </p>
              <p className="text-xs text-[#364038] dark:text-[#B9C5BB] truncate">
                Responsable:{' '}
                <strong className="font-semibold text-[#121814] dark:text-[#F1F4F1]">
                  {avatarMap[task.assigneeId]?.displayName || task.assigneeName}
                </strong>
                {dueDate ? ` · Entrega: ${dueDate}` : ''}
                {cleanStartTime ? ` · ${cleanStartTime}→${estimatedEndTime}` : ''}
                {` · ${formatDurationMinutes(estimatedTotalMinutes)}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isTaskActivePomo && activePomodoro ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#B8D0BC] rounded-xl text-xs">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isTaskRunningPomo ? 'bg-[#567A60] animate-pulse' : 'bg-[#B37E34]'
                  }`}
                />
                <span className="font-mono font-bold text-[#243B2B] dark:text-[#BFE3C8] tabular-nums">
                  {isTaskRunningPomo ? 'En curso' : 'Pausado'} ·{' '}
                  {formatCountdownMMSS(activePomodoro.secondsLeft)}
                </span>
                {onTogglePomodoroRun && (
                  <button
                    type="button"
                    onClick={onTogglePomodoroRun}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-white dark:bg-[#1C241F] border border-[#C8D9CB] dark:border-[#334D3C] text-[#263B2D] dark:text-[#BFE3C8] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] rounded-lg transition-colors"
                  >
                    {isTaskRunningPomo ? (
                      <>
                        <Pause className="w-3 h-3" />
                        Pausar
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        Reanudar
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPomodoro(task)}
                  className="px-2 py-1 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-lg transition-colors"
                >
                  Abrir
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onStartPomodoro(task)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                Iniciar Pomodoro
              </button>
            )}
            <button
              type="button"
              onClick={() => onSyncCalendar(task)}
              title="Sincronizar con Google Calendar"
              className="p-2 text-[#364038] dark:text-[#B9C5BB] hover:text-[#39526A] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EEF2F4] rounded-xl transition-colors"
            >
              <CalendarPlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSendEmail(task)}
              title="Enviar aviso por Gmail"
              className="p-2 text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-xl transition-colors"
            >
              <Mail className="w-4 h-4" />
            </button>
            {onSendWhatsApp && (
              <button
                type="button"
                onClick={() => onSendWhatsApp(task)}
                title="Enviar recordatorio por WhatsApp"
                className="p-2 text-[#2D5238] dark:text-[#9FD3AD] hover:text-[#235437] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] hover:bg-[#DCE9E0] dark:hover:bg-[#294031] rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
              </button>
            )}
            {onDuplicateTask && (
              <button
                type="button"
                onClick={() => onDuplicateTask(task)}
                title="Duplicar tarea para renombrar y editar"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-xl transition-colors"
              >
                <Copy className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                <span className="hidden sm:inline">Duplicar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-xl transition-colors"
              aria-label="Cerrar detalle"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Task workspace */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN (7 cols): Title, Tags, Pomodoro Card, Metadata Form, Description, Subtasks, Drive Attachments */}
            <div className="lg:col-span-7 space-y-5">
              <div className="detailTitle"><h1>{task.title}</h1><div className="chips"><span>{task.assigneeName}</span><span>{task.status==='completed'?'Hecho':task.status==='pending'?'Pendiente':task.status==='in_review'?'En revisión':'En proceso'}</span>{task.isUrgent&&<span className="do">Prioridad alta</span>}{tags.filter(t=>task.tagIds?.includes(t.id)).map(t=><span key={t.id}>{t.name}</span>)}</div><p>Entrega · {task.dueDate||'Sin fecha'} {task.startTime}</p></div>
              {/* Workspace Mover */}
              {canDeleteTask && !isArchived && onMoveTaskToWorkspace && groupRefs.length > 0 && (
                <div className="p-3.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderInput className="w-4 h-4 text-[#567A60] dark:text-[#86BF96] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">Espacio / Grupo</p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                        Mové esta tarea y sus subtareas a otro grupo o espacio personal.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={targetWorkspace}
                      onChange={(e) => setTargetWorkspace(e.target.value)}
                      disabled={movingWorkspace}
                      aria-label="Seleccionar espacio o grupo destino"
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl max-w-[180px]"
                    >
                      <option value="personal">Espacio Personal</option>
                      {groupRefs.map((grp) => (
                        <option key={grp.groupId} value={grp.groupId}>
                          Grupo: {grp.groupName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={
                        movingWorkspace ||
                        targetWorkspace ===
                          (task.scope === 'group' && task.groupId ? task.groupId : 'personal')
                      }
                      onClick={async () => {
                        setMovingWorkspace(true);
                        try {
                          await onMoveTaskToWorkspace(
                            task,
                            targetWorkspace === 'personal'
                              ? { scope: 'personal' }
                              : { scope: 'group', groupId: targetWorkspace }
                          );
                        } finally {
                          setMovingWorkspace(false);
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-40 whitespace-nowrap"
                    >
                      {movingWorkspace ? 'Moviendo...' : 'Mover'}
                    </button>
                  </div>
                </div>
              )}

              {/* Pomodoro Estimation & Progress Card (Mockup #1 centerpiece) */}
              <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    Estimación y Progreso Pomodoro
                  </h4>
                  <span className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB] tabular-nums">
                    {completedPoms * effectiveWorkMinutes} min enfocados
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-display text-2xl font-bold text-[#121814] dark:text-[#F1F4F1] tabular-nums">
                      {completedPoms} / {totalPoms} Pomodoros
                    </p>
                    <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5 tabular-nums">
                      {pomoPercent}% completado · Estimación total:{' '}
                      <strong className="text-[#121814] dark:text-[#F1F4F1]">
                        {formatDurationMinutes(estimatedTotalMinutes)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5" aria-label="Indicador visual de pomodoros">
                    {Array.from({ length: tomatoIconsCount }).map((_, idx) => (
                      <TomatoIcon
                        key={idx}
                        variant={idx < completedPoms ? 'sage' : 'outline'}
                        size={26}
                      />
                    ))}
                  </div>
                </div>

                <div className="taskProgress w-full h-2.5 bg-[#EFECE4] dark:bg-[#232D27] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#6F8F77] rounded-full transition-all duration-300"
                    style={{ width: `${pomoPercent}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
                  <span>
                    Estimados: {totalPoms} × {effectiveWorkMinutes} min ={' '}
                    {formatDurationMinutes(estimatedTotalMinutes)} · Completados: {completedPoms} (
                    {completedPoms * effectiveWorkMinutes} min)
                  </span>
                  {cleanStartTime && (
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] px-2 py-0.5 rounded-md">
                      <Clock className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" />
                      {cleanStartTime} → {estimatedEndTime}
                    </span>
                  )}
                </div>

                {isTaskActivePomo && activePomodoro ? (
                  <div className="p-3 bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#B8D0BC] rounded-xl flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isTaskRunningPomo ? 'bg-[#567A60] animate-pulse' : 'bg-[#B37E34]'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">
                          {isTaskRunningPomo
                            ? 'Pomodoro en curso para esta tarea'
                            : 'Pomodoro pausado para esta tarea'}
                        </p>
                        <p className="text-xs font-mono font-semibold text-[#2E4836] dark:text-[#9FD3AD] tabular-nums">
                          Tiempo restante: {formatCountdownMMSS(activePomodoro.secondsLeft)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {onTogglePomodoroRun && (
                        <button
                          type="button"
                          onClick={onTogglePomodoroRun}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#263B2D] dark:text-[#BFE3C8] bg-white dark:bg-[#1C241F] border border-[#C8D9CB] dark:border-[#334D3C] rounded-lg hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                        >
                          {isTaskRunningPomo ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              Pausar
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              Reanudar
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartPomodoro(task)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-lg"
                      >
                        Abrir Pomodoro
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartPomodoro(task)}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#789680] hover:bg-[#567A60] rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Iniciar Pomodoro #{completedPoms + 1} ({effectiveWorkMinutes} min)
                  </button>
                )}
              </section>

              {/* Main Task Form Card */}
              <form
                onSubmit={handleSaveChanges}
                className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_rgba(31,39,33,0.03)]"
              >
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Título de la tarea</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      markDirty('title');
                      setTitle(e.target.value);
                    }}
                    disabled={!canEditFields}
                    maxLength={200}
                    className="w-full px-3.5 py-2 text-base font-display font-bold text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60] disabled:opacity-75"
                  />
                </div>

                {/* Custom Task Tags */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      <Tag className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                      Etiquetas ({selectedTagIds.length}/8)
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
                    <div className="px-3 py-2.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-dashed border-[#DDD8CA] dark:border-[#344139] rounded-xl flex items-center justify-between gap-2">
                      <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                        Creá etiquetas (ej. Administrativas, Depósito, Horeca).
                      </span>
                      <button
                        type="button"
                        onClick={onOpenTagManager}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-[#567A60] rounded-lg hover:bg-[#486851] shrink-0"
                      >
                        Crear etiquetas
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => {
                        const active = selectedTagIds.includes(tag.id);
                        return (
                          <TaskTagBadge
                            key={tag.id}
                            tag={tag}
                            selected={active}
                            onClick={canEditStatusOnly ? () => toggleTagId(tag.id) : undefined}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Description */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Descripción de la tarea
                    </label>
                    {canUseAi && canEditFields && (
                      <button
                        type="button"
                        disabled={generatingDesc || !title.trim()}
                        onClick={() => void handleAiGenerateDescription()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7] disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {generatingDesc ? 'Generando...' : 'Generar descripción con IA'}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => {
                      markDirty('description');
                      setDescription(e.target.value);
                    }}
                    disabled={!canEditFields}
                    maxLength={3000}
                    placeholder="Notas, criterios de aceptación o contexto..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60] disabled:opacity-75"
                  />
                </div>

                {aiError && <p className="text-xs text-[#9E3E2B] dark:text-[#F4A696]">{aiError}</p>}

                {/* Structured Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Cuadrante Eisenhower
                    </label>
                    <select
                      value={quadrant}
                      onChange={(e) => {
                        markDirty('quadrant');
                        setQuadrant(e.target.value as EisenhowerQuadrant);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    >
                      {(Object.keys(QUADRANT_META) as EisenhowerQuadrant[]).map((q) => (
                        <option key={q} value={q}>
                          {QUADRANT_META[q].label} ({QUADRANT_META[q].subtitle})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Estado</label>
                    <select
                      value={status}
                      onChange={(e) => {
                        markDirty('status');
                        setStatus(e.target.value as TaskStatus);
                      }}
                      disabled={!canEditStatusOnly}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    >
                      <option value="pending">Pendiente</option>
                      <option value="in_progress">En progreso</option>
                      <option value="in_review">En revisión</option>
                      <option value="completed">Completada</option>
                      <option value="archived">Archivada (bloqueada)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Tipo GTD</label>
                    <select
                      value={isProject ? 'project' : 'action'}
                      onChange={(e) => {
                        markDirty('isProject');
                        setIsProject(e.target.value === 'project');
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    >
                      <option value="action">Acción próxima</option>
                      <option value="project">Proyecto (múltiples acciones)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Contexto GTD</label>
                      <button
                        type="button"
                        onClick={onOpenContextManager}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
                      >
                        <Settings2 className="w-3 h-3" />
                        Configurar
                      </button>
                    </div>
                    <select
                      value={context}
                      onChange={(e) => {
                        markDirty('context');
                        setContext(e.target.value);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    >
                      {context && !contextOptions.some((c) => c.id === context) && (
                        <option value={context}>{context}</option>
                      )}
                      {contextOptions.map((c) => (
                        <option key={c.id || 'none'} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Fecha inicio (Gantt)
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        markDirty('startDate');
                        setStartDate(e.target.value);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Fecha de entrega
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => {
                        markDirty('dueDate');
                        setDueDate(e.target.value);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                        Hora de inicio (opcional)
                      </label>
                      {startTime && canEditFields && (
                        <button
                          type="button"
                          onClick={() => {
                            markDirty('startTime');
                            setStartTime('');
                          }}
                          className="text-xs text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    <WheelField label="Hora de inicio"
                      type="time"
                      value={startTime}
                      onChange={(next) => {
                        markDirty('startTime');
                        setStartTime(next);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                        Pomodoros estimados
                      </label>
                      <span className="font-mono text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] tabular-nums">
                        ≈ {formatDurationMinutes(estimatedTotalMinutes)}
                        {cleanStartTime ? ` (${cleanStartTime}→${estimatedEndTime})` : ''}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={estimatedPomodoros}
                      onChange={(e) => {
                        markDirty('estimatedPomodoros');
                        setEstimatedPomodoros(Number(e.target.value));
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Depende de (Gantt)
                    </label>
                    <select
                      value={dependsOnTaskId}
                      onChange={(e) => {
                        markDirty('dependsOnTaskId');
                        setDependsOnTaskId(e.target.value);
                      }}
                      disabled={!canEditFields}
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                    >
                      <option value="">Sin dependencia</option>
                      {otherTasks.map((ot) => (
                        <option key={ot.id} value={ot.id}>
                          {ot.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                      Responsable / Delegar tarea completa{' '}
                      {!isTier1 && '(solo miembros del grupo, creador, asignado o admin pueden reasignar)'}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        uid={assigneeId}
                        name={
                          avatarMap[assigneeId]?.displayName ||
                          taskAssignableOptions.find((p) => p.uid === assigneeId)?.displayName ||
                          task.assigneeName
                        }
                        photoUrl={
                          avatarMap[assigneeId]?.photoUrl ||
                          taskAssignableOptions.find((p) => p.uid === assigneeId)?.photoUrl
                        }
                        size="md"
                      />
                      <select
                        value={assigneeId}
                        onChange={(e) => {
                          markDirty('assigneeId');
                          setAssigneeId(e.target.value);
                        }}
                        disabled={!canEditFields}
                        className="flex-1 px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl disabled:opacity-75"
                      >
                        {taskAssignableOptions.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName}
                            {m.badge ? ` (${m.badge})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {task.scope === 'personal' && assigneeId !== currentUserId && (
                      <p className="text-xs font-medium text-[#34593F] dark:text-[#9FD3AD]">
                        {isCollaboratorId(assigneeId)
                          ? 'Al guardar, esta tarea quedará asignada a este colaborador en tu lista.'
                          : 'Al guardar, esta tarea quedará asignada a este responsable en tiempo real.'}
                      </p>
                    )}
                  </div>

                  {/* Configurable Recurrence */}
                  <div className="sm:col-span-2 pt-1">
                    <RecurrenceConfigControl
                      value={recurrence}
                      onChange={(nextRec) => {
                        markDirty('recurrence');
                        setRecurrence(nextRec);
                      }}
                      disabled={!canEditFields}
                    />
                  </div>
                </div>

                {saveError && (
                  <div className="px-3.5 py-2.5 text-xs font-semibold text-[#9E3E2B] dark:text-[#F4A696] bg-[#FCEEEB] dark:bg-[#321B17] border border-[#EDC5BC] dark:border-[#5D2C24] rounded-xl">
                    {saveError}
                  </div>
                )}

                {saveSuccess && (
                  <div className="px-3.5 py-2 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl">
                    {saveSuccess}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE4] dark:border-[#27322B]">
                  <div className="flex items-center gap-2">
                    {canEditStatusOnly && (
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors disabled:opacity-60 shadow-xs"
                      >
                        {saving ? 'Guardando...' : 'Guardar cambios'}
                      </button>
                    )}
                    {task.status === 'completed' && isTier1 && (
                      <button
                        type="button"
                        onClick={() => void onUpdateTask(task, { status: 'archived' })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#28312A] dark:text-[#D5DDD6] bg-[#EFECE4] dark:bg-[#232D27] rounded-xl hover:bg-[#E4E0D5]"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        Archivar
                      </button>
                    )}
                  </div>

                  {canDeleteTask && (
                    <button
                      type="button"
                      onClick={() => void onDeleteTask(task)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#9E3E2B] dark:text-[#F4A696] hover:bg-[#FCEEEB] rounded-xl transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar tarea
                    </button>
                  )}
                </div>
              </form>

              {/* Subtasks Card */}
              <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-3 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    Subtareas ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
                  </h4>
                  <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                    Hacé clic en cualquier subtarea para ver o editar su detalle, responsable y fecha límite.
                  </p>
                </div>

                <form
                  onSubmit={handleAddSubtask}
                  className="p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      placeholder="Nueva subtarea..."
                      maxLength={200}
                      className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60]"
                    />
                    <input
                      type="date"
                      value={newSubtaskDueDate}
                      onChange={(e) => setNewSubtaskDueDate(e.target.value)}
                      title="Fecha límite de la subtarea"
                      aria-label="Fecha límite de la subtarea"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60]"
                    />
                    {taskAssignableOptions.length > 0 && (
                      <select
                        value={newSubtaskAssignee}
                        onChange={(e) => setNewSubtaskAssignee(e.target.value)}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg"
                        aria-label="Responsable de la subtarea"
                      >
                        {taskAssignableOptions.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="submit"
                      disabled={!newSubtaskTitle.trim()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-lg hover:bg-[#486851] disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Sumar
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setShowNewSubtaskDetails((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                    >
                      <FileText className="w-3 h-3" />
                      {showNewSubtaskDetails ? 'Ocultar notas de la subtarea' : 'Agregar detalle / notas'}
                    </button>
                    {newSubtaskDueDate && (
                      <span className="text-xs font-mono text-[#3E4840] dark:text-[#B0BCB2]">
                        Vence: {newSubtaskDueDate}
                      </span>
                    )}
                  </div>

                  {showNewSubtaskDetails && (
                    <textarea
                      rows={2}
                      value={newSubtaskDescription}
                      onChange={(e) => setNewSubtaskDescription(e.target.value)}
                      placeholder="Instrucciones, checklist o detalle específico de esta subtarea..."
                      maxLength={1500}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60]"
                    />
                  )}
                </form>

                <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl overflow-hidden bg-white dark:bg-[#1C241F]">
                  {subtasks.length === 0 ? (
                    <p className="px-4 py-5 text-xs text-[#455047] dark:text-[#A8B5AA] text-center">
                      Sin subtareas asignadas.
                    </p>
                  ) : (
                    subtasks.map((sub) => {
                      const isExpanded = expandedSubtaskId === sub.id;
                      const canEditSubtask =
                        isTier1 || sub.creatorId === currentUserId || sub.assigneeId === currentUserId;
                      const canReassignSubtask =
                        isTier1 || sub.creatorId === currentUserId || sub.assigneeId === currentUserId;
                      const isOverdue =
                        Boolean(sub.dueDate) && !sub.completed && (sub.dueDate as string) < todayKey;
                      const isDueToday =
                        Boolean(sub.dueDate) && !sub.completed && sub.dueDate === todayKey;
                      const subAssigneeName =
                        avatarMap[sub.assigneeId]?.displayName || sub.assigneeName;
                      const subAssigneePhoto = avatarMap[sub.assigneeId]?.photoUrl;

                      return (
                        <div
                          key={sub.id}
                          className={isExpanded ? 'bg-[#FAF8F3] dark:bg-[#171E1A]' : 'hover:bg-[#FAF8F3]/60 dark:hover:bg-[#232D27]/60'}
                        >
                          <div className="px-3.5 py-2.5 flex items-start justify-between gap-2.5">
                            <button
                              type="button"
                              onClick={() => void toggleSubtaskCompleted(task, sub.id, !sub.completed)}
                              className="mt-0.5 shrink-0"
                              aria-label={sub.completed ? 'Marcar subtarea pendiente' : 'Completar subtarea'}
                            >
                              {sub.completed ? (
                                <CheckSquare className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                              ) : (
                                <Square className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleExpandSubtask(sub)}
                              className="flex-1 min-w-0 text-left space-y-1"
                            >
                              <p
                                className={`text-xs font-semibold leading-snug ${
                                  sub.completed ? 'line-through text-[#455047] dark:text-[#A8B5AA]' : 'text-[#121814] dark:text-[#F1F4F1]'
                                }`}
                              >
                                {sub.title}
                              </p>

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                {sub.dueDate ? (
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono tabular-nums ${
                                      isOverdue
                                        ? 'bg-[#FCEEEB] dark:bg-[#321E1B] text-[#9E3E2B] dark:text-[#F4A696] border border-[#F2CEC6] dark:border-[#5D332D] font-semibold'
                                        : isDueToday
                                          ? 'bg-[#FAF3E5] dark:bg-[#2E2518] text-[#7C5C29] dark:text-[#ECC788] border border-[#EADAB8] dark:border-[#524227] font-semibold'
                                          : 'bg-[#EFECE4] dark:bg-[#232D27] text-[#28312A] dark:text-[#D5DDD6]'
                                    }`}
                                  >
                                    <Calendar className="w-3 h-3" />
                                    {sub.dueDate}
                                    {isOverdue ? ' · Vencida' : isDueToday ? ' · Hoy' : ''}
                                  </span>
                                ) : (
                                  <span className="text-[#455047] dark:text-[#A8B5AA]">Sin fecha límite</span>
                                )}

                                {sub.description && (
                                  <span className="inline-flex items-center gap-1 text-[#364038] dark:text-[#B9C5BB] max-w-[220px] truncate">
                                    <FileText className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                                    <span className="truncate">{sub.description}</span>
                                  </span>
                                )}
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                title={`Asignada a ${subAssigneeName}`}
                                className="inline-flex items-center gap-1.5 pr-1"
                              >
                                <UserAvatar
                                  name={subAssigneeName}
                                  photoUrl={subAssigneePhoto}
                                  size="xs"
                                  showRing={false}
                                />
                                <span className="hidden sm:inline text-xs text-[#364038] dark:text-[#B9C5BB] max-w-[90px] truncate">
                                  {subAssigneeName}
                                </span>
                              </span>

                              <button
                                type="button"
                                onClick={() => handleExpandSubtask(sub)}
                                title={isExpanded ? 'Ocultar detalle' : 'Ver detalle y fecha límite'}
                                className="p-1 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {(isTier1 || sub.creatorId === currentUserId) && (
                                <button
                                  type="button"
                                  onClick={() => void deleteSubtaskFromTask(task, sub.id, sub.completed)}
                                  className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#D45B43] p-1 rounded"
                                  aria-label="Eliminar subtarea"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-[#E4E0D5] dark:border-[#2C3730] space-y-3">
                              <div className="space-y-1">
                                <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                                  Título de la subtarea
                                </label>
                                <input
                                  type="text"
                                  value={editSubTitle}
                                  onChange={(e) => setEditSubTitle(e.target.value)}
                                  disabled={!canEditSubtask}
                                  maxLength={200}
                                  className="w-full px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60] disabled:bg-[#EFECE4]"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                                  Detalle / notas de la subtarea
                                </label>
                                <textarea
                                  rows={3}
                                  value={editSubDesc}
                                  onChange={(e) => setEditSubDesc(e.target.value)}
                                  disabled={!canEditSubtask}
                                  maxLength={1500}
                                  placeholder="Agregá instrucciones, pasos o contexto para esta subtarea..."
                                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60] disabled:bg-[#EFECE4]"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                  <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                                    Fecha límite
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="date"
                                      value={editSubDueDate}
                                      onChange={(e) => setEditSubDueDate(e.target.value)}
                                      disabled={!canEditSubtask}
                                      className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg disabled:bg-[#EFECE4]"
                                    />
                                    {editSubDueDate && canEditSubtask && (
                                      <button
                                        type="button"
                                        onClick={() => setEditSubDueDate('')}
                                        className="px-2 py-1.5 text-xs text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg"
                                      >
                                        Quitar
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {taskAssignableOptions.length > 0 && (
                                  <div className="space-y-1">
                                    <label className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
                                      Responsable
                                    </label>
                                    <div className="flex items-center gap-2">
                                      <UserAvatar
                                        uid={editSubAssigneeId}
                                        name={
                                          avatarMap[editSubAssigneeId]?.displayName || subAssigneeName
                                        }
                                        photoUrl={avatarMap[editSubAssigneeId]?.photoUrl}
                                        size="sm"
                                      />
                                      <select
                                        value={editSubAssigneeId}
                                        onChange={(e) => setEditSubAssigneeId(e.target.value)}
                                        disabled={!canReassignSubtask}
                                        className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg disabled:bg-[#EFECE4]"
                                      >
                                        {taskAssignableOptions.map((m) => (
                                          <option key={m.uid} value={m.uid}>
                                            {m.displayName}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                                  {sub.updatedAt
                                    ? `Actualizada: ${sub.updatedAt.toDate().toLocaleDateString('es-AR')}`
                                    : ''}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedSubtaskId(null)}
                                    className="px-2.5 py-1.5 text-xs text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                                  >
                                    Cerrar
                                  </button>
                                  {canEditSubtask && (
                                    <button
                                      type="button"
                                      disabled={savingSubtaskId === sub.id || !editSubTitle.trim()}
                                      onClick={() => void handleSaveSubtaskDetails(sub)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-lg hover:bg-[#486851] disabled:opacity-50"
                                    >
                                      <Save className="w-3 h-3" />
                                      {savingSubtaskId === sub.id ? 'Guardando...' : 'Guardar subtarea'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Google Drive & Attachments Card (Mockup #1) */}
              <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-3 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1] inline-flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                    Adjuntos y Google Drive ({attachments.length})
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showDrivePicker;
                        setShowDrivePicker(next);
                        if (next && driveFiles.length === 0 && googleToken) {
                          void handleSearchDrive('');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE7DE] dark:hover:bg-[#294031]"
                    >
                      <HardDrive className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                      Google Drive
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Subir (≤200 KB)
                      <input type="file" onChange={handleUploadFile} className="hidden" />
                    </label>
                  </div>
                </div>

                {showDrivePicker && (
                  <div className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={driveQuery}
                          onChange={(e) => setDriveQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSearchDrive();
                            }
                          }}
                          placeholder="Buscar archivos en tu Google Drive..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSearchDrive()}
                        disabled={loadingDrive}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-lg hover:bg-[#486851] disabled:opacity-50"
                      >
                        {loadingDrive ? 'Buscando...' : 'Buscar'}
                      </button>
                    </div>

                    {driveError && (
                      <div className="flex items-center justify-between gap-2 text-xs text-[#7C5C29] dark:text-[#ECC788] bg-[#FAF3E5] dark:bg-[#2E2518] border border-[#EADAB8] dark:border-[#524227] rounded-lg px-3 py-2">
                        <span>{driveError}</span>
                        {onReconnectGoogle && (
                          <button
                            type="button"
                            onClick={() => void onReconnectGoogle()}
                            className="px-2.5 py-1 bg-[#B98D49] text-white rounded text-xs font-medium whitespace-nowrap"
                          >
                            Reconectar Google
                          </button>
                        )}
                      </div>
                    )}

                    <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-44 overflow-y-auto bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg">
                      {driveFiles.length === 0 ? (
                        <p className="px-3 py-4 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                          {loadingDrive
                            ? 'Consultando Google Drive...'
                            : 'Sin resultados. Presioná Buscar para ver tus archivos recientes.'}
                        </p>
                      ) : (
                        driveFiles.map((file) => (
                          <div
                            key={file.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="truncate text-[#121814] dark:text-[#F1F4F1] font-medium">{file.name}</span>
                            <button
                              type="button"
                              onClick={() => void handleAttachDriveFile(file)}
                              className="px-2.5 py-1 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] hover:bg-[#567A60] hover:text-white rounded-lg transition-colors shrink-0"
                            >
                              Adjuntar
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <form onSubmit={handleAddLinkAttachment} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={linkName}
                    onChange={(e) => setLinkName(e.target.value)}
                    placeholder="Nombre del documento"
                    maxLength={120}
                    className="w-36 px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-lg"
                  />
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://drive.google.com/ o enlace externo"
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={!linkUrl.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-[#EFECE4] dark:bg-[#232D27] rounded-lg hover:bg-[#E4E0D5] disabled:opacity-50"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Adjuntar enlace
                  </button>
                </form>

                {attachmentError && <p className="text-xs text-[#9E3E2B] dark:text-[#F4A696]">{attachmentError}</p>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {attachments.length === 0 ? (
                    <p className="sm:col-span-2 px-4 py-4 text-xs text-[#455047] dark:text-[#A8B5AA] border border-dashed border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-center">
                      Sin archivos adjuntos.
                    </p>
                  ) : (
                    attachments.map((att) => (
                      <div
                        key={att.id}
                        className="p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl flex items-center justify-between gap-2.5 hover:bg-white dark:hover:bg-[#242F28] transition-colors"
                      >
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noreferrer"
                          download={att.kind === 'file' ? att.name : undefined}
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#567A60] dark:text-[#86BF96] flex items-center justify-center shrink-0">
                            <Paperclip className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                              {att.name}
                            </p>
                            <p className="text-[11.5px] text-[#3E4840] dark:text-[#B0BCB2] truncate">
                              {att.uploaderName}
                            </p>
                          </div>
                          <ExternalLink className="w-3 h-3 text-[#455047] dark:text-[#A8B5AA] shrink-0" />
                        </a>
                        {(isTier1 || att.uploaderId === currentUserId) && (
                          <button
                            type="button"
                            onClick={() => void deleteAttachmentFromTask(task, att.id)}
                            className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#D45B43] p-1 shrink-0"
                            aria-label="Eliminar adjunto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN (5 cols): Sage AI Summary Card + Team Discussion & Collaboration (Mockup #1) */}
            <div className="lg:col-span-5 space-y-5">
              {/* Sage-tinted Summary Card */}
              {canUseAi ? (
                <section className="bg-[#EDF3EE] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-2xl p-5 space-y-3 shadow-[0_2px_10px_rgba(38,59,45,0.04)]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                      <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                        Resumen PomoTask AI
                      </h4>
                    </div>
                    {comments.length > 0 && (
                      <button
                        type="button"
                        disabled={summarizingComments}
                        onClick={() => void handleAiSummarizeComments()}
                        className="px-2.5 py-1 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-white dark:bg-[#1C241F] border border-[#C7DEC9] dark:border-[#334D3C] rounded-lg hover:bg-[#567A60] hover:text-white transition-colors disabled:opacity-50"
                      >
                        {summarizingComments ? 'Resumiendo...' : 'Resumir hilo'}
                      </button>
                    )}
                  </div>

                  {commentsSummary ? (
                    <div className="p-3 bg-white/85 dark:bg-[#1C241F]/85 border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD]">
                          Síntesis del hilo
                        </span>
                        <button
                          type="button"
                          onClick={() => setCommentsSummary(null)}
                          className="text-xs text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                        >
                          Cerrar
                        </button>
                      </div>
                      <p className="text-xs text-[#2F3730] dark:text-[#D5DDD6] leading-relaxed whitespace-pre-wrap">
                        {commentsSummary}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#2F4335] leading-relaxed">
                      <strong>Estado actual:</strong> {completedPoms} de {totalPoms} bloques Pomodoro
                      completados ({pomoPercent}%).{' '}
                      {subtasks.length > 0
                        ? `Subtareas listas: ${subtasks.filter((s) => s.completed).length}/${subtasks.length}. `
                        : ''}
                      {comments.length > 0
                        ? `Hay ${comments.length} comentarios en el hilo; usá "Resumir hilo" para extraer decisiones clave.`
                        : 'Sumá comentarios o subtareas para coordinar el avance.'}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-[#34593F] dark:text-[#9FD3AD]">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                      {subtasks.filter((s) => s.completed).length}/{subtasks.length} subtareas
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                      {attachments.length} adjuntos
                    </span>
                  </div>
                </section>
              ) : (
                <section className="bg-[#EDF3EE] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-2xl p-5 space-y-2">
                  <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    ✧ Resumen de la tarea
                  </h4>
                  <p className="text-xs text-[#2F4335] leading-relaxed">
                    Avance Pomodoro del {pomoPercent}% ({completedPoms}/{totalPoms} bloques) ·{' '}
                    {subtasks.filter((s) => s.completed).length} de {subtasks.length} subtareas completadas.
                  </p>
                </section>
              )}

              <h2 className="discussionTitle">Discusión y colaboración</h2>
              <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFECE4] dark:border-[#27322B]">
                  <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    Comentarios ({comments.length})
                  </h4>
                </div>

                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {comments.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                      Aún no hay comentarios en esta tarea. Escribí el primero abajo.
                    </p>
                  ) : (
                    comments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar
                              name={avatarMap[cmt.authorId]?.displayName || cmt.authorName}
                              photoUrl={avatarMap[cmt.authorId]?.photoUrl}
                              size="xs"
                              showRing={false}
                            />
                            <span className="font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                              {avatarMap[cmt.authorId]?.displayName || cmt.authorName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[#455047] dark:text-[#A8B5AA]">
                            <span className="font-mono text-xs tabular-nums">
                              {cmt.createdAt
                                ? cmt.createdAt.toDate().toLocaleString('es-AR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'ahora'}
                            </span>
                            {(isTier1 || cmt.authorId === currentUserId) && (
                              <button
                                type="button"
                                onClick={() => void deleteCommentFromTask(task, cmt.id)}
                                className="hover:text-[#D45B43]"
                                aria-label="Eliminar comentario"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[#2F3730] dark:text-[#D5DDD6] leading-relaxed whitespace-pre-wrap">
                          {cmt.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {taskAssignableOptions.filter((m) => m.uid !== currentUserId).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2] inline-flex items-center gap-1">
                      <AtSign className="w-3 h-3" />
                      Mencionar:
                    </span>
                    {taskAssignableOptions
                      .filter((m) => m.uid !== currentUserId)
                      .slice(0, 8)
                      .map((m) => (
                        <button
                          key={m.uid}
                          type="button"
                          onClick={() => handleInsertMention(m)}
                          className="px-2 py-0.5 text-xs font-medium text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] hover:bg-[#DCE7DE] dark:hover:bg-[#294031] rounded-md transition-colors"
                        >
                          @{m.displayName}
                        </button>
                      ))}
                  </div>
                )}

                <form onSubmit={handleAddComment} className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    placeholder="Respondé al equipo, usá @Nombre para notificar..."
                    maxLength={2000}
                    className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!newCommentText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Enviar
                    </button>
                  </div>
                </form>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

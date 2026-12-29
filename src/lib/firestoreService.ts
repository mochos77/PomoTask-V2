import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  serverTimestamp,
  increment,
  type DocumentReference,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, BOOTSTRAPPED_ADMIN_EMAIL, handleFirestoreError, OperationType } from './firebase';
import type {
  AutomationActionType,
  AutomationTriggerType,
  EisenhowerQuadrant,
  GroupRole,
  NotificationType,
  PomodoroMode,
  TagColor,
  TaskItem,
  TaskRecurrence,
  TaskScope,
  TaskStatus,
  UserPrivateSettings,
  UserProfile,
} from '../types/pomotask';
import { QUADRANT_META } from '../types/pomotask';
import {
  DEFAULT_RECURRENCE,
  addDaysToDateKey,
  computeNextOccurrenceDates,
  isActiveRecurrence,
  sanitizeRecurrence,
} from './recurrence';
import { DEFAULT_TIMEZONE, getZonedDateParts, isValidTimeZone, sanitizeStartTime } from './timeUtils';

export const COLLABORATOR_ID_PREFIX = 'col_';

export function isCollaboratorId(id?: string | null): boolean {
  return typeof id === 'string' && id.startsWith(COLLABORATOR_ID_PREFIX);
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `id_${Date.now()}`;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PM';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getTaskDocRef(scope: TaskScope, ownerOrGroupId: string, taskId: string): DocumentReference {
  if (scope === 'group') {
    return doc(db, 'groups', ownerOrGroupId, 'tasks', taskId);
  }
  if (scope === 'shared') {
    return doc(db, 'sharedTasks', taskId);
  }
  return doc(db, 'users', ownerOrGroupId, 'tasks', taskId);
}

export function getTaskCollectionPath(scope: TaskScope, ownerOrGroupId: string): string {
  if (scope === 'group') return `groups/${ownerOrGroupId}/tasks`;
  if (scope === 'shared') return 'sharedTasks';
  return `users/${ownerOrGroupId}/tasks`;
}

export async function ensureUserProfileAndSettings(
  user: User
): Promise<{ profile: UserProfile; settings: UserPrivateSettings; isAdmin: boolean }> {
  const uid = user.uid;
  const profilePath = `userProfiles/${uid}`;
  const settingsPath = `users/${uid}/private/settings`;
  const adminPath = `admins/${uid}`;

  let isGlobalAdmin = user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;
  if (!isGlobalAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) {
        isGlobalAdmin = true;
      }
    } catch {
      // Non-admin or unverified read ignored
    }
  }

  let profile: UserProfile;
  try {
    const profileRef = doc(db, 'userProfiles', uid);
    const snap = await getDoc(profileRef);
    const safeName = (user.displayName || user.email?.split('@')[0] || 'Usuario').slice(0, 100);
    const safePhoto = (user.photoURL || '').slice(0, 35000);

    if (!snap.exists()) {
      const appRole = isGlobalAdmin ? 'admin' : 'member';
      await setDoc(profileRef, {
        uid,
        displayName: safeName,
        photoUrl: safePhoto,
        appRole,
        isDiscoverable: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        uid,
        displayName: safeName,
        photoUrl: safePhoto,
        appRole,
        isDiscoverable: true,
      };
    } else {
      const data = snap.data() as UserProfile;
      profile = data;
      if (isGlobalAdmin && data.appRole !== 'admin') {
        await updateDoc(profileRef, {
          appRole: 'admin',
          updatedAt: serverTimestamp(),
        });
        profile = { ...data, appRole: 'admin' };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  let settings: UserPrivateSettings;
  try {
    const settingsRef = doc(db, 'users', uid, 'private', 'settings');
    const snap = await getDoc(settingsRef);
    if (!snap.exists()) {
      const initial: Omit<UserPrivateSettings, 'updatedAt'> = {
        uid,
        email: (user.email || '').slice(0, 254),
        pushEnabled: typeof Notification !== 'undefined' && Notification.permission === 'granted',
        emailAlertsEnabled: true,
        workMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        timeZone: DEFAULT_TIMEZONE,
        autoTaskReminderEnabled: true,
        autoTaskReminderDaysBefore: 1,
        autoBirthdayReminderEnabled: true,
        autoBirthdayDaysBefore: 3,
        autoGmailReminderEnabled: false,
      };
      await setDoc(settingsRef, {
        ...initial,
        updatedAt: serverTimestamp(),
      });
      settings = initial;
    } else {
      const raw = snap.data() as UserPrivateSettings;
      settings = {
        ...raw,
        timeZone: raw.timeZone && isValidTimeZone(raw.timeZone) ? raw.timeZone : DEFAULT_TIMEZONE,
        autoTaskReminderEnabled: raw.autoTaskReminderEnabled ?? true,
        autoTaskReminderDaysBefore:
          typeof raw.autoTaskReminderDaysBefore === 'number' ? raw.autoTaskReminderDaysBefore : 1,
        autoBirthdayReminderEnabled: raw.autoBirthdayReminderEnabled ?? true,
        autoBirthdayDaysBefore:
          typeof raw.autoBirthdayDaysBefore === 'number' ? raw.autoBirthdayDaysBefore : 3,
        autoGmailReminderEnabled: raw.autoGmailReminderEnabled ?? false,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }

  // Ensure bootstrapped admin has a doc in /admins if verified
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified) {
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, adminPath);
    }
  }

  return { profile, settings, isAdmin: isGlobalAdmin };
}

export async function updateUserPrivateSettings(
  uid: string,
  patch: Partial<
    Pick<
      UserPrivateSettings,
      | 'pushEnabled'
      | 'emailAlertsEnabled'
      | 'workMinutes'
      | 'shortBreakMinutes'
      | 'longBreakMinutes'
      | 'timeZone'
      | 'autoTaskReminderEnabled'
      | 'autoTaskReminderDaysBefore'
      | 'autoBirthdayReminderEnabled'
      | 'autoBirthdayDaysBefore'
      | 'autoGmailReminderEnabled'
    >
  >
): Promise<void> {
  const path = `users/${uid}/private/settings`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'settings');
    const clamped: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof patch.pushEnabled === 'boolean') clamped.pushEnabled = patch.pushEnabled;
    if (typeof patch.emailAlertsEnabled === 'boolean') clamped.emailAlertsEnabled = patch.emailAlertsEnabled;
    if (typeof patch.workMinutes === 'number') {
      clamped.workMinutes = Math.min(120, Math.max(1, Math.round(patch.workMinutes)));
    }
    if (typeof patch.shortBreakMinutes === 'number') {
      clamped.shortBreakMinutes = Math.min(60, Math.max(1, Math.round(patch.shortBreakMinutes)));
    }
    if (typeof patch.longBreakMinutes === 'number') {
      clamped.longBreakMinutes = Math.min(90, Math.max(1, Math.round(patch.longBreakMinutes)));
    }
    if (typeof patch.timeZone === 'string' && isValidTimeZone(patch.timeZone)) {
      clamped.timeZone = patch.timeZone.trim().slice(0, 80);
    }
    if (typeof patch.autoTaskReminderEnabled === 'boolean') {
      clamped.autoTaskReminderEnabled = patch.autoTaskReminderEnabled;
    }
    if (typeof patch.autoTaskReminderDaysBefore === 'number') {
      clamped.autoTaskReminderDaysBefore = Math.min(
        14,
        Math.max(0, Math.round(patch.autoTaskReminderDaysBefore))
      );
    }
    if (typeof patch.autoBirthdayReminderEnabled === 'boolean') {
      clamped.autoBirthdayReminderEnabled = patch.autoBirthdayReminderEnabled;
    }
    if (typeof patch.autoBirthdayDaysBefore === 'number') {
      clamped.autoBirthdayDaysBefore = Math.min(
        30,
        Math.max(0, Math.round(patch.autoBirthdayDaysBefore))
      );
    }
    if (typeof patch.autoGmailReminderEnabled === 'boolean') {
      clamped.autoGmailReminderEnabled = patch.autoGmailReminderEnabled;
    }
    await updateDoc(ref, clamped);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileInfo(params: {
  uid: string;
  displayName: string;
  photoUrl: string;
  groupIds: string[];
}): Promise<{ displayName: string; photoUrl: string }> {
  const cleanName = params.displayName.trim().slice(0, 100) || 'Usuario';
  const cleanPhoto = params.photoUrl.slice(0, 35000);
  const path = `userProfiles/${params.uid}`;
  try {
    await updateDoc(doc(db, 'userProfiles', params.uid), {
      displayName: cleanName,
      photoUrl: cleanPhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // Sync displayName & photoUrl into each group membership doc (best effort per group)
  for (const groupId of params.groupIds.slice(0, 30)) {
    try {
      await updateDoc(doc(db, 'groups', groupId, 'members', params.uid), {
        displayName: cleanName,
        photoUrl: cleanPhoto,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if membership was removed concurrently
    }
  }

  return { displayName: cleanName, photoUrl: cleanPhoto };
}

export async function setGlobalAdminRole(
  targetUid: string,
  makeAdmin: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    const batch = writeBatch(db);
    const adminRef = doc(db, 'admins', targetUid);
    const profileRef = doc(db, 'userProfiles', targetUid);
    if (makeAdmin) {
      batch.set(adminRef, {
        uid: targetUid,
        grantedBy: actorUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }
    batch.update(profileRef, {
      appRole: makeAdmin ? 'admin' : 'member',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (targetUid !== actorUid) {
      await sendInAppNotification({
        recipientId: targetUid,
        senderId: actorUid,
        senderName: actorName,
        type: 'role_changed',
        title: 'Rol global actualizado',
        body: makeAdmin
          ? `${actorName} te designó Administrador global en Pomotask.`
          : `${actorName} cambió tu rol global a Miembro en Pomotask.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createWorkGroup(
  user: User,
  name: string,
  description: string,
  profileOverride?: { displayName?: string; photoUrl?: string }
): Promise<{ groupId: string; inviteCode: string }> {
  const groupId = generateId('grp');
  const inviteCode = generateInviteCode();
  const cleanName = name.trim().slice(0, 120);
  const cleanDesc = description.trim().slice(0, 500);
  const displayName = (
    profileOverride?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Usuario'
  ).slice(0, 100);
  const photoUrl = (profileOverride?.photoUrl ?? user.photoURL ?? '').slice(0, 35000);

  const path = `groups/${groupId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId), {
      id: groupId,
      name: cleanName,
      description: cleanDesc,
      inviteCode,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', groupId, 'members', user.uid), {
      uid: user.uid,
      groupId,
      displayName,
      photoUrl,
      role: 'leader',
      inviteCode: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'groupRefs', groupId), {
      userId: user.uid,
      groupId,
      groupName: cleanName,
      role: 'leader',
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groupInvites', inviteCode), {
      code: inviteCode,
      groupId,
      groupName: cleanName,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { groupId, inviteCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinGroupByInviteCode(
  user: User,
  rawCode: string,
  profileOverride?: { displayName?: string; photoUrl?: string }
): Promise<{ groupId: string; groupName: string }> {
  const code = sanitizeId(rawCode.trim().toUpperCase());
  const invitePath = `groupInvites/${code}`;
  try {
    const inviteSnap = await getDoc(doc(db, 'groupInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Código de invitación inválido o inexistente.');
    }
    const invite = inviteSnap.data() as { groupId: string; groupName: string; code: string };
    const displayName = (
      profileOverride?.displayName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Usuario'
    ).slice(0, 100);
    const photoUrl = (profileOverride?.photoUrl ?? user.photoURL ?? '').slice(0, 35000);

    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', invite.groupId, 'members', user.uid), {
      uid: user.uid,
      groupId: invite.groupId,
      displayName,
      photoUrl,
      role: 'member',
      inviteCode: code,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'groupRefs', invite.groupId), {
      userId: user.uid,
      groupId: invite.groupId,
      groupName: invite.groupName.slice(0, 120),
      role: 'member',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return { groupId: invite.groupId, groupName: invite.groupName };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Código de invitación')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function addTeammateToGroup(
  groupId: string,
  groupName: string,
  targetUser: UserProfile,
  role: GroupRole,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `groups/${groupId}/members/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId, 'members', targetUser.uid), {
      uid: targetUser.uid,
      groupId,
      displayName: targetUser.displayName.slice(0, 100),
      photoUrl: (targetUser.photoUrl || '').slice(0, 35000),
      role,
      inviteCode: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', targetUser.uid, 'groupRefs', groupId), {
      userId: targetUser.uid,
      groupId,
      groupName: groupName.slice(0, 120),
      role,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();

    if (targetUser.uid !== actorUid) {
      await sendInAppNotification({
        recipientId: targetUser.uid,
        senderId: actorUid,
        senderName: actorName,
        type: 'group_invite',
        title: `Te sumaron a ${groupName}`,
        body: `${actorName} te agregó al grupo "${groupName}" con rol ${role === 'leader' ? 'Jefe de grupo' : 'Miembro'}.`,
        groupId,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemberRoleInGroup(
  groupId: string,
  groupName: string,
  memberUid: string,
  newRole: GroupRole,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `groups/${groupId}/members/${memberUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', groupId, 'members', memberUid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', memberUid, 'groupRefs', groupId), {
      role: newRole,
    });
    await batch.commit();

    if (memberUid !== actorUid) {
      await sendInAppNotification({
        recipientId: memberUid,
        senderId: actorUid,
        senderName: actorName,
        type: 'role_changed',
        title: `Nuevo rol en ${groupName}`,
        body: `${actorName} actualizó tu rol a ${newRole === 'leader' ? 'Jefe de grupo' : 'Miembro'}.`,
        groupId,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMemberFromGroup(groupId: string, memberUid: string): Promise<void> {
  const path = `groups/${groupId}/members/${memberUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', groupId, 'members', memberUid));
    batch.delete(doc(db, 'users', memberUid, 'groupRefs', groupId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTaskItem(params: {
  scope: TaskScope;
  ownerOrGroupId: string;
  groupName?: string;
  groupMemberIds?: string[];
  creatorId: string;
  creatorName: string;
  assigneeId: string;
  assigneeName: string;
  title: string;
  description: string;
  quadrant: EisenhowerQuadrant;
  dueDate: string;
  estimatedPomodoros: number;
  status?: TaskStatus;
  context?: string;
  isProject?: boolean;
  startDate?: string;
  startTime?: string;
  dependsOnTaskId?: string;
  tagIds?: string[];
  googleEventId?: string;
  recurrence?: TaskRecurrence;
  initialSubtasks?: Array<{
    title: string;
    description?: string;
    dueDate?: string;
    assigneeId?: string;
    assigneeName?: string;
  }>;
}): Promise<string> {
  const taskId = generateId('tsk');
  const qMeta = QUADRANT_META[params.quadrant];
  const validSubtasks = (params.initialSubtasks || [])
    .filter((s) => s.title && s.title.trim().length > 0)
    .slice(0, 25);

  const otherAssignees = Array.from(
    new Set(
      [params.assigneeId, ...validSubtasks.map((s) => s.assigneeId || '')].filter(
        (u): u is string => Boolean(u && u !== params.creatorId && !isCollaboratorId(u))
      )
    )
  ).slice(0, 19);

  const isDelegatedCompanionTask = params.scope !== 'group' && otherAssignees.length > 0;
  const effectiveScope: TaskScope =
    params.scope === 'group' ? 'group' : isDelegatedCompanionTask ? 'shared' : 'personal';
  if (effectiveScope === 'shared') {
    const companionTargets = new Map<string, string>();
    if (params.assigneeId && params.assigneeId !== params.creatorId && !isCollaboratorId(params.assigneeId)) {
      companionTargets.set(params.assigneeId, params.assigneeName || 'Compañero');
    }
    for (const sub of validSubtasks) {
      if (sub.assigneeId && sub.assigneeId !== params.creatorId && !isCollaboratorId(sub.assigneeId)) {
        if (!companionTargets.has(sub.assigneeId)) {
          companionTargets.set(sub.assigneeId, sub.assigneeName || 'Compañero');
        }
      }
    }
    await Promise.all(
      Array.from(companionTargets.entries()).map(([peerUid, peerName]) =>
        addCompanionConnection(
          { uid: params.creatorId, displayName: params.creatorName },
          { uid: peerUid, displayName: peerName }
        ).catch((err) => console.warn('Vínculo automático de compañero omitido:', err))
      )
    );
  }
  const ref = getTaskDocRef(effectiveScope, params.ownerOrGroupId, taskId);
  const basePath = `${getTaskCollectionPath(effectiveScope, params.ownerOrGroupId)}/${taskId}`;
  const cleanTagIds = Array.from(
    new Set(
      (params.tagIds || [])
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.slice(0, 128))
    )
  ).slice(0, 8);

  // Identify external connected companions when creating inside a group
  let externalGroupUids: string[] = [];
  if (effectiveScope === 'group' && otherAssignees.length > 0) {
    if (params.groupMemberIds) {
      const memberSet = new Set(params.groupMemberIds);
      externalGroupUids = otherAssignees.filter((u) => !memberSet.has(u));
    } else {
      const checks = await Promise.all(
        otherAssignees.map(async (u) => {
          const snap = await getDoc(doc(db, 'groups', params.ownerOrGroupId, 'members', u));
          return { uid: u, isMember: snap.exists() };
        })
      );
      externalGroupUids = checks.filter((c) => !c.isMember).map((c) => c.uid);
    }
    if (externalGroupUids.length > 0) {
      await Promise.all(
        externalGroupUids.map((extUid) => {
          const extName =
            (params.assigneeId === extUid ? params.assigneeName : '') ||
            validSubtasks.find((s) => s.assigneeId === extUid)?.assigneeName ||
            'Compañero';
          return addCompanionConnection(
            { uid: params.creatorId, displayName: params.creatorName },
            { uid: extUid, displayName: extName }
          ).catch((err) => console.warn('Vínculo externo en grupo omitido:', err));
        })
      );
    }
  }

  const taskPayload: Record<string, unknown> = {
    title: params.title.trim().slice(0, 200),
    description: params.description.trim().slice(0, 3000),
    quadrant: params.quadrant,
    isUrgent: qMeta.urgent,
    isImportant: qMeta.important,
    status: params.status || 'pending',
    scope: effectiveScope,
    groupId: effectiveScope === 'group' ? params.ownerOrGroupId : '',
    creatorId: params.creatorId,
    creatorName: params.creatorName.slice(0, 100),
    assigneeId: params.assigneeId || params.creatorId,
    assigneeName: (params.assigneeName || params.creatorName).slice(0, 100),
    dueDate: params.dueDate.slice(0, 40),
    estimatedPomodoros: Math.min(50, Math.max(1, Math.round(params.estimatedPomodoros || 1))),
    completedPomodoros: 0,
    subtasksCount: validSubtasks.length,
    completedSubtasksCount: 0,
    commentsCount: 0,
    attachmentsCount: 0,
    googleEventId: (params.googleEventId || '').slice(0, 200),
    completedAt: '',
    context: (params.context || '').slice(0, 40),
    isProject: Boolean(params.isProject) || validSubtasks.length > 0,
    startDate: (params.startDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
    startTime: sanitizeStartTime(params.startTime),
    dependsOnTaskId: (params.dependsOnTaskId || '').slice(0, 128),
    tagIds: cleanTagIds,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.recurrence && isActiveRecurrence(params.recurrence)) {
    taskPayload.recurrence = sanitizeRecurrence(params.recurrence);
  }

  if (effectiveScope === 'shared') {
    taskPayload.participantIds = [params.creatorId, ...otherAssignees].slice(0, 20);
  } else if (effectiveScope === 'group' && externalGroupUids.length > 0) {
    taskPayload.participantIds = externalGroupUids.slice(0, 20);
  }

  try {
    const batch = writeBatch(db);
    batch.set(ref, taskPayload);

    for (const sub of validSubtasks) {
      const subId = generateId('sub');
      const subRef = doc(db, `${basePath}/subtasks`, subId);
      batch.set(subRef, {
        taskId,
        title: sub.title.trim().slice(0, 200),
        description: (sub.description || '').trim().slice(0, 1500),
        dueDate: (sub.dueDate || '').slice(0, 40),
        completed: false,
        assigneeId: (sub.assigneeId || params.assigneeId || params.creatorId).slice(0, 128),
        assigneeName: (sub.assigneeName || params.assigneeName || params.creatorName).slice(0, 100),
        creatorId: params.creatorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (effectiveScope === 'group') {
      for (const extUid of externalGroupUids) {
        batch.set(doc(db, 'users', extUid, 'externalTaskRefs', taskId), {
          userId: extUid,
          groupId: params.ownerOrGroupId,
          groupName: (params.groupName || 'Grupo').slice(0, 120),
          taskId,
          grantedBy: params.creatorId,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    if (
      params.assigneeId &&
      params.assigneeId !== params.creatorId &&
      !isCollaboratorId(params.assigneeId)
    ) {
      await sendInAppNotification({
        recipientId: params.assigneeId,
        senderId: params.creatorId,
        senderName: params.creatorName,
        type: 'task_assigned',
        title: effectiveScope === 'shared' ? 'Nueva tarea delegada' : 'Nueva tarea asignada',
        body: `${params.creatorName} te asignó "${params.title.trim().slice(0, 120)}" (${qMeta.label}).`,
        taskId,
        groupId: effectiveScope === 'group' ? params.ownerOrGroupId : '',
      }).catch((err) => console.warn('Aviso in-app omitido tras crear tarea:', err));
    }

    for (const sub of validSubtasks) {
      const subAssigneeId = sub.assigneeId || params.assigneeId || params.creatorId;
      if (
        subAssigneeId &&
        subAssigneeId !== params.creatorId &&
        subAssigneeId !== params.assigneeId &&
        !isCollaboratorId(subAssigneeId)
      ) {
        await sendInAppNotification({
          recipientId: subAssigneeId,
          senderId: params.creatorId,
          senderName: params.creatorName,
          type: 'task_assigned',
          title: `Subtarea asignada: ${sub.title.trim().slice(0, 65)}`,
          body: `${params.creatorName} te asignó la subtarea "${sub.title.trim().slice(0, 80)}" en "${params.title.trim().slice(0, 70)}"${sub.dueDate ? ` · Entrega: ${sub.dueDate}` : ''}.`,
          taskId,
          groupId: effectiveScope === 'group' ? params.ownerOrGroupId : '',
        }).catch((err) => console.warn('Aviso in-app omitido tras crear subtarea:', err));
      }
    }
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, basePath);
  }
}

async function resolveIsGroupMember(
  groupId: string,
  targetUid: string,
  groupMemberIds?: string[]
): Promise<boolean> {
  if (!groupId || !targetUid) return false;
  if (groupMemberIds) return groupMemberIds.includes(targetUid);
  try {
    const snap = await getDoc(doc(db, 'groups', groupId, 'members', targetUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function updateTaskItem(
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
    completedPomodoros: number;
    googleEventId: string;
    context: string;
    isProject: boolean;
    startDate: string;
    startTime: string;
    dependsOnTaskId: string;
    tagIds: string[];
    recurrence: TaskRecurrence;
  }>,
  actor?: { uid: string; name: string; groupName?: string; groupMemberIds?: string[] }
): Promise<void> {
  // Promoting a personal task to a shared companion task ONLY when delegated to a connected PomoTask user (not a custom collaborator)
  if (
    task.scope === 'personal' &&
    patch.assigneeId &&
    patch.assigneeName &&
    patch.assigneeId !== task.creatorId &&
    !isCollaboratorId(patch.assigneeId)
  ) {
    const oldBasePath = `users/${task.creatorId}/tasks/${task.id}`;
    const newBasePath = `sharedTasks/${task.id}`;
    const rawQ = patch.quadrant || task.quadrant;
    const q: EisenhowerQuadrant = QUADRANT_META[rawQ] ? rawQ : 'do';
    const rawStatus = patch.status || task.status;
    const nextStatus: TaskStatus =
      rawStatus === 'pending' ||
      rawStatus === 'in_progress' ||
      rawStatus === 'in_review' ||
      rawStatus === 'completed' ||
      rawStatus === 'archived'
        ? rawStatus
        : 'pending';
    const rawTagList = Array.isArray(patch.tagIds) ? patch.tagIds : Array.isArray(task.tagIds) ? task.tagIds : [];
    const nextTagIds = Array.from(
      new Set(rawTagList.filter((id) => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))
    ).slice(0, 8);

    let subCountDiag = -1;
    let cmtCountDiag = -1;
    let attCountDiag = -1;
    let badPayloadDiag: string[] = [];

    try {
      const actingUid = auth.currentUser?.uid || actor?.uid || task.creatorId;
      const actingName = actor?.name || (typeof task.creatorName === 'string' ? task.creatorName : '') || 'Usuario';
      if (patch.assigneeId !== actingUid) {
        await addCompanionConnection(
          { uid: actingUid, displayName: actingName },
          { uid: patch.assigneeId, displayName: patch.assigneeName }
        ).catch((err) => console.warn('Vínculo de compañero omitido al delegar tarea:', err));
      }

      let existingSharedCreatedAt: unknown = null;
      try {
        const existingSharedSnap = await getDoc(doc(db, 'sharedTasks', task.id));
        if (existingSharedSnap.exists()) {
          existingSharedCreatedAt = existingSharedSnap.data()?.createdAt || null;
        }
      } catch {
        // Ignore if doc doesn't exist or isn't readable before promotion
      }

      const [subSnaps, cmtSnaps, attSnaps] = await Promise.all([
        getDocs(query(collection(db, `${oldBasePath}/subtasks`), where('taskId', '==', task.id), limit(100))),
        getDocs(query(collection(db, `${oldBasePath}/comments`), where('taskId', '==', task.id), limit(200))),
        getDocs(query(collection(db, `${oldBasePath}/attachments`), where('taskId', '==', task.id), limit(100))),
      ]);
      subCountDiag = subSnaps.size;
      cmtCountDiag = cmtSnaps.size;
      attCountDiag = attSnaps.size;

      const isSafeDocId = (v: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(v);
      const subAssignees = subSnaps.docs
        .map((d) => String(d.data().assigneeId || ''))
        .filter((u) => isSafeDocId(u) && u !== task.creatorId && !isCollaboratorId(u));
      const participants = Array.from(
        new Set([task.creatorId, patch.assigneeId, ...subAssignees].filter(isSafeDocId))
      ).slice(0, 20);

      const safeTitle =
        (typeof patch.title === 'string' ? patch.title : typeof task.title === 'string' ? task.title : 'Tarea')
          .trim()
          .slice(0, 200) || 'Tarea';
      const safeDescription = (
        typeof patch.description === 'string' ? patch.description : typeof task.description === 'string' ? task.description : ''
      )
        .trim()
        .slice(0, 3000);
      const safeCreatorName =
        ((typeof task.creatorName === 'string' ? task.creatorName : '') || actingName || 'Usuario')
          .trim()
          .slice(0, 100) || 'Usuario';
      const safeAssigneeName =
        (typeof patch.assigneeName === 'string' ? patch.assigneeName : 'Compañero').trim().slice(0, 100) || 'Compañero';
      const safeDueDate = (
        typeof patch.dueDate === 'string' ? patch.dueDate : typeof task.dueDate === 'string' ? task.dueDate : ''
      ).slice(0, 40);
      const rawEstPom =
        typeof patch.estimatedPomodoros === 'number'
          ? patch.estimatedPomodoros
          : typeof task.estimatedPomodoros === 'number'
            ? task.estimatedPomodoros
            : 1;
      const safeEstPom = Number.isFinite(rawEstPom) ? Math.min(50, Math.max(1, Math.round(rawEstPom))) : 1;
      const rawCompPom =
        typeof patch.completedPomodoros === 'number'
          ? patch.completedPomodoros
          : typeof task.completedPomodoros === 'number'
            ? task.completedPomodoros
            : 0;
      const safeCompPom = Number.isFinite(rawCompPom) ? Math.min(200, Math.max(0, Math.round(rawCompPom))) : 0;
      const safeGoogleEventId = (
        typeof patch.googleEventId === 'string'
          ? patch.googleEventId
          : typeof task.googleEventId === 'string'
            ? task.googleEventId
            : ''
      ).slice(0, 200);
      const safeCompletedAt = (
        nextStatus === 'completed'
          ? (typeof task.completedAt === 'string' && task.completedAt ? task.completedAt : new Date().toISOString().slice(0, 19))
          : ''
      ).slice(0, 40);
      const safeContext = (
        typeof patch.context === 'string' ? patch.context : typeof task.context === 'string' ? task.context : ''
      ).slice(0, 40);
      const safeStartDate = (
        typeof patch.startDate === 'string' ? patch.startDate : typeof task.startDate === 'string' ? task.startDate : ''
      ).slice(0, 40);
      const safeStartTime = sanitizeStartTime(
        typeof patch.startTime === 'string' ? patch.startTime : typeof task.startTime === 'string' ? task.startTime : ''
      );
      const safeDependsOnTaskId = (
        typeof patch.dependsOnTaskId === 'string'
          ? patch.dependsOnTaskId
          : typeof task.dependsOnTaskId === 'string'
            ? task.dependsOnTaskId
            : ''
      ).slice(0, 128);

      const sharedDocPayload: Record<string, unknown> = {
        title: safeTitle,
        description: safeDescription,
        quadrant: q,
        isUrgent: QUADRANT_META[q].urgent,
        isImportant: QUADRANT_META[q].important,
        status: nextStatus,
        scope: 'shared',
        groupId: '',
        participantIds: participants,
        creatorId: task.creatorId,
        creatorName: safeCreatorName,
        assigneeId: patch.assigneeId,
        assigneeName: safeAssigneeName,
        dueDate: safeDueDate,
        estimatedPomodoros: safeEstPom,
        completedPomodoros: safeCompPom,
        subtasksCount: Math.min(100, subSnaps.size),
        completedSubtasksCount: Math.min(100, subSnaps.docs.filter((d) => Boolean(d.data().completed)).length),
        commentsCount: Math.min(500, cmtSnaps.size),
        attachmentsCount: Math.min(100, attSnaps.size),
        googleEventId: safeGoogleEventId,
        completedAt: safeCompletedAt,
        context: safeContext,
        isProject: typeof patch.isProject === 'boolean' ? patch.isProject : Boolean(task.isProject),
        startDate: safeStartDate,
        startTime: safeStartTime,
        dependsOnTaskId: safeDependsOnTaskId,
        tagIds: nextTagIds,
        ...(patch.recurrence !== undefined
          ? { recurrence: sanitizeRecurrence(patch.recurrence) }
          : isActiveRecurrence(task.recurrence)
            ? { recurrence: sanitizeRecurrence(task.recurrence) }
            : {}),
        createdAt: existingSharedCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      badPayloadDiag = [];
      if (!isSafeDocId(task.id)) badPayloadDiag.push('taskId');
      if (!isSafeDocId(task.creatorId)) badPayloadDiag.push('creatorId');
      if (!isSafeDocId(patch.assigneeId)) badPayloadDiag.push('assigneeId');
      if (participants.length < 2) badPayloadDiag.push(`pLen=${participants.length}`);
      if (safeStartTime && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(safeStartTime)) badPayloadDiag.push('startTime');

      const batch = writeBatch(db);
      batch.set(doc(db, 'sharedTasks', task.id), sharedDocPayload);

      subSnaps.forEach((d) => {
        const data = d.data();
        batch.set(doc(db, `${newBasePath}/subtasks`, d.id), {
          taskId: task.id,
          title: String(data.title || 'Subtarea').trim().slice(0, 200) || 'Subtarea',
          description: String(data.description || '').slice(0, 1500),
          dueDate: String(data.dueDate || '').slice(0, 40),
          completed: Boolean(data.completed),
          assigneeId: String(data.assigneeId || '').slice(0, 128),
          assigneeName: String(data.assigneeName || '').slice(0, 100),
          creatorId: actingUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      cmtSnaps.forEach((d) => {
        const data = d.data();
        batch.set(doc(db, `${newBasePath}/comments`, d.id), {
          taskId: task.id,
          authorId: actingUid,
          authorName: String(data.authorName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          text: String(data.text || 'Comentario').trim().slice(0, 2000) || 'Comentario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      attSnaps.forEach((d) => {
        const data = d.data();
        const rawBytes = Number(data.sizeBytes);
        const safeBytes = Number.isFinite(rawBytes) ? Math.min(300000, Math.max(0, Math.round(rawBytes))) : 0;
        batch.set(doc(db, `${newBasePath}/attachments`, d.id), {
          taskId: task.id,
          name: String(data.name || 'Adjunto').trim().slice(0, 180) || 'Adjunto',
          mimeType: String(data.mimeType || '').slice(0, 120),
          sizeBytes: safeBytes,
          url: String(data.url || '#').trim().slice(0, 300000) || '#',
          kind: data.kind === 'file' ? 'file' : 'link',
          uploaderId: actingUid,
          uploaderName: String(data.uploaderName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      batch.delete(doc(db, oldBasePath));
      await batch.commit();

      if (actor && patch.assigneeId !== actor.uid) {
        await sendInAppNotification({
          recipientId: patch.assigneeId,
          senderId: actor.uid,
          senderName: actor.name,
          type: 'task_assigned',
          title: 'Tarea delegada',
          body: `${actor.name} te delegó la tarea "${safeTitle.slice(0, 120)}".`,
          taskId: task.id,
        }).catch((err) => console.warn('Aviso in-app omitido tras delegar tarea:', err));
      }
      return;
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
        try {
          const [sharedSnap, oldSnap] = await Promise.allSettled([
            getDoc(doc(db, 'sharedTasks', task.id)),
            getDoc(doc(db, oldBasePath)),
          ]);
          const diag = [
            `auth=${auth.currentUser?.uid || 'none'}`,
            `creator=${task.creatorId}`,
            `asg=${String(patch.assigneeId)}`,
            `sharedExists=${sharedSnap.status === 'fulfilled' ? sharedSnap.value.exists() : 'err'}`,
            `oldExists=${oldSnap.status === 'fulfilled' ? oldSnap.value.exists() : 'err'}`,
            `sub=${subCountDiag}`,
            `cmt=${cmtCountDiag}`,
            `att=${attCountDiag}`,
            `q=${q}`,
            `st=${nextStatus}`,
            ...(badPayloadDiag.length ? [`bad=${badPayloadDiag.join('|')}`] : []),
          ];
          handleFirestoreError(new Error(`${rawMsg} [diag: ${diag.join('; ')}]`), OperationType.WRITE, newBasePath);
        } catch (diagErr) {
          if (diagErr instanceof Error && diagErr.message.startsWith('{')) throw diagErr;
        }
      }
      handleFirestoreError(error, OperationType.WRITE, newBasePath);
    }
  }

  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const ref = getTaskDocRef(task.scope, ownerOrGroupId, task.id);
  const path = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;

  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  let newExternalGroupAssignee: string | null = null;

  if (typeof patch.title === 'string') {
    payload.title = patch.title.trim().slice(0, 200) || 'Tarea';
  } else if (typeof task.title !== 'string' || task.title.trim().length === 0 || task.title.length > 200) {
    payload.title = (typeof task.title === 'string' ? task.title.trim() : '').slice(0, 200) || 'Tarea';
  }
  if (typeof task.creatorName !== 'string' || task.creatorName.trim().length === 0 || task.creatorName.length > 100) {
    payload.creatorName = (actor?.name || (typeof task.creatorName === 'string' ? task.creatorName : '') || 'Usuario').trim().slice(0, 100) || 'Usuario';
  }
  if (typeof patch.description === 'string') {
    payload.description = patch.description.trim().slice(0, 3000);
  } else if (typeof task.description !== 'string') {
    payload.description = '';
  }
  if (patch.quadrant && QUADRANT_META[patch.quadrant]) {
    payload.quadrant = patch.quadrant;
    payload.isUrgent = QUADRANT_META[patch.quadrant].urgent;
    payload.isImportant = QUADRANT_META[patch.quadrant].important;
  } else if (!QUADRANT_META[task.quadrant]) {
    payload.quadrant = 'do';
    payload.isUrgent = QUADRANT_META.do.urgent;
    payload.isImportant = QUADRANT_META.do.important;
  } else if (typeof task.isUrgent !== 'boolean' || typeof task.isImportant !== 'boolean') {
    const qMeta = QUADRANT_META[task.quadrant];
    payload.isUrgent = qMeta.urgent;
    payload.isImportant = qMeta.important;
  }
  const VALID_TASK_STATUSES = new Set(['pending', 'in_progress', 'in_review', 'completed', 'archived']);
  if (patch.status && VALID_TASK_STATUSES.has(patch.status)) {
    payload.status = patch.status;
    payload.completedAt =
      patch.status === 'completed'
        ? new Date().toISOString().slice(0, 19)
        : task.completedAt && patch.status === 'archived'
          ? String(task.completedAt).slice(0, 40)
          : '';
  } else if (!VALID_TASK_STATUSES.has(task.status)) {
    payload.status = 'pending';
    payload.completedAt = '';
  } else if (typeof task.completedAt !== 'string' || task.completedAt.length > 40) {
    payload.completedAt = typeof task.completedAt === 'string' ? task.completedAt.slice(0, 40) : '';
  }
  if (typeof patch.assigneeId === 'string' && typeof patch.assigneeName === 'string') {
    const cleanAssigneeId = patch.assigneeId.trim();
    payload.assigneeId = cleanAssigneeId;
    payload.assigneeName = patch.assigneeName.trim().slice(0, 100) || 'Responsable';
    if (task.scope === 'shared' && !isCollaboratorId(patch.assigneeId)) {
      const existingParticipants = task.participantIds || [task.creatorId];
      if (!existingParticipants.includes(patch.assigneeId)) {
        if (actor && patch.assigneeId !== actor.uid) {
          await addCompanionConnection(
            { uid: actor.uid, displayName: actor.name },
            { uid: patch.assigneeId, displayName: patch.assigneeName }
          ).catch((err) => console.warn('Vínculo de compañero omitido en tarea compartida:', err));
        }
        payload.participantIds = Array.from(
          new Set([task.creatorId, ...existingParticipants, patch.assigneeId])
        ).slice(0, 20);
      }
    } else if (
      task.scope === 'group' &&
      task.groupId &&
      patch.assigneeId !== actor?.uid &&
      !isCollaboratorId(patch.assigneeId)
    ) {
      const isMember = await resolveIsGroupMember(
        task.groupId,
        patch.assigneeId,
        actor?.groupMemberIds
      );
      if (!isMember) {
        if (actor) {
          await addCompanionConnection(
            { uid: actor.uid, displayName: actor.name },
            { uid: patch.assigneeId, displayName: patch.assigneeName }
          ).catch((err) => console.warn('Vínculo de compañero omitido en grupo:', err));
        }
        const existingExternal = task.participantIds || [];
        if (!existingExternal.includes(patch.assigneeId)) {
          payload.participantIds = Array.from(
            new Set([...existingExternal, patch.assigneeId])
          ).slice(0, 20);
          newExternalGroupAssignee = patch.assigneeId;
        }
      }
    }
  }
  if (typeof patch.dueDate === 'string') {
    payload.dueDate = patch.dueDate.slice(0, 40);
  } else if (typeof task.dueDate !== 'string' || task.dueDate.length > 40) {
    payload.dueDate = typeof task.dueDate === 'string' ? task.dueDate.slice(0, 40) : '';
  }
  if (typeof patch.estimatedPomodoros === 'number') {
    const cleanEst = Number.isFinite(patch.estimatedPomodoros) ? patch.estimatedPomodoros : 1;
    payload.estimatedPomodoros = Math.min(50, Math.max(1, Math.round(cleanEst)));
  } else if (
    typeof task.estimatedPomodoros !== 'number' ||
    !Number.isFinite(task.estimatedPomodoros) ||
    task.estimatedPomodoros < 1 ||
    task.estimatedPomodoros > 50
  ) {
    payload.estimatedPomodoros = 1;
  }
  if (typeof patch.completedPomodoros === 'number') {
    const cleanComp = Number.isFinite(patch.completedPomodoros) ? patch.completedPomodoros : 0;
    payload.completedPomodoros = Math.min(200, Math.max(0, Math.round(cleanComp)));
  } else if (
    typeof task.completedPomodoros !== 'number' ||
    !Number.isFinite(task.completedPomodoros) ||
    task.completedPomodoros < 0 ||
    task.completedPomodoros > 200
  ) {
    payload.completedPomodoros = Math.min(
      200,
      Math.max(0, Math.round(Number(task.completedPomodoros) || 0))
    );
  }
  if (
    typeof task.subtasksCount !== 'number' ||
    !Number.isFinite(task.subtasksCount) ||
    task.subtasksCount < 0 ||
    task.subtasksCount > 100
  ) {
    payload.subtasksCount = Math.min(100, Math.max(0, Math.round(Number(task.subtasksCount) || 0)));
  }
  if (
    typeof task.completedSubtasksCount !== 'number' ||
    !Number.isFinite(task.completedSubtasksCount) ||
    task.completedSubtasksCount < 0 ||
    task.completedSubtasksCount > 100
  ) {
    payload.completedSubtasksCount = Math.min(
      100,
      Math.max(0, Math.round(Number(task.completedSubtasksCount) || 0))
    );
  }
  if (
    typeof task.commentsCount !== 'number' ||
    !Number.isFinite(task.commentsCount) ||
    task.commentsCount < 0 ||
    task.commentsCount > 500
  ) {
    payload.commentsCount = Math.min(500, Math.max(0, Math.round(Number(task.commentsCount) || 0)));
  }
  if (
    typeof task.attachmentsCount !== 'number' ||
    !Number.isFinite(task.attachmentsCount) ||
    task.attachmentsCount < 0 ||
    task.attachmentsCount > 100
  ) {
    payload.attachmentsCount = Math.min(
      100,
      Math.max(0, Math.round(Number(task.attachmentsCount) || 0))
    );
  }
  if (typeof patch.googleEventId === 'string') {
    payload.googleEventId = patch.googleEventId.slice(0, 200);
  } else if (typeof task.googleEventId !== 'string' || task.googleEventId.length > 200) {
    payload.googleEventId = typeof task.googleEventId === 'string' ? task.googleEventId.slice(0, 200) : '';
  }
  if (typeof patch.context === 'string') {
    payload.context = patch.context.slice(0, 40);
  } else if (task.context !== undefined && (typeof task.context !== 'string' || task.context.length > 40)) {
    payload.context = typeof task.context === 'string' ? task.context.slice(0, 40) : '';
  }
  if (typeof patch.isProject === 'boolean') {
    payload.isProject = patch.isProject;
  } else if (task.isProject !== undefined && typeof task.isProject !== 'boolean') {
    payload.isProject = Boolean(task.isProject);
  }
  if (typeof patch.startDate === 'string') {
    payload.startDate = patch.startDate.slice(0, 40);
  } else if (task.startDate !== undefined && (typeof task.startDate !== 'string' || task.startDate.length > 40)) {
    payload.startDate = typeof task.startDate === 'string' ? task.startDate.slice(0, 40) : '';
  }
  if (typeof patch.startTime === 'string') {
    payload.startTime = sanitizeStartTime(patch.startTime);
  } else if (task.startTime !== undefined && (typeof task.startTime !== 'string' || sanitizeStartTime(task.startTime) !== task.startTime)) {
    payload.startTime = sanitizeStartTime(typeof task.startTime === 'string' ? task.startTime : '');
  }
  if (typeof patch.dependsOnTaskId === 'string') {
    payload.dependsOnTaskId = patch.dependsOnTaskId.slice(0, 128);
  } else if (task.dependsOnTaskId !== undefined && (typeof task.dependsOnTaskId !== 'string' || task.dependsOnTaskId.length > 128)) {
    payload.dependsOnTaskId = typeof task.dependsOnTaskId === 'string' ? task.dependsOnTaskId.slice(0, 128) : '';
  }
  if (Array.isArray(patch.tagIds)) {
    payload.tagIds = Array.from(
      new Set(patch.tagIds.filter((id) => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))
    ).slice(0, 8);
  } else if (task.tagIds !== undefined) {
    if (!Array.isArray(task.tagIds)) {
      payload.tagIds = [];
    } else {
      const cleaned = Array.from(
        new Set(task.tagIds.filter((id) => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))
      ).slice(0, 8);
      if (
        task.tagIds.length > 8 ||
        cleaned.length !== task.tagIds.length ||
        task.tagIds.some((id, idx) => id !== cleaned[idx])
      ) {
        payload.tagIds = cleaned;
      }
    }
  }
  if (patch.recurrence !== undefined) {
    payload.recurrence = sanitizeRecurrence(patch.recurrence);
  } else if (task.recurrence !== undefined) {
    const rec = task.recurrence as unknown as Record<string, unknown> | null;
    const reqRecKeys = ['frequency', 'interval', 'customUnit', 'daysOfWeek', 'endDate'];
    const recValid =
      typeof rec === 'object' &&
      rec !== null &&
      Object.keys(rec).length === reqRecKeys.length &&
      reqRecKeys.every((k) => k in rec) &&
      typeof rec.frequency === 'string' &&
      ['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(rec.frequency) &&
      typeof rec.interval === 'number' &&
      Number.isFinite(rec.interval) &&
      rec.interval >= 1 &&
      rec.interval <= 365 &&
      typeof rec.customUnit === 'string' &&
      ['days', 'weeks', 'months', 'years'].includes(rec.customUnit) &&
      Array.isArray(rec.daysOfWeek) &&
      rec.daysOfWeek.length <= 7 &&
      (rec.daysOfWeek.length === 0 || (typeof rec.daysOfWeek[0] === 'number' && rec.daysOfWeek[0] >= 0 && rec.daysOfWeek[0] <= 6)) &&
      typeof rec.endDate === 'string' &&
      rec.endDate.length <= 40;
    if (!recValid) {
      payload.recurrence = sanitizeRecurrence(task.recurrence);
    }
  }

  try {
    await updateDoc(ref, payload);

    if (newExternalGroupAssignee && actor && task.scope === 'group' && task.groupId) {
      try {
        await setDoc(doc(db, 'users', newExternalGroupAssignee, 'externalTaskRefs', task.id), {
          userId: newExternalGroupAssignee,
          groupId: task.groupId,
          groupName: (actor.groupName || 'Grupo').slice(0, 120),
          taskId: task.id,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Ignore if ref already existed
      }
    }

    if (
      (task.scope === 'group' || task.scope === 'shared') &&
      patch.assigneeId &&
      patch.assigneeId !== task.assigneeId &&
      !isCollaboratorId(patch.assigneeId) &&
      actor &&
      patch.assigneeId !== actor.uid
    ) {
      await sendInAppNotification({
        recipientId: patch.assigneeId,
        senderId: actor.uid,
        senderName: actor.name,
        type: 'task_assigned',
        title: 'Tarea reasignada',
        body: `${actor.name} te asignó la tarea "${(patch.title || task.title).slice(0, 120)}".`,
        taskId: task.id,
        groupId: task.scope === 'group' ? task.groupId : '',
      }).catch((err) => console.warn('Aviso in-app omitido tras reasignar tarea:', err));
    }
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
      try {
        const diag: string[] = [
          `auth=${auth.currentUser?.uid || 'none'}`,
          `ver=${String(auth.currentUser?.emailVerified)}`,
          `owner=${ownerOrGroupId}`,
          `scope=${task.scope}`,
          `st=${task.status}`,
          `asg=${String(payload.assigneeId ?? task.assigneeId)}`,
        ];
        const targetAssignee = String(payload.assigneeId ?? task.assigneeId ?? '');
        const [rawSnap, colSnap, tokenRes] = await Promise.allSettled([
          getDoc(ref),
          isCollaboratorId(targetAssignee)
            ? getDoc(doc(db, 'users', auth.currentUser?.uid || ownerOrGroupId, 'collaborators', targetAssignee))
            : Promise.resolve(null),
          auth.currentUser ? auth.currentUser.getIdTokenResult() : Promise.resolve(null),
        ]);
        if (tokenRes.status === 'fulfilled' && tokenRes.value) {
          diag.push(`tokVer=${String(tokenRes.value.claims.email_verified)}`);
          diag.push(`tokEm=${Boolean(tokenRes.value.claims.email)}`);
        } else if (tokenRes.status === 'rejected') {
          diag.push('tok=err');
        }
        if (colSnap.status === 'fulfilled' && colSnap.value) {
          diag.push(`colDoc=${colSnap.value.exists()}`);
        } else if (colSnap.status === 'rejected') {
          diag.push('colDoc=err');
        }
        if (rawSnap.status === 'fulfilled' && rawSnap.value.exists()) {
          const rawData = rawSnap.value.data() as Record<string, unknown>;
          diag.push(`rawSt=${String(rawData.status)}`);
          diag.push(`rawScope=${String(rawData.scope)}`);
          if (rawData.creatorId !== auth.currentUser?.uid) diag.push(`rawCr=${String(rawData.creatorId)}`);
          const merged = { ...rawData, ...payload };
          const allowedTaskKeys = new Set([
            'title', 'description', 'quadrant', 'isUrgent', 'isImportant', 'status',
            'scope', 'groupId', 'creatorId', 'creatorName', 'assigneeId', 'assigneeName',
            'dueDate', 'estimatedPomodoros', 'completedPomodoros', 'subtasksCount',
            'completedSubtasksCount', 'commentsCount', 'attachmentsCount', 'googleEventId',
            'completedAt', 'context', 'isProject', 'startDate', 'startTime', 'dependsOnTaskId', 'tagIds',
            'participantIds', 'recurrence', 'createdAt', 'updatedAt',
          ]);
          const requiredTaskKeys = [
            'title', 'description', 'quadrant', 'isUrgent', 'isImportant', 'status',
            'scope', 'groupId', 'creatorId', 'creatorName', 'assigneeId', 'assigneeName',
            'dueDate', 'estimatedPomodoros', 'completedPomodoros', 'subtasksCount',
            'completedSubtasksCount', 'commentsCount', 'attachmentsCount', 'googleEventId',
            'completedAt', 'createdAt', 'updatedAt',
          ];
          const personalUpdatableKeys = new Set([
            'title', 'description', 'quadrant', 'isUrgent', 'isImportant', 'status',
            'creatorName', 'assigneeId', 'assigneeName', 'dueDate', 'estimatedPomodoros', 'completedPomodoros', 'subtasksCount',
            'completedSubtasksCount', 'commentsCount', 'attachmentsCount', 'googleEventId',
            'completedAt', 'context', 'isProject', 'startDate', 'startTime', 'dependsOnTaskId', 'tagIds', 'recurrence', 'updatedAt',
          ]);
          const extraKeys = Object.keys(merged).filter((k) => !allowedTaskKeys.has(k));
          const missingKeys = requiredTaskKeys.filter((k) => !(k in merged));
          const badAffected = Object.keys(payload).filter((k) => !personalUpdatableKeys.has(k));
          const idRe = /^[a-zA-Z0-9_-]{1,128}$/;
          const badFields: string[] = [];
          const hasToMillis =
            typeof rawData.createdAt === 'object' &&
            rawData.createdAt !== null &&
            typeof (rawData.createdAt as { toMillis?: unknown }).toMillis === 'function';
          if (!hasToMillis) badFields.push(`createdAt(${typeof rawData.createdAt})`);
          if (typeof merged.title !== 'string' || merged.title.length < 1 || merged.title.length > 200) badFields.push('title');
          if (typeof merged.description !== 'string' || merged.description.length > 3000) badFields.push('description');
          if (typeof merged.quadrant !== 'string' || !['do', 'schedule', 'delegate', 'eliminate'].includes(merged.quadrant)) badFields.push('quadrant');
          if (typeof merged.isUrgent !== 'boolean') badFields.push('isUrgent');
          if (typeof merged.isImportant !== 'boolean') badFields.push('isImportant');
          if (typeof merged.status !== 'string' || !['pending', 'in_progress', 'in_review', 'completed', 'archived'].includes(merged.status)) badFields.push('status');
          if (typeof merged.scope !== 'string' || !['personal', 'group', 'shared'].includes(merged.scope)) badFields.push('scope');
          if (typeof merged.groupId !== 'string' || merged.groupId.length > 128) badFields.push('groupId');
          if (typeof merged.creatorId !== 'string' || !idRe.test(merged.creatorId)) badFields.push('creatorId');
          if (typeof merged.creatorName !== 'string' || merged.creatorName.length < 1 || merged.creatorName.length > 100) badFields.push('creatorName');
          if (typeof merged.assigneeId !== 'string' || !idRe.test(merged.assigneeId)) badFields.push('assigneeId');
          if (typeof merged.assigneeName !== 'string' || merged.assigneeName.length < 1 || merged.assigneeName.length > 100) badFields.push('assigneeName');
          if (typeof merged.dueDate !== 'string' || merged.dueDate.length > 40) badFields.push('dueDate');
          if (typeof merged.estimatedPomodoros !== 'number' || merged.estimatedPomodoros < 1 || merged.estimatedPomodoros > 50) badFields.push('estPom');
          if (typeof merged.completedPomodoros !== 'number' || merged.completedPomodoros < 0 || merged.completedPomodoros > 200) badFields.push('compPom');
          if (typeof merged.subtasksCount !== 'number' || merged.subtasksCount < 0 || merged.subtasksCount > 100) badFields.push('subCnt');
          if (typeof merged.completedSubtasksCount !== 'number' || merged.completedSubtasksCount < 0 || merged.completedSubtasksCount > 100) badFields.push('cSubCnt');
          if (typeof merged.commentsCount !== 'number' || merged.commentsCount < 0 || merged.commentsCount > 500) badFields.push('cmtCnt');
          if (typeof merged.attachmentsCount !== 'number' || merged.attachmentsCount < 0 || merged.attachmentsCount > 100) badFields.push('attCnt');
          if (typeof merged.googleEventId !== 'string' || merged.googleEventId.length > 200) badFields.push('gEv');
          if (typeof merged.completedAt !== 'string' || merged.completedAt.length > 40) badFields.push('completedAt');
          if (merged.context !== undefined && (typeof merged.context !== 'string' || merged.context.length > 40)) badFields.push('context');
          if (merged.isProject !== undefined && typeof merged.isProject !== 'boolean') badFields.push('isProject');
          if (merged.startDate !== undefined && (typeof merged.startDate !== 'string' || merged.startDate.length > 40)) badFields.push('startDate');
          if (merged.startTime !== undefined && (typeof merged.startTime !== 'string' || (merged.startTime !== '' && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(merged.startTime)))) badFields.push('startTime');
          if (merged.dependsOnTaskId !== undefined && (typeof merged.dependsOnTaskId !== 'string' || merged.dependsOnTaskId.length > 128)) badFields.push('dep');
          if (merged.tagIds !== undefined) {
            if (!Array.isArray(merged.tagIds) || merged.tagIds.length > 8) badFields.push('tagIds');
            else if (merged.tagIds.length > 0 && (typeof merged.tagIds[0] !== 'string' || merged.tagIds[0].length < 1 || merged.tagIds[0].length > 128)) badFields.push('tag0');
          }
          if (merged.participantIds !== undefined) {
            if (!Array.isArray(merged.participantIds) || merged.participantIds.length > 20) badFields.push('participantIds');
            else if (merged.participantIds.length > 0 && (typeof merged.participantIds[0] !== 'string' || !idRe.test(merged.participantIds[0]))) badFields.push('p0');
          }
          if (merged.recurrence !== undefined) {
            const rec = merged.recurrence as Record<string, unknown> | null;
            const rk = ['frequency', 'interval', 'customUnit', 'daysOfWeek', 'endDate'];
            if (typeof rec !== 'object' || rec === null) badFields.push('recType');
            else {
              if (Object.keys(rec).length !== rk.length || !rk.every((k) => k in rec)) badFields.push(`recKeys(${Object.keys(rec).join(',')})`);
              if (typeof rec.frequency !== 'string' || !['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(rec.frequency)) badFields.push('recFreq');
              if (typeof rec.interval !== 'number' || rec.interval < 1 || rec.interval > 365) badFields.push('recInt');
              if (typeof rec.customUnit !== 'string' || !['days', 'weeks', 'months', 'years'].includes(rec.customUnit)) badFields.push('recUnit');
              if (!Array.isArray(rec.daysOfWeek) || rec.daysOfWeek.length > 7 || (rec.daysOfWeek.length > 0 && (typeof rec.daysOfWeek[0] !== 'number' || rec.daysOfWeek[0] < 0 || rec.daysOfWeek[0] > 6))) badFields.push('recDays');
              if (typeof rec.endDate !== 'string' || rec.endDate.length > 40) badFields.push('recEnd');
            }
          }
          if (task.scope === 'shared') {
            const rawParts = rawData.participantIds;
            const mergedParts = merged.participantIds;
            diag.push(`pIn=${Array.isArray(rawParts) && rawParts.includes(auth.currentUser?.uid)}`);
            diag.push(`pLen=${Array.isArray(mergedParts) ? mergedParts.length : 'no'}`);
            diag.push(`crInP=${Array.isArray(mergedParts) && mergedParts.includes(rawData.creatorId)}`);
          }
          if (extraKeys.length) diag.push(`extra=${extraKeys.join('|')}`);
          if (missingKeys.length) diag.push(`miss=${missingKeys.join('|')}`);
          const sharedAllowedAffected = task.scope === 'shared'
            ? badAffected.filter((k) => k !== 'participantIds')
            : badAffected;
          if (sharedAllowedAffected.length && (task.scope === 'personal' || task.scope === 'shared')) {
            diag.push(`aff=${sharedAllowedAffected.join('|')}`);
          }
          if (badFields.length) diag.push(`bad=${badFields.join('|')}`);
          if (!extraKeys.length && !missingKeys.length && !badFields.length) {
            diag.push(`payKeys=${Object.keys(payload).join(',')}`);
          }
        } else if (rawSnap.status === 'fulfilled') {
          diag.push('rawExists=false');
        } else {
          diag.push('rawRead=err');
        }
        handleFirestoreError(new Error(`${rawMsg} [diag: ${diag.join('; ')}]`), OperationType.UPDATE, path);
      } catch (diagErr) {
        if (diagErr instanceof Error && diagErr.message.startsWith('{')) {
          throw diagErr;
        }
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveTaskToWorkspace(params: {
  task: TaskItem;
  targetScope: 'personal' | 'group';
  targetGroupId?: string;
  targetGroupName?: string;
  targetGroupMemberIds?: string[];
  companionUids?: string[];
  actor: { uid: string; name: string };
}): Promise<{ newScope: TaskScope; newGroupId: string }> {
  const { task, targetScope, targetGroupId = '', targetGroupName = 'Grupo', actor } = params;

  if (targetScope === 'group' && (!targetGroupId || (task.scope === 'group' && task.groupId === targetGroupId))) {
    return { newScope: task.scope, newGroupId: task.groupId };
  }
  if (targetScope === 'personal' && (task.scope === 'personal' || task.scope === 'shared')) {
    return { newScope: task.scope, newGroupId: '' };
  }

  const oldOwnerOrGroup = task.scope === 'group' ? task.groupId : task.creatorId;
  const oldBasePath = `${getTaskCollectionPath(task.scope, oldOwnerOrGroup)}/${task.id}`;
  const companionSet = new Set(params.companionUids || []);

  try {
    const [subSnaps, cmtSnaps, attSnaps] = await Promise.all([
      getDocs(query(collection(db, `${oldBasePath}/subtasks`), where('taskId', '==', task.id), limit(100))),
      getDocs(query(collection(db, `${oldBasePath}/comments`), where('taskId', '==', task.id), limit(200))),
      getDocs(query(collection(db, `${oldBasePath}/attachments`), where('taskId', '==', task.id), limit(100))),
    ]);

    const subAssigneeIds = subSnaps.docs
      .map((d) => String(d.data().assigneeId || ''))
      .filter((u) => u && u !== actor.uid);

    let effectiveScope: TaskScope = 'personal';
    let nextGroupId = '';
    let nextAssigneeId = task.assigneeId;
    let nextAssigneeName = task.assigneeName;
    let participantIds: string[] | undefined;
    let externalGroupUids: string[] = [];

    if (targetScope === 'group') {
      effectiveScope = 'group';
      nextGroupId = targetGroupId;

      let memberSet: Set<string>;
      if (params.targetGroupMemberIds) {
        memberSet = new Set(params.targetGroupMemberIds);
      } else {
        const memberSnaps = await getDocs(
          query(collection(db, 'groups', targetGroupId, 'members'), where('groupId', '==', targetGroupId), limit(80))
        );
        memberSet = new Set(memberSnaps.docs.map((d) => d.id));
      }

      const candidateExternals = Array.from(
        new Set(
          [nextAssigneeId, ...subAssigneeIds].filter(
            (u) => u && u !== actor.uid && !isCollaboratorId(u)
          )
        )
      );
      externalGroupUids = candidateExternals.filter((u) => !memberSet.has(u));
      if (externalGroupUids.length > 0) {
        await Promise.all(
          externalGroupUids.map((extUid) =>
            addCompanionConnection(
              { uid: actor.uid, displayName: actor.name },
              {
                uid: extUid,
                displayName: extUid === nextAssigneeId ? nextAssigneeName : 'Compañero',
              }
            ).catch((err) => console.warn('Vínculo omitido al mover tarea a grupo:', err))
          )
        );
        participantIds = externalGroupUids.slice(0, 20);
      }
    } else {
      // Moving into Personal (or Shared if delegated to another PomoTask user; collaborators stay in personal)
      const companionAssignees = Array.from(
        new Set(
          [nextAssigneeId, ...subAssigneeIds].filter(
            (u) => u && u !== actor.uid && !isCollaboratorId(u)
          )
        )
      );
      if (companionAssignees.length > 0) {
        await Promise.all(
          companionAssignees
            .filter((u) => !companionSet.has(u))
            .map((extUid) =>
              addCompanionConnection(
                { uid: actor.uid, displayName: actor.name },
                {
                  uid: extUid,
                  displayName: extUid === nextAssigneeId ? nextAssigneeName : 'Compañero',
                }
              ).catch((err) => console.warn('Vínculo omitido al mover tarea:', err))
            )
        );
        effectiveScope = 'shared';
        participantIds = [actor.uid, ...companionAssignees].slice(0, 20);
      } else {
        effectiveScope = 'personal';
      }
    }

    const newOwnerOrGroup = effectiveScope === 'group' ? nextGroupId : actor.uid;
    const newTaskRef = getTaskDocRef(effectiveScope, newOwnerOrGroup, task.id);
    const newBasePath = `${getTaskCollectionPath(effectiveScope, newOwnerOrGroup)}/${task.id}`;

    const newTaskPayload: Record<string, unknown> = {
      title: task.title.trim().slice(0, 200),
      description: (task.description || '').trim().slice(0, 3000),
      quadrant: task.quadrant,
      isUrgent: QUADRANT_META[task.quadrant].urgent,
      isImportant: QUADRANT_META[task.quadrant].important,
      status: task.status,
      scope: effectiveScope,
      groupId: nextGroupId,
      creatorId: actor.uid,
      creatorName: actor.name.slice(0, 100),
      assigneeId: nextAssigneeId,
      assigneeName: nextAssigneeName.slice(0, 100),
      dueDate: (task.dueDate || '').slice(0, 40),
      estimatedPomodoros: Math.min(50, Math.max(1, Math.round(task.estimatedPomodoros || 1))),
      completedPomodoros: Math.min(200, Math.max(0, Math.round(task.completedPomodoros || 0))),
      subtasksCount: subSnaps.size,
      completedSubtasksCount: subSnaps.docs.filter((d) => Boolean(d.data().completed)).length,
      commentsCount: cmtSnaps.size,
      attachmentsCount: attSnaps.size,
      googleEventId: (task.googleEventId || '').slice(0, 200),
      completedAt: (task.completedAt || '').slice(0, 40),
      context: (task.context || '').slice(0, 40),
      isProject: Boolean(task.isProject),
      startDate: (task.startDate || '').slice(0, 40),
      startTime: sanitizeStartTime(task.startTime),
      dependsOnTaskId: '',
      tagIds: (task.tagIds || []).slice(0, 8),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (isActiveRecurrence(task.recurrence)) {
      newTaskPayload.recurrence = sanitizeRecurrence(task.recurrence);
    }
    if (participantIds && participantIds.length > 0) {
      newTaskPayload.participantIds = participantIds;
    }

    const batch = writeBatch(db);
    batch.set(newTaskRef, newTaskPayload);

    subSnaps.forEach((d) => {
      const data = d.data();
      batch.set(doc(db, `${newBasePath}/subtasks`, d.id), {
        taskId: task.id,
        title: String(data.title || '').slice(0, 200),
        description: String(data.description || '').slice(0, 1500),
        dueDate: String(data.dueDate || '').slice(0, 40),
        completed: Boolean(data.completed),
        assigneeId: String(data.assigneeId || '').slice(0, 128),
        assigneeName: String(data.assigneeName || '').slice(0, 100),
        creatorId: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.delete(d.ref);
    });

    cmtSnaps.forEach((d) => {
      const data = d.data();
      batch.set(doc(db, `${newBasePath}/comments`, d.id), {
        taskId: task.id,
        authorId: actor.uid,
        authorName: String(data.authorName || actor.name).slice(0, 100),
        text: String(data.text || '').slice(0, 2000),
        createdAt: serverTimestamp(),
      });
      batch.delete(d.ref);
    });

    attSnaps.forEach((d) => {
      const data = d.data();
      batch.set(doc(db, `${newBasePath}/attachments`, d.id), {
        taskId: task.id,
        name: String(data.name || 'Adjunto').slice(0, 180),
        mimeType: String(data.mimeType || '').slice(0, 120),
        sizeBytes: Number(data.sizeBytes || 0),
        url: String(data.url || '').slice(0, 300000),
        kind: data.kind === 'file' ? 'file' : 'link',
        uploaderId: actor.uid,
        uploaderName: String(data.uploaderName || actor.name).slice(0, 100),
        createdAt: serverTimestamp(),
      });
      batch.delete(d.ref);
    });

    if (effectiveScope === 'group') {
      for (const extUid of externalGroupUids) {
        batch.set(doc(db, 'users', extUid, 'externalTaskRefs', task.id), {
          userId: extUid,
          groupId: nextGroupId,
          groupName: targetGroupName.slice(0, 120),
          taskId: task.id,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    batch.delete(doc(db, oldBasePath));
    await batch.commit();

    // Clean up obsolete external refs if moving out of a group
    if (task.scope === 'group' && task.participantIds && task.participantIds.length > 0) {
      await Promise.allSettled(
        task.participantIds
          .filter((extUid) => !externalGroupUids.includes(extUid))
          .map((extUid) => deleteDoc(doc(db, 'users', extUid, 'externalTaskRefs', task.id)))
      );
    }

    return { newScope: effectiveScope, newGroupId: nextGroupId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, oldBasePath);
  }
}

export async function deleteTaskItem(task: TaskItem): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const ref = getTaskDocRef(task.scope, ownerOrGroupId, task.id);
  const path = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  try {
    await deleteDoc(ref);
    if (task.scope === 'group' && task.participantIds && task.participantIds.length > 0) {
      await Promise.allSettled(
        task.participantIds.map((extUid) =>
          deleteDoc(doc(db, 'users', extUid, 'externalTaskRefs', task.id))
        )
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function duplicateTaskItem(
  task: TaskItem,
  actor: { uid: string; name: string; groupName?: string; groupMemberIds?: string[] },
  options?: {
    customTitle?: string;
    includeSubtasks?: boolean;
    includeRecurrence?: boolean;
  }
): Promise<string> {
  const includeSubtasks = options?.includeSubtasks !== false;
  const includeRecurrence = options?.includeRecurrence !== false;
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;

  let copiedSubtasks: Array<{
    title: string;
    description?: string;
    dueDate?: string;
    assigneeId?: string;
    assigneeName?: string;
  }> = [];

  if (includeSubtasks) {
    try {
      const subSnaps = await getDocs(
        query(collection(db, `${basePath}/subtasks`), where('taskId', '==', task.id), limit(50))
      );
      copiedSubtasks = subSnaps.docs
        .map((d) => {
          const data = d.data();
          return {
            title: String(data.title || '').trim(),
            description: String(data.description || ''),
            dueDate: String(data.dueDate || ''),
            assigneeId: String(data.assigneeId || task.assigneeId || actor.uid),
            assigneeName: String(data.assigneeName || task.assigneeName || actor.name),
          };
        })
        .filter((s) => s.title.length > 0)
        .slice(0, 25);
    } catch {
      copiedSubtasks = [];
    }
  }

  const nextTitle = (options?.customTitle?.trim() || `${task.title} (copia)`).slice(0, 200);
  const targetScope: TaskScope = task.scope === 'group' ? 'group' : 'personal';
  const targetOwnerOrGroup = targetScope === 'group' ? task.groupId : actor.uid;

  return createTaskItem({
    scope: targetScope,
    ownerOrGroupId: targetOwnerOrGroup,
    groupName: actor.groupName,
    groupMemberIds: actor.groupMemberIds,
    creatorId: actor.uid,
    creatorName: actor.name,
    assigneeId: task.assigneeId || actor.uid,
    assigneeName: task.assigneeName || actor.name,
    title: nextTitle,
    description: task.description || '',
    quadrant: task.quadrant,
    dueDate: task.dueDate || '',
    startDate: task.startDate || '',
    startTime: sanitizeStartTime(task.startTime),
    estimatedPomodoros: task.estimatedPomodoros || 1,
    status: 'pending',
    context: task.context || '',
    isProject: Boolean(task.isProject) || copiedSubtasks.length > 0,
    dependsOnTaskId: '',
    tagIds: task.tagIds || [],
    googleEventId: '',
    recurrence:
      includeRecurrence && isActiveRecurrence(task.recurrence)
        ? sanitizeRecurrence(task.recurrence)
        : undefined,
    initialSubtasks: copiedSubtasks,
  });
}

export async function spawnNextRecurringTask(
  task: TaskItem,
  actor: { uid: string; name: string; groupName?: string; groupMemberIds?: string[] }
): Promise<{ nextTaskId: string; nextDueDate: string; nextStartDate: string } | null> {
  if (!isActiveRecurrence(task.recurrence)) return null;
  const cleanRec = sanitizeRecurrence(task.recurrence);
  const nextDates = computeNextOccurrenceDates(task, cleanRec);
  if (!nextDates) return null;

  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;

  let nextSubtasks: Array<{
    title: string;
    description?: string;
    dueDate?: string;
    assigneeId?: string;
    assigneeName?: string;
  }> = [];

  try {
    const subSnaps = await getDocs(
      query(collection(db, `${basePath}/subtasks`), where('taskId', '==', task.id), limit(50))
    );
    nextSubtasks = subSnaps.docs
      .map((d) => {
        const data = d.data();
        const rawDue = String(data.dueDate || '');
        return {
          title: String(data.title || '').trim(),
          description: String(data.description || ''),
          dueDate: rawDue ? addDaysToDateKey(rawDue, nextDates.shiftDays) : '',
          assigneeId: String(data.assigneeId || task.assigneeId || actor.uid),
          assigneeName: String(data.assigneeName || task.assigneeName || actor.name),
        };
      })
      .filter((s) => s.title.length > 0)
      .slice(0, 25);
  } catch {
    nextSubtasks = [];
  }

  const targetScope: TaskScope = task.scope === 'group' ? 'group' : 'personal';
  const targetOwnerOrGroup = targetScope === 'group' ? task.groupId : actor.uid;

  const nextTaskId = await createTaskItem({
    scope: targetScope,
    ownerOrGroupId: targetOwnerOrGroup,
    groupName: actor.groupName,
    groupMemberIds: actor.groupMemberIds,
    creatorId: actor.uid,
    creatorName: actor.name,
    assigneeId: task.assigneeId || actor.uid,
    assigneeName: task.assigneeName || actor.name,
    title: task.title,
    description: task.description || '',
    quadrant: task.quadrant,
    dueDate: nextDates.nextDueDate,
    startDate: nextDates.nextStartDate,
    startTime: sanitizeStartTime(task.startTime),
    estimatedPomodoros: task.estimatedPomodoros || 1,
    status: 'pending',
    context: task.context || '',
    isProject: Boolean(task.isProject) || nextSubtasks.length > 0,
    dependsOnTaskId: '',
    tagIds: task.tagIds || [],
    googleEventId: '',
    recurrence: cleanRec,
    initialSubtasks: nextSubtasks,
  });

  // Clear recurrence on completed occurrence so uncompleting/recompleting won't spawn duplicates
  await updateTaskItem(
    task,
    { recurrence: DEFAULT_RECURRENCE },
    actor
  ).catch(() => {});

  return {
    nextTaskId,
    nextDueDate: nextDates.nextDueDate || nextDates.nextStartDate,
    nextStartDate: nextDates.nextStartDate,
  };
}

export async function addSubtaskToTask(
  task: TaskItem,
  params: {
    title: string;
    description?: string;
    dueDate?: string;
    assigneeId: string;
    assigneeName: string;
    creatorId: string;
    creatorName?: string;
    groupName?: string;
    groupMemberIds?: string[];
  }
): Promise<void> {
  const subId = generateId('sub');

  // If adding a companion-assigned subtask to a personal task, promote the task to sharedTasks atomically (skip for col_ collaborators)
  if (
    task.scope === 'personal' &&
    params.assigneeId &&
    params.assigneeId !== task.creatorId &&
    !isCollaboratorId(params.assigneeId)
  ) {
    const oldBasePath = `users/${task.creatorId}/tasks/${task.id}`;
    const newBasePath = `sharedTasks/${task.id}`;
    try {
      const actingUid = auth.currentUser?.uid || params.creatorId;
      if (params.assigneeId !== actingUid) {
        await addCompanionConnection(
          { uid: actingUid, displayName: params.creatorName || task.creatorName || 'Usuario' },
          { uid: params.assigneeId, displayName: params.assigneeName || 'Compañero' }
        ).catch((err) => console.warn('Vínculo de compañero omitido en subtarea:', err));
      }

      let existingSharedCreatedAt: unknown = null;
      try {
        const existingSharedSnap = await getDoc(doc(db, 'sharedTasks', task.id));
        if (existingSharedSnap.exists()) {
          existingSharedCreatedAt = existingSharedSnap.data()?.createdAt || null;
        }
      } catch {
        // Ignore if doc doesn't exist or isn't readable before promotion
      }

      const [subSnaps, cmtSnaps, attSnaps] = await Promise.all([
        getDocs(query(collection(db, `${oldBasePath}/subtasks`), where('taskId', '==', task.id), limit(100))),
        getDocs(query(collection(db, `${oldBasePath}/comments`), where('taskId', '==', task.id), limit(200))),
        getDocs(query(collection(db, `${oldBasePath}/attachments`), where('taskId', '==', task.id), limit(100))),
      ]);
      const existingSubAssignees = subSnaps.docs
        .map((d) => String(d.data().assigneeId || ''))
        .filter((u) => u && u !== task.creatorId && !isCollaboratorId(u));
      const participants = Array.from(
        new Set([task.creatorId, params.assigneeId, ...existingSubAssignees])
      ).slice(0, 20);

      const safeCreatorName = (task.creatorName || params.creatorName || 'Usuario').trim().slice(0, 100) || 'Usuario';
      const safeTaskAssigneeId = (task.assigneeId || task.creatorId).slice(0, 128);
      const safeEstPom = Number.isFinite(Number(task.estimatedPomodoros))
        ? Math.min(50, Math.max(1, Math.round(Number(task.estimatedPomodoros))))
        : 1;
      const safeCompPom = Number.isFinite(Number(task.completedPomodoros))
        ? Math.min(200, Math.max(0, Math.round(Number(task.completedPomodoros))))
        : 0;
      const safeTagIds = Array.from(
        new Set((task.tagIds || []).filter((id) => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))
      ).slice(0, 8);

      const batch = writeBatch(db);
      batch.set(doc(db, 'sharedTasks', task.id), {
        title: (task.title || 'Tarea').trim().slice(0, 200) || 'Tarea',
        description: (task.description || '').trim().slice(0, 3000),
        quadrant: task.quadrant,
        isUrgent: QUADRANT_META[task.quadrant].urgent,
        isImportant: QUADRANT_META[task.quadrant].important,
        status: task.status,
        scope: 'shared',
        groupId: '',
        participantIds: participants,
        creatorId: task.creatorId,
        creatorName: safeCreatorName,
        assigneeId: safeTaskAssigneeId,
        assigneeName: (task.assigneeName || safeCreatorName).trim().slice(0, 100) || 'Responsable',
        dueDate: (task.dueDate || '').slice(0, 40),
        estimatedPomodoros: safeEstPom,
        completedPomodoros: safeCompPom,
        subtasksCount: Math.min(100, subSnaps.size + 1),
        completedSubtasksCount: Math.min(100, subSnaps.docs.filter((d) => Boolean(d.data().completed)).length),
        commentsCount: Math.min(500, cmtSnaps.size),
        attachmentsCount: Math.min(100, attSnaps.size),
        googleEventId: (task.googleEventId || '').slice(0, 200),
        completedAt: (task.completedAt || '').slice(0, 40),
        context: (task.context || '').slice(0, 40),
        isProject: true,
        startDate: (task.startDate || '').slice(0, 40),
        startTime: sanitizeStartTime(task.startTime),
        dependsOnTaskId: (task.dependsOnTaskId || '').slice(0, 128),
        tagIds: safeTagIds,
        ...(isActiveRecurrence(task.recurrence)
          ? { recurrence: sanitizeRecurrence(task.recurrence) }
          : {}),
        createdAt: existingSharedCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      subSnaps.forEach((d) => {
        const data = d.data();
        batch.set(doc(db, `${newBasePath}/subtasks`, d.id), {
          taskId: task.id,
          title: String(data.title || 'Subtarea').trim().slice(0, 200) || 'Subtarea',
          description: String(data.description || '').slice(0, 1500),
          dueDate: String(data.dueDate || '').slice(0, 40),
          completed: Boolean(data.completed),
          assigneeId: String(data.assigneeId || '').slice(0, 128),
          assigneeName: String(data.assigneeName || '').slice(0, 100),
          creatorId: actingUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      cmtSnaps.forEach((d) => {
        const data = d.data();
        batch.set(doc(db, `${newBasePath}/comments`, d.id), {
          taskId: task.id,
          authorId: actingUid,
          authorName: String(data.authorName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          text: String(data.text || 'Comentario').trim().slice(0, 2000) || 'Comentario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      attSnaps.forEach((d) => {
        const data = d.data();
        const rawBytes = Number(data.sizeBytes);
        const safeBytes = Number.isFinite(rawBytes) ? Math.min(300000, Math.max(0, Math.round(rawBytes))) : 0;
        batch.set(doc(db, `${newBasePath}/attachments`, d.id), {
          taskId: task.id,
          name: String(data.name || 'Adjunto').trim().slice(0, 180) || 'Adjunto',
          mimeType: String(data.mimeType || '').slice(0, 120),
          sizeBytes: safeBytes,
          url: String(data.url || '#').trim().slice(0, 300000) || '#',
          kind: data.kind === 'file' ? 'file' : 'link',
          uploaderId: actingUid,
          uploaderName: String(data.uploaderName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      batch.set(doc(db, `${newBasePath}/subtasks`, subId), {
        taskId: task.id,
        title: params.title.trim().slice(0, 200) || 'Subtarea',
        description: (params.description || '').trim().slice(0, 1500),
        dueDate: (params.dueDate || '').slice(0, 40),
        completed: false,
        assigneeId: params.assigneeId.slice(0, 128),
        assigneeName: params.assigneeName.slice(0, 100),
        creatorId: actingUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.delete(doc(db, oldBasePath));
      await batch.commit();

      const senderLabel = (params.creatorName || task.creatorName || 'Un compañero').slice(0, 100);
      await sendInAppNotification({
        recipientId: params.assigneeId,
        senderId: actingUid,
        senderName: senderLabel,
        type: 'task_assigned',
        title: `Subtarea asignada: ${params.title.trim().slice(0, 65)}`,
        body: `${senderLabel} te asignó la subtarea "${params.title.trim().slice(0, 80)}" dentro de "${task.title.slice(0, 70)}"${params.dueDate ? ` · Entrega: ${params.dueDate}` : ''}.`,
        taskId: task.id,
        groupId: '',
      });
      return;
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
        try {
          const [sharedSnap, oldSnap] = await Promise.allSettled([
            getDoc(doc(db, 'sharedTasks', task.id)),
            getDoc(doc(db, oldBasePath)),
          ]);
          const diag = [
            `auth=${auth.currentUser?.uid || 'none'}`,
            `creator=${task.creatorId}`,
            `subAsg=${String(params.assigneeId)}`,
            `sharedExists=${sharedSnap.status === 'fulfilled' ? sharedSnap.value.exists() : 'err'}`,
            `oldExists=${oldSnap.status === 'fulfilled' ? oldSnap.value.exists() : 'err'}`,
          ];
          handleFirestoreError(new Error(`${rawMsg} [diag: ${diag.join('; ')}]`), OperationType.WRITE, newBasePath);
        } catch (diagErr) {
          if (diagErr instanceof Error && diagErr.message.startsWith('{')) throw diagErr;
        }
      }
      handleFirestoreError(error, OperationType.WRITE, newBasePath);
    }
  }

  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const subRef = doc(db, `${basePath}/subtasks`, subId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  const taskUpdatePayload: Record<string, unknown> = {
    subtasksCount: increment(1),
    updatedAt: serverTimestamp(),
  };

  let newExternalGroupAssignee: string | null = null;
  if (task.scope === 'shared' && params.assigneeId && !isCollaboratorId(params.assigneeId)) {
    const existingParticipants = task.participantIds || [task.creatorId];
    if (!existingParticipants.includes(params.assigneeId)) {
      taskUpdatePayload.participantIds = Array.from(
        new Set([task.creatorId, ...existingParticipants, params.assigneeId])
      ).slice(0, 20);
    }
  } else if (
    task.scope === 'group' &&
    task.groupId &&
    params.assigneeId &&
    params.assigneeId !== params.creatorId &&
    !isCollaboratorId(params.assigneeId)
  ) {
    const isMember = await resolveIsGroupMember(
      task.groupId,
      params.assigneeId,
      params.groupMemberIds
    );
    if (!isMember) {
      await addCompanionConnection(
        { uid: params.creatorId, displayName: params.creatorName || task.creatorName || 'Usuario' },
        { uid: params.assigneeId, displayName: params.assigneeName || 'Compañero' }
      ).catch((err) => console.warn('Vínculo externo omitido en subtarea:', err));
      const existingExternal = task.participantIds || [];
      if (!existingExternal.includes(params.assigneeId)) {
        taskUpdatePayload.participantIds = Array.from(
          new Set([...existingExternal, params.assigneeId])
        ).slice(0, 20);
        newExternalGroupAssignee = params.assigneeId;
      }
    }
  }

  try {
    const batch = writeBatch(db);
    batch.set(subRef, {
      taskId: task.id,
      title: params.title.trim().slice(0, 200),
      description: (params.description || '').trim().slice(0, 1500),
      dueDate: (params.dueDate || '').slice(0, 40),
      completed: false,
      assigneeId: params.assigneeId.slice(0, 128),
      assigneeName: params.assigneeName.slice(0, 100),
      creatorId: params.creatorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(taskRef, taskUpdatePayload);
    await batch.commit();

    if (newExternalGroupAssignee && task.scope === 'group' && task.groupId) {
      try {
        await setDoc(doc(db, 'users', newExternalGroupAssignee, 'externalTaskRefs', task.id), {
          userId: newExternalGroupAssignee,
          groupId: task.groupId,
          groupName: (params.groupName || 'Grupo').slice(0, 120),
          taskId: task.id,
          grantedBy: params.creatorId,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Ignore if ref already existed
      }
    }

    if (
      params.assigneeId &&
      params.assigneeId !== params.creatorId &&
      !isCollaboratorId(params.assigneeId)
    ) {
      const senderLabel = (params.creatorName || task.creatorName || 'Un compañero').slice(0, 100);
      await sendInAppNotification({
        recipientId: params.assigneeId,
        senderId: params.creatorId,
        senderName: senderLabel,
        type: 'task_assigned',
        title: `Subtarea asignada: ${params.title.trim().slice(0, 65)}`,
        body: `${senderLabel} te asignó la subtarea "${params.title.trim().slice(0, 80)}" dentro de "${task.title.slice(0, 70)}"${params.dueDate ? ` · Entrega: ${params.dueDate}` : ''}.`,
        taskId: task.id,
        groupId: task.scope === 'group' ? task.groupId : '',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${basePath}/subtasks/${subId}`);
  }
}

export async function updateSubtaskItem(
  task: TaskItem,
  subtaskId: string,
  patch: Partial<{
    title: string;
    description: string;
    dueDate: string;
    completed: boolean;
    assigneeId: string;
    assigneeName: string;
  }>,
  previousCompleted?: boolean,
  actor?: {
    uid: string;
    name: string;
    previousAssigneeId?: string;
    groupName?: string;
    groupMemberIds?: string[];
  }
): Promise<void> {
  // If reassigning a subtask on a personal task to a companion (not a col_ collaborator), promote to sharedTasks atomically
  if (
    task.scope === 'personal' &&
    patch.assigneeId &&
    patch.assigneeId !== task.creatorId &&
    !isCollaboratorId(patch.assigneeId)
  ) {
    const oldBasePath = `users/${task.creatorId}/tasks/${task.id}`;
    const newBasePath = `sharedTasks/${task.id}`;
    try {
      const actingUid = auth.currentUser?.uid || actor?.uid || task.creatorId;
      if (actor && patch.assigneeId !== actingUid) {
        await addCompanionConnection(
          { uid: actingUid, displayName: actor.name },
          { uid: patch.assigneeId, displayName: patch.assigneeName || 'Compañero' }
        ).catch((err) => console.warn('Vínculo de compañero omitido al reasignar subtarea:', err));
      }

      let existingSharedCreatedAt: unknown = null;
      try {
        const existingSharedSnap = await getDoc(doc(db, 'sharedTasks', task.id));
        if (existingSharedSnap.exists()) {
          existingSharedCreatedAt = existingSharedSnap.data()?.createdAt || null;
        }
      } catch {
        // Ignore if doc doesn't exist or isn't readable before promotion
      }

      const [subSnaps, cmtSnaps, attSnaps] = await Promise.all([
        getDocs(query(collection(db, `${oldBasePath}/subtasks`), where('taskId', '==', task.id), limit(100))),
        getDocs(query(collection(db, `${oldBasePath}/comments`), where('taskId', '==', task.id), limit(200))),
        getDocs(query(collection(db, `${oldBasePath}/attachments`), where('taskId', '==', task.id), limit(100))),
      ]);
      const otherSubs = subSnaps.docs
        .map((d) => (d.id === subtaskId ? patch.assigneeId! : String(d.data().assigneeId || '')))
        .filter((u) => u && u !== task.creatorId && !isCollaboratorId(u));
      const participants = Array.from(new Set([task.creatorId, patch.assigneeId, ...otherSubs])).slice(0, 20);
      const nextCompletedCount = subSnaps.docs.filter((d) => {
        if (d.id === subtaskId && typeof patch.completed === 'boolean') return patch.completed;
        return Boolean(d.data().completed);
      }).length;

      const safeCreatorName = (task.creatorName || actor?.name || 'Usuario').trim().slice(0, 100) || 'Usuario';
      const safeTaskAssigneeId = (task.assigneeId || task.creatorId).slice(0, 128);
      const safeEstPom = Number.isFinite(Number(task.estimatedPomodoros))
        ? Math.min(50, Math.max(1, Math.round(Number(task.estimatedPomodoros))))
        : 1;
      const safeCompPom = Number.isFinite(Number(task.completedPomodoros))
        ? Math.min(200, Math.max(0, Math.round(Number(task.completedPomodoros))))
        : 0;
      const safeTagIds = Array.from(
        new Set((task.tagIds || []).filter((id) => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))
      ).slice(0, 8);

      const batch = writeBatch(db);
      batch.set(doc(db, 'sharedTasks', task.id), {
        title: (task.title || 'Tarea').trim().slice(0, 200) || 'Tarea',
        description: (task.description || '').trim().slice(0, 3000),
        quadrant: task.quadrant,
        isUrgent: QUADRANT_META[task.quadrant].urgent,
        isImportant: QUADRANT_META[task.quadrant].important,
        status: task.status,
        scope: 'shared',
        groupId: '',
        participantIds: participants,
        creatorId: task.creatorId,
        creatorName: safeCreatorName,
        assigneeId: safeTaskAssigneeId,
        assigneeName: (task.assigneeName || safeCreatorName).trim().slice(0, 100) || 'Responsable',
        dueDate: (task.dueDate || '').slice(0, 40),
        estimatedPomodoros: safeEstPom,
        completedPomodoros: safeCompPom,
        subtasksCount: Math.min(100, subSnaps.size),
        completedSubtasksCount: Math.min(100, nextCompletedCount),
        commentsCount: Math.min(500, cmtSnaps.size),
        attachmentsCount: Math.min(100, attSnaps.size),
        googleEventId: (task.googleEventId || '').slice(0, 200),
        completedAt: (task.completedAt || '').slice(0, 40),
        context: (task.context || '').slice(0, 40),
        isProject: Boolean(task.isProject),
        startDate: (task.startDate || '').slice(0, 40),
        startTime: sanitizeStartTime(task.startTime),
        dependsOnTaskId: (task.dependsOnTaskId || '').slice(0, 128),
        tagIds: safeTagIds,
        ...(isActiveRecurrence(task.recurrence)
          ? { recurrence: sanitizeRecurrence(task.recurrence) }
          : {}),
        createdAt: existingSharedCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      subSnaps.forEach((d) => {
        const data = d.data();
        const isTarget = d.id === subtaskId;
        batch.set(doc(db, `${newBasePath}/subtasks`, d.id), {
          taskId: task.id,
          title: String(isTarget && typeof patch.title === 'string' ? patch.title : data.title || 'Subtarea').trim().slice(0, 200) || 'Subtarea',
          description: String(isTarget && typeof patch.description === 'string' ? patch.description : data.description || '').trim().slice(0, 1500),
          dueDate: String(isTarget && typeof patch.dueDate === 'string' ? patch.dueDate : data.dueDate || '').slice(0, 40),
          completed: isTarget && typeof patch.completed === 'boolean' ? patch.completed : Boolean(data.completed),
          assigneeId: String(isTarget && patch.assigneeId ? patch.assigneeId : data.assigneeId || '').slice(0, 128),
          assigneeName: String(isTarget && patch.assigneeName ? patch.assigneeName : data.assigneeName || '').slice(0, 100),
          creatorId: actingUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      cmtSnaps.forEach((d) => {
        const data = d.data();
        batch.set(doc(db, `${newBasePath}/comments`, d.id), {
          taskId: task.id,
          authorId: actingUid,
          authorName: String(data.authorName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          text: String(data.text || 'Comentario').trim().slice(0, 2000) || 'Comentario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      attSnaps.forEach((d) => {
        const data = d.data();
        const rawBytes = Number(data.sizeBytes);
        const safeBytes = Number.isFinite(rawBytes) ? Math.min(300000, Math.max(0, Math.round(rawBytes))) : 0;
        batch.set(doc(db, `${newBasePath}/attachments`, d.id), {
          taskId: task.id,
          name: String(data.name || 'Adjunto').trim().slice(0, 180) || 'Adjunto',
          mimeType: String(data.mimeType || '').slice(0, 120),
          sizeBytes: safeBytes,
          url: String(data.url || '#').trim().slice(0, 300000) || '#',
          kind: data.kind === 'file' ? 'file' : 'link',
          uploaderId: actingUid,
          uploaderName: String(data.uploaderName || safeCreatorName).trim().slice(0, 100) || 'Usuario',
          createdAt: serverTimestamp(),
        });
        batch.delete(d.ref);
      });

      batch.delete(doc(db, oldBasePath));
      await batch.commit();

      if (actor && patch.assigneeId !== actor.uid && patch.assigneeId !== actor.previousAssigneeId) {
        const subTitle = (patch.title || 'Subtarea').trim().slice(0, 80);
        await sendInAppNotification({
          recipientId: patch.assigneeId,
          senderId: actor.uid,
          senderName: actor.name,
          type: 'task_assigned',
          title: `Subtarea asignada: ${subTitle.slice(0, 65)}`,
          body: `${actor.name} te asignó la subtarea "${subTitle}" dentro de "${task.title.slice(0, 70)}"${patch.dueDate ? ` · Entrega: ${patch.dueDate}` : ''}.`,
          taskId: task.id,
          groupId: '',
        });
      }
      return;
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
        try {
          const [sharedSnap, oldSnap] = await Promise.allSettled([
            getDoc(doc(db, 'sharedTasks', task.id)),
            getDoc(doc(db, oldBasePath)),
          ]);
          const diag = [
            `auth=${auth.currentUser?.uid || 'none'}`,
            `creator=${task.creatorId}`,
            `subAsg=${String(patch.assigneeId)}`,
            `sharedExists=${sharedSnap.status === 'fulfilled' ? sharedSnap.value.exists() : 'err'}`,
            `oldExists=${oldSnap.status === 'fulfilled' ? oldSnap.value.exists() : 'err'}`,
          ];
          handleFirestoreError(new Error(`${rawMsg} [diag: ${diag.join('; ')}]`), OperationType.WRITE, newBasePath);
        } catch (diagErr) {
          if (diagErr instanceof Error && diagErr.message.startsWith('{')) throw diagErr;
        }
      }
      handleFirestoreError(error, OperationType.WRITE, newBasePath);
    }
  }

  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const subRef = doc(db, `${basePath}/subtasks`, subtaskId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.title === 'string') payload.title = patch.title.trim().slice(0, 200);
  if (typeof patch.description === 'string') payload.description = patch.description.trim().slice(0, 1500);
  if (typeof patch.dueDate === 'string') payload.dueDate = patch.dueDate.slice(0, 40);
  if (typeof patch.completed === 'boolean') payload.completed = patch.completed;
  if (typeof patch.assigneeId === 'string' && typeof patch.assigneeName === 'string') {
    payload.assigneeId = patch.assigneeId.slice(0, 128);
    payload.assigneeName = patch.assigneeName.slice(0, 100);
  }

  const parentUpdate: Record<string, unknown> = {};
  if (typeof patch.completed === 'boolean' && typeof previousCompleted === 'boolean' && patch.completed !== previousCompleted) {
    parentUpdate.completedSubtasksCount = increment(patch.completed ? 1 : -1);
  }

  let newExternalGroupAssignee: string | null = null;
  if (patch.assigneeId && !isCollaboratorId(patch.assigneeId)) {
    if (task.scope === 'shared') {
      const existingParticipants = task.participantIds || [task.creatorId];
      if (!existingParticipants.includes(patch.assigneeId)) {
        parentUpdate.participantIds = Array.from(
          new Set([task.creatorId, ...existingParticipants, patch.assigneeId])
        ).slice(0, 20);
      }
    } else if (task.scope === 'group' && task.groupId && patch.assigneeId !== actor?.uid) {
      const isMember = await resolveIsGroupMember(
        task.groupId,
        patch.assigneeId,
        actor?.groupMemberIds
      );
      if (!isMember) {
        if (actor && patch.assigneeId) {
          await addCompanionConnection(
            { uid: actor.uid, displayName: actor.name },
            { uid: patch.assigneeId, displayName: patch.assigneeName || 'Compañero' }
          ).catch((err) => console.warn('Vínculo externo omitido al reasignar subtarea:', err));
        }
        const existingExternal = task.participantIds || [];
        if (!existingExternal.includes(patch.assigneeId)) {
          parentUpdate.participantIds = Array.from(
            new Set([...existingExternal, patch.assigneeId])
          ).slice(0, 20);
          newExternalGroupAssignee = patch.assigneeId;
        }
      }
    }
  }

  try {
    const batch = writeBatch(db);
    batch.update(subRef, payload);
    if (Object.keys(parentUpdate).length > 0) {
      parentUpdate.updatedAt = serverTimestamp();
      batch.update(taskRef, parentUpdate);
    }
    await batch.commit();

    if (newExternalGroupAssignee && actor && task.scope === 'group' && task.groupId) {
      try {
        await setDoc(doc(db, 'users', newExternalGroupAssignee, 'externalTaskRefs', task.id), {
          userId: newExternalGroupAssignee,
          groupId: task.groupId,
          groupName: (actor.groupName || 'Grupo').slice(0, 120),
          taskId: task.id,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Ignore if ref already existed
      }
    }

    if (
      actor &&
      patch.assigneeId &&
      patch.assigneeId !== actor.uid &&
      patch.assigneeId !== actor.previousAssigneeId &&
      !isCollaboratorId(patch.assigneeId)
    ) {
      const subTitle = (patch.title || 'Subtarea').trim().slice(0, 80);
      await sendInAppNotification({
        recipientId: patch.assigneeId,
        senderId: actor.uid,
        senderName: actor.name,
        type: 'task_assigned',
        title: `Subtarea asignada: ${subTitle.slice(0, 65)}`,
        body: `${actor.name} te asignó la subtarea "${subTitle}" dentro de "${task.title.slice(0, 70)}"${patch.dueDate ? ` · Entrega: ${patch.dueDate}` : ''}.`,
        taskId: task.id,
        groupId: task.scope === 'group' ? task.groupId : '',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${basePath}/subtasks/${subtaskId}`);
  }
}

export async function toggleSubtaskCompleted(
  task: TaskItem,
  subtaskId: string,
  nextCompleted: boolean
): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const subRef = doc(db, `${basePath}/subtasks`, subtaskId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.update(subRef, {
      completed: nextCompleted,
      updatedAt: serverTimestamp(),
    });
    batch.update(taskRef, {
      completedSubtasksCount: nextCompleted
        ? increment(1)
        : (task.completedSubtasksCount || 0) > 0
          ? increment(-1)
          : 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${basePath}/subtasks/${subtaskId}`);
  }
}

export async function deleteSubtaskFromTask(
  task: TaskItem,
  subtaskId: string,
  wasCompleted: boolean
): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const subRef = doc(db, `${basePath}/subtasks`, subtaskId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.delete(subRef);
    batch.update(taskRef, {
      subtasksCount: (task.subtasksCount || 0) > 0 ? increment(-1) : 0,
      ...(wasCompleted
        ? {
            completedSubtasksCount:
              (task.completedSubtasksCount || 0) > 0 ? increment(-1) : 0,
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${basePath}/subtasks/${subtaskId}`);
  }
}

export async function addCommentToTask(
  task: TaskItem,
  params: {
    authorId: string;
    authorName: string;
    text: string;
    mentionedUserIds?: string[];
  }
): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const commentId = generateId('cmt');
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const cmtRef = doc(db, `${basePath}/comments`, commentId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.set(cmtRef, {
      taskId: task.id,
      authorId: params.authorId,
      authorName: params.authorName.slice(0, 100),
      text: params.text.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    batch.update(taskRef, {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const notified = new Set<string>([params.authorId]);
    for (const mentionedUid of params.mentionedUserIds || []) {
      if (mentionedUid && !notified.has(mentionedUid) && !isCollaboratorId(mentionedUid)) {
        notified.add(mentionedUid);
        await sendInAppNotification({
          recipientId: mentionedUid,
          senderId: params.authorId,
          senderName: params.authorName,
          type: 'comment',
          title: `Te mencionaron en "${task.title.slice(0, 55)}"`,
          body: `${params.authorName}: ${params.text.trim().slice(0, 140)}`,
          taskId: task.id,
          groupId: task.groupId,
        });
      }
    }

    if (
      task.scope === 'group' &&
      task.assigneeId &&
      !notified.has(task.assigneeId) &&
      !isCollaboratorId(task.assigneeId)
    ) {
      notified.add(task.assigneeId);
      await sendInAppNotification({
        recipientId: task.assigneeId,
        senderId: params.authorId,
        senderName: params.authorName,
        type: 'comment',
        title: `Nuevo comentario en "${task.title.slice(0, 60)}"`,
        body: `${params.authorName}: ${params.text.trim().slice(0, 140)}`,
        taskId: task.id,
        groupId: task.groupId,
      });
    }

    if (task.scope === 'shared' && task.participantIds) {
      for (const participantUid of task.participantIds) {
        if (participantUid && !notified.has(participantUid) && !isCollaboratorId(participantUid)) {
          notified.add(participantUid);
          await sendInAppNotification({
            recipientId: participantUid,
            senderId: params.authorId,
            senderName: params.authorName,
            type: 'comment',
            title: `Nuevo comentario en "${task.title.slice(0, 60)}"`,
            body: `${params.authorName}: ${params.text.trim().slice(0, 140)}`,
            taskId: task.id,
          });
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${basePath}/comments/${commentId}`);
  }
}

export async function deleteCommentFromTask(task: TaskItem, commentId: string): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const cmtRef = doc(db, `${basePath}/comments`, commentId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.delete(cmtRef);
    batch.update(taskRef, {
      commentsCount: (task.commentsCount || 0) > 0 ? increment(-1) : 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${basePath}/comments/${commentId}`);
  }
}

export async function addAttachmentToTask(
  task: TaskItem,
  params: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    url: string;
    kind: 'link' | 'file';
    uploaderId: string;
    uploaderName: string;
  }
): Promise<void> {
  if (params.url.length > 295000) {
    throw new Error('El archivo adjunto supera el límite permitido (220 KB). Adjuntá un archivo más liviano o un enlace externo.');
  }
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const attId = generateId('att');
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const attRef = doc(db, `${basePath}/attachments`, attId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.set(attRef, {
      taskId: task.id,
      name: params.name.trim().slice(0, 180),
      mimeType: params.mimeType.slice(0, 120),
      sizeBytes: Math.min(300000, Math.max(0, Math.round(params.sizeBytes))),
      url: params.url.slice(0, 300000),
      kind: params.kind,
      uploaderId: params.uploaderId,
      uploaderName: params.uploaderName.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    batch.update(taskRef, {
      attachmentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${basePath}/attachments/${attId}`);
  }
}

export async function deleteAttachmentFromTask(task: TaskItem, attachmentId: string): Promise<void> {
  const ownerOrGroupId = task.scope === 'group' ? task.groupId : task.creatorId;
  const basePath = `${getTaskCollectionPath(task.scope, ownerOrGroupId)}/${task.id}`;
  const attRef = doc(db, `${basePath}/attachments`, attachmentId);
  const taskRef = getTaskDocRef(task.scope, ownerOrGroupId, task.id);

  try {
    const batch = writeBatch(db);
    batch.delete(attRef);
    batch.update(taskRef, {
      attachmentsCount: (task.attachmentsCount || 0) > 0 ? increment(-1) : 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${basePath}/attachments/${attachmentId}`);
  }
}

export async function recordPomodoroSession(params: {
  timeZone?: string;
  userId: string;
  task: TaskItem | null;
  durationMinutes: number;
  mode: PomodoroMode;
}): Promise<void> {
  const sessionId = generateId('pomo');
  const todayKey = getZonedDateParts(new Date(), params.timeZone).dateKey;
  const path = `users/${params.userId}/pomodoroSessions/${sessionId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', params.userId, 'pomodoroSessions', sessionId), {
      userId: params.userId,
      taskId: params.task ? params.task.id : '',
      taskTitle: params.task ? params.task.title.slice(0, 200) : 'Sesión libre de enfoque',
      quadrant: params.task ? params.task.quadrant : 'none',
      groupId: params.task && params.task.scope === 'group' ? params.task.groupId : '',
      durationMinutes: Math.min(180, Math.max(1, Math.round(params.durationMinutes))),
      mode: params.mode,
      dateKey: todayKey,
      completedAt: serverTimestamp(),
    });

    if (params.task && params.mode === 'work' && params.task.status !== 'archived') {
      const ownerOrGroupId = params.task.scope === 'group' ? params.task.groupId : params.task.creatorId;
      const taskRef = getTaskDocRef(params.task.scope, ownerOrGroupId, params.task.id);
      batch.update(taskRef, {
        completedPomodoros: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sendGroupChatMessage(params: {
  groupId: string;
  senderId: string;
  senderName: string;
  senderPhotoUrl: string;
  text: string;
}): Promise<void> {
  const msgId = generateId('gmsg');
  const path = `groups/${params.groupId}/messages/${msgId}`;
  try {
    const safeMsgPhoto = params.senderPhotoUrl.startsWith('data:')
      ? ''
      : params.senderPhotoUrl.slice(0, 600);
    await setDoc(doc(db, 'groups', params.groupId, 'messages', msgId), {
      groupId: params.groupId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 100),
      senderPhotoUrl: safeMsgPhoto,
      text: params.text.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function buildDirectChatId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return sanitizeId(`${sorted[0]}_${sorted[1]}`);
}

export async function ensureDirectChatThread(
  currentUser: { uid: string; displayName: string },
  peer: { uid: string; displayName: string }
): Promise<string> {
  const sorted = [currentUser, peer].sort((a, b) => a.uid.localeCompare(b.uid));
  const chatId = buildDirectChatId(currentUser.uid, peer.uid);
  const path = `directChats/${chatId}`;
  try {
    const chatRef = doc(db, 'directChats', chatId);
    const snap = await getDoc(chatRef);
    if (!snap.exists()) {
      await setDoc(chatRef, {
        participants: [sorted[0].uid, sorted[1].uid],
        participantAName: sorted[0].displayName.slice(0, 100),
        participantBName: sorted[1].displayName.slice(0, 100),
        lastMessage: '',
        updatedAt: serverTimestamp(),
      });
    }
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendDirectChatMessage(params: {
  chatId: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  text: string;
}): Promise<void> {
  const msgId = generateId('dmsg');
  const cleanText = params.text.trim().slice(0, 2000);
  const path = `directChats/${params.chatId}/messages/${msgId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'directChats', params.chatId, 'messages', msgId), {
      chatId: params.chatId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 100),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'directChats', params.chatId), {
      lastMessage: cleanText.slice(0, 280),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (params.recipientId !== params.senderId) {
      await sendInAppNotification({
        recipientId: params.recipientId,
        senderId: params.senderId,
        senderName: params.senderName,
        type: 'message',
        title: `Mensaje de ${params.senderName}`,
        body: cleanText.slice(0, 140),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sendInAppNotification(params: {
  recipientId: string;
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  body: string;
  taskId?: string;
  groupId?: string;
}): Promise<void> {
  const notifId = generateId('ntf');
  const path = `users/${params.recipientId}/notifications/${notifId}`;
  try {
    await setDoc(doc(collection(db, 'users', params.recipientId, 'notifications'), notifId), {
      recipientId: params.recipientId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 100),
      type: params.type,
      title: params.title.slice(0, 160),
      body: params.body.slice(0, 500),
      read: false,
      taskId: (params.taskId || '').slice(0, 128),
      groupId: (params.groupId || '').slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal if recipient profile doesn't exist yet
    console.warn('No se pudo entregar notificación:', path, error);
  }
}

export async function markNotificationAsRead(uid: string, notificationId: string): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsAsRead(uid: string, unreadIds: string[]): Promise<void> {
  if (unreadIds.length === 0) return;
  const path = `users/${uid}/notifications`;
  try {
    const batch = writeBatch(db);
    unreadIds.slice(0, 40).forEach((id) => {
      batch.update(doc(db, 'users', uid, 'notifications', id), { read: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addInboxCaptureItem(params: {
  userId: string;
  text: string;
  notes?: string;
  source?: 'manual' | 'gmail';
  emailSender?: string;
}): Promise<string> {
  const itemId = generateId('inb');
  const path = `users/${params.userId}/inbox/${itemId}`;
  try {
    await setDoc(doc(db, 'users', params.userId, 'inbox', itemId), {
      userId: params.userId,
      text: params.text.trim().slice(0, 1000),
      notes: (params.notes || '').trim().slice(0, 2000),
      source: params.source || 'manual',
      emailSender: (params.emailSender || '').slice(0, 200),
      createdAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteInboxCaptureItem(userId: string, itemId: string): Promise<void> {
  const path = `users/${userId}/inbox/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'inbox', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getAutomationRulesCollectionPath(scope: TaskScope, ownerOrGroupId: string): string {
  return scope === 'group'
    ? `groups/${ownerOrGroupId}/automationRules`
    : `users/${ownerOrGroupId}/automationRules`;
}

export async function createAutomationRule(params: {
  scope: TaskScope;
  ownerOrGroupId: string;
  name: string;
  triggerType: AutomationTriggerType;
  triggerValue: string;
  actionType: AutomationActionType;
  targetUserId: string;
  targetUserName: string;
  creatorId: string;
}): Promise<string> {
  const ruleId = generateId('rul');
  const colPath = getAutomationRulesCollectionPath(params.scope, params.ownerOrGroupId);
  const path = `${colPath}/${ruleId}`;
  try {
    await setDoc(doc(db, colPath, ruleId), {
      scope: params.scope,
      ownerOrGroupId: params.ownerOrGroupId,
      name: params.name.trim().slice(0, 140),
      triggerType: params.triggerType,
      triggerValue: params.triggerValue.slice(0, 40),
      actionType: params.actionType,
      targetUserId: params.targetUserId.slice(0, 128),
      targetUserName: params.targetUserName.slice(0, 100),
      enabled: true,
      creatorId: params.creatorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ruleId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleAutomationRule(
  scope: TaskScope,
  ownerOrGroupId: string,
  ruleId: string,
  enabled: boolean
): Promise<void> {
  const colPath = getAutomationRulesCollectionPath(scope, ownerOrGroupId);
  const path = `${colPath}/${ruleId}`;
  try {
    await updateDoc(doc(db, colPath, ruleId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAutomationRule(
  scope: TaskScope,
  ownerOrGroupId: string,
  ruleId: string
): Promise<void> {
  const colPath = getAutomationRulesCollectionPath(scope, ownerOrGroupId);
  const path = `${colPath}/${ruleId}`;
  try {
    await deleteDoc(doc(db, colPath, ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getTagsCollectionPath(scope: TaskScope, ownerOrGroupId: string): string {
  return scope === 'group' ? `groups/${ownerOrGroupId}/tags` : `users/${ownerOrGroupId}/tags`;
}

export async function createTaskTag(params: {
  scope: TaskScope;
  ownerOrGroupId: string;
  name: string;
  color: TagColor;
  creatorId: string;
}): Promise<string> {
  const tagId = generateId('tag');
  const colPath = getTagsCollectionPath(params.scope, params.ownerOrGroupId);
  const path = `${colPath}/${tagId}`;
  try {
    await setDoc(doc(db, colPath, tagId), {
      scope: params.scope,
      ownerOrGroupId: params.ownerOrGroupId,
      name: params.name.trim().slice(0, 40),
      color: params.color,
      creatorId: params.creatorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return tagId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskTag(params: {
  scope: TaskScope;
  ownerOrGroupId: string;
  tagId: string;
  name: string;
  color: TagColor;
}): Promise<void> {
  const colPath = getTagsCollectionPath(params.scope, params.ownerOrGroupId);
  const path = `${colPath}/${params.tagId}`;
  try {
    await updateDoc(doc(db, colPath, params.tagId), {
      name: params.name.trim().slice(0, 40),
      color: params.color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskTag(
  scope: TaskScope,
  ownerOrGroupId: string,
  tagId: string
): Promise<void> {
  const colPath = getTagsCollectionPath(scope, ownerOrGroupId);
  const path = `${colPath}/${tagId}`;
  try {
    await deleteDoc(doc(db, colPath, tagId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildConnectionId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return sanitizeId(`${sorted[0]}_${sorted[1]}`);
}

export async function addCompanionConnection(
  currentUser: { uid: string; displayName: string },
  peer: { uid: string; displayName: string }
): Promise<string> {
  const sorted = [currentUser, peer].sort((a, b) => a.uid.localeCompare(b.uid));
  const connectionId = buildConnectionId(currentUser.uid, peer.uid);
  const path = `connections/${connectionId}`;
  try {
    const connRef = doc(db, 'connections', connectionId);
    let alreadyExists = false;
    try {
      const snap = await getDoc(connRef);
      alreadyExists = snap.exists();
    } catch {
      alreadyExists = false;
    }
    if (!alreadyExists) {
      await setDoc(connRef, {
        participants: [sorted[0].uid, sorted[1].uid],
        participantAName: (sorted[0].displayName || 'Usuario').slice(0, 100),
        participantBName: (sorted[1].displayName || 'Compañero').slice(0, 100),
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
      });
      await sendInAppNotification({
        recipientId: peer.uid,
        senderId: currentUser.uid,
        senderName: currentUser.displayName,
        type: 'companion_added',
        title: 'Nuevo compañero conectado',
        body: `${currentUser.displayName} te agregó como compañero. Ya pueden asignarse tareas mutuamente en PomoTask.`,
      }).catch((err) => console.warn('Aviso de conexión omitido:', err));
    }
    return connectionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeCompanionConnection(connectionId: string): Promise<void> {
  const path = `connections/${connectionId}`;
  try {
    await deleteDoc(doc(db, 'connections', connectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getGtdContextsCollectionPath(scope: 'personal' | 'group', ownerOrGroupId: string): string {
  return scope === 'group'
    ? `groups/${ownerOrGroupId}/gtdContexts`
    : `users/${ownerOrGroupId}/gtdContexts`;
}

export function normalizeGtdContextName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  const prefixed = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
  return prefixed.slice(0, 40);
}

export async function createGtdContext(params: {
  scope: 'personal' | 'group';
  ownerOrGroupId: string;
  name: string;
  description?: string;
  creatorId: string;
}): Promise<string> {
  const contextId = generateId('ctx');
  const colPath = getGtdContextsCollectionPath(params.scope, params.ownerOrGroupId);
  const path = `${colPath}/${contextId}`;
  const cleanName = normalizeGtdContextName(params.name);
  try {
    await setDoc(doc(db, colPath, contextId), {
      scope: params.scope,
      ownerOrGroupId: params.ownerOrGroupId,
      name: cleanName,
      description: (params.description || '').trim().slice(0, 160),
      creatorId: params.creatorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return contextId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGtdContext(params: {
  scope: 'personal' | 'group';
  ownerOrGroupId: string;
  contextId: string;
  name: string;
  description?: string;
}): Promise<void> {
  const colPath = getGtdContextsCollectionPath(params.scope, params.ownerOrGroupId);
  const path = `${colPath}/${params.contextId}`;
  const cleanName = normalizeGtdContextName(params.name);
  try {
    await updateDoc(doc(db, colPath, params.contextId), {
      name: cleanName,
      description: (params.description || '').trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGtdContext(
  scope: 'personal' | 'group',
  ownerOrGroupId: string,
  contextId: string
): Promise<void> {
  const colPath = getGtdContextsCollectionPath(scope, ownerOrGroupId);
  const path = `${colPath}/${contextId}`;
  try {
    await deleteDoc(doc(db, colPath, contextId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importStarterGtdContexts(params: {
  scope: 'personal' | 'group';
  ownerOrGroupId: string;
  creatorId: string;
  items: Array<{ name: string; description: string }>;
}): Promise<void> {
  const colPath = getGtdContextsCollectionPath(params.scope, params.ownerOrGroupId);
  try {
    const batch = writeBatch(db);
    for (const item of params.items.slice(0, 20)) {
      const cleanName = normalizeGtdContextName(item.name);
      if (!cleanName) continue;
      const contextId = generateId('ctx');
      batch.set(doc(db, colPath, contextId), {
        scope: params.scope,
        ownerOrGroupId: params.ownerOrGroupId,
        name: cleanName,
        description: item.description.trim().slice(0, 160),
        creatorId: params.creatorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function createCollaborator(params: {
  ownerId: string;
  firstName: string;
  lastName: string;
  position: string;
  phone: string;
  email: string;
  birthDate: string;
  notes?: string;
  autoRemindTasks?: boolean;
  autoRemindBirthdays?: boolean;
}): Promise<string> {
  const collaboratorId = generateId('col');
  const path = `users/${params.ownerId}/collaborators/${collaboratorId}`;
  const cleanBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(params.birthDate.trim())
    ? params.birthDate.trim()
    : '';
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'collaborators', collaboratorId), {
      id: collaboratorId,
      ownerId: params.ownerId,
      firstName: params.firstName.trim().slice(0, 80) || 'Colaborador',
      lastName: params.lastName.trim().slice(0, 80),
      position: params.position.trim().slice(0, 100),
      phone: params.phone.trim().slice(0, 40),
      email: params.email.trim().slice(0, 254),
      birthDate: cleanBirthDate,
      notes: (params.notes || '').trim().slice(0, 1000),
      autoRemindTasks: params.autoRemindTasks !== false,
      autoRemindBirthdays: params.autoRemindBirthdays !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return collaboratorId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCollaborator(
  ownerId: string,
  collaboratorId: string,
  patch: Partial<{
    firstName: string;
    lastName: string;
    position: string;
    phone: string;
    email: string;
    birthDate: string;
    notes: string;
    autoRemindTasks: boolean;
    autoRemindBirthdays: boolean;
  }>
): Promise<void> {
  const path = `users/${ownerId}/collaborators/${collaboratorId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.firstName === 'string') {
    payload.firstName = patch.firstName.trim().slice(0, 80) || 'Colaborador';
  }
  if (typeof patch.lastName === 'string') payload.lastName = patch.lastName.trim().slice(0, 80);
  if (typeof patch.position === 'string') payload.position = patch.position.trim().slice(0, 100);
  if (typeof patch.phone === 'string') payload.phone = patch.phone.trim().slice(0, 40);
  if (typeof patch.email === 'string') payload.email = patch.email.trim().slice(0, 254);
  if (typeof patch.birthDate === 'string') {
    const trimmed = patch.birthDate.trim();
    payload.birthDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
  }
  if (typeof patch.notes === 'string') payload.notes = patch.notes.trim().slice(0, 1000);
  if (typeof patch.autoRemindTasks === 'boolean') payload.autoRemindTasks = patch.autoRemindTasks;
  if (typeof patch.autoRemindBirthdays === 'boolean') {
    payload.autoRemindBirthdays = patch.autoRemindBirthdays;
  }
  try {
    await updateDoc(doc(db, 'users', ownerId, 'collaborators', collaboratorId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCollaborator(ownerId: string, collaboratorId: string): Promise<void> {
  const path = `users/${ownerId}/collaborators/${collaboratorId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'collaborators', collaboratorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


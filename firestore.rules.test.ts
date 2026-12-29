/**
 * Security Rules Verification Suite for Pomotask ("Dirty Dozen" Payloads)
 * Designed for execution against the Firebase Emulator Suite (@firebase/rules-unit-testing).
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Admin Escalation on UserProfile Create',
    operation: 'create',
    path: '/userProfiles/attacker1',
    auth: { uid: 'attacker1', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker1',
      displayName: 'Attacker',
      photoUrl: '',
      appRole: 'admin',
      isDiscoverable: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow Field Injection on Personal Task',
    operation: 'create',
    path: '/users/userA/tasks/task1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: {
      title: 'Valid title',
      ghostField: true,
      isVerified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Admin Email Spoofing without email_verified',
    operation: 'get',
    path: '/admins/anyAdmin',
    auth: { uid: 'spoof1', email: 'admin@example.invalid', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Cross-User PII Private Settings Read',
    operation: 'get',
    path: '/users/userA/private/settings',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Non-Leader / Non-Creator Reassignment on Group Task',
    operation: 'update',
    path: '/groups/group1/tasks/task1',
    auth: { uid: 'memberB', email: 'b@example.com', email_verified: true },
    payload: {
      assigneeId: 'memberC',
      assigneeName: 'Member C',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Terminal State Tampering on Archived Task',
    operation: 'update',
    path: '/users/userA/tasks/archivedTask',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { status: 'in_progress' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Document ID Poisoning (>128 chars or invalid chars)',
    operation: 'create',
    path: `/users/userA/tasks/${'x'.repeat(180)}`,
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { title: 'Poison ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Client Timestamp Forgery on PomodoroSession',
    operation: 'create',
    path: '/users/userA/pomodoroSessions/sess1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: {
      userId: 'userA',
      durationMinutes: 25,
      completedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Orphaned Group Member Creation without Atomic GroupRef',
    operation: 'create',
    path: '/groups/group1/members/userB',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    payload: {
      uid: 'userB',
      groupId: 'group1',
      role: 'leader',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Non-Member Scraping Group Tasks',
    operation: 'list',
    path: '/groups/group1/tasks',
    auth: { uid: 'outsider', email: 'out@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Third-Party Intrusion into Two-User Direct Chat',
    operation: 'create',
    path: '/directChats/userA_userB/messages/msg1',
    auth: { uid: 'userC', email: 'c@example.com', email_verified: true },
    payload: {
      chatId: 'userA_userB',
      senderId: 'userC',
      senderName: 'Intruder',
      text: 'Hello',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Value Poisoning on Allowed Key (Invalid Type on completedPomodoros)',
    operation: 'update',
    path: '/users/userA/tasks/task1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: {
      completedPomodoros: '99999',
    },
    expected: 'PERMISSION_DENIED',
  },
];

import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, doc, setDoc, updateDoc, serverTimestamp, getDoc, terminate } from 'firebase/firestore';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const uid = randomUUID();
const db = getFirestore(initializeApp({ projectId: 'demo-pomo' }));
connectFirestoreEmulator(db, '127.0.0.1', 8912, {
  mockUserToken: { sub: uid, email: 'owner@example.org', email_verified: true }
});

const id = 'col_test_1';
const times = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
// Run with node --test tests/assignment.test.mjs against the local Firestore
// emulator on port 8912 with firestore.rules loaded for demo-pomo.
try {
  await setDoc(doc(db, 'users', uid, 'collaborators', id), {
    id, ownerId: uid, firstName: 'Ariel', lastName: 'Test', position: 'Ventas',
    phone: '', email: '', birthDate: '', notes: '', autoRemindTasks: false,
    autoRemindBirthdays: false, ...times
  });
  for (const weekly of [false, true]) {
    const task = doc(db, 'users', uid, 'tasks', weekly ? 'tsk_weekly' : 'tsk_test_1');
    const fields = {
      title: 'Prueba', description: '', quadrant: 'do', isUrgent: true, isImportant: true,
      status: 'in_progress', dueDate: '2026-12-29', startDate: '2026-12-28', startTime: '12:00',
      estimatedPomodoros: 1, completedAt: '', dependsOnTaskId: '', tagIds: ['tag_test'], context: '', isProject: false,
      recurrence: { frequency: weekly ? 'weekly' : 'none', interval: 1, customUnit: 'days', daysOfWeek: weekly ? [1] : [], endDate: '' }
    };
    await setDoc(task, {
      ...fields, scope: 'personal', groupId: '', ...(weekly ? { participantIds: [uid] } : {}), creatorId: uid, creatorName: 'Owner',
      assigneeId: uid, assigneeName: 'Owner', completedPomodoros: 0, subtasksCount: 0,
      completedSubtasksCount: 0, commentsCount: 0, attachmentsCount: 0, googleEventId: '', ...times
    });
    const assign = assigneeId => updateDoc(task, {
      ...fields, assigneeId, assigneeName: 'Ariel Test', updatedAt: serverTimestamp()
    });
    await assign(id);
    assert.equal((await getDoc(task)).data().assigneeId, id);
    await assert.rejects(assign('col_missing'), { code: 'permission-denied' });
    await assert.rejects(updateDoc(task, { creatorId: 'other', updatedAt: serverTimestamp() }),
      { code: 'permission-denied' });
  }
} finally {
  await terminate(db);
}

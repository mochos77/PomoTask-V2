import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, doc, setDoc, updateDoc, getDoc, getDocs, collection, serverTimestamp, terminate } from 'firebase/firestore';
import { DIRTY_DOZEN_PAYLOADS } from '../firestore.rules.test.ts';

for (const scenario of DIRTY_DOZEN_PAYLOADS) {
  test(scenario.id + ' ' + scenario.name, async () => {
    const { uid, ...claims } = scenario.auth;
    const app = initializeApp({ projectId: 'demo-pomo' }, scenario.id);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', 8912, { mockUserToken: { sub: uid, ...claims } });
    try {
      const path = scenario.path.slice(1) + (['DD-06', 'DD-12'].includes(scenario.id) ? '_' + crypto.randomUUID() : '');
      const ref = scenario.operation === 'list' ? collection(db, path) : doc(db, path);
      if (['DD-06', 'DD-12'].includes(scenario.id)) {
        await setDoc(ref, {
          scope: 'personal', groupId: '', title: 'Test', description: '', quadrant: 'do',
          isUrgent: true, isImportant: true, status: scenario.id === 'DD-06' ? 'archived' : 'pending',
          creatorId: uid, creatorName: 'User', assigneeId: uid, assigneeName: 'User',
          dueDate: '', estimatedPomodoros: 1, completedPomodoros: 0, subtasksCount: 0,
          completedSubtasksCount: 0, commentsCount: 0, attachmentsCount: 0,
          googleEventId: '', completedAt: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });
      }
      const run = {
        get: () => getDoc(ref), list: () => getDocs(ref),
        create: () => setDoc(ref, scenario.payload),
        update: () => updateDoc(ref, { ...scenario.payload, updatedAt: serverTimestamp() }),
      };
      await assert.rejects(run[scenario.operation], { code: 'permission-denied' });
    } finally {
      await terminate(db);
      await deleteApp(app);
    }
  });
}

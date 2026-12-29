import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeStartTime, addMinutesToTime, formatCountdownMMSS } from '../src/lib/timeUtils.ts';
import { DEFAULT_RECURRENCE, computeNextOccurrenceDates, addDaysToDateKey } from '../src/lib/recurrence.ts';
import { formatFirebaseAuthError } from '../src/lib/authErrors.ts';
import { readStoredPomodoro, writeStoredPomodoro } from '../src/lib/timerStorage.ts';

test('Normaliza horarios y descarta horas inválidas', () => {
  assert.equal(sanitizeStartTime(' 8:05 '), '08:05');
  assert.equal(sanitizeStartTime('24:00'), '');
});
test('Un Pomodoro cruza medianoche', () => assert.equal(addMinutesToTime('23:55', 25), '00:20'));
test('Cuenta regresiva', () => assert.equal(formatCountdownMMSS(65), '01:05'));
test('Año bisiesto', () => assert.equal(addDaysToDateKey('2028-02-28', 1), '2028-02-29'));
test('Una tarea sin repetición no genera otra', () => {
  assert.equal(computeNextOccurrenceDates({ dueDate: '2026-12-29' }, DEFAULT_RECURRENCE), null);
});
test('Credenciales incorrectas reciben el mismo mensaje', () => {
  const message = code => formatFirebaseAuthError({ code });
  assert.equal(message('auth/user-not-found'), message('auth/wrong-password'));
});
test('Temporizador aislado por usuario y recuperación de datos dañados', () => {
  const data = new Map();
  globalThis.window = { localStorage: { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) } };
  try {
    const timer = { mode:'work', taskId:null, isRunning:false, secondsLeft:300, endsAtMs:null, updatedAtMs:42 };
    writeStoredPomodoro('u1', timer);
    assert.deepEqual(readStoredPomodoro('u1'), timer);
    assert.equal(readStoredPomodoro('u2'), null);
    data.set([...data.keys()][0], '{');
    assert.equal(readStoredPomodoro('u1'), null);
  } finally { delete globalThis.window; }
});

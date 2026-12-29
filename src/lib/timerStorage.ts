import type { PomodoroMode } from '../types/pomotask';

export interface StoredPomodoroTimer {
  mode: PomodoroMode;
  taskId: string | null;
  isRunning: boolean;
  secondsLeft: number;
  endsAtMs: number | null;
  updatedAtMs: number;
}

export const getPomoStorageKey = (uId: string) => `pomotask_pomo_v1_${uId}`;
export const getTzStorageKey = (uId: string) => `pomotask_tz_v1_${uId}`;

export function readStoredPomodoro(uId: string): StoredPomodoroTimer | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getPomoStorageKey(uId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroTimer>;
    if (
      parsed.mode !== 'work' &&
      parsed.mode !== 'short_break' &&
      parsed.mode !== 'long_break'
    ) {
      return null;
    }
    return {
      mode: parsed.mode,
      taskId: typeof parsed.taskId === 'string' && parsed.taskId ? parsed.taskId : null,
      isRunning: Boolean(parsed.isRunning),
      secondsLeft: typeof parsed.secondsLeft === 'number' ? Math.max(0, parsed.secondsLeft) : 0,
      endsAtMs: typeof parsed.endsAtMs === 'number' ? parsed.endsAtMs : null,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writeStoredPomodoro(uId: string, data: StoredPomodoroTimer) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getPomoStorageKey(uId), JSON.stringify(data));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

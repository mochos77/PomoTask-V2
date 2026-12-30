import {seaPhase} from './SeaFeedback';
import { WheelField } from './WheelField';
import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Check,
  Bell,
  BellOff,
  SlidersHorizontal,
  Clock,
  Focus,
} from 'lucide-react';
import { TomatoIcon } from './TomatoIcon';
import {
  QUADRANT_META,
  type PomodoroMode,
  type PomodoroSession,
  type TaskItem,
  type UserPrivateSettings,
} from '../types/pomotask';

interface PomodoroViewProps {
  mode: PomodoroMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  activeTask: TaskItem | null;
  tasks: TaskItem[];
  todaySessions: PomodoroSession[];
  settings: UserPrivateSettings;
  pushPermission: NotificationPermission;
  onChangeMode: (mode: PomodoroMode) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onCompleteEarly: () => Promise<void>;
  onSelectActiveTask: (task: TaskItem | null) => void;
  onSaveSettings: (
    patch: Partial<
      Pick<
        UserPrivateSettings,
        'workMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'pushEnabled' | 'emailAlertsEnabled'
      >
    >
  ) => Promise<void>;
  onRequestPush: () => Promise<void>;
  onEnterDeepWork: () => void;
}

const MODE_LABELS: Record<PomodoroMode, string> = {
  work: 'Enfoque',
  short_break: 'Descanso corto',
  long_break: 'Descanso largo',
};

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PomodoroView: React.FC<PomodoroViewProps> = ({
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  activeTask,
  tasks,
  todaySessions,
  settings,
  pushPermission,
  onChangeMode,
  onToggleRun,
  onReset,
  onCompleteEarly,
  onSelectActiveTask,
  onSaveSettings,
  onRequestPush,
  onEnterDeepWork,
}) => {
  const [showConfig, setShowConfig] = useState(false);
  const [workMin, setWorkMin] = useState(settings.workMinutes);
  const [shortMin, setShortMin] = useState(settings.shortBreakMinutes);
  const [longMin, setLongMin] = useState(settings.longBreakMinutes);
  const [savingConfig, setSavingConfig] = useState(false);

  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const activeOpenTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'archived');
  const todayFocusSessions = todaySessions.filter((s) => s.mode === 'work');
  const todayMinutes = todayFocusSessions.reduce((acc, s) => acc + s.durationMinutes, 0);

  const handleSaveDurations = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await onSaveSettings({
        workMinutes: workMin,
        shortBreakMinutes: shortMin,
        longBreakMinutes: longMin,
      });
      setShowConfig(false);
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
            Estudio Pomodoro
          </h2>
          <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5">
            Trabajá por intervalos cronometrados vinculados a tus tareas y registrá cada sesión en tu historial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onEnterDeepWork}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#567A60] text-white rounded-xl hover:bg-[#486851] transition-colors whitespace-nowrap shadow-sm"
          >
            <Focus className="w-3.5 h-3.5" />
            Modo Deep Work
          </button>

          <button
            type="button"
            onClick={onRequestPush}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
          >
            {pushPermission === 'granted' && settings.pushEnabled ? (
              <>
                <Bell className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                Push activas
              </>
            ) : (
              <>
                <BellOff className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA]" />
                Activar Push
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#1E2720] dark:text-[#E2E8E3] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Duraciones
          </button>
        </div>
      </div>

      {showConfig && (
        <form
          onSubmit={handleSaveDurations}
          className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 flex flex-wrap items-end gap-4 shadow-[0_2px_8px_rgba(31,39,33,0.03)]"
        >
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Enfoque (min)</label>
            <WheelField label="Enfoque (min)"
              type="number"
              min={1}
              max={120}
              value={workMin}
              onChange={(next) => setWorkMin(next)}
              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Descanso corto (min)</label>
            <WheelField label="Descanso corto (min)"
              type="number"
              min={1}
              max={60}
              value={shortMin}
              onChange={(next) => setShortMin(next)}
              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1E2720] dark:text-[#E2E8E3]">Descanso largo (min)</label>
            <WheelField label="Descanso largo (min)"
              type="number"
              min={1}
              max={90}
              value={longMin}
              onChange={(next) => setLongMin(next)}
              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
            />
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors"
          >
            {savingConfig ? 'Guardando...' : 'Guardar tiempos'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-8 flex flex-col items-center space-y-6 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl">
            {(['work', 'short_break', 'long_break'] as PomodoroMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMode(m)}
                className={`px-4 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === m
                    ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                    : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <div data-sea={seaPhase(mode,secondsLeft,totalSeconds,isRunning)} data-final={secondsLeft <= 180} className="pomo-clock relative w-64 h-64 flex items-center justify-center rounded-full bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#ECE8DD] dark:border-[#2C3730]">
            <svg className="w-64 h-64 -rotate-90" viewBox="0 0 256 256">
              <circle
                cx="128"
                cy="128"
                r={radius}
                stroke="#E7E4DA"
                strokeWidth="10"
                fill="none"
              />
              <circle
                cx="128"
                cy="128"
                r={radius}
                stroke={mode === 'work' ? '#567A60' : '#738A96'}
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                style={{ '--remaining-offset': progress * circumference } as React.CSSProperties}
                strokeDashoffset={dashOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="px-2.5 py-0.5 text-xs font-medium text-[#28312A] dark:text-[#D5DDD6] bg-[#EFECE4] dark:bg-[#232D27] rounded-full mb-1.5">
                {MODE_LABELS[mode]}
              </span>
              <span className="font-mono text-5xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1] tabular-nums">
                {formatClock(secondsLeft)}
              </span>
            </div>
          </div>

          <div className="w-full max-w-md space-y-2">
            <label htmlFor="pomo-task-select" className="block text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">
              Tarea vinculada al bloque actual
            </label>
            <select
              id="pomo-task-select"
              value={activeTask?.id || ''}
              onChange={(e) => {
                const found = tasks.find((t) => t.id === e.target.value) || null;
                onSelectActiveTask(found);
              }}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            >
              <option value="">Sesión libre (sin tarea vinculada)</option>
              {activeOpenTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{QUADRANT_META[t.quadrant].shortLabel}] {t.title} ({t.completedPomodoros}/{t.estimatedPomodoros})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onToggleRun}
              className={`inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shadow-sm ${
                isRunning
                  ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#263B2D] dark:text-[#BFE3C8] border border-[#C8D9CB] dark:border-[#334D3C] hover:bg-[#DCE7DE] dark:hover:bg-[#294031]'
                  : 'bg-[#567A60] text-white hover:bg-[#486851]'
              }`}
            >
              {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {isRunning ? 'Pausar' : 'Iniciar'}
            </button>

            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#1E2720] dark:text-[#E2E8E3] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reiniciar
            </button>

            <button
              type="button"
              onClick={() => void onCompleteEarly()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE9E0] dark:hover:bg-[#294031] transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              Registrar ahora
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3]/60 dark:bg-[#212A24] flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">Sesiones de hoy</h3>
              <p className="text-xs text-[#364038] dark:text-[#B9C5BB] mt-0.5 tabular-nums">
                {todayFocusSessions.length} bloques de enfoque · {todayMinutes} min acumulados
              </p>
            </div>
            <Clock className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA]" />
          </div>

          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-[420px] overflow-y-auto">
            {todaySessions.length === 0 ? (
              <div className="px-5 py-12 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                Todavía no completaste sesiones Pomodoro hoy. Iniciá el temporizador para registrar tu avance.
              </div>
            ) : (
              todaySessions.map((session) => (
                <div key={session.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF8F3]/50 dark:hover:bg-[#232D27]/50">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TomatoIcon
                      variant={session.mode === 'work' ? 'coral' : 'sage'}
                      size={16}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1] truncate">
                        {session.taskTitle}
                      </p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                        {MODE_LABELS[session.mode]}
                        {session.quadrant !== 'none' && (
                          <>
                            {' · '}
                            {QUADRANT_META[session.quadrant].label}
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] px-2 py-0.5 rounded-md tabular-nums shrink-0">
                    {session.durationMinutes} min
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

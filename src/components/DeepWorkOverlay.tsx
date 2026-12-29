import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  BellOff,
  CheckSquare,
  Square,
  CloudRain,
  ChevronDown,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getTaskCollectionPath, toggleSubtaskCompleted } from '../lib/firestoreService';
import { setDeepWorkAmbientSound } from '../lib/workspaceApi';
import { TomatoIcon } from './TomatoIcon';
import { useThemePreference } from '../lib/theme';
import {
  QUADRANT_META,
  type PomodoroMode,
  type SubtaskItem,
  type TaskItem,
} from '../types/pomotask';

interface DeepWorkOverlayProps {
  open: boolean;
  mode: PomodoroMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  activeTask: TaskItem | null;
  tasks: TaskItem[];
  completedSessionsToday?: number;
  onChangeMode: (mode: PomodoroMode) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onCompleteEarly: () => Promise<void>;
  onSelectActiveTask: (task: TaskItem | null) => void;
  onToggleTaskComplete?: (task: TaskItem) => Promise<void>;
  onExit: () => void;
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

export const DeepWorkOverlay: React.FC<DeepWorkOverlayProps> = ({
  open,
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  activeTask,
  tasks,
  completedSessionsToday = 0,
  onChangeMode,
  onToggleRun,
  onReset,
  onCompleteEarly,
  onSelectActiveTask,
  onToggleTaskComplete,
  onExit,
}) => {
  const { isDark } = useThemePreference();
  const [ambientOn, setAmbientOn] = useState(false);
  const [ambientVolume, setAmbientVolume] = useState(0.55);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [changingTask, setChangingTask] = useState(false);

  useEffect(() => {
    if (!open) {
      setAmbientOn(false);
      setDeepWorkAmbientSound(false);
    }
    return () => {
      setDeepWorkAmbientSound(false);
    };
  }, [open]);

  const taskId = activeTask?.id;
  const taskScope = activeTask?.scope;
  const taskOwnerOrGroup = activeTask
    ? activeTask.scope === 'group'
      ? activeTask.groupId
      : activeTask.creatorId
    : '';

  useEffect(() => {
    if (!open || !taskId || !taskScope || !taskOwnerOrGroup) {
      setSubtasks([]);
      return;
    }
    const basePath = `${getTaskCollectionPath(taskScope, taskOwnerOrGroup)}/${taskId}`;
    const unsub = onSnapshot(
      query(collection(db, `${basePath}/subtasks`), where('taskId', '==', taskId), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SubtaskItem, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setSubtasks(list);
      }
    );
    return () => unsub();
  }, [open, taskId, taskScope, taskOwnerOrGroup]);

  if (!open) return null;

  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;
  const radius = 122;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const openTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'archived');

  const currentCycleIndex = (completedSessionsToday % 4) + 1;

  const toggleAmbient = () => {
    const next = !ambientOn;
    setAmbientOn(next);
    setDeepWorkAmbientSound(next, ambientVolume);
  };

  const handleVolumeChange = (val: number) => {
    setAmbientVolume(val);
    if (!ambientOn && val > 0) {
      setAmbientOn(true);
      setDeepWorkAmbientSound(true, val);
    } else if (ambientOn) {
      setDeepWorkAmbientSound(true, val);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#FAF8F3] dark:bg-[#171E1A] text-[#121814] dark:text-[#F1F4F1] flex flex-col overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Modo Enfoque Deep Work"
    >
      {/* Top Minimalist Bar */}
      <header className="px-6 lg:px-10 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-2">
            <TomatoIcon variant="sage" size={22} />
            <span className="font-display text-base font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
              PomoTask
            </span>
          </div>
          <span className="px-2.5 py-1 text-xs font-medium text-[#28312A] dark:text-[#D5DDD6] bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-full">
            Modo Enfoque
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] bg-[#EFECE4]/80 dark:bg-[#232D27]/85 border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg">
            <BellOff className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            Notificaciones en pausa
          </span>

          <div className="inline-flex items-center bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl shadow-[0_1px_2px_rgba(31,39,33,0.04)] overflow-hidden">
            <span className="px-3 py-1.5 text-xs text-[#364038] dark:text-[#B9C5BB] font-medium tabular-nums">
              Sesión {currentCycleIndex} de 4
            </span>
            <button
              type="button"
              onClick={() => {
                setDeepWorkAmbientSound(false);
                onExit();
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] border-l border-[#E4E0D5] dark:border-[#2C3730] transition-colors"
            >
              Salir de enfoque
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Serene Focus Workspace */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-4 max-w-2xl w-full mx-auto space-y-7">
        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1 bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl">
          {(['work', 'short_break', 'long_break'] as PomodoroMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMode(m)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === m
                  ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                  : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
              }`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>

        {/* Circular Ring Gauge */}
        <div className="relative w-72 h-72 flex items-center justify-center rounded-full bg-white/60 dark:bg-[#1C241F]/60 shadow-[0_16px_44px_rgba(31,39,33,0.06)] border border-[#ECE8DD] dark:border-[#2C3730]">
          <svg className="w-72 h-72 -rotate-90" viewBox="0 0 280 280">
            <circle
              cx="140"
              cy="140"
              r={radius}
              stroke={isDark ? '#2B362E' : '#E7E4DA'}
              strokeWidth="10"
              fill="none"
            />
            <circle
              cx="140"
              cy="140"
              r={radius}
              stroke={mode === 'work' ? '#6D8C75' : '#738A96'}
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="px-3 py-0.5 text-xs font-semibold text-[#28312A] dark:text-[#D5DDD6] bg-[#EFECE4] dark:bg-[#232D27] rounded-full mb-2">
              {MODE_LABELS[mode]}
            </span>
            <span className="font-mono text-6xl font-bold tracking-tight text-[#253028] dark:text-[#F1F4F1] tabular-nums">
              {formatClock(secondsLeft)}
            </span>
          </div>
        </div>

        {/* Controls Row: Reset · Pause/Start · Skip/Complete */}
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded-lg hover:bg-[#EFECE4]/70 dark:hover:bg-[#2A362E] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar
          </button>

          <button
            type="button"
            onClick={onToggleRun}
            className={`inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-xl border transition-colors shadow-sm ${
              isRunning
                ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] border-[#C8D9CB] dark:border-[#334D3C] text-[#263B2D] dark:text-[#BFE3C8] hover:bg-[#DCE7DE] dark:hover:bg-[#294031]'
                : 'bg-[#567A60] border-[#4A6B53] text-white hover:bg-[#486851]'
            }`}
          >
            {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {isRunning ? 'Pausar' : 'Iniciar enfoque'}
          </button>

          <button
            type="button"
            onClick={() => void onCompleteEarly()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded-lg hover:bg-[#EFECE4]/70 dark:hover:bg-[#2A362E] transition-colors"
            title="Completar este bloque anticipadamente"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Completar bloque
          </button>
        </div>

        {/* Current Task Card */}
        <div className="w-full max-w-lg bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 shadow-[0_6px_20px_rgba(31,39,33,0.04)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setChangingTask((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
            >
              <span>Tarea actual:</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 py-0.5 text-xs font-medium text-[#34593F] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-full">
              {activeTask ? 'Tarea activa' : 'Sesión libre'}
            </span>
          </div>

          {changingTask && (
            <select
              value={activeTask?.id || ''}
              onChange={(e) => {
                const found = tasks.find((t) => t.id === e.target.value) || null;
                onSelectActiveTask(found);
                setChangingTask(false);
              }}
              className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] text-[#121814] dark:text-[#F1F4F1] border border-[#DDD8CA] dark:border-[#344139] rounded-xl focus:outline-none focus:border-[#567A60]"
            >
              <option value="">Sesión libre de trabajo profundo</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{QUADRANT_META[t.quadrant].shortLabel}] {t.title}
                </option>
              ))}
            </select>
          )}

          {activeTask ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-[#121814] dark:text-[#F1F4F1] leading-snug">
                    {activeTask.title}
                  </p>
                  <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5 font-mono tabular-nums">
                    {QUADRANT_META[activeTask.quadrant].label}
                    {activeTask.context ? ` · ${activeTask.context}` : ''} ·{' '}
                    {activeTask.completedPomodoros}/{activeTask.estimatedPomodoros} pomodoros
                  </p>
                </div>
                {onToggleTaskComplete && (
                  <button
                    type="button"
                    onClick={() => void onToggleTaskComplete(activeTask)}
                    title={
                      activeTask.status === 'completed'
                        ? 'Reabrir tarea'
                        : 'Marcar tarea como completada'
                    }
                    className="p-1 text-[#798077] hover:text-[#567A60] dark:hover:text-[#9FD3AD] rounded-lg transition-colors shrink-0"
                  >
                    {activeTask.status === 'completed' ? (
                      <CheckSquare className="w-5 h-5 text-[#567A60] dark:text-[#86BF96]" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                )}
              </div>

              {subtasks.length > 0 && (
                <div className="pt-2.5 border-t border-[#EFECE4] dark:border-[#27322B] space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  <p className="text-xs font-semibold text-[#3E4840] dark:text-[#B0BCB2]">
                    Subtareas ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
                  </p>
                  {subtasks.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => void toggleSubtaskCompleted(activeTask, sub.id, !sub.completed)}
                      className="w-full flex items-start gap-2 text-left py-1 px-1.5 rounded-lg hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                    >
                      {sub.completed ? (
                        <CheckSquare className="w-4 h-4 text-[#567A60] dark:text-[#86BF96] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-[#9BA098] shrink-0 mt-0.5" />
                      )}
                      <span
                        className={`text-xs leading-snug ${
                          sub.completed ? 'line-through text-[#9BA098]' : 'text-[#2F3730] dark:text-[#D5DDD6]'
                        }`}
                      >
                        {sub.title}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-[#364038] dark:text-[#B9C5BB]">
                Elegí una tarea para enfocar este bloque sin distracciones.
              </p>
              <button
                type="button"
                onClick={() => setChangingTask(true)}
                className="px-3 py-1.5 text-xs font-medium text-[#34593F] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-lg hover:bg-[#DCE7DE] dark:hover:bg-[#294031] shrink-0"
              >
                Elegir tarea
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Ambient Sound & Session Dots Footer */}
      <footer className="px-6 py-6 flex flex-col items-center gap-3.5">
        <div className="inline-flex flex-wrap items-center gap-3 px-4 py-2 bg-[#F2EFE8] dark:bg-[#1B221D] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl shadow-[0_1px_2px_rgba(31,39,33,0.03)]">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#28312A] dark:text-[#D5DDD6] font-medium">
            <CloudRain className="w-3.5 h-3.5 text-[#738A96]" />
            Sonido: <strong className="font-semibold text-[#121814] dark:text-[#F1F4F1]">Lluvia suave</strong>
          </span>

          <div className="h-3.5 w-px bg-[#DDD8CA]" aria-hidden="true" />

          <div className="inline-flex items-center gap-2">
            {ambientOn ? (
              <Volume2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[#455047] dark:text-[#A8B5AA]" />
            )}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={ambientVolume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Volumen de sonido ambiental"
              className="w-20 accent-[#567A60] cursor-pointer"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ambientOn}
            onClick={toggleAmbient}
            aria-label="Activar o desactivar sonido ambiental"
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
              ambientOn
                ? 'bg-[#567A60] border-[#567A60]'
                : 'bg-[#DDD8CA] dark:bg-[#2E3B33] border-[#CFCAC0] dark:border-[#3B4840]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                ambientOn ? 'translate-x-4' : 'translate-x-0.5'
              } mt-0.25`}
            />
          </button>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2" aria-label={`Sesión ${currentCycleIndex} de 4`}>
            {[1, 2, 3, 4].map((step) => {
              const filled = step <= currentCycleIndex;
              return (
                <span
                  key={step}
                  className={`w-2.5 h-2.5 rounded-full transition-colors ${
                    filled ? 'bg-[#567A60]' : 'border border-[#B9B5A8] dark:border-[#495A4E] bg-transparent'
                  }`}
                />
              );
            })}
          </div>
          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
            {Math.round(totalSeconds / 60)} min {MODE_LABELS[mode].toLowerCase()} · descanso breve entre ciclos
          </p>
        </div>
      </footer>
    </div>
  );
};

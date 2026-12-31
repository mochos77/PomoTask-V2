import {getSea,subscribeSea} from '../lib/immersion';
import {useSyncExternalStore} from 'react';
import {preference,remember,scenes} from '../lib/oceanAudio';
import {seaPhase} from './SeaFeedback';
import { Ocean } from './Ocean';
import { EditorialNotebookNote } from './Editorial';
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
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  getTaskCollectionPath,
  toggleSubtaskCompleted,
} from '../lib/firestoreService';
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
  historyControls?: React.ReactNode;
  work: number;
  pauseMinutes: number;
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
  historyControls,
  open,
  work,
  pauseMinutes,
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
  const allowAudio = useSyncExternalStore(subscribeSea,getSea).audio;
  const editorial = document.documentElement.dataset.design === 'editorial';
  const sea = document.documentElement.dataset.design === 'submarino';
  const [paperScene,setPaperScene] = useState('Lluvia');
  const [seaScene,setSeaScene] = useState(()=>preference('scene',scenes[0]));
  const scene = sea ? seaScene : paperScene;
  const [seaVolume,setSeaVolume] = useState(()=>Number(preference('volume','0.55')));
  const [quiet,setQuiet] = useState(false);
  useEffect(()=>{
    if(!sea || !open || !isRunning){setQuiet(false);return;}
    let timer:number;
    const wake=()=>{
      setQuiet(false);
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>setQuiet(true),5000);
    };
    wake();
    window.addEventListener('pointermove',wake);
    window.addEventListener('pointerdown',wake);
    window.addEventListener('keydown',wake);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('pointermove',wake);
      window.removeEventListener('pointerdown',wake);
      window.removeEventListener('keydown',wake);
    };
  },[sea,open,isRunning]);
  const [ambientOn, setAmbientOn] = useState(false);
  const [paperVolume, setAmbientVolume] = useState(0.55);
  const ambientVolume=sea?seaVolume:paperVolume;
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
      query(
        collection(db, `${basePath}/subtasks`),
        where('taskId', '==', taskId),
        limit(30),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SubtaskItem, 'id'>) }))
          .sort(
            (a, b) =>
              (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0),
          );
        setSubtasks(list);
      },
    );
    return () => unsub();
  }, [open, taskId, taskScope, taskOwnerOrGroup]);

  if (!open) return null;

  const progress =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds))
      : 0;
  const openTasks = tasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'archived',
  );

  const currentCycleIndex = (completedSessionsToday % 4) + 1;

  const toggleAmbient = () => {
    const next = !ambientOn;
    setAmbientOn(next);
    setDeepWorkAmbientSound(next, ambientVolume, scene);
  };

  const handleVolumeChange = (val: number) => {
    if(sea){setSeaVolume(val);remember('volume',String(val));}
    else setAmbientVolume(val);
    if (!ambientOn && val > 0) {
      setAmbientOn(true);
      setDeepWorkAmbientSound(true, val, scene);
    } else if (ambientOn) {
      setDeepWorkAmbientSound(true, val, scene);
    }
  };

  return (
    <div className="zen" data-quiet={quiet} role="dialog" aria-label="Modo enfoque">
      <Ocean />
      <header>
          {historyControls}
        <div>
          <b>◷　PomoTask</b>
          <span>Modo enfoque</span>
        </div>
        <div>
          <span>
            <BellOff />
            Notificaciones en pausa
          </span>
          <div>
            Sesión {currentCycleIndex} de 4{' '}
            <button onClick={onExit}>Salir del enfoque</button>
          </div>
        </div>
      </header>
      <div className="zenCenter">
        <div className="dial" data-sea={seaPhase(mode,secondsLeft,totalSeconds,isRunning)} data-final={secondsLeft <= 180}>
          <svg viewBox="0 0 280 280" aria-hidden="true">
            <defs>
              <linearGradient id="zenPaint" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#96dcaf" />
                <stop offset=".52" stopColor="#96dada" />
                <stop offset="1" stopColor="#99bbf2" />
              </linearGradient>
            </defs>
            <circle
              cx="140"
              cy="140"
              r="126"
              stroke="#dce5f0"
              opacity=".78"
              strokeWidth="11"
            />
            {[126, 139].map((r) => (
              <circle
                key={r}
                cx="140"
                cy="140"
                r={r}
                stroke="url(#zenPaint)"
                strokeWidth={r === 126 ? 11 : 2}
                strokeLinecap="round"
                transform="rotate(-90 140 140)"
                pathLength="100"
                strokeDasharray="100"
                style={{ '--remaining-offset': progress * 100 } as React.CSSProperties}
                strokeDashoffset={
                  progress === 0 && !isRunning ? 58 : 100 * (1 - progress)
                }
              />
            ))}
          </svg>
          <label>
            {mode === 'work' ? 'Enfoque' : MODE_LABELS[mode]}
            <select
              aria-label="Modo"
              value={mode}
              onChange={(e) => onChangeMode(e.target.value as PomodoroMode)}
            >
              {Object.entries(MODE_LABELS).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <strong>{formatClock(secondsLeft)}</strong>
        </div>
        <div className="zenControls">
          <button onClick={onReset}>
            <RotateCcw />
            Reiniciar
          </button>
          <button onClick={onToggleRun}>
            {isRunning ? <Pause /> : <Play />}
            {isRunning ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            onClick={() =>
              onChangeMode(mode === 'work' ? 'short_break' : 'work')
            }
          >
            <SkipForward />
            Saltar
          </button>
        </div>
        <section className="zenTask">
          <div>
            Tarea actual{' '}
            <span>{activeTask ? 'Tarea activa' : 'Sesión libre'}</span>
          </div>
          <div>
            <button onClick={() => setChangingTask(!changingTask)}>
              {activeTask?.title || 'Elegir una tarea'}
            </button>
            {activeTask && (
              <input
                aria-label="Completar tarea"
                type="checkbox"
                checked={activeTask.status === 'completed'}
                onChange={() => void onToggleTaskComplete?.(activeTask)}
              />
            )}
          </div>
          {changingTask && (
            <div className="zenPick">
              <select
                aria-label="Elegir tarea"
                value={activeTask?.id || ''}
                onChange={(e) => {
                  onSelectActiveTask(
                    tasks.find((t) => t.id === e.target.value) || null,
                  );
                  setChangingTask(false);
                }}
              >
                <option value="">Sesión libre</option>
                {openTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              {activeTask &&
                subtasks.map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() =>
                      void toggleSubtaskCompleted(
                        activeTask,
                        sub.id,
                        !sub.completed,
                      )
                    }
                  >
                    {sub.completed ? <CheckSquare /> : <Square />}
                    {sub.title}
                  </button>
                ))}
              <button onClick={() => void onCompleteEarly()}>
                Finalizar sesión ahora
              </button>
            </div>
          )}
        </section>
      </div>
      <footer>
        {(!sea||allowAudio) && <div className="ambient">
          {editorial || sea ? <select aria-label="Ambiente" value={scene} onChange={e => {
            if(sea){setSeaScene(e.target.value);remember('scene',e.target.value);}
            else setPaperScene(e.target.value);
            if (ambientOn) {
              setDeepWorkAmbientSound(false);
              setDeepWorkAmbientSound(true, ambientVolume, e.target.value);
            }
          }}>{(sea?scenes:['Lluvia','Biblioteca','Cafetería','Chimenea','Escritura']).map(name => <option key={name}>{name}</option>)}</select> : <>Ambiente: lluvia suave <CloudRain /></>}
          <Volume2 />
          <input
            aria-label="Volumen"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={ambientVolume}
            onChange={(e) => handleVolumeChange(+e.target.value)}
          />
          <button
            aria-label="Sonido ambiental"
            role="switch"
            aria-checked={ambientOn}
            onClick={toggleAmbient}
          />
        </div>}
        {sea && !allowAudio && <small>Ambientes desactivados en Inmersión</small>}
        {sea && <div className="seaOptions">
          <label><input type="checkbox" defaultChecked={preference('fx','off')==='on'} onChange={e=>remember('fx',e.target.checked?'on':'off')}/> Sonido al completar</label>
          {'vibrate' in navigator && <label><input type="checkbox" defaultChecked={preference('vibrate','off')==='on'} onChange={e=>remember('vibrate',e.target.checked?'on':'off')}/> Vibración</label>}
        </div>}
        {editorial && <label className="inkBell"><input type="checkbox" defaultChecked={localStorage.getItem('inkBell') !== 'off'} onChange={e => localStorage.setItem('inkBell', e.target.checked ? 'on' : 'off')} /> Campana</label>}
        <div className="dots">
          {[1, 2, 3, 4].map((i) => (
            <i key={i} data-on={i <= currentCycleIndex} />
          ))}
        </div>
        {work} min de enfoque · {pauseMinutes} min de pausa
      </footer>
      <EditorialNotebookNote view="focus" />
    </div>
  );
};

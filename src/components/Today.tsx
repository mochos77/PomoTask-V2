import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  ListFilter,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  Target,
} from 'lucide-react';
import type {
  TaskItem,
  PomodoroMode,
  PomodoroSession,
} from '../types/pomotask';
import { addDaysToDateKey } from '../lib/recurrence';
import { formatCountdownMMSS } from '../lib/timeUtils';

type Props = {
  tasks: TaskItem[];
  today: string;
  offset: number;
  setOffset: (offset: number) => void;
  sessions: PomodoroSession[];
  work: number;
  mode: PomodoroMode;
  seconds: number;
  running: boolean;
  current: TaskItem | null | undefined;
  select: (t: TaskItem | null) => void;
  change: (m: PomodoroMode) => void;
  toggle: () => void;
  reset: () => void;
  expand: () => void;
  open: (id: string) => void;
  create: (title: string, date: string) => Promise<void>;
  complete: (t: TaskItem) => Promise<void>;
  start: (t: TaskItem) => void;
  stats: () => void;
  alert: (s: string) => void;
};
const modes = [
  ['work', 'Enfoque'],
  ['short_break', 'Pausa corta'],
  ['long_break', 'Pausa larga'],
] as const;
const labels = {
  do: 'Hacer',
  schedule: 'Planificar',
  delegate: 'Delegar',
  eliminate: 'Posponer',
};
const date = (key: string) => new Date(key + 'T12:00:00');
const fmt = (key: string, opts: Intl.DateTimeFormatOptions) =>
  date(key)
    .toLocaleDateString('es-AR', opts)
    .replace(/^./, (c) => c.toUpperCase());
export function Today(p: Props) {
  const { offset, setOffset } = p;
  const [filter, setFilter] = useState('all');
  const [title, setTitle] = useState('');
  const [updating, setUpdating] = useState<string[]>([]);
  const toggleTask = async (task: TaskItem) => {
    setUpdating(ids => [...ids, task.id]);
    try {
      await p.complete(task);
    } catch {
      p.alert('No se pudo actualizar la tarea.');
    } finally {
      setUpdating(ids => ids.filter(id => id !== task.id));
    }
  };
  const [saving, setSaving] = useState(false);
  const day = addDaysToDateKey(p.today, offset);
  const monday = addDaysToDateKey(day, -((date(day).getDay() + 6) % 7));
  const active = p.tasks.filter((t) => t.status !== 'archived');
  const done = (t: TaskItem) => t.status === 'completed';
  const list = active
    .filter(
      (t) =>
        t.dueDate === day ||
        (!offset && (!t.dueDate || (t.dueDate < day && !done(t)))),
    )
    .sort(
      (a, b) =>
        Number(done(a)) - Number(done(b)) ||
        (a.startTime || '99').localeCompare(b.startTime || '99'),
    );
  const completed = list.filter(done).length;
  const percent = list.length ? Math.round((completed * 100) / list.length) : 0;
  const shown = list.filter(
    (t) => filter === 'all' || (filter === 'done' ? done(t) : !done(t)),
  );
  const sessions = p.sessions.filter(
    (s) => s.mode === 'work' && s.dateKey === day,
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await p.create(title.trim(), day);
      setTitle('');
      setFilter('all');
    } catch {
      p.alert('No se pudo guardar la tarea. Volvé a intentarlo.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="daily">
      <div className="day-title">
        <h1>Mi día</h1>
        <span>
          <CalendarDays size={17} />
          {fmt(p.today, { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </div>
      <section className="scenery" aria-label="Temporizador">
        <div className="modebar">
          {modes.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={p.mode === key}
              onClick={() => {
                if (key !== p.mode) p.change(key);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          className="full"
          title="Pantalla de enfoque"
          aria-label="Pantalla de enfoque"
          onClick={p.expand}
        >
          <Maximize2 size={17} />
        </button>
        <div className="digits">{formatCountdownMMSS(p.seconds)}</div>
        <label className="pick">
          <Target size={16} />
          <span>{p.current?.title || 'Elegir tarea para enfocar'}</span>
          <ChevronDown size={15} />
          <select
            aria-label="Tarea en foco"
            value={p.current?.id || ''}
            onChange={(e) =>
              p.select(active.find((t) => t.id === e.target.value) || null)
            }
          >
            <option value="">Sin tarea</option>
            {active
              .filter((t) => !done(t) || t.id === p.current?.id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </select>
        </label>
        <div className="controls">
          <button onClick={p.toggle}>
            {p.running ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
            {p.running
              ? 'Pausar'
              : p.mode === 'work'
                ? 'Iniciar enfoque'
                : 'Iniciar pausa'}
          </button>
          <button
            title="Reiniciar temporizador"
            aria-label="Reiniciar temporizador"
            onClick={p.reset}
          >
            <RotateCcw size={18} />
          </button>
        </div>
      </section>
      <div className="daily-grid">
        <section className="sheet">
          <div className="sheetTitle">
            <h2>
              {offset
                ? fmt(day, { day: 'numeric', month: 'long' })
                : 'Mis tareas'}{' '}
              <small>{list.length}</small>
            </h2>
            {(saving || updating.length>0) && <small role="status">Guardando…</small>}
            <label className="filter">
              <ListFilter size={16} />
              {filter === 'all'
                ? 'Todas'
                : filter === 'done'
                  ? 'Completadas'
                  : 'Pendientes'}
              <ChevronDown size={14} />
              <select
                aria-label="Filtrar tareas"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">Todas</option>
                <option value="pending">Pendientes</option>
                <option value="done">Completadas</option>
              </select>
            </label>
          </div>
          <form onSubmit={submit}>
            <Plus size={18} />
            <input
              aria-label="Agregar tarea rápida"
              placeholder="Agregar una tarea…"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={saving}
            />
            {title.trim() && <button disabled={saving}>Guardar</button>}
          </form>
          {!shown.length && (
            <p className="empty">
              {!list.length
                ? 'Sin tareas para este día.'
                : 'No hay tareas con este filtro.'}
            </p>
          )}
          {shown.map((t) => (
            <div
              key={t.id}
              className={'taskline ' + (done(t) ? 'finished' : '')}
            >
              <button
                aria-label={(done(t) ? 'Reabrir ' : 'Completar ') + t.title}
                disabled={updating.includes(t.id)}
                onClick={() => void toggleTask(t)}
                className="checktask"
              >
                {done(t) && <Check size={14} strokeWidth={3} />}
              </button>
              <button onClick={() => p.open(t.id)} className="taskname">
                <strong>{t.title}</strong>
                <span>
                  <Clock3 size={12} />
                  {t.startTime && t.startTime + ' · '}
                  {t.estimatedPomodoros * p.work} min
                  {t.dueDate && t.dueDate < day && !done(t) && <em>Vencida</em>}
                  <i>·</i>
                  <span style={{ marginTop: 0 }}>{t.assigneeName}</span>
                </span>
              </button>
              <span className={'priority ' + t.quadrant}>
                {labels[t.quadrant]}
              </span>
              {!done(t) ? (
                <button
                  className="playtask"
                  title="Enfocar tarea"
                  aria-label={'Enfocar ' + t.title}
                  onClick={() => p.start(t)}
                >
                  {p.current?.id === t.id && p.running && p.mode === 'work' ? (
                    <Pause size={14} />
                  ) : (
                    <Play size={14} />
                  )}
                </button>
              ) : (
                <CircleCheck size={20} />
              )}
            </div>
          ))}
        </section>
        <div className="sidecards">
          <section className="sheet week">
            <div className="sheetTitle">
              <h2>
                {fmt(day, { month: 'long', year: 'numeric' }).replace(
                  ' de ',
                  ' ',
                )}
              </h2>
              <div>
                <button
                  aria-label="Semana anterior"
                  onClick={() => setOffset(offset - 7)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button onClick={() => setOffset(0)}>Hoy</button>
                <button
                  aria-label="Semana siguiente"
                  onClick={() => setOffset(offset + 7)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
            <div className="days">
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => {
                const key = addDaysToDateKey(monday, i);
                return (
                  <button
                    key={key}
                    aria-label={key}
                    aria-pressed={day === key}
                    onClick={() =>
                      setOffset(offset + i - ((date(day).getDay() + 6) % 7))
                    }
                  >
                    {l}
                    <b>{date(key).getDate()}</b>
                    <i
                      className={
                        active.some((t) => t.dueDate === key && !done(t))
                          ? 'marked'
                          : ''
                      }
                    />
                  </button>
                );
              })}
            </div>
          </section>
          <section className="sheet progressBox">
            <div className="sheetTitle">
              <h2>Progreso del día</h2>
              <button
                aria-label="Ver estadísticas"
                title="Ver estadísticas"
                onClick={p.stats}
              >
                <ArrowUpRight size={19} />
              </button>
            </div>
            <div className="numbers">
              <div
                className="gauge"
                style={{
                  background:
                    'conic-gradient(#fa735e ' + percent + '%,var(--line) 0)',
                }}
              >
                <b>{percent}%</b>
              </div>
              <div>
                <span>
                  <CircleCheck size={16} />
                  Tareas{' '}
                  <b>
                    {completed}/{list.length}
                  </b>
                </span>
                <span>
                  <Timer size={16} />
                  Sesiones <b>{sessions.length}</b>
                </span>
                <span>
                  <Clock3 size={16} />
                  Enfoque{' '}
                  <b>
                    {sessions.reduce((sum, s) => sum + s.durationMinutes, 0)}{' '}
                    min
                  </b>
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

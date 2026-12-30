import {seaPhase} from './SeaFeedback';
import { InkLinks } from './Editorial';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';
import { useState } from 'react';
import {
  Activity,
  Play,
  Pause,
  Timer,
  Settings,
  Share2,
  SlidersHorizontal,
  Filter,
  Plus,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Users,
  Check,
  Upload,
  Clock,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import type { TaskItem, TaskStatus, TaskTag } from '../types/pomotask';
import {
  formatCountdownMMSS,
  timeToMinutes,
  minutesToTimeString,
} from '../lib/timeUtils';
import { addDaysToDateKey as add } from '../lib/recurrence';
import { UserAvatar } from './UserAvatar';

type Props = {
  historyControls: React.ReactNode;
  view: string;
  tasks: TaskItem[];
  tags: TaskTag[];
  today: string;
  title: string;
  work: number;
  seconds: number;
  totalSeconds: number;
  running: boolean;
  cycle: number;
  mode: string;
  go: (
    x:
      | 'timeline'
      | 'board'
      | 'planner'
      | 'groups'
      | 'today'
      | 'pomodoro'
      | 'inbox'
      | 'gcalendar',
  ) => void;
  focus: () => void;
  pause: () => void;
  rest: () => void;
  open: (id: string) => void;
  create: (day?: string) => void;
  quick: (title: string) => Promise<void>;
  update: (t: TaskItem, s: TaskStatus) => Promise<void>;
  notify: (s: string) => void;
  photo: (uid: string) => string | undefined;
};
const states = ['Pendiente', 'En proceso', 'Hecho'];
const lane = (t: TaskItem) =>
  t.status === 'completed' ? 2 : t.status === 'pending' ? 0 : 1;
const totals = (t: TaskItem) => Math.max(t.estimatedPomodoros, 1);
const pct = (t: TaskItem) =>
  lane(t) === 2
    ? 100
    : Math.min(100, Math.round((t.completedPomodoros * 100) / totals(t)));
const dt = (s: string) => new Date(s + 'T12:00:00');
const label = (s: string) =>
  dt(s).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
const diff = (a: string, b: string) => Math.round((+dt(a) - +dt(b)) / 86400000);
const avatar = (p: Props, t: TaskItem) => (
  <UserAvatar
    uid={t.assigneeId}
    name={t.assigneeName}
    photoUrl={p.photo(t.assigneeId)}
    size="xs"
  />
);
function tags(p: Props, t: TaskItem) {
  const names = (t.tagIds || [])
    .map((id) => p.tags.find((x) => x.id === id)?.name)
    .filter(Boolean);
  return (
    <div className="chips">
      {t.context && <span>{t.context}</span>}
      {names.map((n) => (
        <span key={n}>{n}</span>
      ))}
      {lane(t) === 2 ? (
        <span>Completada</span>
      ) : (
        <span key={t.quadrant} className={t.quadrant}>
          {t.status === 'in_review'
            ? 'En revisión'
            : {
                do: 'Alta',
                schedule: 'Planificar',
                delegate: 'Delegar',
                eliminate: 'Posponer',
              }[t.quadrant]}
        </span>
      )}
    </div>
  );
}
export function Pastel(p: Props) {
  const [owner, setOwner] = useState('');
  const [menu, setMenu] = useState(false);
  const [drag, setDrag] = useState('');
  const [completedId, setCompletedId] = useState('');
  const [touchId, setTouchId] = useState('');
  const [target, setTarget] = useState(-1);
  const clearDrag = () => {
    setDrag('');
    setTouchId('');
    setTarget(-1);
  };
  const dropIndex = (event: React.PointerEvent) => {
    const zone = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-aurora-zone]');
    return Number(zone?.getAttribute('data-aurora-zone') ?? -1);
  };
  const all = p.tasks.filter((t) => t.status !== 'archived');
  const people = [...new Map(all.map((t) => [t.assigneeId, t])).values()];
  const tasks = all.filter((t) => !owner || t.assigneeId === owner);
  const ownerSelect = (
    <select
      aria-label="Filtrar por responsable"
      value={owner}
      onChange={(e) => setOwner(e.target.value)}
    >
      <option value="">Todos</option>
      {people.map((t) => (
        <option key={t.id} value={t.assigneeId}>
          {t.assigneeName}
        </option>
      ))}
    </select>
  );
  const filter = (
    <label className="glassBtn">
      <Users />
      {owner
        ? people.find((t) => t.assigneeId === owner)?.assigneeName
        : 'Miembros'}
      <ChevronDown />
      {ownerSelect}
    </label>
  );
  const create = (
    <button className="glassBtn mintBtn" onClick={() => p.create()}>
      <Plus />
      Nueva tarea
    </button>
  );
  if (p.view === 'timeline')
    return (
      <Timeline
        {...p}
        tasks={tasks}
        tools={
          <>
            {filter}
            {create}
          </>
        }
      />
    );
  if (p.view === 'timebox') return <Timebox {...p} tasks={all} />;
  const move = (t: TaskItem, i: number) => {
    if (lane(t) === i) return;
    setCompletedId(i === 2 ? t.id : '');
    void p
      .update(t, (['pending', 'in_progress', 'completed'] as const)[i])
      .catch(() => {
        setCompletedId('');
        p.notify('No se pudo cambiar el estado.');
      });
  };
  return (
    <div className="projects">
      <div className="boardtop">
        <div className="projectIntro">
          <div className="crumb">
            {p.historyControls}
            Proyectos <span>/</span> <b>{p.title}</b>
          </div>
          <div className="projectTitle">
            <h1>{p.title}</h1>
            <div className="faces">
              {people.slice(0, 4).map((t) => (
                <span title={t.assigneeName} key={t.id}>
                  {avatar(p, t)}
                </span>
              ))}
            </div>
            <button className="glassBtn" onClick={() => p.go('groups')}>
              <Share2 />
              Compartir
            </button>
          </div>
          <div className="tools">
            {create}
            <label className="glassBtn">
              <Filter />
              {owner
                ? people.find((t) => t.assigneeId === owner)?.assigneeName
                : 'Filtrar'}
              {ownerSelect}
            </label>
            <div className="relative">
              <button
                className="glassBtn"
                onClick={() => setMenu(!menu)}
                aria-expanded={menu}
              >
                <SlidersHorizontal />
                Vistas
              </button>
              {menu && (
                <div className="drop">
                  {(
                    [
                      ['timeline', 'Cronograma'],
                      ['planner', 'Planificador'],
                      ['today', 'Mi día'],
                    ] as const
                  ).map(([k, v]) => (
                    <button key={k} onClick={() => p.go(k)}>
                      {v}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="glassBtn" onClick={() => p.go('pomodoro')}>
              <Settings />
              Configuración
            </button>
          </div>
        </div>
        <section className="focusTile">
          <button onClick={p.focus}>
            <Activity />
            Deep Work Mode
          </button>
          <strong>{formatCountdownMMSS(p.seconds)}</strong>
          <p>
            {p.mode === 'work' ? 'Sesión de enfoque' : 'Descanso'} · Pomodoro{' '}
            {p.cycle} de 4
          </p>
          <div className="littleRing" data-sea={seaPhase(p.mode,p.seconds,p.totalSeconds,p.running)} data-final={p.seconds <= 180}>
            <svg className="auroraRing" viewBox="0 0 100 100" aria-hidden="true">
              <defs><linearGradient id="miniPaint" x2="0" y2="1">
                <stop stopColor="#78d9b4"/><stop offset=".55" stopColor="#89cedd"/><stop offset="1" stopColor="#b99ce8"/>
              </linearGradient></defs>
              <circle cx="50" cy="50" r="46" fill="none" stroke="url(#miniPaint)" strokeWidth="8"
                transform="rotate(-90 50 50)" pathLength="100" strokeDasharray="100"
                strokeDashoffset={100 * (1 - Math.min(1, Math.max(0, p.seconds / Math.max(1, p.totalSeconds))))}/>
            </svg>
            <button
              onClick={p.pause}
              aria-label={p.running ? 'Pausar' : 'Iniciar'}
            >
              {p.running ? <Pause /> : <Play fill="currentColor" />}
            </button>
            <button onClick={p.focus} aria-label="Abrir enfoque">
              <Timer />
            </button>
          </div>
          <footer>
            <button onClick={p.pause}>
              {p.running ? <Pause /> : <Play />}
              {p.running ? 'Pausar' : 'Iniciar'}
            </button>
            <button onClick={p.rest}>
              <Timer />
              Descanso corto
            </button>
            <i>
              <b style={{ width: p.cycle * 25 + '%' }} />
            </i>
          </footer>
        </section>
      </div>
      {touchId && createPortal(
        <div className="auroraDock" aria-hidden="true">
          {states.map((state, index) => (
            <div key={state} data-aurora-zone={index} data-over={index === target}>{state}</div>
          ))}
        </div>, document.body
      )}
      <div className="lanes">
        {states.map((state, i) => {
          const rows = tasks.filter((t) => lane(t) === i);
          return (
            <section
              key={state}
              data-over={target === i}
              onDragOver={(e) => {
                e.preventDefault();
                if (drag) setTarget(i);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setTarget(-1);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const t = tasks.find((t) => t.id === drag);
                if (t) move(t, i);
                clearDrag();
              }}
            >
              <h2>
                {state}
                <span>{rows.length}</span>
              </h2>
              {rows.map((t) => (
                <article
                  draggable
                  onDragStart={() => setDrag(t.id)}
                  onDragEnd={clearDrag}
                  data-completed={i === 2 && completedId === t.id}
                  onAnimationEnd={(e) => {
                    if (e.animationName === 'aurora-complete') setCompletedId(id => id === t.id ? '' : id);
                  }}
                  data-status={t.status} data-late={i !== 2 && !!t.dueDate && t.dueDate < p.today}
                  data-moving={drag === t.id || touchId === t.id}
                  key={t.id}
                  className={i === 1 ? 'inwork' : ''}
                >
                  <span className="auroraGrip" aria-hidden="true"
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.pointerType === 'mouse') return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setTouchId(t.id);
                    }}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) setTarget(dropIndex(e));
                    }}
                    onPointerUp={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      const index = dropIndex(e);
                      clearDrag();
                      if (index >= 0 && index === target) move(t, index);
                    }}
                    onLostPointerCapture={clearDrag}
                    onPointerCancel={clearDrag}>
                    <GripVertical size={18} />
                  </span>
                  <button className="cardtitle" onClick={() => p.open(t.id)}>
                    {i === 2 && <Check />}
                    {t.title}
                  </button>
                  {tags(p, t)}
                  <div className="cardmeta">
                    <span>
                      <span className="tomato-mark">🍅</span> {t.completedPomodoros}/{t.estimatedPomodoros} Pomodoros
                    </span>
                    <label title={'Cambiar estado · ' + t.assigneeName}>
                      {avatar(p, t)}
                      <select
                        aria-label={'Estado de ' + t.title}
                        value={i}
                        onChange={(e) => move(t, +e.target.value)}
                      >
                        {states.map((x, n) => (
                          <option key={x} value={n}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {i === 1 && (
                    <footer>
                      <Timer />
                      {t.status === 'in_review'
                        ? 'En revisión'
                        : 'En curso'} · {t.assigneeName}
                    </footer>
                  )}
                  {i === 0 && t.estimatedPomodoros > 1 && (
                    <div className="bar">
                      <i style={{ width: pct(t) + '%' }} />
                    </div>
                  )}
                </article>
              ))}
              {i === 0 && (
                <button className="addOne" onClick={() => p.create()}>
                  <Plus />
                  Añadir tarea
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Timeline(p: Props & { tools: React.ReactNode }) {
  const [unit, setUnit] = useState(7),
    [offset, setOffset] = useState(0),
    [fold, setFold] = useState<string[]>([]);
  const month = (i: number) => {
    const d = dt(p.today);
    d.setMonth(d.getMonth() + offset / 30 - 2 + i, 1);
    return (
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'
    );
  };
  const start =
    unit === 30
      ? month(0)
      : add(
          p.today,
          offset - unit * 2 - (unit === 7 ? (dt(p.today).getDay() + 6) % 7 : 0),
        );
  const days = unit === 30 ? diff(month(8), start) : unit * 8;
  const x = (s: string) => (diff(s, start) / days) * 100;
  const groups = new Map<string, TaskItem[]>();
  for (const t of p.tasks) {
    const name =
      p.tags.find((tag) => t.tagIds?.includes(tag.id))?.name ||
      t.context ||
      ['Planificación', 'Ejecución', 'Entrega'][lane(t)];
    groups.set(name, [...(groups.get(name) || []), t]);
  }
  const exportFile = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            p.tasks.map(
              ({ title, startDate, dueDate, status, assigneeName }) => ({
                title,
                startDate,
                dueDate,
                status,
                assigneeName,
              }),
            ),
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    );
    a.download = 'cronograma.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="timeline">
      <div className="tltools">
        <div>
          <h1>{p.title}</h1>
          <button title="Volver a hoy" onClick={() => setOffset(0)}>
            {label(start)} – {label(add(start, days - 1))}
          </button>
        </div>
        <div className="switcher">
          <button
            aria-label="Anterior"
            onClick={() => setOffset(offset - unit * 4)}
          >
            <ChevronLeft />
          </button>
          {[30, 7, 1].map((u, i) => (
            <button
              key={u}
              aria-pressed={u === unit}
              onClick={() => {
                setOffset(0);
                setUnit(u);
              }}
            >
              {['Mes', 'Semana', 'Día'][i]}
            </button>
          ))}
          <button
            aria-label="Siguiente"
            onClick={() => setOffset(offset + unit * 4)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="tools">
          {p.tools}
          <button
            className="glassBtn"
            aria-label="Exportar cronograma"
            onClick={exportFile}
          >
            <Upload />
          </button>
        </div>
      </div>
      <div className="tlscroll">
        <div className="chart">
          <InkLinks />
          <div className="tlrow tlhead">
            <div>Tareas y fases</div>
            <div>Equipo</div>
            <div>Estado</div>
            <div><span className="tomato-mark">🍅</span> Est.</div>
            <div>
              {Array.from({ length: 8 }, (_, i) => (
                <span key={i}>
                  {unit === 7 ? 'Semana' : unit === 30 ? 'Mes' : 'Día'}
                  <small>
                    {unit === 30
                      ? dt(month(i)).toLocaleDateString('es', {
                          month: 'short',
                          year: '2-digit',
                        })
                      : label(add(start, i * unit))}
                  </small>
                </span>
              ))}
            </div>
          </div>
          {Array.from(groups).map(([name, items], n) => {
            const left = Math.max(
              0,
              Math.min(
                ...items.map((t) => x(t.startDate || t.dueDate || p.today)),
              ),
            );
            const right = Math.min(
              100,
              Math.max(
                ...items.map(
                  (t) => x(t.dueDate || t.startDate || p.today) + 100 / days,
                ),
              ),
            );
            return (
              <section key={name}>
                <button
                  className="tlrow phase"
                  aria-expanded={!fold.includes(name)}
                  onClick={() =>
                    setFold(
                      fold.includes(name)
                        ? fold.filter((k) => k !== name)
                        : [...fold, name],
                    )
                  }
                >
                  <span>
                    {fold.includes(name) ? <ChevronRight /> : <ChevronDown />}
                    Fase {n + 1} · {name}
                  </span>
                  <span className="graph">
                    {right > left && (
                      <i
                        style={{
                          left: left + '%',
                          width: Math.max(3, right - left) + '%',
                        }}
                      />
                    )}
                  </span>
                </button>
                {!fold.includes(name) &&
                  items.map((t) => {
                    const a = x(t.startDate || t.dueDate || p.today),
                      b =
                        Math.max(a, x(t.dueDate || t.startDate || p.today)) +
                        100 / days;
                    const dependency = p.tasks.find(
                      (u) => u.id === t.dependsOnTaskId,
                    );
                    return (
                      <button
                        className="tlrow" data-ink-id={t.id} data-ink-from={dependency?.id}
                        key={t.id}
                        onClick={() => p.open(t.id)}
                        title={
                          t.title +
                          ' · ' +
                          pct(t) +
                          '%' +
                          (dependency
                            ? ' · Depende de ' + dependency.title
                            : '')
                        }
                      >
                        <span>╰　{t.title}</span>
                        <span>{avatar(p, t)}</span>
                        <span>
                          <em data-lane={lane(t)}>{states[lane(t)]}</em>
                        </span>
                        <span><span className="tomato-mark">🍅</span> {t.estimatedPomodoros}</span>
                        <span className="graph">
                          {a < 100 && b > 0 && (
                            <i
                              style={{
                                left: Math.max(0, a) + '%',
                                width:
                                  Math.min(
                                    100 - Math.max(a, 0),
                                    Math.max(6, b - Math.max(a, 0)),
                                  ) + '%',
                              }}
                            >
                              {dependency && '↳ '}
                              {pct(t)}%
                            </i>
                          )}
                        </span>
                      </button>
                    );
                  })}
              </section>
            );
          })}
          {!p.tasks.length && (
            <p className="p-6">Sin tareas para esta selección.</p>
          )}
          {x(p.today) >= 0 && x(p.today) < 100 && (
            <div
              className="nowLine"
              style={{ left: 37 + 0.63 * x(p.today) + '%' }}
            >
              <span>Hoy · {label(p.today)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Timebox(p: Props) {
  const [text, setText] = useState(''),
    [filter, setFilter] = useState('Todos'),
    [off, setOff] = useState(0),
    [busy, setBusy] = useState(false);
  const day = add(p.today, off),
    dow = (dt(day).getDay() + 6) % 7;
  const pending = p.tasks.filter((t) => lane(t) !== 2);
  const visible = pending.filter(
    (t) =>
      filter === 'Todos' ||
      (filter === 'Alta' ? t.quadrant === 'do' : filter === t.context),
  );
  const planned = p.tasks
    .filter((t) => t.dueDate === day && t.startTime)
    .sort((a, b) => a.startTime!.localeCompare(b.startTime!));
  const from = Math.min(
    540,
    ...planned.map((t) => timeToMinutes(t.startTime) ?? 540),
  );
  const to = Math.max(
    1080,
    ...planned.map(
      (t) => (timeToMinutes(t.startTime) || 0) + totals(t) * p.work,
    ),
  );
  return (
    <div className="boxes">
      <section>
        <header>
          <h2>
            Cubo Inbox <small>{visible.length} tareas</small>
          </h2>
          <div className="chips">
            {[
              'Todos',
              'Alta',
              ...new Set(pending.map((t) => t.context).filter(Boolean)),
            ]
              .slice(0, 5)
              .map((k) => (
                <button
                  key={k}
                  aria-pressed={k === filter}
                  onClick={() => setFilter(k!)}
                >
                  {k}
                </button>
              ))}
          </div>
        </header>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim() || busy) return;
            setBusy(true);
            try {
              await p.quick(text.trim());
              setText('');
              setFilter('Todos');
            } catch {
              p.notify('No se pudo crear la tarea');
            } finally {
              setBusy(false);
            }
          }}
        >
          <Plus />
          <input
            disabled={busy}
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            placeholder="Capturá una tarea…  [Enter para guardar]"
          />
        </form>
        {visible.map((t) => (
          <article key={t.id}>
            <input
              aria-label={'Completar ' + t.title}
              type="checkbox"
              checked={false}
              onChange={() =>
                void p
                  .update(t, 'completed')
                  .catch(() => p.notify('No se pudo completar'))
              }
            />
            <button onClick={() => p.open(t.id)}>
              {t.title}
              {tags(p, t)}
            </button>
            <span>{t.estimatedPomodoros} <span className="tomato-mark">🍅</span></span>
          </article>
        ))}
        {!visible.length && <p>Sin pendientes en este filtro.</p>}
      </section>
      <section>
        <header>
          <h2>
            {off === 0 ? 'Hoy · ' : ''}
            {label(day)}
          </h2>
          <div className="switcher">
            {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d, i) => (
              <button
                key={d}
                aria-pressed={i === dow}
                onClick={() => setOff(off + i - dow)}
              >
                {d}
              </button>
            ))}
          </div>
        </header>
        <div className="dayline">
          {planned.map((t, i) => (
            <button
              key={t.id}
              onClick={() => p.open(t.id)}
              title={t.title}
              style={{
                top: 8 + (i % 3) * 18,
                left:
                  (((timeToMinutes(t.startTime) || 0) - from) / (to - from)) *
                    100 +
                  '%',
                width: ((totals(t) * p.work) / (to - from)) * 100 + '%',
              }}
            >
              {t.title}
            </button>
          ))}
          <footer>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i}>
                {minutesToTimeString(from + (i * (to - from)) / 6)}
              </span>
            ))}
          </footer>
        </div>
        <h3>Bloques de tiempo y calendario</h3>
        {planned.map((t) => (
          <div className="slot" key={t.id}>
            <span>{t.startTime}</span>
            <button
              style={{
                minHeight: Math.min(145, Math.max(52, totals(t) * p.work)),
              }}
              onClick={() => p.open(t.id)}
            >
              {t.title}
              <small>
                {totals(t) * p.work} min · {t.assigneeName}
              </small>
            </button>
          </div>
        ))}
        {!planned.length && <p>Sin bloques para esta fecha.</p>}
        <button className="addOne" onClick={() => p.create(day)}>
          <Plus />
          Programar tarea
        </button>
      </section>
      <div className="nudge">
        <Sparkles />
        <b>PomoTask</b> {pending.filter((t) => !t.startTime).length} tareas
        pendientes sin horario.
        <button className="glassBtn" onClick={() => p.go('planner')}>
          Planificar <ArrowRight />
        </button>
      </div>
    </div>
  );
}

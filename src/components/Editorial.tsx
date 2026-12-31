import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

const captions = [
  "Una cosa menos, un paso más.",
  "Bien hecho.",
  "Cada pequeño avance cuenta.",
  "Objetivo cumplido.",
];
type Notice = {
  action: "Completada" | "Guardada" | "Eliminada" | "Creada";
  title: string;
};
export function editorialNotice(action: Notice["action"], title: string) {
  if (document.documentElement.dataset.design === "editorial")
    window.dispatchEvent(
      new CustomEvent("pomotask:ink", { detail: { action, title } }),
    );
}

export function InkNotice() {
  const [notice, set] = useState<
    (Notice & { id: number; caption: string }) | null
  >(null);
  useEffect(() => {
    let timer: number;
    function show(event: Event) {
      const detail: Notice = (event as CustomEvent).detail;
      set({
        ...detail,
        id: performance.now(),
        caption: captions[Math.floor(Math.random() * captions.length)],
      });
      clearTimeout(timer);
      timer = window.setTimeout(
        () => set(null),
        detail.action === "Completada" ? 2400 : 1500,
      );
    }
    window.addEventListener("pomotask:ink", show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pomotask:ink", show);
    };
  }, []);
  if (!notice) return null;
  const done = notice.action === "Completada";
  return createPortal(
    <div
      key={notice.id}
      className="inkNotice"
      role="status"
      data-action={notice.action}
    >
      {done && (
        <>
          <svg aria-hidden="true" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" />
            <circle cx="50" cy="50" r="42" />
            <path d="M21 51 Q31 59 41 72 Q57 45 82 28" pathLength="1" />
          </svg>
          <strong>{notice.caption}</strong>
        </>
      )}
      <b>Tarea {notice.action.toLowerCase()}</b>
      <span>{notice.title}</span>
    </div>,
    document.body,
  );
}

// Use the rendered bar positions so folded phases and zoom levels stay aligned.
export function InkLinks() {
  const ref = useRef<SVGSVGElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  useLayoutEffect(() => {
    const chart = ref.current?.parentElement;
    if (!chart) return;
    function draw() {
      if (!chart || !["editorial","submarino","aurora"].includes(document.documentElement.dataset.design || ""))
        return;
      const bounds = chart.getBoundingClientRect();
      const rows = Array.from(
        chart.querySelectorAll<HTMLElement>("[data-ink-id]"),
      );
      const bars = new Map(
        rows.map((row) => [
          row.dataset.inkId,
          row.querySelector(".graph i")?.getBoundingClientRect(),
        ]),
      );
      const next: string[] = [];
      for (const row of rows) {
        const from = bars.get(row.dataset.inkFrom),
          to = bars.get(row.dataset.inkId);
        if (!from || !to || from === to) continue;
        const x = from.right - bounds.left,
          y = from.top + from.height / 2 - bounds.top;
        const end = to.left - bounds.left,
          bottom = to.top + to.height / 2 - bounds.top;
        const mid = y + Math.sign(bottom - y) * (from.height / 2 + 5);
        next.push(
          `M${x} ${y} c18 0 18 ${mid - y} 0 ${mid - y} H${end - 8} Q${end - 18} ${bottom} ${end - 2} ${bottom} m-5 -4 l5 4 -5 4`,
        );
      }
      setPaths((old) => (old.join() === next.join() ? old : next));
    }
    const resize = new ResizeObserver(draw);
    resize.observe(chart);
    const changes = new MutationObserver(draw);
    changes.observe(chart, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "data-ink-from"],
    });
    changes.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-design"],
    });
    draw();
    return () => {
      resize.disconnect();
      changes.disconnect();
    };
  }, []);
  return (
    <svg ref={ref} aria-hidden="true" className="inkLinks">
      {paths.map((d, i) => (
        <path key={i + d} d={d} pathLength="1" />
      ))}
    </svg>
  );
}

const NOTEBOOK_QUOTES = [
  'Un bloque tranquilo a la vez construye grandes obras.',
  'La constancia silenciosa supera siempre a la prisa.',
  'Elegí lo importante, soltá el ruido y empezá.',
  'Cada página en blanco merece tu mejor atención.',
  'Pequeños pasos firmes cambian el rumbo del día.',
  'Ordenar tus ideas es darle espacio a tu calma.',
  'Enfoque es decir que sí a lo que hoy sí cuenta.',
  'Lo hecho con serenidad dura más que lo urgente.',
  'Respirá hondo: veinte minutos bastan para avanzar.',
  'Anotá, priorizá y dejá que el impulso haga el resto.',
];

function pickNotebookQuote(view: string): string {
  const day = new Date().getDate();
  let hash = day;
  for (let i = 0; i < view.length; i++) {
    hash = (hash * 31 + view.charCodeAt(i)) % 997;
  }
  return NOTEBOOK_QUOTES[hash % NOTEBOOK_QUOTES.length];
}

export function EditorialNotebookNote({ view }: { view: string }) {
  const quote = pickNotebookQuote(view);
  return (
    <aside className="editorial-notebook-note" data-context={view} aria-hidden="true">
      <p>{quote}</p>
      <svg className="ink-flourish" viewBox="0 0 260 18" fill="none">
        <path
          pathLength="1"
          d="M4 11 C48 4, 118 15, 192 8 C218 6, 238 9, 250 7"
        />
        <circle cx="255" cy="7" r="1.8" />
      </svg>
      <span>— PomoTask</span>
    </aside>
  );
}

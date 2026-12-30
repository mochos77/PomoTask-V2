import {getSea} from '../lib/immersion';
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { preference, splash } from "../lib/oceanAudio";

export function seaPhase(
  mode: string,
  seconds: number,
  total: number,
  running: boolean,
) {
  if (!running) return seconds < total ? "paused" : "ready";
  if (mode !== "work") return mode;
  return seconds <= 60 ? "last" : seconds <= 300 ? "ending" : "work";
}

type Action =
  | "Creada"
  | "Guardada"
  | "Completada"
  | "Eliminada"
  | "Pomodoro completado"
  | "Descanso finalizado";
type Notice = { action: Action; title: string; id: number; message: string };
const messages = [
  "¡Objetivo alcanzado!",
  "Una misión menos",
  "Seguís avanzando",
  "¡Excelente trabajo!",
  "Más cerca de la superficie",
];
const underwater = () =>
  document.documentElement.dataset.design === "submarino";
export function seaNotice(action: Action, title: string) {
  if (!underwater()) return;
  window.dispatchEvent(
    new CustomEvent("sea:notice", {
      detail: {
        action,
        title,
        id: performance.now(),
        message: messages[Math.floor(Math.random() * messages.length)],
      },
    }),
  );
}
export function sonarPulse() {
  if (!underwater() || getSea().motion==="Desactivado" || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  document
    .querySelector('[aria-label="Notificaciones"]')
    ?.animate(
      [{ boxShadow: "0 0 0 0 #58ffec" }, { boxShadow: "0 0 0 16px #58ffec00" }],
      { duration: 950, iterations: 2 },
    );
}

export function SeaFeedback() {
  const [notice, set] = useState<Notice | null>(null);
  useEffect(() => {
    let timer = 0,
      trail = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function show(e: Event) {
      const item = (e as CustomEvent<Notice>).detail;
      if(!getSea().celebrations && (item.action==="Completada" || item.action.includes(" ")))return;
      clearTimeout(timer);
      set(item);
      const success = item.action === "Completada" || item.action.includes(" ");
      timer = window.setTimeout(() => set(null), success ? 2500 : 1450);
      if (item.action === "Completada") {
        if (preference("vibrate", "off") === "on") navigator.vibrate?.(30);
        splash();
      }
    }
    const effects = new Set<HTMLElement>();
    function ripple(e: MouseEvent) {
      if (!underwater() || getSea().motion==="Desactivado" || reduced.matches || !(e.target instanceof Element))
        return;
      const moving = e.type === "dragover" || e.type === "pointermove";
      if (moving) {
        if (e.type === "pointermove" && !e.buttons) return;
        if (
          performance.now() - trail < 105 ||
          !document.querySelector(".lanes [data-moving=true]")
        )
          return;
        trail = performance.now();
      } else if (e.type === "pointerdown" && !e.target.closest("button"))
        return;
      else if (e.type === "pointerup" && !e.target.closest(".auroraGrip"))
        return;
      const node = document.createElement("i");
      node.className = moving ? "seaTrail" : "seaWave";
      node.setAttribute("aria-hidden", "true");
      node.style.left = e.clientX + "px";
      node.style.top = e.clientY + "px";
      document.body.append(node);
      effects.add(node);
      const clean = () => {
        node.remove();
        effects.delete(node);
      };
      node.getAnimations()[0]?.finished.then(clean, clean) ?? clean();
    }
    const types = [
      "pointerdown",
      "pointerup",
      "pointermove",
      "dragover",
      "drop",
    ] as const;
    window.addEventListener("sea:notice", show);
    types.forEach((type) => document.addEventListener(type, ripple, true));
    return () => {
      clearTimeout(timer);
      window.removeEventListener("sea:notice", show);
      types.forEach((type) => document.removeEventListener(type, ripple, true));
      effects.forEach((n) => n.remove());
    };
  }, []);
  if (!notice) return null;
  const { action, title, id, message } = notice;
  const success = action === "Completada" || action.includes(" ");
  return createPortal(
    <div
      className="seaFeedback"
      key={id}
      role="status"
      data-action={action}
      data-success={success}
    >
      {success && (
        <div className="seaPearl" aria-hidden="true">
          <Check size={48} />
        </div>
      )}
      <strong>
        {action === "Completada"
          ? message
          : success
            ? action
            : "Tarea " + action.toLowerCase()}
      </strong>
      <span>{title}</span>
      {(success || action === "Eliminada") &&
        Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            aria-hidden="true"
            style={{
              width: 6 + (i % 6) * 3,
              animationDelay: (i % 8) * 0.082 + "s",
              animationDuration: (success ? 1.6 : 0.7) + (i % 4) * 0.08 + "s",
            }}
          />
        ))}
    </div>,
    document.body,
  );
}

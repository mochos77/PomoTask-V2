import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X, Waves } from "lucide-react";
import {
  getSea,
  updateSea,
  subscribeSea,
  defaults,
  applySea,
} from "../lib/immersion";

export function Immersion() {
  const dialog = useRef<HTMLDialogElement>(null);
  const s = useSyncExternalStore(subscribeSea, getSea);
  useEffect(() => {
    applySea();
    return subscribeSea(applySea);
  }, []);
  const choice = (
    key: "depth" | "motion" | "quality",
    label: string,
    options: string[],
  ) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={s[key]}
        onChange={(e) => updateSea({ [key]: e.target.value })}
      >
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  const slider = (
    key: "fish" | "jelly" | "bubbles" | "light" | "opacity",
    label: string,
    max: number,
    min = 0,
  ) => (
    <label>
      {label}
      <input
        type="range"
        min={min}
        max={max}
        value={s[key]}
        onChange={(e) => updateSea({ [key]: +e.target.value })}
        aria-label={label}
      />
      <output>
        {s[key]}
        {max === 100 ? "%" : ""}
      </output>
    </label>
  );
  const toggle = (key: "eco" | "celebrations" | "audio", label: string) => (
    <label>
      {label}
      <input
        type="checkbox"
        checked={s[key]}
        onChange={(e) => updateSea({ [key]: e.target.checked })}
      />
    </label>
  );
  return (
    <>
      <button
        className="seaSettingsButton"
        onClick={() => dialog.current?.showModal()}
      >
        <SlidersHorizontal size={17} />
        Inmersión
      </button>
      {createPortal(
        <dialog
          className="seaSettings"
          ref={dialog}
          aria-labelledby="sea-title"
        >
          <header>
            <Waves />
            <h2 id="sea-title">Inmersión</h2>
            <button
              aria-label="Cerrar ajustes"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </header>
          <section>
            {choice("depth", "Profundidad", [
              "Superficie",
              "Intermedia",
              "Abisal",
            ])}
            {choice("motion", "Movimiento", [
              "Desactivado",
              "Bajo",
              "Medio",
              "Alto",
            ])}
            {choice("quality", "Calidad", ["Eco", "Equilibrada", "Inmersiva"])}
            {toggle("eco", "Ahorro de batería")}
            <h3>Entorno</h3>
            {slider("jelly", "Medusas", 5)}
            {slider("fish", "Peces", 12)}
            {slider("bubbles", "Burbujas", 32)}
            {slider("light", "Rayos de luz", 100)}
            {slider("opacity", "Opacidad de tarjetas", 100, 60)}
            {toggle("audio", "Permitir sonidos ambientales")}
            {toggle("celebrations", "Celebraciones")}
            <p>
              Los cambios se guardan en este navegador. El ahorro limita la
              resolución y la frecuencia de animación.
            </p>
          </section>
          <footer>
            <button onClick={() => updateSea(defaults)}>Restablecer</button>
            <button onClick={() => dialog.current?.close()}>Listo</button>
          </footer>
        </dialog>,
        document.body,
      )}
    </>
  );
}

import { preference, remember } from "./oceanAudio";

export const defaults = {
  quality: "Equilibrada",
  depth: "Intermedia",
  motion: "Medio",
  jelly: 3,
  fish: 6,
  bubbles: 15,
  light: 65,
  opacity: 85,
  eco: false,
  audio: true,
  celebrations: true,
};
export type SeaSettings = typeof defaults;
function restore(): SeaSettings {
  const values = { ...defaults };
  try {
    const saved = JSON.parse(preference("settings", "{}"));
    for (const key of Object.keys(defaults) as (keyof SeaSettings)[]) {
      if (typeof saved[key] === typeof defaults[key])
        Object.assign(values, { [key]: saved[key] });
    }
  } catch {}
  for (const [key, max] of Object.entries({
    jelly: 5,
    fish: 12,
    bubbles: 32,
    light: 100,
    opacity: 100,
  })) {
    const k = key as "jelly" | "fish" | "bubbles" | "light" | "opacity";
    values[k] = Math.min(
      max,
      Math.max(k === "opacity" ? 60 : 0, Math.round(values[k])),
    );
  }
  return values;
}
let settings = restore();
const listeners = new Set<() => void>();
export const getSea = () => settings;
export function subscribeSea(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function updateSea(patch: Partial<SeaSettings>) {
  settings = { ...settings, ...patch };
  remember("settings", JSON.stringify(settings));
  listeners.forEach((fn) => fn());
}
export function applySea() {
  const root = document.documentElement;
  root.dataset.seaMotion = settings.motion;
  root.dataset.seaDepth = settings.depth;
  root.dataset.seaEco = String(settings.eco || settings.quality === "Eco");
  root.style.setProperty("--sea-opacity", settings.opacity + "%");
}

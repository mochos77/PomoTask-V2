export const scenes = [
  "Corriente",
  "Burbujas",
  "Ballenas",
  "Tormenta",
  "Interior",
  "Sonar",
  "Respiración",
];

export function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem("sea:" + key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function remember(key: string, value: string) {
  try {
    localStorage.setItem("sea:" + key, value);
  } catch {
    /* Private browsing */
  }
}

// Shape the existing brown-noise buffer, adding nonmusical calls and transients.
export function oceanBuffer(data: Float32Array, rate: number, scene: string) {
  const wave = 2 * Math.PI;
  const duration = data.length / rate;
  let bass = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const phase = (wave * t) / duration;
    const wind = 0.65 + 0.26 * Math.sin(phase * 3) + 0.09 * Math.cos(phase * 7);
    const white = Math.random() - 0.5;
    bass += 0.009 * (data[i] - bass);
    switch (scene) {
      case "Tormenta":
        data[i] =
          data[i] * wind +
          white * 0.19 +
          bass * 3 * Math.pow(0.5 + 0.5 * Math.sin(phase * 2), 12);
        break;
      case "Interior":
        data[i] =
          0.38 * data[i] +
          0.09 * Math.sin(wave * 58 * t) +
          0.04 * wind * Math.sin(wave * 116 * t);
        break;
      case "Respiración": {
        const breath = Math.sin(phase * 3);
        data[i] =
          0.27 * data[i] +
          (breath > 0 ? white * 0.42 : data[i] * 1.4) * breath * breath;
        break;
      }
      case "Corriente":
        data[i] *= 1.5 * wind;
        break;
      default:
        data[i] *= 0.6;
    }
  }
  const count =
    scene === "Burbujas"
      ? 63
      : scene === "Ballenas"
        ? 2
        : scene === "Sonar"
          ? 4
          : 0;
  for (let k = 0; k < count; k++) {
    const start = Math.floor(((k + 0.12) * data.length) / count);
    const whale = scene === "Ballenas",
      sonar = scene === "Sonar";
    const seconds = whale ? 4.9 : sonar ? 1.45 : 0.21;
    const hz = whale ? 120 + k * 53 : sonar ? 692 : 210 + Math.random() * 530;
    let angle = 0;
    for (let j = 0; j < rate * seconds; j++) {
      const t = j / rate,
        u = t / seconds;
      const pitch = whale
        ? 1 + 0.76 * Math.sin(u * 4) + 0.025 * Math.sin(30 * t)
        : sonar
          ? 1
          : 1 + 3 * t;
      angle += (wave * hz * pitch) / rate;
      const envelope = whale
        ? 0.19 * Math.sin(Math.PI * u) ** 2
        : 0.22 * Math.min(1, t * 90) * Math.exp(-6 * u);
      data[(start + j) % data.length] +=
        envelope * (Math.sin(angle) + (whale ? 0.24 * Math.sin(angle * 2) : 0));
    }
  }
  return scene === "Tormenta"
    ? 2600
    : scene === "Respiración"
      ? 1500
      : scene === "Burbujas" || scene === "Sonar"
        ? 1150
        : 480;
}

export function splash() {
  if (preference("fx", "off") !== "on" || !window.AudioContext) return;
  const ctx = new AudioContext();
  for (let i = 0; i < 4; i++) {
    const start = ctx.currentTime + i * 0.065;
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.setValueAtTime(280 + i * 47, start);
    tone.frequency.exponentialRampToValueAtTime(820, start + 0.14);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.035, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + 0.17);
  }
  window.setTimeout(() => void ctx.close(), 750);
}

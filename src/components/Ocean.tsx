import { getSea, subscribeSea, applySea } from "../lib/immersion";
import { useEffect, useRef } from "react";

const { sin, cos, PI } = Math;
const tau = PI * 2;
type Brush = CanvasRenderingContext2D;

// Contract the bell first. Each segment of a filament responds a little later.
function jelly(
  c: Brush,
  x: number,
  y: number,
  r: number,
  t: number,
  tilt: number,
  alpha: number,
) {
  const pulse = sin(t * 2.2);
  const width = 1 + 0.095 * pulse;
  c.save();
  c.translate(x, y + sin(t * 2.2 - 0.7) * r * 0.12);
  c.scale(r, r);
  c.rotate(tilt + 0.12 * sin(t * 0.47));
  c.globalAlpha = alpha;
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1.9);
  glow.addColorStop(0, "#a593ff72");
  glow.addColorStop(0.48, "#6deaff37");
  glow.addColorStop(1, "#58cfff00");
  c.fillStyle = glow;
  c.fillRect(-2, -2, 4, 4);
  c.lineCap = "round";
  for (let j = 0; j < 13; j++) {
    const root = (j - 6) * 0.14;
    const length = 2.2 + 1.6 * (0.5 + 0.5 * sin(j * 8));
    const veil = j % 3 === 1;
    const strand = c.createLinearGradient(0, 0, 0, length);
    strand.addColorStop(0, veil ? "#cbeeffa6" : "#95f9ffbf");
    strand.addColorStop(0.48, veil ? "#c8a3f685" : "#89b7f987");
    strand.addColorStop(1, "#90ebff00");
    c.strokeStyle = strand;
    c.lineWidth = veil ? 0.08 : 0.015;
    c.beginPath();
    for (let k = 0; k <= 54; k++) {
      const z = k / 54,
        depth = z * length;
      const current =
        sin(3.5 * depth - t * 1.65 + j * 0.4) * 0.15 +
        sin(depth * 1.9 - t * 0.9) * 0.36;
      const wave = veil ? 0.048 * sin(depth * 16 - t * 3 + j) : 0;
      c.lineTo(
        root * (width - 0.15 * z) + current * z + wave + z * 0.42,
        depth + 0.08,
      );
    }
    c.stroke();
  }
  c.scale(width, 1 - pulse * 0.105);
  const bell = c.createRadialGradient(-0.22, -0.52, 0.04, 0, 0, 1.08);
  bell.addColorStop(0, "#c7fffe99");
  bell.addColorStop(0.55, "#56dcff53");
  bell.addColorStop(0.86, "#ab93f78f");
  bell.addColorStop(1, "#b2fbffde");
  c.beginPath();
  c.moveTo(-1, 0.09);
  c.bezierCurveTo(-1, -1.25, 1, -1.25, 1, 0.09);
  for (let j = 0; j < 8; j++) {
    const a = 1 - j * 0.25;
    c.quadraticCurveTo(a - 0.125, 0.38, a - 0.25, 0.09);
  }
  c.fillStyle = bell;
  c.fill();
  c.strokeStyle = "#aeffffd9";
  c.lineWidth = 0.027;
  c.stroke();
  for (let i = -3; i <= 3; i++) {
    c.beginPath();
    c.moveTo(0, -0.89);
    c.quadraticCurveTo(i * 0.24, -0.7, i * 0.25, 0.09);
    c.strokeStyle = "#defaff69";
    c.lineWidth = 0.012;
    c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + t * 0.12;
    c.beginPath();
    c.ellipse(cos(a) * 0.21, -0.35 + sin(a) * 0.135, 0.16, 0.088, a, 0, tau);
    c.strokeStyle = "#c6fffec4";
    c.lineWidth = 0.035;
    c.stroke();
  }
  c.restore();
}

function shoal(c: Brush, w: number, h: number, t: number) {
  c.save();
  for (let i = 0; i < getSea().fish; i++) {
    const x = ((t / 49 + 0.27) % 1) * (w + 440) - 130 - i * 21;
    const y =
      h *
      (0.54 + 0.09 * sin(t * 0.19) + 0.042 * sin(i * 4.5) + 0.01 * sin(t + i));
    if (x < -28 || x > w + 28) continue;
    c.save();
    c.translate(x, y);
    c.rotate(0.09 * cos(t + i));
    c.scale(0.54 + 0.23 * sin(i * 21), 0.65);
    c.fillStyle = "#82d5e765";
    c.beginPath();
    c.moveTo(16, 0);
    c.quadraticCurveTo(4, -11, -12, 0);
    const tail = -22 + 4 * sin(t * 6 + i);
    c.lineTo(tail, -6);
    c.lineTo(tail + 2, 0);
    c.lineTo(tail, 6);
    c.lineTo(-12, 1);
    c.quadraticCurveTo(4, 10, 16, 0);
    c.fill();
    c.restore();
  }
  c.restore();
}

function reef(c: Brush, w: number, h: number, t: number) {
  for (const direction of [-1, 1]) {
    c.save();
    c.translate(direction === 1 ? 0 : w, h * 0.98);
    c.scale(direction, 1);
    for (let i = 0; i < 18; i++) {
      const x = i * Math.min(w * 0.006, 8),
        height = h * (0.1 + 0.15 * (0.5 + 0.5 * cos(i * 3.7)));
      const sway = 16 * sin(t * 0.63 + i * 0.43);
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(
        x - 15,
        -height * 0.35,
        x + 22 + sway,
        -height * 0.57,
        x + sway,
        -height,
      );
      c.bezierCurveTo(
        x + 39 + sway,
        -height * 0.57,
        x - 4,
        -height * 0.35,
        x + 10,
        0,
      );
      const blade = c.createLinearGradient(0, -height, 0, 0);
      blade.addColorStop(0, i % 4 ? "#5edccc88" : "#a892f69c");
      blade.addColorStop(1, "#05264000");
      c.fillStyle = blade;
      c.fill();
    }
    c.restore();
  }
}

function draw(
  c: Brush,
  w: number,
  h: number,
  t: number,
  dx: number,
  dy: number,
) {
  const mobile = w < 720;
  const settings = getSea();
  c.globalAlpha = settings.light / 100;
  c.clearRect(0, 0, w, h);
  const light = c.createLinearGradient(0, 0, 0, h * 0.77);
  light.addColorStop(0, "#aeffff1b");
  light.addColorStop(0.5, "#4fefff09");
  light.addColorStop(1, "#53dcff00");
  c.fillStyle = light;
  for (let i = 0; i < 11; i++) {
    const x = w * (0.31 + i * 0.038 + 0.012 * sin(t * 0.23 + i * 3)) + dx;
    const end = x + (x - w / 2) * 1.9 + 30 * sin(t * 0.33 + i * 0.56);
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 5 + (i % 4) * 4, 0);
    c.lineTo(end + w * 0.055, h * 0.78);
    c.lineTo(end, h * 0.78);
    c.fill();
  }
  c.globalAlpha = 1;
  shoal(c, w, h, t);
  reef(c, w, h, t);
  for (let i = 0; i < (mobile ? 50 : 98) + settings.bubbles; i++) {
    const bubble = i < settings.bubbles;
    const r = bubble ? 1.5 + (i % 7) * 0.61 : 0.5 + (i % 4) * 0.25;
    const y =
      h +
      9 -
      ((((i * 0.61803399) % 1) * (h + 18) +
        t * (bubble ? 16 + (i % 15) : 3 + (i % 6))) %
        (h + 18));
    const x =
      w * ((i * 0.754877 + 0.13) % 1) +
      12 * sin(t * 0.6 + i + y * 0.016) +
      dx * 0.4;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    if (bubble) {
      c.strokeStyle = "#a8faff72";
      c.lineWidth = 0.8;
      c.stroke();
      c.beginPath();
      c.arc(x, y, r * 0.68, 3.5, 4.88);
      c.strokeStyle = "#e4ffffdd";
      c.stroke();
    } else {
      c.fillStyle = "#bcfaff73";
      c.fill();
    }
  }
  const size = Math.min(w * 0.054, h * 0.064);
  if (settings.jelly >= 1)
    jelly(
      c,
      w * ((mobile ? 0.12 : 0.185) + 0.026 * sin(t * 0.24)) + dx,
      h * ((mobile ? 0.16 : 0.32) + 0.055 * cos(t * 0.32)) + dy,
      size,
      t,
      0.28,
      0.91,
    );
  if (settings.jelly >= 2)
    jelly(
      c,
      w * (0.84 + 0.04 * cos(t * 0.2)) + dx,
      h * ((mobile ? 0.55 : 0.42) + 0.06 * sin(t * 0.24)) + dy,
      size * 0.86,
      t * 0.85 + 3,
      -0.39,
      0.94,
    );
  if (settings.jelly >= 3)
    jelly(
      c,
      w * (0.72 + 0.08 * sin(t * 0.12)),
      h * (0.16 + 0.037 * cos(t * 0.43)),
      size * 0.46,
      t + 5,
      -0.18,
      0.51,
    );
  if (settings.jelly >= 5)
    jelly(
      c,
      w * 0.64,
      h * (0.68 + 0.05 * sin(t * 0.33)),
      size * 0.62,
      t + 2,
      -0.27,
      0.65,
    );
  if (settings.jelly >= 4)
    jelly(
      c,
      w * (0.29 + 0.03 * sin(t * 0.2)),
      h * (0.67 + 0.045 * cos(t * 0.23)),
      size * 0.47,
      t * 0.9,
      0.3,
      0.56,
    );
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    for (let x = 0; x <= w; x += 10)
      c.lineTo(
        x,
        h * 0.92 +
          sin(x * 0.025 + t * 0.67 + i) * 9 +
          sin(x * 0.013 - t * 0.45) * 13 +
          i * 3,
      );
    c.lineWidth = 1.2;
    c.strokeStyle = "#75faff12";
    c.stroke();
  }
}

export function Ocean() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = 0,
      time = 0,
      w = 0,
      h = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    let interval = 33,
      speed = 1;
    function tick(now: number) {
      if (now - last >= interval - 1) {
        time += speed * Math.min((now - last) / 1000, 0.1);
        last = now;
        x += (tx - x) * 0.045;
        y += (ty - y) * 0.045;
        draw(c!, w, h, time, x, y);
      }
      frame = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      if (
        document.hidden ||
        document.documentElement.dataset.design !== "submarino"
      )
        return;
      const s = getSea();
      const eco = s.eco || s.quality === "Eco";
      const high = !eco && s.quality === "Inmersiva";
      interval = 1000 / (eco ? 24 : high ? 60 : 30);
      speed = s.motion === "Bajo" ? 0.45 : s.motion === "Alto" ? 1.5 : 1;
      w = window.innerWidth;
      h = window.innerHeight;
      const ratio = Math.min(
        devicePixelRatio,
        eco ? 1 : high ? 2 : 1.5,
        Math.sqrt((eco ? 800000 : high ? 3600000 : 2200000) / (w * h)),
      );
      if (canvas!.width !== Math.round(w * ratio))
        canvas!.width = Math.round(w * ratio);
      if (canvas!.height !== Math.round(h * ratio))
        canvas!.height = Math.round(h * ratio);
      c!.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(c!, w, h, time, 0, 0);
      last = performance.now();
      if (!reduced.matches && s.motion !== "Desactivado")
        frame = requestAnimationFrame(tick);
    }
    function pointer(e: PointerEvent) {
      if (w > 0 && h > 0 && e.pointerType === "mouse") {
        tx = (e.clientX / w - 0.5) * 24;
        ty = (e.clientY / h - 0.5) * 14;
      }
    }
    applySea();
    const unsubscribe = subscribeSea(refresh);
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-design"],
    });
    window.addEventListener("resize", refresh);
    window.addEventListener("pointermove", pointer);
    document.addEventListener("visibilitychange", refresh);
    reduced.addEventListener("change", refresh);
    refresh();
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      window.removeEventListener("pointermove", pointer);
      document.removeEventListener("visibilitychange", refresh);
      reduced.removeEventListener("change", refresh);
    };
  }, []);
  return <canvas ref={ref} className="oceanLife" aria-hidden="true" />;
}

import { useEffect, useRef } from "react";
import { withAlpha, type ThemeEffect as Effect } from "./themes";

type Particle = { x: number; y: number; vx: number; vy: number; size: number; phase: number; spin: number; life: number };

/** Quante particelle per l'area del riquadro (al massimo `max`). */
function countFor(effect: Effect, area: number) {
  const density: Record<Effect, [number, number]> = {
    stelle: [5000, 140],
    scintille: [9000, 90],
    sakura: [26000, 40],
    neve: [9000, 110],
    braci: [14000, 70],
    aurora: [1, 4],
  };
  const [per, max] = density[effect];
  return effect === "aurora" ? 4 : Math.min(max, Math.round(area / per));
}

function spawn(effect: Effect, w: number, h: number, initial: boolean): Particle {
  const r = Math.random;
  switch (effect) {
    case "sakura":
      return { x: r() * w, y: initial ? r() * h : -20, vx: 0.25 + r() * 0.5, vy: 0.35 + r() * 0.55, size: 5 + r() * 6, phase: r() * Math.PI * 2, spin: (r() - 0.5) * 0.04, life: 0 };
    case "neve":
      return { x: r() * w, y: initial ? r() * h : -6, vx: 0, vy: 0.3 + r() * 0.9, size: 0.8 + r() * 2.4, phase: r() * Math.PI * 2, spin: 0, life: 0 };
    case "braci":
      return { x: r() * w, y: initial ? h * (0.4 + r() * 0.6) : h + 10, vx: (r() - 0.5) * 0.3, vy: -(0.35 + r() * 0.9), size: 1 + r() * 2.2, phase: r() * Math.PI * 2, spin: 0, life: r() };
    case "aurora":
      return { x: r() * w, y: r() * h * 0.7, vx: (r() - 0.5) * 0.25, vy: (r() - 0.5) * 0.12, size: Math.max(w, h) * (0.25 + r() * 0.2), phase: r() * Math.PI * 2, spin: 0, life: 0 };
    case "scintille":
      return { x: r() * w, y: r() * h, vx: (r() - 0.5) * 0.08, vy: -0.05 - r() * 0.12, size: 1.2 + r() * 2.4, phase: r() * Math.PI * 2, spin: 0, life: 0 };
    default:
      return { x: r() * w, y: r() * h, vx: 0, vy: 0, size: 0.4 + r() * 1.4, phase: r() * Math.PI * 2, spin: 0.6 + r() * 1.6, life: 0 };
  }
}

function draw(ctx: CanvasRenderingContext2D, effect: Effect, p: Particle, t: number, accent: string, accent2: string) {
  switch (effect) {
    case "stelle": {
      const a = 0.25 + 0.75 * Math.abs(Math.sin(p.phase + t * 0.0012 * p.spin));
      ctx.fillStyle = p.size > 1.4 ? withAlpha(accent, a) : `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "scintille": {
      const a = Math.max(0, Math.sin(p.phase + t * 0.002));
      const s = p.size * (1 + a);
      ctx.strokeStyle = withAlpha(accent, a);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - s * 2, p.y);
      ctx.lineTo(p.x + s * 2, p.y);
      ctx.moveTo(p.x, p.y - s * 2);
      ctx.lineTo(p.x, p.y + s * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s * 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "sakura": {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillStyle = withAlpha(accent, 0.75);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = withAlpha(accent2, 0.5);
      ctx.beginPath();
      ctx.ellipse(p.size * 0.3, 0, p.size * 0.45, p.size * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case "neve": {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + p.size / 5})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "braci": {
      const a = Math.max(0, 1 - p.life) * (0.6 + 0.4 * Math.sin(p.phase + t * 0.01));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 4);
      g.addColorStop(0, withAlpha(accent, a));
      g.addColorStop(1, withAlpha(accent2, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "aurora": {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      const color = p.phase > Math.PI ? accent : accent2;
      g.addColorStop(0, withAlpha(color, 0.32 + 0.1 * Math.sin(t * 0.0008 + p.phase)));
      g.addColorStop(1, withAlpha(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      break;
    }
  }
}

function move(effect: Effect, p: Particle, w: number, h: number, t: number) {
  switch (effect) {
    case "sakura":
      p.x += p.vx + Math.sin(t * 0.001 + p.phase) * 0.4;
      p.y += p.vy;
      p.phase += p.spin;
      return p.y < h + 20 && p.x < w + 20;
    case "neve":
      p.x += Math.sin(t * 0.0008 + p.phase) * 0.35;
      p.y += p.vy;
      return p.y < h + 6;
    case "braci":
      p.x += p.vx + Math.sin(t * 0.002 + p.phase) * 0.2;
      p.y += p.vy;
      p.life += 0.004;
      return p.life < 1 && p.y > -10;
    case "aurora":
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h * 0.8) p.vy *= -1;
      return true;
    case "scintille":
      p.x += p.vx;
      p.y += p.vy;
      return p.y > -10;
    default:
      return true;
  }
}

/**
 * Effetto animato del tema del profilo (stelle, petali, neve, braci, aurora, scintille) su un canvas
 * che riempie il contenitore. Si ferma fuori dallo schermo; con "movimento ridotto" resta immobile.
 */
export default function ThemeEffect({ effect, accent, accent2, className }: { effect: Effect; accent: string; accent2: string; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let frame = 0;
    let visible = true;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = Array.from({ length: countFor(effect, w * h) }, () => spawn(effect, w, h, true));
    };

    const render = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      if (effect === "aurora") ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reduced && !move(effect, p, w, h, t)) particles[i] = spawn(effect, w, h, false);
        draw(ctx, effect, particles[i], reduced ? 0 : t, accent, accent2);
      }
      ctx.globalCompositeOperation = "source-over";
    };

    const loop = (t: number) => {
      if (visible && !document.hidden) render(t);
      frame = requestAnimationFrame(loop);
    };

    resize();
    if (reduced) render(0);
    else frame = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) render(0);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    io.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
    };
  }, [effect, accent, accent2]);

  return <canvas ref={canvasRef} aria-hidden className={className ?? "pointer-events-none absolute inset-0 h-full w-full"} />;
}

import clsx from "clsx";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { numberFormat } from "./types";

/** I grafici di recharts misurano il DOM: si disegnano solo nel browser. */
export function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/** Numero che sale fino al valore (e anima anche gli aggiornamenti live). */
export function CountUp({ value, format = (v: number) => numberFormat.format(Math.round(v)), className }: { value: number; format?: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, { duration: 1, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    from.current = value;
    return () => controls.stop();
  }, [inView, reduced, value]);
  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      {format(shown)}
    </span>
  );
}

/** Pannello in vetro scuro, con titolo opzionale. */
export function Panel({ title, icon, extra, children, className }: { title?: string; icon?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={clsx("relative overflow-hidden rounded-3xl bg-white/[0.035] p-5 ring-1 ring-white/10 backdrop-blur-xl sm:p-6", className)}
    >
      {(title || extra) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && (
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-white/55">
              {icon && <span className="text-white/70">{icon}</span>}
              {title}
            </h2>
          )}
          {extra}
        </div>
      )}
      {children}
    </motion.section>
  );
}

/** Mini grafico ad area per le schede. */
export function Sparkline({ data, color }: { data: number[]; color: string }) {
  const mounted = useMounted();
  const id = useId().replace(/:/g, "");
  if (!mounted || data.length < 2) return <div className="h-12" />;
  return (
    <div className="h-12">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.map((v, i) => ({ i, v }))} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.45} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#spark-${id})`} isAnimationActive animationDuration={900} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Scheda di un numero chiave, con icona, variazione settimanale e mini grafico. */
export function KpiCard({
  label,
  value,
  icon,
  color,
  sub,
  delta,
  series,
  index = 0,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  color: string;
  sub?: ReactNode;
  delta?: number | null;
  series?: number[];
  index?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-3xl bg-white/[0.035] p-5 ring-1 ring-white/10 backdrop-blur-xl"
    >
      {/* Bagliore del colore della scheda al passaggio del mouse */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full opacity-25 blur-3xl transition-opacity duration-500 group-hover:opacity-60"
        style={{ backgroundColor: color }}
      />
      <div className="relative flex items-start justify-between gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-lg" style={{ backgroundImage: `linear-gradient(135deg, ${color}, ${color}88)` }}>
          {icon}
        </span>
        {typeof delta === "number" && (
          <span
            className={clsx(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
              delta >= 0 ? "bg-emerald-500/10 text-emerald-300 ring-emerald-400/25" : "bg-red-500/10 text-red-300 ring-red-400/25",
            )}
            title="Ultimi 7 giorni rispetto ai 7 precedenti"
          >
            {delta >= 0 ? <TrendingUp className="h-3 w-3" aria-hidden /> : <TrendingDown className="h-3 w-3" aria-hidden />}
            {delta > 0 ? "+" : ""}
            {delta}%
          </span>
        )}
      </div>
      <p className="relative mt-4 text-sm font-medium text-white/55">{label}</p>
      <p className="relative mt-1 font-display text-3xl font-bold text-white">
        <CountUp value={value} />
      </p>
      {sub && <p className="relative mt-1 text-xs text-white/45">{sub}</p>}
      {series && (
        <div className="relative -mx-5 -mb-5 mt-3">
          <Sparkline data={series} color={color} />
        </div>
      )}
    </motion.div>
  );
}

/** Indicatore circolare (CPU, RAM, disco…) con il valore al centro. */
export function Gauge({ value, label, sub, color, size = 132 }: { value: number; label: string; sub?: string; color: string; size?: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Arco di 270°: lascia aperto il fondo
  const arc = c * 0.75;
  const tone = clamped > 85 ? "#f87171" : clamped > 65 ? "#fbbf24" : color;
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="rotate-[135deg]" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} strokeDasharray={`${arc} ${c}`} strokeLinecap="round" />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${arc} ${c}`}
            initial={{ strokeDashoffset: arc }}
            animate={{ strokeDashoffset: arc - (arc * clamped) / 100 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            style={{ filter: `drop-shadow(0 0 6px ${tone}aa)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-white">
            <CountUp value={clamped} format={(v) => `${v.toFixed(0)}%`} />
          </span>
          {sub && <span className="mt-0.5 text-[11px] text-white/45">{sub}</span>}
        </div>
      </div>
      <p className="mt-1 text-sm font-semibold text-white/75">{label}</p>
    </div>
  );
}

/** Riga etichetta/valore delle schede informative. */
export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.06] py-2 text-sm last:border-0">
      <span className="text-white/50">{label}</span>
      <span className="truncate text-right font-medium text-white/90">{value}</span>
    </div>
  );
}

/** Puntino pulsante "in diretta". */
export function LiveDot({ ok = true }: { ok?: boolean }) {
  return (
    <span className="relative inline-flex h-2.5 w-2.5">
      {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
      <span className={clsx("relative inline-flex h-2.5 w-2.5 rounded-full", ok ? "bg-emerald-400" : "bg-red-400")} />
    </span>
  );
}

/** Stile comune dei tooltip di recharts. */
export const tooltipStyle = {
  contentStyle: { background: "rgba(13,15,23,0.95)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 14, color: "#fff", fontSize: 12, boxShadow: "0 20px 40px -20px #000" },
  labelStyle: { color: "rgba(255,255,255,0.6)", marginBottom: 4 },
  cursor: { stroke: "rgba(255,255,255,0.2)" },
};

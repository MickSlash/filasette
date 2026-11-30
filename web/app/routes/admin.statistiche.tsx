import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useFetcher, useLoaderData, useRevalidator } from "@remix-run/react";
import {
  Activity,
  BookmarkPlus,
  Clapperboard,
  Cpu,
  Database,
  Eye,
  Gauge as GaugeIcon,
  HardDrive,
  Heart,
  MemoryStick,
  MessageSquareText,
  RefreshCw,
  Server,
  Timer,
  TrendingUp,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import AdminHeader, { AdminShell, KIND_LABEL } from "~/components/admin/AdminHeader";
import { formatBytes, formatDuration, numberFormat, weekDelta, type Live, type Overview } from "~/components/admin/stats/types";
import { CountUp, Gauge, InfoRow, KpiCard, LiveDot, Panel, tooltipStyle, useMounted } from "~/components/admin/stats/widgets";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Statistiche | Admin Filasette" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const response = await apiFetch("admin/stats/", { token, timeoutMs: 20000 });
  if (!response.ok) throw new Response("Statistiche non disponibili.", { status: response.status });
  return json({ stats: (await response.json()) as Overview });
}

const COLORS = { indigo: "#7b61ff", violet: "#8b5cf6", cyan: "#06b5d4", pink: "#ec4899", amber: "#f59e0b", emerald: "#10b981" };
const KIND_COLORS: Record<string, string> = { film: COLORS.indigo, anime: COLORS.pink, serietv: COLORS.cyan };
const POLL_MS = 3000;

const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
const clock = (t: number) => new Date(t * 1000).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const hourMin = (t: number) => new Date(t * 1000).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

/** Dati live del server: chiede /admin/stats-live ogni 3 secondi (solo con la scheda visibile). */
function useLive() {
  const fetcher = useFetcher<{ ok: boolean; data?: Live }>();
  useEffect(() => {
    const load = () => document.visibilityState === "visible" && fetcher.load("/admin/stats-live");
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { live: fetcher.data?.ok ? fetcher.data.data : undefined, ok: fetcher.data?.ok ?? true };
}

function TrafficChart({ data }: { data: Overview["visite"] }) {
  const mounted = useMounted();
  if (!mounted) return <div className="h-72" />;
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.map((d) => ({ ...d, label: shortDay(d.giorno) }))} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="visite" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.indigo} stopOpacity={0.55} />
              <stop offset="100%" stopColor={COLORS.indigo} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="visitatori" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.cyan} stopOpacity={0.4} />
              <stop offset="100%" stopColor={COLORS.cyan} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipStyle} />
          <Area type="monotone" dataKey="visite" name="Pagine viste" stroke={COLORS.indigo} strokeWidth={2.5} fill="url(#visite)" animationDuration={1200} />
          <Area type="monotone" dataKey="visitatori" name="Visitatori unici" stroke={COLORS.cyan} strokeWidth={2.5} fill="url(#visitatori)" animationDuration={1400} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function DailyBars({ data, color, name }: { data: { giorno: string; valore: number }[]; color: string; name: string }) {
  const mounted = useMounted();
  if (!mounted) return <div className="h-48" />;
  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.map((d) => ({ ...d, label: shortDay(d.giorno) }))} margin={{ top: 6, right: 4, bottom: 0, left: -22 }}>
          <defs>
            <linearGradient id={`bar-${name}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} />
              <stop offset="100%" stopColor={color} stopOpacity={0.35} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={28} />
          <YAxis allowDecimals={false} tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
          <Bar dataKey="valore" name={name} fill={`url(#bar-${name})`} radius={[6, 6, 2, 2]} animationDuration={900} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function CatalogDonut({ catalog }: { catalog: Overview["catalogo"] }) {
  const mounted = useMounted();
  const total = catalog.reduce((s, c) => s + c.pubblicati + c.bozze, 0);
  const data = catalog.map((c) => ({ name: KIND_LABEL[c.tipo], value: c.pubblicati + c.bozze, color: KIND_COLORS[c.tipo] }));
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" innerRadius="68%" outerRadius="100%" paddingAngle={3} stroke="none" animationDuration={1000}>
                {data.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
              <Tooltip {...tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-3xl font-bold text-white">
            <CountUp value={total} />
          </span>
          <span className="text-xs text-white/45">titoli</span>
        </div>
      </div>
      <ul className="w-full space-y-3">
        {catalog.map((c) => (
          <li key={c.tipo}>
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-semibold text-white">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: KIND_COLORS[c.tipo] }} />
                {KIND_LABEL[c.tipo]}
              </span>
              <span className="tabular-nums text-white/70">{numberFormat.format(c.pubblicati)}</span>
            </div>
            <p className="mt-0.5 pl-[18px] text-xs text-white/40">
              {c.bozze > 0 && `${c.bozze} bozze · `}
              {c.episodi > 0 ? `${numberFormat.format(c.episodi)} episodi` : "film singoli"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LiveCharts({ live }: { live: Live }) {
  const mounted = useMounted();
  const samples = live.campioni.map((s) => ({
    t: s.t,
    cpu: Math.round(s.cpu * 10) / 10,
    ram: s.ram_totale ? Math.round((s.ram_usata / s.ram_totale) * 1000) / 10 : 0,
    api: Math.round((s.ram_processo / 1048576) * 10) / 10,
  }));
  const minutes = live.traffico.minuti.map((m) => ({ ...m, label: hourMin(m.t) }));
  if (!mounted) return <div className="h-56" />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-semibold text-white/50">CPU e RAM del server · ultimi 3 minuti</p>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={samples} margin={{ top: 6, right: 6, bottom: 0, left: -22 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="t" tickFormatter={clock} tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={40} />
              <YAxis domain={[0, 100]} unit="%" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} labelFormatter={(t) => clock(Number(t))} />
              <Line type="monotone" dataKey="cpu" name="CPU %" stroke={COLORS.violet} strokeWidth={2.5} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="ram" name="RAM %" stroke={COLORS.cyan} strokeWidth={2.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-white/50">Richieste alle API al minuto · ultima ora</p>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={minutes} margin={{ top: 6, right: 6, bottom: 0, left: -22 }}>
              <defs>
                <linearGradient id="req" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS.emerald} />
                  <stop offset="100%" stopColor={COLORS.emerald} stopOpacity={0.3} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={36} />
              <YAxis allowDecimals={false} tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
              <Bar dataKey="richieste" name="Richieste" fill="url(#req)" radius={[4, 4, 1, 1]} isAnimationActive={false} />
              <Bar dataKey="errori" name="Errori" fill="#f87171" radius={[4, 4, 1, 1]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function ServerPanel({ live, ok }: { live?: Live; ok: boolean }) {
  const last = live?.campioni.at(-1);
  const ramPct = last && last.ram_totale ? (last.ram_usata / last.ram_totale) * 100 : 0;
  const disk = live?.server;
  const diskPct = disk && disk.disco_totale ? ((disk.disco_totale - disk.disco_libero) / disk.disco_totale) * 100 : 0;
  const t = live?.traffico;
  const errorRate = t && t.richieste_totali ? (t.errori_totali / t.richieste_totali) * 100 : 0;

  return (
    <Panel
      title="Server in diretta"
      icon={<Server className="h-4 w-4" aria-hidden />}
      extra={
        <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/70 ring-1 ring-inset ring-white/10">
          <LiveDot ok={ok && Boolean(live)} />
          {live ? `Aggiornato alle ${clock(last?.t ?? Date.now() / 1000)}` : ok ? "Connessione…" : "API non raggiungibili"}
        </span>
      }
      className="lg:col-span-3"
    >
      {!live ? (
        <div className="flex h-48 items-center justify-center text-sm text-white/45">
          <RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          Lettura delle risorse del server…
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Gauge value={last?.cpu ?? 0} label="CPU sistema" sub={`${live.server.cpu_core} core`} color={COLORS.violet} />
            <Gauge value={ramPct} label="RAM sistema" sub={`${formatBytes(last?.ram_usata)} / ${formatBytes(last?.ram_totale)}`} color={COLORS.cyan} />
            <Gauge value={Math.min(100, (last?.cpu_processo ?? 0) / Math.max(1, live.server.cpu_core))} label="CPU delle API" sub={`RAM ${formatBytes(last?.ram_processo)}`} color={COLORS.emerald} />
            <Gauge value={diskPct} label="Disco" sub={`${formatBytes(disk?.disco_libero)} liberi`} color={COLORS.amber} />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { icon: <Zap className="h-4 w-4" />, label: "Richieste dall'avvio", value: numberFormat.format(t?.richieste_totali ?? 0) },
              { icon: <Timer className="h-4 w-4" />, label: "Latenza media · p95", value: `${t?.latenza_media_ms ?? 0} · ${t?.latenza_p95_ms ?? 0} ms` },
              { icon: <Activity className="h-4 w-4" />, label: "Errori 5xx", value: `${t?.errori_totali ?? 0} (${errorRate.toFixed(2)}%)` },
              { icon: <GaugeIcon className="h-4 w-4" />, label: "API attive da", value: formatDuration(t?.avviato_da_secs ?? 0) },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-black/25 p-4 ring-1 ring-inset ring-white/[0.06]">
                <p className="flex items-center gap-1.5 text-xs text-white/45">
                  {item.icon}
                  {item.label}
                </p>
                <p className="mt-1.5 font-display text-lg font-bold text-white">{item.value}</p>
              </div>
            ))}
          </div>

          <LiveCharts live={live} />

          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/45">
                <Cpu className="h-3.5 w-3.5" aria-hidden />
                Macchina
              </p>
              <InfoRow label="Host" value={live.server.host || "—"} />
              <InfoRow label="Sistema" value={live.server.sistema || "—"} />
              <InfoRow label="Processore" value={<span title={live.server.cpu_modello}>{live.server.cpu_modello || "—"}</span>} />
              <InfoRow label="Acceso da" value={formatDuration(live.server.avvio_sistema_secs)} />
            </div>
            <div>
              <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/45">
                <Database className="h-3.5 w-3.5" aria-hidden />
                PostgreSQL
              </p>
              <InfoRow label="Connessioni" value={`${live.postgres.connessioni} (${live.postgres.inattive} libere)`} />
              <InfoRow label="Pagine viste oggi" value={numberFormat.format(live.oggi.visite)} />
              <InfoRow label="Visitatori oggi" value={numberFormat.format(live.oggi.visitatori)} />
            </div>
            <div>
              <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/45">
                <MemoryStick className="h-3.5 w-3.5" aria-hidden />
                Redis {live.redis.versione && <span className="font-normal normal-case tracking-normal text-white/35">v{live.redis.versione}</span>}
              </p>
              <InfoRow label="Memoria" value={formatBytes(live.redis.memoria)} />
              <InfoRow label="Chiavi" value={numberFormat.format(live.redis.chiavi)} />
              <InfoRow label="Cache hit" value={live.redis.hit_rate != null ? `${live.redis.hit_rate.toFixed(1)}%` : "—"} />
              <InfoRow label="Client" value={live.redis.client ?? "—"} />
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

export default function AdminStats() {
  const { stats } = useLoaderData<typeof loader>();
  const { live, ok } = useLive();
  const revalidator = useRevalidator();

  // I numeri generali si aggiornano da soli ogni minuto
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === "visible" && revalidator.revalidate(), 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visits = stats.visite.map((v) => v.visite);
  const visitors = stats.visite.map((v) => v.visitatori);
  const newUsers = stats.utenti.nuovi_per_giorno.map((d) => d.valore);
  const comments = stats.commenti.per_giorno.map((d) => d.valore);
  const today = stats.visite.at(-1);
  const published = stats.catalogo.reduce((s, c) => s + c.pubblicati, 0);
  const episodes = stats.catalogo.reduce((s, c) => s + c.episodi, 0);
  const maxTop = useMemo(() => Math.max(1, ...stats.pagine_top.map((p) => p.visite)), [stats.pagine_top]);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

  return (
    <AdminShell>
      {/* Bagliori di sfondo */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-40 top-20 h-[32rem] w-[32rem] rounded-full bg-indigo-600/20 blur-[120px]" />
        <div className="absolute -right-32 top-[40%] h-[28rem] w-[28rem] rounded-full bg-fuchsia-600/15 blur-[120px]" />
        <div className="absolute bottom-0 left-1/3 h-[24rem] w-[24rem] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <AdminHeader
        title="Statistiche"
        description={`Utenti, visite, catalogo e salute del server. Dati generali aggiornati alle ${new Date(stats.generato).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}.`}
        actions={
          <button
            type="button"
            onClick={() => revalidator.revalidate()}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.14]"
          >
            <RefreshCw className={revalidator.state !== "idle" ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
            Aggiorna
          </button>
        }
      />

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard index={0} label="Pagine viste oggi" value={live?.oggi.visite ?? today?.visite ?? 0} icon={<Eye className="h-5 w-5" />} color={COLORS.indigo} delta={weekDelta(visits)} series={visits} sub={`${numberFormat.format(sum(visits))} negli ultimi 30 giorni`} />
        <KpiCard index={1} label="Visitatori unici oggi" value={live?.oggi.visitatori ?? today?.visitatori ?? 0} icon={<TrendingUp className="h-5 w-5" />} color={COLORS.cyan} delta={weekDelta(visitors)} series={visitors} sub="Impronta anonima, senza IP salvati" />
        <KpiCard index={2} label="Utenti" value={stats.utenti.totali} icon={<Users className="h-5 w-5" />} color={COLORS.violet} delta={weekDelta(newUsers)} series={newUsers} sub={`${stats.utenti.attivi_7g} attivi in 7 giorni · ${stats.utenti.staff} staff`} />
        <KpiCard index={3} label="Commenti" value={stats.commenti.totali} icon={<MessageSquareText className="h-5 w-5" />} color={COLORS.pink} delta={weekDelta(comments)} series={comments} sub={`${sum(comments)} negli ultimi 30 giorni`} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { icon: <Clapperboard className="h-4 w-4" />, label: "Titoli pubblicati", value: published, color: COLORS.indigo },
          { icon: <HardDrive className="h-4 w-4" />, label: "Episodi · link video", value: episodes, extra: `${numberFormat.format(stats.link_video)} link`, color: COLORS.cyan },
          { icon: <Heart className="h-4 w-4" />, label: "Preferiti", value: stats.liste.preferiti, extra: `${stats.liste.da_guardare} da guardare`, color: COLORS.pink },
          { icon: <UserPlus className="h-4 w-4" />, label: "Amicizie", value: stats.liste.amicizie, extra: stats.utenti.sospesi ? `${stats.utenti.sospesi} sospesi` : undefined, color: COLORS.emerald },
        ].map((m) => (
          <div key={m.label} className="flex items-center gap-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/10">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: `${m.color}33`, color: m.color }}>
              {m.icon}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-white/50">{m.label}</p>
              <p className="font-display text-xl font-bold text-white">
                <CountUp value={m.value} />
                {m.extra && <span className="ml-2 font-sans text-xs font-medium text-white/40">{m.extra}</span>}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel
          title="Traffico del sito · 30 giorni"
          icon={<Activity className="h-4 w-4" aria-hidden />}
          className="lg:col-span-2"
          extra={
            <div className="flex gap-4 text-xs text-white/60">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.indigo }} />
                Pagine viste
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.cyan }} />
                Visitatori unici
              </span>
            </div>
          }
        >
          <TrafficChart data={stats.visite} />
        </Panel>
        <Panel title="Catalogo" icon={<Clapperboard className="h-4 w-4" aria-hidden />}>
          <CatalogDonut catalog={stats.catalogo} />
        </Panel>

        <ServerPanel live={live} ok={ok} />

        <Panel title="Nuovi utenti · 30 giorni" icon={<UserPlus className="h-4 w-4" aria-hidden />} className="lg:col-span-1">
          <DailyBars data={stats.utenti.nuovi_per_giorno} color={COLORS.violet} name="Nuovi utenti" />
        </Panel>
        <Panel title="Commenti · 30 giorni" icon={<MessageSquareText className="h-4 w-4" aria-hidden />} className="lg:col-span-2">
          <DailyBars data={stats.commenti.per_giorno} color={COLORS.pink} name="Commenti" />
        </Panel>

        <Panel title="Pagine più viste · 7 giorni" icon={<Eye className="h-4 w-4" aria-hidden />} className="lg:col-span-2">
          {stats.pagine_top.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/45">Ancora nessuna visita registrata.</p>
          ) : (
            <ol className="space-y-2.5">
              {stats.pagine_top.map((p, i) => (
                <li key={p.percorso} className="flex items-center gap-3">
                  <span className="w-5 text-right font-display text-sm font-bold text-white/35">{i + 1}</span>
                  {p.immagine ? (
                    <img src={p.immagine} alt="" loading="lazy" className="h-11 w-8 shrink-0 rounded-md object-cover ring-1 ring-white/10" />
                  ) : (
                    <span className="flex h-11 w-8 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-white/40">
                      <Eye className="h-3.5 w-3.5" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link to={p.percorso} className="truncate text-sm font-semibold text-white hover:text-primary">
                        {p.titolo ?? p.percorso}
                      </Link>
                      <span className="shrink-0 text-xs tabular-nums text-white/60">{numberFormat.format(p.visite)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full transition-[width] duration-1000"
                        style={{ width: `${(p.visite / maxTop) * 100}%`, backgroundImage: `linear-gradient(90deg, ${COLORS.indigo}, ${COLORS.violet})` }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel title="Più commentati" icon={<MessageSquareText className="h-4 w-4" aria-hidden />}>
          {stats.piu_commentati.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/45">Ancora nessun commento.</p>
          ) : (
            <ul className="space-y-3">
              {stats.piu_commentati.map((t) => (
                <li key={t.url}>
                  <Link to={t.url} className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/[0.04]">
                    {t.immagine && <img src={t.immagine} alt="" loading="lazy" className="h-12 w-9 rounded-md object-cover" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{t.titolo}</span>
                      <span className="text-xs text-white/45">{KIND_LABEL[t.tipo]}</span>
                    </span>
                    <span className="rounded-full bg-pink-500/15 px-2.5 py-0.5 text-xs font-semibold text-pink-300">{t.commenti}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Ultimi iscritti" icon={<Users className="h-4 w-4" aria-hidden />}>
          <ul className="space-y-2">
            {stats.ultimi_iscritti.map((u) => (
              <li key={u.user}>
                <Link to={`/utente/${encodeURIComponent(u.user)}`} className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/[0.04]">
                  {u.avatar && <img src={u.avatar} alt="" loading="lazy" className="h-9 w-9 rounded-xl object-cover" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{u.user}</span>
                  {u.staff && <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-primary">staff</span>}
                  <span className="shrink-0 text-xs text-white/40">{new Date(u.iscritto).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Ultimi commenti" icon={<BookmarkPlus className="h-4 w-4" aria-hidden />} className="lg:col-span-2">
          {stats.ultimi_commenti.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/45">Ancora nessun commento.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {stats.ultimi_commenti.map((c) => (
                <li key={`${c.tipo}-${c.id}`} className="rounded-2xl bg-black/20 p-3.5 ring-1 ring-inset ring-white/[0.06]">
                  <p className="flex items-baseline justify-between gap-2 text-xs text-white/45">
                    <Link to={`/utente/${encodeURIComponent(c.user)}`} className="font-semibold text-white/80 hover:text-white">
                      {c.user}
                    </Link>
                    <span>{new Date(c.data).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </p>
                  <Link to={`${c.url}#commenti`} className="mt-1 block truncate text-sm font-semibold text-white hover:text-primary">
                    {c.titolo}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-sm text-white/60">{c.testo}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <p className="mt-8 flex items-center gap-2 text-xs text-white/35">
        <Database className="h-3.5 w-3.5" aria-hidden />
        PostgreSQL {stats.database.versione.split(" ")[0]} · database da {formatBytes(stats.database.dimensione)}
      </p>
    </AdminShell>
  );
}

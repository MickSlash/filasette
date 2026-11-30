import { json, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useFetcher, useLoaderData, useNavigation } from "@remix-run/react";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Loader2, Lock, MessageSquareOff, Search, ShieldCheck, Trash2, Unlock } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import AdminHeader, { AdminShell } from "~/components/admin/AdminHeader";
import BadgeMedal from "~/components/badges/BadgeMedal";
import { ASSIGNABLE_SPECIALS, badgeInfo } from "~/components/badges/badges";
import { inputClass } from "~/components/auth/Field";
import { focusRing } from "~/components/detail/DetailActions";
import { callApi, failure, type ActionResult } from "~/utils/adminApi.server";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Utenti | Admin Filasette" }, { name: "robots", content: "noindex" }];

type UserRow = {
  id: number;
  username: string;
  email: string;
  is_staff: boolean;
  attivo: boolean;
  avatar: string | null;
  registrato: string;
  ultimo_accesso: string | null;
  commenti: number;
  visioni: number;
  sospeso: boolean;
  sospeso_fino: string | null;
  motivo_sospensione: string | null;
  segnali: string[];
  badge_speciali: string[];
  sfondo_video: string | null;
};

type Deletion = { username: string; voci: { voce: string; righe: number }[]; immagini: number };

const FILTERS = [
  { value: "tutti", label: "Tutti" },
  { value: "sospetti", label: "Sospetti" },
  { value: "sospesi", label: "Sospesi" },
  { value: "bloccati", label: "Bloccati" },
  { value: "staff", label: "Staff" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const SUSPENSIONS = [
  { value: "1", label: "1 giorno" },
  { value: "7", label: "7 giorni" },
  { value: "30", label: "30 giorni" },
  { value: "0", label: "Senza scadenza" },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const filterParam = url.searchParams.get("filtro");
  const filter: Filter = FILTERS.some((f) => f.value === filterParam) ? (filterParam as Filter) : "tutti";
  const page = Math.max(1, Number(url.searchParams.get("pagina")) || 1);
  const search = new URLSearchParams({ filtro: filter, pagina: String(page), ...(q ? { q } : {}) });
  const response = await apiFetch(`admin/utenti/?${search}`, { token });
  const data = response.ok
    ? ((await response.json()) as { totale: number; pagina: number; pagine: number; results: UserRow[] })
    : { totale: 0, pagina: 1, pagine: 0, results: [] };
  return json({ q, filter, ...data, error: response.ok ? null : `Utenti non disponibili (${response.status}).` });
}

type UsersActionResult = ActionResult & { deletion?: Deletion };

export async function action({ request }: ActionFunctionArgs) {
  const { token } = await requireStaff(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return failure({ intent, message: "Utente non valido." });
  const base = `admin/utenti/${id}/`;
  const send = (path: string, method: string, body?: Record<string, unknown>) =>
    callApi(
      path,
      { method, token, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) },
      intent,
    );

  let result: Awaited<ReturnType<typeof send>>;
  switch (intent) {
    case "SUSPEND":
      result = await send(`${base}sospensione/`, "POST", { giorni: Number(form.get("giorni")) || 0, motivo: String(form.get("motivo") ?? "") });
      break;
    case "UNSUSPEND":
      result = await send(`${base}sospensione/`, "DELETE");
      break;
    case "BLOCK":
    case "UNBLOCK":
      result = await send(`${base}accesso/`, "POST", { attivo: intent === "UNBLOCK" });
      break;
    case "PREVIEW":
      result = await send(`${base}eliminazione/`, "GET");
      break;
    case "DELETE":
      result = await send(`${base}elimina/`, "POST", { conferma: String(form.get("conferma") ?? "") });
      break;
    case "VIDEO_REMOVE":
      result = await send(`${base}sfondo-video/`, "DELETE");
      break;
    case "SPECIAL":
      result = await send(`${base}badge/`, "POST", { badge: String(form.get("badge") ?? ""), attivo: form.get("attivo") === "true" });
      break;
    default:
      return failure({ intent, message: "Operazione non valida." });
  }
  if (result.error) return failure(result.error);
  const deletion = intent === "PREVIEW" || intent === "DELETE" ? ((await result.response!.json()) as Deletion) : undefined;
  return json<UsersActionResult>({ ok: true, intent, deletion });
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const formatDate = (value: string) => dateFormat.format(new Date(value));
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("it-IT")} ${n === 1 ? one : many}`;

const SUCCESS: Record<string, string> = {
  SUSPEND: "Utente sospeso dai commenti",
  UNSUSPEND: "Sospensione tolta",
  BLOCK: "Accesso bloccato",
  UNBLOCK: "Accesso sbloccato",
  DELETE: "Account eliminato",
};

const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
const actionButton = clsx(
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold text-white transition-colors hover:border-white/25 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50",
  focusRing,
);
const dangerSolid = clsx(
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-500 font-semibold text-white transition-[background-color,transform] hover:bg-red-500/90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
  focusRing,
);
const dangerButton = clsx(
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 px-4 text-sm font-semibold text-red-200 transition-colors hover:border-red-400/50 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50",
  focusRing,
);

function StatusChips({ user }: { user: UserRow }) {
  return (
    <>
      {user.is_staff && (
        <span className={clsx(chip, "bg-white/10 text-white/80")}>
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          Staff
        </span>
      )}
      {!user.attivo && (
        <span className={clsx(chip, "bg-red-500/15 text-red-200")}>
          <Lock className="h-3.5 w-3.5" aria-hidden />
          Accesso bloccato
        </span>
      )}
      {user.sospeso && (
        <span className={clsx(chip, "bg-amber-400/15 text-amber-200")}>
          <MessageSquareOff className="h-3.5 w-3.5" aria-hidden />
          {user.sospeso_fino ? `Sospeso fino al ${formatDate(user.sospeso_fino)}` : "Sospeso"}
        </span>
      )}
    </>
  );
}

/** Sfondo video dei commenti dell'utente: lo staff lo vede e lo può togliere. */
function VideoModeration({ user }: { user: UserRow }) {
  const fetcher = useFetcher<UsersActionResult>();
  const busy = fetcher.state !== "idle";
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (!fetcher.data.ok) toast.error("Sfondo video non tolto", { description: fetcher.data.message });
  }, [fetcher.state, fetcher.data]);
  const removed = fetcher.state === "idle" && fetcher.data?.ok;
  if (removed) {
    return (
      <p role="status" className="border-t border-line bg-white/[0.02] px-4 py-5 text-sm text-white/60 sm:px-5">
        Sfondo video tolto.
      </p>
    );
  }
  if (!user.sfondo_video) return null;
  return (
    <section className="flex flex-col gap-4 border-t border-line bg-white/[0.02] px-4 py-5 sm:flex-row sm:items-center sm:px-5">
      <video src={user.sfondo_video} muted loop playsInline autoPlay aria-label={`Sfondo video di ${user.username}`} className="aspect-video w-full max-w-[220px] rounded-lg object-cover ring-1 ring-white/10" />
      <div>
        <h3 className="text-sm font-semibold text-white">Sfondo video dei commenti</h3>
        <p className="mt-1 text-sm text-white/55">Se non è adatto, toglierlo cancella anche il file.</p>
        <button type="button" disabled={busy} onClick={() => fetcher.submit({ intent: "VIDEO_REMOVE", id: String(user.id) }, { method: "post" })} className={clsx(dangerButton, "mt-3")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
          Togli lo sfondo video
        </button>
      </div>
    </section>
  );
}

/** Badge speciali assegnati a mano: valgono anche per lo staff. */
function SpecialBadges({ user }: { user: UserRow }) {
  const fetcher = useFetcher<UsersActionResult>();
  const pendingBadge = fetcher.state !== "idle" ? String(fetcher.formData?.get("badge") ?? "") : null;
  const pendingOn = fetcher.formData?.get("attivo") === "true";

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (!fetcher.data.ok) toast.error("Badge non aggiornato", { description: fetcher.data.message });
  }, [fetcher.state, fetcher.data]);

  return (
    <section>
      <h3 className="text-sm font-semibold text-white">Badge speciali</h3>
      <p className="mt-1 text-sm text-white/55">Compaiono sul profilo e si possono mettere in vetrina.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {ASSIGNABLE_SPECIALS.map((key) => {
          const on = pendingBadge === key ? pendingOn : user.badge_speciali.includes(key);
          const name = badgeInfo(key)?.name ?? key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              disabled={fetcher.state !== "idle"}
              onClick={() => fetcher.submit({ intent: "SPECIAL", id: String(user.id), badge: key, attivo: String(!on) }, { method: "post" })}
              className={clsx(actionButton, "pl-2", on && "border-white/40 bg-white/[0.1]")}
            >
              <BadgeMedal badge={key} tier={0} locked={!on} size={26} decorative />
              {name}
              {on && <Check className="h-4 w-4" aria-hidden />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Pannello delle azioni di un utente: sospensione, accesso, eliminazione. */
function UserActions({ user }: { user: UserRow }) {
  const fetcher = useFetcher<UsersActionResult>();
  const [days, setDays] = useState("7");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const busy = fetcher.state !== "idle";
  const pending = busy ? String(fetcher.formData?.get("intent") ?? "") : "";
  const preview = fetcher.data?.ok && fetcher.data.intent === "PREVIEW" ? fetcher.data.deletion : undefined;
  const [deletion, setDeletion] = useState<Deletion | undefined>();

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    const { ok, intent, message, fields } = fetcher.data;
    if (ok && intent === "PREVIEW") setDeletion(preview);
    else if (ok && intent && SUCCESS[intent]) toast.success(SUCCESS[intent], { description: intent === "DELETE" ? user.username : undefined });
    else if (!ok) toast.error("Operazione non riuscita", { description: fields?.conferma?.[0] ?? fields?.giorni?.[0] ?? message });
  }, [fetcher.state, fetcher.data, preview, user.username]);

  const submit = (intent: string, extra: Record<string, string> = {}) => fetcher.submit({ intent, id: String(user.id), ...extra }, { method: "post" });
  const spinner = (intent: string) => pending === intent && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;

  return (
    <div className="grid gap-6 border-t border-line bg-white/[0.02] px-4 py-5 sm:px-5 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-white/[0.06]">
      <section className="lg:pr-6">
        <h3 className="text-sm font-semibold text-white">Commenti</h3>
        {user.sospeso ? (
          <>
            <p className="mt-1 text-sm text-white/55">
              Non può commentare né segnalare
              {user.sospeso_fino ? ` fino al ${dateTimeFormat.format(new Date(user.sospeso_fino))}` : ", senza scadenza"}.
              {user.motivo_sospensione && ` Motivo: ${user.motivo_sospensione}`}
            </p>
            <button type="button" disabled={busy} onClick={() => submit("UNSUSPEND")} className={clsx(actionButton, "mt-4")}>
              {spinner("UNSUSPEND")}
              Togli la sospensione
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-white/55">Può ancora entrare e guardare, ma non commentare né segnalare.</p>
            <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Durata della sospensione">
              {SUSPENSIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={days === option.value}
                  onClick={() => setDays(option.value)}
                  className={clsx(
                    "h-8 rounded-full px-3 text-[13px] font-semibold transition-colors",
                    focusRing,
                    days === option.value ? "bg-white text-ink" : "bg-white/[0.06] text-white/65 hover:text-white",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="sr-only">Motivo della sospensione</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
                placeholder="Motivo (lo vede l'utente)"
                className={clsx(inputClass, "h-10 text-sm")}
              />
            </label>
            <button type="button" disabled={busy} onClick={() => submit("SUSPEND", { giorni: days, motivo: reason })} className={clsx(actionButton, "mt-3")}>
              {spinner("SUSPEND") || <MessageSquareOff className="h-4 w-4" aria-hidden />}
              Sospendi dai commenti
            </button>
          </>
        )}
      </section>

      <section className="lg:px-6">
        <h3 className="text-sm font-semibold text-white">Accesso</h3>
        <p className="mt-1 text-sm text-white/55">
          {user.attivo
            ? "Bloccando l'accesso l'utente viene disconnesso ovunque e non può più entrare. Si può annullare."
            : "L'utente non può entrare e il profilo pubblico non si vede. I suoi dati sono ancora tutti qui."}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => submit(user.attivo ? "BLOCK" : "UNBLOCK")}
          className={clsx(user.attivo ? dangerButton : actionButton, "mt-4")}
        >
          {spinner(user.attivo ? "BLOCK" : "UNBLOCK") || (user.attivo ? <Lock className="h-4 w-4" aria-hidden /> : <Unlock className="h-4 w-4" aria-hidden />)}
          {user.attivo ? "Blocca l'accesso" : "Sblocca l'accesso"}
        </button>
      </section>

      <section className="lg:pl-6">
        <h3 className="text-sm font-semibold text-white">Eliminazione</h3>
        {!deletion ? (
          <>
            <p className="mt-1 text-sm text-white/55">Cancella l'account e tutto ciò che è suo, immagini comprese. Non si può annullare.</p>
            <button type="button" disabled={busy} onClick={() => submit("PREVIEW")} className={clsx(dangerButton, "mt-4")}>
              {spinner("PREVIEW") || <Trash2 className="h-4 w-4" aria-hidden />}
              Elimina l'account…
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit("DELETE", { conferma: confirm });
            }}
          >
            <p className="mt-1 text-sm text-white/55">Verranno cancellati definitivamente:</p>
            <ul className="mt-2 space-y-1 text-sm tabular-nums">
              {deletion.voci.map((item) => (
                <li key={item.voce} className="flex justify-between gap-4">
                  <span className="text-white/75">{item.voce}</span>
                  <span className="text-white">{item.righe.toLocaleString("it-IT")}</span>
                </li>
              ))}
              {deletion.immagini > 0 && (
                <li className="flex justify-between gap-4">
                  <span className="text-white/75">Immagini caricate</span>
                  <span className="text-white">{deletion.immagini.toLocaleString("it-IT")}</span>
                </li>
              )}
            </ul>
            <label className="mt-4 block text-sm text-white/70">
              Per confermare scrivi <span className="font-semibold text-white">{user.username}</span>
              <input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className={clsx(inputClass, "mt-2 h-10 text-sm")}
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => (setDeletion(undefined), setConfirm(""))} className={actionButton}>
                Annulla
              </button>
              <button type="submit" disabled={busy || confirm.trim() !== user.username} className={clsx(dangerSolid, "h-10 px-4 text-sm")}>
                {spinner("DELETE") || <Trash2 className="h-4 w-4" aria-hidden />}
                Elimina definitivamente
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

function UserItem({ user }: { user: UserRow }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const meta = [
    `Registrato il ${formatDate(user.registrato)}`,
    user.ultimo_accesso ? `ultimo accesso il ${formatDate(user.ultimo_accesso)}` : null,
    plural(user.commenti, "commento", "commenti"),
    plural(user.visioni, "visione", "visioni"),
  ].filter(Boolean);

  return (
    <li>
      <div className="flex items-start gap-3 px-4 py-3 sm:items-center sm:gap-4">
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
          {user.avatar && <img src={user.avatar} alt="" loading="lazy" className="h-full w-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link to={`/utente/${encodeURIComponent(user.username)}`} className={clsx("truncate font-semibold text-white hover:underline hover:underline-offset-4", focusRing)}>
              {user.username}
            </Link>
            <StatusChips user={user} />
          </div>
          <p className="truncate text-xs text-white/45">{user.email || "Nessuna email"}</p>
          <p className="mt-0.5 text-xs tabular-nums text-white/45">{meta.join(" · ")}</p>
          {user.segnali.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Segnali di un possibile bot">
              {user.segnali.map((signal) => (
                <li key={signal} className={clsx(chip, "bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-300/25")}>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  {signal}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((v) => !v)}
          className={clsx(actionButton, "h-9 shrink-0 px-3")}
        >
          Gestisci
          <ChevronDown className={clsx("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {open && (
        <div id={panelId}>
          {!user.is_staff && <UserActions user={user} />}
          {!user.is_staff && <VideoModeration user={user} />}
          <div className="border-t border-line bg-white/[0.02] px-4 py-5 sm:px-5">
            <SpecialBadges user={user} />
          </div>
        </div>
      )}
    </li>
  );
}

export default function AdminUsers() {
  const { q, filter, totale, pagina, pagine, results, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const searching = navigation.state === "loading" && navigation.location?.pathname === "/admin/utenti";
  const link = (params: { filtro?: string; pagina?: number }) =>
    `?${new URLSearchParams({ filtro: params.filtro ?? filter, ...(q ? { q } : {}), ...(params.pagina && params.pagina > 1 ? { pagina: String(params.pagina) } : {}) })}`;

  return (
    <AdminShell>
      <AdminHeader title="Utenti" description="Cerca un account per sospenderlo dai commenti, bloccarne l'accesso o eliminarlo. «Sospetti» raccoglie quelli che si comportano come bot." />

      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <nav aria-label="Filtro" className="-mx-4 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
          <div className="inline-flex w-max rounded-full bg-white/[0.06] p-1 ring-1 ring-white/10">
            {FILTERS.map((f) => (
              <Link
                key={f.value}
                to={link({ filtro: f.value })}
                aria-current={f.value === filter ? "page" : undefined}
                className={clsx(
                  "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                  focusRing,
                  f.value === filter ? "bg-white text-ink" : "text-white/60 hover:text-white",
                )}
              >
                {f.label}
              </Link>
            ))}
          </div>
        </nav>
        <Form method="get" className="relative flex-1 lg:max-w-md" role="search">
          <input type="hidden" name="filtro" value={filter} />
          <label htmlFor="admin-users-search" className="sr-only">
            Cerca per username o email
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
          <input id="admin-users-search" name="q" type="search" defaultValue={q} placeholder="Cerca per username o email…" className={clsx(inputClass, "pl-11 pr-10")} />
          {searching && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-white/50" aria-hidden />}
        </Form>
        <p className="text-sm tabular-nums text-white/45 lg:ml-auto">{plural(totale, "utente", "utenti")}</p>
      </div>

      {error && <p className="mt-6 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200 ring-1 ring-inset ring-red-400/30">{error}</p>}

      {results.length === 0 && !error ? (
        <p className="mt-10 rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center text-white/60">
          {q ? `Nessun utente per «${q}».` : filter === "sospetti" ? "Nessun account sospetto." : "Nessun utente."}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-ink-3 ring-1 ring-white/10">
          {results.map((user) => (
            <UserItem key={user.id} user={user} />
          ))}
        </ul>
      )}

      {pagine > 1 && (
        <nav aria-label="Pagine" className="mt-6 flex items-center justify-center gap-3 text-sm">
          {pagina > 1 ? (
            <Link to={link({ pagina: pagina - 1 })} className={actionButton}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
              Precedente
            </Link>
          ) : (
            <span className="w-[120px]" />
          )}
          <span className="tabular-nums text-white/60">
            Pagina {pagina} di {pagine}
          </span>
          {pagina < pagine ? (
            <Link to={link({ pagina: pagina + 1 })} className={actionButton}>
              Successiva
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : (
            <span className="w-[120px]" />
          )}
        </nav>
      )}
    </AdminShell>
  );
}

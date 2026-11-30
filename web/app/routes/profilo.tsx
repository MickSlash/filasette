import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useFetcher, useLoaderData } from "@remix-run/react";
import clsx from "clsx";
import { motion } from "framer-motion";
import { Check, ExternalLink, Film, Loader2, Lock, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import ImageDrop, { mediaButtonClass } from "~/components/admin/ImageDrop";
import Field, { FormError, inputClass } from "~/components/auth/Field";
import { focusRing, primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import { callApi, readMultipart, toApiForm, type ActionResult } from "~/utils/adminApi.server";
import { requireUser } from "~/utils/session.server";
import { apiFetch } from "~/utils/lcApi.server";
import ProfileAvatar from "~/components/profile/ProfileAvatar";
import { DEFAULT_THEME, PROFILE_THEMES, getTheme } from "~/components/profile/themes";
import { PremiumLock } from "~/components/premium/PremiumUi";
import ProfileHero, { themeStyle } from "~/components/profile/ProfileHero";
import { Avatar as CommentAvatar } from "~/components/MediaComments";
import { SectionTitle } from "~/components/profile/ProfileMediaSection";
import ThemeEffect from "~/components/profile/ThemeEffect";
import BadgeMedal from "~/components/badges/BadgeMedal";
import { automaticBadge, badgeInfo, type BadgeBoardData } from "~/components/badges/badges";

const MAX_BIO = 120;

export const meta: MetaFunction = () => [{ title: "Il tuo profilo | Filasette" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const { user, token } = await requireUser(request);
  // Bordi e temi disponibili (stesso elenco che il server accetta) e badge dell'utente
  const [options, badges] = await Promise.all([
    apiFetch("profilo/opzioni/", { timeoutMs: 5000 })
      .then((r) => (r.ok ? (r.json() as Promise<{ bordi: string[]; temi: string[] }>) : null))
      .catch(() => null),
    apiFetch("badge/", { token, timeoutMs: 8000 })
      .then((r) => (r.ok ? (r.json() as Promise<BadgeBoardData>) : null))
      .catch(() => null),
  ]);
  return json({
    username: user.user,
    email: (user as { email?: string }).email ?? "",
    avatar: user.immagine_profilo ?? null,
    background: user.background_image ?? null,
    cover: user.immagine_mini_profilo ?? null,
    border: user.bordo_profilo ?? "",
    theme: user.colore_tema ?? DEFAULT_THEME,
    // Temi e sfondo video sono vantaggi Premium (le API rispondono 403 a chi non è abbonato)
    premium: Boolean(user.premium),
    bio: user.biografia ?? "",
    video: typeof user.commento_immagine === "object" ? (user.commento_immagine?.immagine_animata ?? null) : null,
    borders: options?.bordi ?? [],
    themes: options?.temi ?? Object.keys(PROFILE_THEMES),
    badges,
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const { token } = await requireUser(request);
  const isMultipart = request.headers.get("Content-Type")?.startsWith("multipart/form-data");
  const form = isMultipart ? await readMultipart(request) : await request.formData();
  const intent = String(form.get("intent") ?? "");
  const send = async (path: string, init: RequestInit, notice: string) => {
    const { error } = await callApi(path, { ...init, token }, intent);
    if (error) return json<ActionResult>(error, { status: 400 });
    return json<ActionResult>({ ok: true, intent, notice });
  };
  const jsonInit = (body: Record<string, FormDataEntryValue | null>) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  switch (intent) {
    case "profile":
      return send("my_profile/modifica/", { method: "POST", body: toApiForm(form, ["intent"]) }, "Profilo aggiornato.");
    case "video":
      return send("my_profile/sfondo-video/", { method: "POST", body: toApiForm(form, ["intent"]) }, "Salvato.");
    case "video-remove":
      return send("my_profile/sfondo-video/", { method: "DELETE" }, "Tolto.");
    case "showcase":
      return send("badge/vetrina/", jsonInit({ badge: form.get("badge") }), "Salvato.");
    case "username":
      return send("my_profile/username/", jsonInit({ username: form.get("username") }), "Username aggiornato.");
    case "email":
      return send("my_profile/email/", jsonInit({ email: form.get("email"), password_attuale: form.get("password_attuale") }), "Email aggiornata.");
    case "password": {
      if (form.get("nuova_password") !== form.get("conferma")) {
        return json<ActionResult>({ intent, fields: { conferma: ["Le due password non coincidono."] }, message: "Controlla i campi evidenziati." }, { status: 400 });
      }
      return send(
        "my_profile/password/",
        jsonInit({ password_attuale: form.get("password_attuale"), nuova_password: form.get("nuova_password") }),
        "Password aggiornata.",
      );
    }
    default:
      throw redirect("/profilo");
  }
}

/** Esito del form: errore generale o conferma che sparisce da sola. */
function useResult(fetcher: ReturnType<typeof useFetcher<ActionResult>>) {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.ok) {
      setNotice(fetcher.data.notice ?? "Salvato.");
      const timer = window.setTimeout(() => setNotice(null), 4000);
      return () => window.clearTimeout(timer);
    }
    setNotice(null);
  }, [fetcher.state, fetcher.data]);
  const data = fetcher.state === "idle" ? fetcher.data : undefined;
  return { notice, fields: data && !data.ok ? data.fields ?? {} : {}, message: data && !data.ok ? data.message : undefined };
}


/** Esito di un salvataggio: spunta verde che sparisce da sola. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
      <Check className="h-4 w-4" aria-hidden />
      {children}
    </p>
  );
}

function SubmitRow({ busy, label, notice }: { busy: boolean; label: string; notice: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <button type="submit" disabled={busy} className={clsx(primaryButtonClass, "h-11 px-6 text-sm")}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {busy ? "Salvataggio…" : label}
      </button>
      {notice && <Notice>{notice}</Notice>}
    </div>
  );
}

/** Gruppo di impostazioni: titolo, una riga di spiegazione e i controlli, separato da un filo. */
function Group({ title, description, children, aside }: { title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line pt-7 first:border-t-0 first:pt-0">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white">{title}</h2>
          {description && <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-white/50">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Cornice di un'anteprima, con il nome in alto a sinistra. */
function PreviewFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-line">
      {children}
      <span className="absolute left-3 top-3 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white/80 ring-1 ring-inset ring-white/10 backdrop-blur-md">
        {label}
      </span>
    </div>
  );
}

/** Un commento d'esempio come appare sotto i titoli: sfondo del profilo, avatar con il bordo, nome. */
function CommentPreview({
  username,
  avatar,
  border,
  background,
  badge = null,
  video = null,
}: {
  username: string;
  avatar: string | null;
  border: string | null;
  background: string | null;
  badge?: string | null;
  video?: string | null;
}) {
  return (
    <div className="relative flex min-h-[176px] flex-col justify-end bg-ink-2 p-4 pt-12 sm:p-5 sm:pt-12">
      {video ? (
        <video key={video} src={video} autoPlay muted loop playsInline aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60 motion-reduce:hidden" />
      ) : (
        background && <img src={background} alt="" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40" />
      )}
      {/* Stesse sfumature della card dei commenti: il testo resta leggibile, il resto dello sfondo pulito */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink-2 via-ink-2/55 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2/3 bg-gradient-to-b from-ink-2/90 to-transparent" />
      <div className="relative">
        <div className="flex items-center gap-3">
          <CommentAvatar src={avatar ?? undefined} name={username} border={border} size="h-12 w-12" borderSize="h-16 w-16" />
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[15px] font-semibold text-white">{username}</span>
              {badge && <BadgeMedal badge={badge} size={20} />}
            </p>
            <p className="mt-0.5 text-xs text-white/50">Adesso</p>
          </div>
        </div>
        <p className="mt-3 max-w-[65%] text-[15px] leading-relaxed text-white/85">Che episodio! Non vedo l&apos;ora del prossimo.</p>
      </div>
    </div>
  );
}

/** Spunta nell'angolo della scelta attiva (bordi e temi). */
function Chosen() {
  return (
    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-ink shadow-[0_4px_12px_-4px_rgba(0,0,0,0.8)]">
      <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
    </span>
  );
}

type Look = {
  username: string;
  avatar: string | null;
  background: string | null;
  cover: string | null;
  border: string;
  theme: string;
  bio: string;
  borders: string[];
  themes: string[];
  /** Badge in vetrina, per le anteprime. */
  showcase: string | null;
  /** Sfondo video dei commenti. */
  video: string | null;
  /** Abbonato Premium: sblocca i temi e lo sfondo video. */
  premium: boolean;
};

function ProfileForm({ username, avatar, background, cover, border, theme, bio, borders, themes, showcase, video, premium }: Look) {
  const [selectedBorder, setSelectedBorder] = useState(border);
  const [selectedTheme, setSelectedTheme] = useState(theme);
  // Immagini dell'anteprima: quelle appena scelte prima ancora di salvarle
  const [previewAvatar, setPreviewAvatar] = useState(avatar);
  const [previewCover, setPreviewCover] = useState(cover);
  const [previewBackground, setPreviewBackground] = useState(background);
  const fetcher = useFetcher<ActionResult>();
  const { notice, fields, message } = useResult(fetcher);
  const [text, setText] = useState(bio);
  // Dopo il salvataggio (o con "Annulla") si azzerano gli input dei file
  const [formKey, setFormKey] = useState(0);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) setFormKey((k) => k + 1);
  }, [fetcher.state, fetcher.data]);

  const busy = fetcher.state !== "idle";
  const dirty =
    selectedBorder !== border ||
    selectedTheme !== theme ||
    text !== bio ||
    previewAvatar !== avatar ||
    previewCover !== cover ||
    previewBackground !== background;

  const discard = () => {
    setSelectedBorder(border);
    setSelectedTheme(theme);
    setText(bio);
    setFormKey((k) => k + 1);
  };

  return (
    <fetcher.Form
      key={formKey}
      method="post"
      encType="multipart/form-data"
      noValidate
      className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14"
    >
      <input type="hidden" name="intent" value="profile" />
      <input type="hidden" name="bordo_profilo" value={selectedBorder} />
      {/* Il tema si invia solo se cambia: chi non è Premium può salvare il resto anche con un tema già suo */}
      {selectedTheme !== theme && <input type="hidden" name="colore_tema" value={selectedTheme} />}

      {/* Anteprime dal vivo: il profilo (con la copertina) e un commento (con lo sfondo).
          Restano in vista mentre si scorre */}
      <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
        <PreviewFrame label="Profilo">
          <div className="relative isolate bg-ink-2" style={themeStyle(selectedTheme)}>
            <ProfileHero
              preview
              username={username}
              avatar={previewAvatar}
              border={selectedBorder || null}
              cover={previewCover}
              themeName={selectedTheme}
              premium={premium}
              badge={showcase}
              bio={text || "La tua biografia comparirà qui."}
            />
            {/* Come appaiono i titoli delle sezioni (Preferiti, Visti…) con il tema scelto */}
            <div className="px-4 pb-1 pt-5 [&_h2]:text-xl">
              <SectionTitle id="anteprima-titolo" count={12}>
                Preferiti
              </SectionTitle>
            </div>
          </div>
        </PreviewFrame>
        <PreviewFrame label="Commento">
          <CommentPreview
            username={username}
            avatar={previewAvatar}
            border={selectedBorder || null}
            background={previewBackground}
            badge={showcase}
            video={video}
          />
        </PreviewFrame>
        <p className="text-sm text-white/40">Così ti vedono gli altri. Le modifiche valgono solo dopo il salvataggio.</p>
      </div>

      <div className="min-w-0 space-y-7">
        <FormError message={message} />

        <Group title="Immagini" description="L'avatar compare nei commenti e nel menu; la copertina in cima al profilo; lo sfondo dietro tutta la pagina.">
          {/* Avatar e copertina alti uguali (200px) da tablet in su: le due caselle si allineano */}
          <div className="grid gap-5 sm:grid-cols-[200px_minmax(0,1fr)]">
            {/* Su telefono l'avatar non occupa tutta la larghezza: è un quadrato piccolo anche nel sito */}
            <div className="max-w-[220px] sm:max-w-none">
              <ImageDrop name="avatar" label="Avatar" aspect="aspect-square" hint="Quadrato, ritagliato a 400×400." existing={avatar} removeName="rimuovi_avatar" error={fields.avatar} onPreview={setPreviewAvatar} />
            </div>
            <ImageDrop name="copertina" label="Copertina" aspect="aspect-video sm:aspect-auto sm:h-[200px]" hint="Orizzontale, 1920×1080." existing={cover} removeName="rimuovi_copertina" error={fields.copertina} onPreview={setPreviewCover} />
          </div>
          <div className="mt-5">
            <ImageDrop name="sfondo" label="Sfondo della pagina" aspect="aspect-[21/9]" hint="Dietro tutto il profilo pubblico e nei tuoi commenti." existing={background} removeName="rimuovi_sfondo" error={fields.sfondo} onPreview={setPreviewBackground} />
          </div>
        </Group>

        <VideoBackground video={video} premium={premium} />

        {borders.length > 0 && (
          <Group title="Bordo dell'avatar" description="La cornice intorno alla foto, nel profilo e nei commenti.">
            <fieldset>
              <legend className="sr-only">Bordo dell&apos;avatar</legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
                <button
                  type="button"
                  onClick={() => setSelectedBorder("")}
                  aria-pressed={!selectedBorder}
                  className={clsx(
                    "relative flex aspect-square items-center justify-center rounded-xl text-xs font-semibold ring-1 ring-inset transition-colors",
                    !selectedBorder ? "bg-white/[0.1] text-white ring-white/60" : "bg-white/[0.03] text-white/55 ring-line hover:text-white hover:ring-white/25",
                    focusRing,
                  )}
                >
                  Nessuno
                  {!selectedBorder && <Chosen />}
                </button>
                {borders.map((b, i) => {
                  const on = selectedBorder === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setSelectedBorder(b)}
                      aria-pressed={on}
                      aria-label={`Bordo ${i + 1}`}
                      className={clsx(
                        "group relative aspect-square rounded-xl p-1.5 ring-1 ring-inset transition-colors",
                        on ? "bg-white/[0.1] ring-white/60" : "bg-white/[0.03] ring-line hover:ring-white/25",
                        focusRing,
                      )}
                    >
                      <img src={b} alt="" loading="lazy" className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none" />
                      {on && <Chosen />}
                    </button>
                  );
                })}
              </div>
              {fields.bordo_profilo && <p className="mt-2 text-sm text-red-300">{fields.bordo_profilo.join(" ")}</p>}
            </fieldset>
          </Group>
        )}

        <Group title="Tema" description="Colori del nome, dei titoli delle sezioni e dei pulsanti, alone dell'avatar e animazione sulla copertina.">
          {!premium && (
            <PremiumLock className="mb-3">
              Il tema {PROFILE_THEMES[DEFAULT_THEME].label} è per tutti, gli altri sono riservati agli abbonati Premium.
            </PremiumLock>
          )}
          <fieldset>
            <legend className="sr-only">Tema del profilo</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {themes.map((name) => {
                const t = getTheme(name);
                const on = selectedTheme === name;
                // Chi non è Premium vede i temi ma sceglie solo quello predefinito (o tiene quello che ha già)
                const locked = !premium && name !== DEFAULT_THEME && name !== theme;
                const label = PROFILE_THEMES[name]?.label ?? name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => !locked && setSelectedTheme(name)}
                    aria-pressed={on}
                    aria-disabled={locked || undefined}
                    aria-label={locked ? `${label}: tema riservato agli abbonati Premium` : undefined}
                    title={locked ? "Tema Premium" : undefined}
                    className={clsx(
                      "relative flex h-20 items-end overflow-hidden rounded-xl p-2.5 text-left ring-inset transition-shadow",
                      on ? "ring-2 ring-white" : "ring-1 ring-white/10",
                      locked ? "cursor-not-allowed" : !on && "hover:ring-white/35",
                      focusRing,
                    )}
                    style={{ backgroundImage: t.gradient }}
                  >
                    <ThemeEffect effect={t.effect} accent={t.accent} accent2={t.accent2} />
                    {/* Velo in basso: il nome resta leggibile anche sui temi chiari (Glaciale, Oro) */}
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent" />
                    {locked && <span aria-hidden className="absolute inset-0 bg-ink/45" />}
                    <span className="relative">
                      <span className="block text-sm font-semibold text-white">{label}</span>
                      <span className="block text-[11px] capitalize text-white/75">{t.effect}</span>
                    </span>
                    {on && <Chosen />}
                    {locked && (
                      <span aria-hidden className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/85 ring-1 ring-inset ring-white/15 backdrop-blur-sm">
                        <Lock className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {fields.colore_tema && <p className="mt-2 text-sm text-red-300">{fields.colore_tema.join(" ")}</p>}
          </fieldset>
        </Group>

        <Group
          title="Biografia"
          description="Due righe in cima al profilo pubblico."
          aside={
            <span className={clsx("shrink-0 text-xs tabular-nums", text.length >= MAX_BIO ? "text-amber-300" : "text-white/40")} aria-live="polite">
              {text.length}/{MAX_BIO}
            </span>
          }
        >
          <label htmlFor="biografia" className="sr-only">
            Biografia
          </label>
          <textarea
            id="biografia"
            name="biografia"
            rows={3}
            maxLength={MAX_BIO}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Due righe su di te, i tuoi generi preferiti…"
            className={clsx(inputClass, "h-auto resize-none py-3 leading-relaxed", fields.biografia && "border-red-400/60")}
          />
          {fields.biografia && <p className="mt-1.5 text-sm text-red-300">{fields.biografia.join(" ")}</p>}
        </Group>

        {/* Barra di salvataggio: resta in fondo allo schermo (sopra la barra delle schede su telefono) */}
        <div
          className={clsx(
            "z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 backdrop-blur-xl transition-colors duration-200",
            // Segue lo scorrimento solo quando c'è qualcosa da salvare; altrimenti resta in fondo al form
            dirty || busy
              ? "sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] border-white/15 bg-ink-2/90 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] md:bottom-5"
              : "border-line bg-ink-2/70",
          )}
        >
          <div className="min-w-0 text-sm">
            {message && !busy ? (
              // Errore del salvataggio (es. il 403 delle API per un tema Premium), anche qui in vista
              <span role="alert" className="font-medium text-red-300">
                {message}
              </span>
            ) : notice && !dirty ? (
              <Notice>{notice}</Notice>
            ) : dirty ? (
              <span className="font-medium text-white/80">Modifiche non salvate</span>
            ) : (
              <span className="text-white/40">Nessuna modifica</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {dirty && !busy && (
              <button
                type="button"
                onClick={discard}
                className={clsx("inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white", focusRing)}
              >
                Annulla
              </button>
            )}
            <button type="submit" disabled={busy || !dirty} className={clsx(primaryButtonClass, "h-11 px-6 text-sm")}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? "Salvataggio…" : "Salva profilo"}
            </button>
          </div>
        </div>
      </div>
    </fetcher.Form>
  );
}

function UsernameForm({ username }: { username: string }) {
  const fetcher = useFetcher<ActionResult>();
  const { notice, fields, message } = useResult(fetcher);
  return (
    <fetcher.Form method="post" className="space-y-4" noValidate>
      <input type="hidden" name="intent" value="username" />
      <FormError message={message} />
      <Field label="Username" name="username" defaultValue={username} autoComplete="username" maxLength={150} error={fields.username} hint="Lettere, numeri e @ . + - _ (si può cambiare 5 volte al giorno)." />
      <SubmitRow busy={fetcher.state !== "idle"} label="Cambia username" notice={notice} />
    </fetcher.Form>
  );
}

function EmailForm({ email }: { email: string }) {
  const fetcher = useFetcher<ActionResult>();
  const { notice, fields, message } = useResult(fetcher);
  return (
    <fetcher.Form method="post" className="space-y-4" noValidate>
      <input type="hidden" name="intent" value="email" />
      <FormError message={message} />
      <Field label="Email" name="email" type="email" defaultValue={email} autoComplete="email" error={fields.email} />
      <Field label="Password attuale" name="password_attuale" type="password" autoComplete="current-password" error={fields.password_attuale} hint="Per sicurezza serve la password per cambiare l'email." />
      <SubmitRow busy={fetcher.state !== "idle"} label="Cambia email" notice={notice} />
    </fetcher.Form>
  );
}

function PasswordForm() {
  const fetcher = useFetcher<ActionResult>();
  const { notice, fields, message } = useResult(fetcher);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) formRef.current?.reset();
  }, [fetcher.state, fetcher.data]);
  return (
    <fetcher.Form ref={formRef} method="post" className="space-y-4" noValidate>
      <input type="hidden" name="intent" value="password" />
      <FormError message={message} />
      <Field label="Password attuale" name="password_attuale" type="password" autoComplete="current-password" error={fields.password_attuale} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nuova password" name="nuova_password" type="password" autoComplete="new-password" error={fields.nuova_password} hint="Almeno 8 caratteri, non solo numeri." />
        <Field label="Ripeti la nuova password" name="conferma" type="password" autoComplete="new-password" error={fields.conferma} />
      </div>
      <SubmitRow busy={fetcher.state !== "idle"} label="Cambia password" notice={notice} />
    </fetcher.Form>
  );
}

/** Video più grande accettato (come nelle API). */
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;

/**
 * Sfondo video dei commenti: si carica e si salva subito, a parte dal resto del profilo (il server lo
 * converte). Ha lo stesso aspetto dei riquadri delle immagini (`ImageDrop`). Sta dentro il form del
 * profilo, quindi i suoi campi non hanno `name` e i pulsanti non inviano.
 */
function VideoBackground({ video, premium }: { video: string | null; premium: boolean }) {
  const fetcher = useFetcher<ActionResult>();
  const { notice, fields, message } = useResult(fetcher);
  const hintId = useId();
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // File appena scelto, mostrato sotto il velo mentre il server lo converte
  const [pending, setPending] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = fetcher.state !== "idle";
  const intent = busy ? String(fetcher.formData?.get("intent") ?? "") : "";
  const converting = busy && intent === "video";
  const videoError = localError ?? fields.video?.[0] ?? message;

  useEffect(() => {
    if (!pending) return;
    return () => URL.revokeObjectURL(pending);
  }, [pending]);

  // A invio finito: via il file in attesa
  const wasBusy = useRef(false);
  useEffect(() => {
    if (busy) {
      wasBusy.current = true;
      return;
    }
    if (!wasBusy.current) return;
    wasBusy.current = false;
    setPending(null);
  }, [busy]);

  const send = (data: { file: File }) => {
    setLocalError(null);
    const form = new FormData();
    form.set("intent", "video");
    form.set("video", data.file);
    fetcher.submit(form, { method: "post", encType: "multipart/form-data" });
  };
  const onFile = (file: File | undefined) => {
    if (!file || busy) return;
    if (!file.type.startsWith("video/")) return setLocalError("Questo file non è un video: usa un mp4, un webm o un mov.");
    if (file.size > MAX_VIDEO_BYTES) return setLocalError("Il video supera i 20 MB: prova con uno più corto.");
    setPending(URL.createObjectURL(file));
    send({ file });
  };
  const pick = () => fileRef.current?.click();
  const drop = {
    onDragEnter: (e: DragEvent) => {
      e.preventDefault();
      if (!busy) setDragging(true);
    },
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      onFile(e.dataTransfer.files[0]);
    },
  };

  if (!premium) {
    return (
      <Group title="Sfondo video dei commenti" description="Un video che scorre dietro i tuoi commenti al posto dello sfondo della pagina.">
        <PremiumLock>Lo sfondo video animato è riservato agli abbonati Premium.</PremiumLock>
        {/* Chi aveva già un video (es. Premium scaduto) può comunque toglierlo */}
        {video && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => fetcher.submit({ intent: "video-remove" }, { method: "post" })}
              className={clsx("inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50", focusRing)}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              Togli il video attuale
            </button>
            {notice && !busy && <Notice>{notice}</Notice>}
          </div>
        )}
        {videoError && (
          <p role="alert" className="mt-2 text-sm text-red-300">
            {videoError}
          </p>
        )}
      </Group>
    );
  }

  const shown = pending ?? video;

  return (
    <Group
      title="Sfondo video dei commenti"
      description="Scorre dietro i tuoi commenti al posto dello sfondo della pagina. Si salva da solo, senza Salva profilo."
      aside={notice && !busy ? <Notice>{notice}</Notice> : undefined}
    >
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        aria-label="Video per lo sfondo dei commenti"
        aria-describedby={hintId}
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div {...drop} className="relative">
        {shown ? (
          <div className={clsx("relative aspect-[21/9] max-h-[420px] overflow-hidden rounded-xl bg-black/40 ring-1", dragging ? "ring-white/50" : "ring-white/10")}>
            <video key={shown} src={shown} autoPlay muted loop playsInline aria-label="Sfondo video attuale" className="h-full w-full object-cover" />
            <span className={clsx("absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold", pending ? "bg-white text-ink" : "bg-black/70 text-white/85")}>
              {pending ? "Nuovo" : "Attuale"}
            </span>
            {!busy && (
              <div className="absolute inset-x-2 bottom-2 flex flex-wrap justify-end gap-1.5">
                <button type="button" onClick={pick} className={mediaButtonClass}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  Sostituisci
                </button>
                <button type="button" onClick={() => fetcher.submit({ intent: "video-remove" }, { method: "post" })} className={clsx(mediaButtonClass, "hover:bg-red-500")}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  Rimuovi
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={pick}
            disabled={busy}
            aria-describedby={hintId}
            className={clsx(
              "flex aspect-[21/9] max-h-[420px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-center transition",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
              dragging ? "border-white/50 bg-white/[0.06] text-white" : "border-white/15 bg-black/20 text-white/55 hover:border-white/30 hover:text-white/80",
              videoError && "border-red-400/60",
            )}
          >
            <Film className="h-7 w-7" aria-hidden />
            <span className="text-sm font-semibold">{dragging ? "Rilascia qui" : "Scegli o trascina un video"}</span>
          </button>
        )}

        {dragging && shown && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-ink/70 text-sm font-semibold text-white backdrop-blur-sm">
            Rilascia qui
          </div>
        )}
        {busy && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-ink/75 text-sm font-semibold text-white backdrop-blur-sm">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            {converting ? "Preparo il video…" : "Tolgo il video…"}
            {converting && <span className="text-xs font-normal text-white/55">Di solito bastano pochi secondi.</span>}
          </div>
        )}
      </div>
      {videoError ? (
        <p id={hintId} role="alert" className="mt-1.5 text-sm text-red-300">
          {videoError}
        </p>
      ) : (
        <p id={hintId} className="mt-1.5 text-xs text-white/40">
          mp4, webm o mov fino a 20 MB. Lo convertiamo senza audio e teniamo i primi 30 secondi.
        </p>
      )}

    </Group>
  );
}

/** Scelta del badge mostrato accanto al nome: si salva subito. */
function ShowcasePicker({ username, board }: { username: string; board: BadgeBoardData }) {
  const fetcher = useFetcher<ActionResult>();
  const { notice, message } = useResult(fetcher);
  const pending = fetcher.state !== "idle" ? String(fetcher.formData?.get("badge") ?? "") : null;
  const choice = pending ?? board.scelta ?? "";
  const owned = [
    ...board.speciali.map((s) => ({ value: s.chiave, display: s.chiave, label: s.nome })),
    ...board.famiglie
      .filter((f) => f.livello > 0)
      .sort((a, b) => b.livello - a.livello)
      .map((f) => ({ value: f.chiave, display: `${f.chiave}:${f.livello}`, label: badgeInfo(f.chiave, f.livello)?.label ?? f.nome })),
  ];
  const automatic = automaticBadge(board);
  const shown =
    pending === null ? board.vetrina : pending === "" ? automatic : pending === "nessuno" ? null : (owned.find((o) => o.value === pending)?.display ?? null);
  const pick = (value: string) => fetcher.submit({ intent: "showcase", badge: value }, { method: "post" });
  const option = (on: boolean) =>
    clsx(
      "relative flex min-h-[7.5rem] flex-col items-center justify-center gap-2 rounded-xl px-2 py-4 text-center text-sm ring-1 ring-inset transition-colors",
      on ? "bg-white/[0.1] text-white ring-white/60" : "bg-white/[0.03] text-white/65 ring-line hover:text-white hover:ring-white/25",
      focusRing,
    );

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
      <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <PreviewFrame label="Commento">
          <div className="flex items-center gap-2 bg-ink-2 px-5 pb-6 pt-14">
            <span className="truncate text-[15px] font-semibold text-white">{username}</span>
            {shown && <BadgeMedal badge={shown} size={20} />}
          </div>
        </PreviewFrame>
        <p className="text-sm text-white/40">
          Tutti i tuoi badge e i prossimi traguardi sono nel{" "}
          <Link to={`/utente/${encodeURIComponent(username)}#badge`} className="font-semibold text-white/70 underline-offset-4 hover:text-white hover:underline">
            profilo pubblico
          </Link>
          .
        </p>
      </div>
      <div className="min-w-0">
        <Group
          title="Badge in vetrina"
          description="Quello che compare accanto al tuo nome nei commenti e in cima al profilo."
          aside={notice ? <Notice>{notice}</Notice> : undefined}
        >
          <FormError message={message} />
          <fieldset>
            <legend className="sr-only">Badge in vetrina</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              <button type="button" aria-pressed={choice === ""} onClick={() => pick("")} className={option(choice === "")}>
                {automatic ? <BadgeMedal badge={automatic} size={44} decorative /> : <span className="h-11" aria-hidden />}
                <span className="font-semibold">Automatico</span>
                <span className="text-xs text-white/45">Il più alto</span>
                {choice === "" && <Chosen />}
              </button>
              {owned.map((badge) => (
                <button key={badge.value} type="button" aria-pressed={choice === badge.value} onClick={() => pick(badge.value)} className={option(choice === badge.value)}>
                  <BadgeMedal badge={badge.display} size={44} decorative />
                  <span className="font-semibold">{badge.label}</span>
                  {choice === badge.value && <Chosen />}
                </button>
              ))}
              <button type="button" aria-pressed={choice === "nessuno"} onClick={() => pick("nessuno")} className={option(choice === "nessuno")}>
                <span aria-hidden className="h-11 w-11 rounded-full ring-1 ring-inset ring-white/15" />
                <span className="font-semibold">Nessuno</span>
                {choice === "nessuno" && <Chosen />}
              </button>
            </div>
          </fieldset>
          {owned.length === 0 && <p className="mt-4 text-sm text-white/50">Non hai ancora badge: commenta, guarda film ed episodi e fai amicizia per ottenere i primi.</p>}
        </Group>
      </div>
    </div>
  );
}

/** Riga delle impostazioni dell'account: titolo e spiegazione a sinistra, form a destra. */
function AccountRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-line py-8 first:border-t-0 first:pt-0 md:grid-cols-[240px_minmax(0,1fr)] md:gap-12">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-white/50">{description}</p>
      </div>
      <div className="max-w-xl">{children}</div>
    </section>
  );
}

const TABS = [
  { id: "aspetto", label: "Aspetto" },
  { id: "badge", label: "Badge" },
  { id: "account", label: "Account" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Scheda attiva: si ricorda nell'indirizzo (#account) senza ricaricare i dati della pagina. */
function useTab() {
  const [tab, setTab] = useState<TabId>("aspetto");
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (TABS.some((t) => t.id === hash)) setTab(hash as TabId);
  }, []);
  const choose = (next: TabId) => {
    setTab(next);
    window.history.replaceState(null, "", next === "aspetto" ? window.location.pathname + window.location.search : `#${next}`);
  };
  return [tab, choose] as const;
}

function Tabs({ tab, onChange }: { tab: TabId; onChange: (tab: TabId) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  // Frecce sinistra/destra tra le schede, come nelle schede native
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const index = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(index + (event.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].id;
    onChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label="Impostazioni" onKeyDown={onKeyDown} className="flex gap-7 border-b border-line">
      {TABS.map((t) => {
        const active = t.id === tab;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active}
            aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={clsx(
              "relative -mb-px rounded-md py-3 text-[15px] font-medium transition-colors",
              active ? "text-white" : "text-white/55 hover:text-white",
              focusRing,
            )}
          >
            {t.label}
            {active && (
              <motion.span layoutId="profilo-tab" className="absolute inset-x-0 bottom-0 h-px bg-white" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function ProfilePage() {
  const { username, email, avatar, background, cover, border, theme, bio, borders, themes, badges, video, premium } = useLoaderData<typeof loader>();
  const [tab, setTab] = useTab();
  return (
    <main className="min-h-[100svh] bg-ink text-white">
      <div className="mx-auto w-full max-w-[1240px] px-5 pb-24 pt-24 sm:px-8 lg:px-12">
        <header className="flex flex-col gap-5 pb-8 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <ProfileAvatar src={avatar} border={border || null} className="h-14 w-14 sm:h-16 sm:w-16" />
            <div className="min-w-0">
              <h1 className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">Il tuo profilo</h1>
              <p className="mt-0.5 truncate text-sm text-white/50">{username}</p>
            </div>
          </div>
          <Link
            to={`/utente/${encodeURIComponent(username)}`}
            prefetch="intent"
            className={clsx(
              "inline-flex h-10 items-center gap-2 self-start rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:border-white/25 hover:bg-white/[0.12] sm:self-auto",
              focusRing,
            )}
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
            Vedi il profilo pubblico
          </Link>
        </header>

        <Tabs tab={tab} onChange={setTab} />

        {/* Le schede restano montate: passando dall'una all'altra non si perdono le modifiche */}
        <div role="tabpanel" id="panel-aspetto" aria-labelledby="tab-aspetto" hidden={tab !== "aspetto"} className="pt-8">
          <ProfileForm
            username={username}
            avatar={avatar}
            background={background}
            cover={cover}
            border={border}
            theme={theme}
            bio={bio}
            borders={borders}
            themes={themes}
            showcase={badges?.vetrina ?? null}
            video={video}
            premium={premium}
          />
        </div>
        <div role="tabpanel" id="panel-badge" aria-labelledby="tab-badge" hidden={tab !== "badge"} className="pt-8">
          {badges ? <ShowcasePicker username={username} board={badges} /> : <p className="text-sm text-white/50">I badge non sono disponibili in questo momento.</p>}
        </div>
        <div role="tabpanel" id="panel-account" aria-labelledby="tab-account" hidden={tab !== "account"} className="pt-8">
          <AccountRow title="Username" description="Il nome con cui compari nei commenti e nell'indirizzo del tuo profilo pubblico.">
            <UsernameForm username={username} />
          </AccountRow>
          <AccountRow title="Email" description="L'indirizzo legato al tuo account.">
            <EmailForm email={email} />
          </AccountRow>
          <AccountRow title="Password" description="Per cambiarla serve quella attuale.">
            <PasswordForm />
          </AccountRow>
        </div>
      </div>
    </main>
  );
}

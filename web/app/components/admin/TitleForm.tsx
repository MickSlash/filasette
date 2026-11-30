import { Form } from "@remix-run/react";
import clsx from "clsx";
import { Eye, EyeOff, Loader2, Save, Send } from "lucide-react";
import { useState, type ReactNode } from "react";
import ImageDrop, { ExistingScreenshots, RemoteScreenshots } from "~/components/admin/ImageDrop";
import type { TmdbImage, TmdbPrefill } from "~/components/admin/tmdb";
import Field, { FormError, inputClass } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";

export type AdminGenre = { id: number; genere: string };

/** Dati di un titolo per il form di modifica (da GET /api/admin/{kind}/{id}/). */
export type EditTitle = {
  kind: "film" | "anime" | "serietv";
  id: number;
  titolo: string;
  descrizione: string;
  voto: number | null;
  data_uscita: string | null;
  durata: string | null;
  lingua: string;
  eta_consigliata: string | null;
  qualita_video: string | null;
  trailer: string | null;
  bozza: boolean;
  slug: string | null;
  absolute_url: string;
  generi: number[];
  streaming_url: string | null;
  immagine_poster: string | null;
  immagine_background: string | null;
  logo: string | null;
  screenshots: { id: number; url: string | null }[];
  stagioni: AdminSeason[];
};

export type AdminEpisode = { id: number; numero_episodio: number; nome_episodio: string; streaming_url: string | null; thumbnail: string | null };
/** Video speciale di un anime (OVA, corto…): niente numero, solo titolo, link e miniatura */
export type AdminSpecial = { id: number; titolo: string; streaming_url: string | null; thumbnail: string | null };
export type AdminSeason = { id: number; numero_stagione: number; episodi: AdminEpisode[]; speciali: AdminSpecial[] };

const AGE_OPTIONS = ["T", "7+", "12+", "14+", "16+", "18+"];
const QUALITY_OPTIONS = ["HD", "FULL HD", "4K"];
const MAX_SCREENSHOTS = 12;

function Select({ label, name, options, defaultValue }: { label: string; name: string; options: string[]; defaultValue?: string | null }) {
  // Valori importati non presenti nell'elenco restano selezionabili
  const all = defaultValue && !options.includes(defaultValue) ? [defaultValue, ...options] : options;
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-white/80">{label}</span>
      <select name={name} defaultValue={defaultValue ?? ""} className={clsx(inputClass, "appearance-none bg-ink-2")}>
        <option value="">—</option>
        {all.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-2xl border border-line bg-ink-2 p-5 sm:p-6", className)}>
      <h2 className="mb-5 text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

const POSTERS_SHOWN = 8;

/** Elenco dei poster di TMDB: un clic sceglie quello da usare (l'anteprima grande passa a w342). */
function PosterPicker({ posters, chosen, onChoose }: { posters: TmdbImage[]; chosen?: string; onChoose: (poster: TmdbImage) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? posters : posters.slice(0, POSTERS_SHOWN);
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-white/80">Altri poster su TMDB ({posters.length})</p>
      <div className="grid grid-cols-4 gap-2">
        {shown.map((p, i) => {
          const on = p.url === chosen;
          return (
            <button
              key={p.url}
              type="button"
              aria-pressed={on}
              aria-label={`Usa il poster ${i + 1}`}
              onClick={() => onChoose({ url: p.url, anteprima: p.anteprima.replace("/w185/", "/w342/") })}
              className={clsx(
                "relative aspect-[2/3] overflow-hidden rounded-lg bg-black/40 ring-inset transition",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                on ? "ring-2 ring-[#7b61ff]" : "ring-1 ring-white/10 hover:ring-white/40",
              )}
            >
              <img src={p.anteprima} alt="" loading="lazy" className={clsx("h-full w-full object-cover", !on && "opacity-80 hover:opacity-100")} />
              {on && <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-center text-[10px] font-semibold text-white">Scelto</span>}
            </button>
          );
        })}
      </div>
      {posters.length > POSTERS_SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-semibold text-white/60 hover:text-white">
          {all ? "Mostra meno" : `Mostra tutti (${posters.length})`}
        </button>
      )}
    </div>
  );
}

/**
 * Form di un titolo: nuovo (`initial` assente) o modifica. Invia un form multipart con i campi
 * attesi dalle API; in modifica le immagini nuove sostituiscono quelle attuali.
 */
export default function TitleForm({
  kind,
  genres,
  initial,
  fields = {},
  message,
  submitting,
  intent,
  action,
  prefill,
  hidden,
}: {
  kind: "film" | "anime" | "serietv";
  genres: AdminGenre[];
  initial?: EditTitle;
  /** Dati importati da TMDB per un titolo nuovo */
  prefill?: TmdbPrefill | null;
  /** Campi nascosti in più da inviare con il form */
  hidden?: Record<string, string>;
  fields?: Record<string, string[] | undefined>;
  message?: string;
  submitting: boolean;
  intent?: FormDataEntryValue | null;
  action?: string;
}) {
  const editing = Boolean(initial);
  // Valori iniziali: il titolo da modificare oppure quelli importati da TMDB
  const seed = initial ?? (prefill ? { ...prefill, generi: prefill.generi.map((g) => g.id), lingua: "ITA", qualita_video: "FULL HD" } : undefined);
  const [selected, setSelected] = useState<number[]>(seed?.generi ?? []);
  const toggleGenre = (id: number) => setSelected((list) => (list.includes(id) ? list.filter((g) => g !== id) : [...list, id]));
  const existingShots = (initial?.screenshots.length ?? 0) + (prefill?.screenshots.length ?? 0);
  // Poster di TMDB da scaricare alla creazione: quello principale o uno scelto dall'elenco
  const [poster, setPoster] = useState<TmdbImage | null>(prefill?.poster ?? null);
  const remote = (image: { url: string; anteprima: string } | null | undefined, name: string) =>
    image ? { name, url: image.url, preview: image.anteprima } : undefined;

  return (
    <Form method="post" action={action} encType="multipart/form-data" className="mt-6" noValidate>
      {editing && <input type="hidden" name="intent" value="save" />}
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {message && (
        <div className="mb-6">
          <FormError message={message} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card title="Informazioni">
            <Field label="Titolo *" name="titolo" defaultValue={seed?.titolo} maxLength={kind === "film" ? 200 : 120} error={fields.titolo} required />
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-white/80">Descrizione *</span>
              <textarea
                name="descrizione"
                rows={6}
                required
                defaultValue={seed?.descrizione}
                aria-invalid={fields.descrizione ? true : undefined}
                className={clsx(inputClass, "h-auto resize-y py-3 leading-relaxed", fields.descrizione && "ring-red-400/70")}
              />
              {fields.descrizione && <p className="mt-1.5 text-sm text-red-300">{fields.descrizione.join(" ")}</p>}
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Voto (0–10)" name="voto" inputMode="decimal" placeholder="8,5" defaultValue={seed?.voto?.toString().replace(".", ",")} error={fields.voto} />
              <Field label="Anno di uscita" name="data_uscita" inputMode="numeric" placeholder="2026" maxLength={20} defaultValue={seed?.data_uscita ?? undefined} error={fields.data_uscita} />
              <Field
                label="Durata"
                name="durata"
                placeholder={kind === "film" ? "120 min" : "24 min per episodio"}
                maxLength={20}
                defaultValue={seed?.durata ?? undefined}
                error={fields.durata}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="Lingua" name="lingua" options={["ITA", "SUB-ITA"]} defaultValue={seed?.lingua ?? "ITA"} />
              <Select label="Età consigliata" name="eta_consigliata" options={AGE_OPTIONS} defaultValue={seed?.eta_consigliata} />
              <Select label="Qualità video" name="qualita_video" options={QUALITY_OPTIONS} defaultValue={seed ? seed.qualita_video : "FULL HD"} />
            </div>
          </Card>

          <Card title="Video">
            <Field label="Trailer" name="trailer" type="url" placeholder="https://…" defaultValue={seed?.trailer ?? undefined} error={fields.trailer} />
            {kind === "film" ? (
              <Field
                label="Link del film (.m3u8)"
                name="streaming_url"
                type="url"
                placeholder="https://cdn.example.com/Film/…/film.m3u8"
                defaultValue={initial?.streaming_url ?? undefined}
                hint={editing ? "Lascia vuoto per togliere il link." : "Facoltativo: puoi aggiungerlo anche dopo."}
                error={fields.streaming_url}
              />
            ) : (
              <p className="text-sm text-white/50">
                {editing ? "Stagioni ed episodi si gestiscono più sotto." : "Stagioni ed episodi si aggiungono dopo aver creato il titolo."}
              </p>
            )}
          </Card>

          <Card title="Generi">
            {genres.length === 0 ? (
              <p className="text-sm text-white/50">Nessun genere disponibile.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {genres.map((g) => {
                  const on = selected.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleGenre(g.id)}
                      className={clsx(
                        "rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ring-inset transition",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                        on ? "bg-white/[0.1] text-white ring-white/60" : "bg-white/[0.04] text-white/65 ring-white/10 hover:text-white hover:ring-white/25",
                      )}
                    >
                      {g.genere}
                    </button>
                  );
                })}
              </div>
            )}
            {selected.map((id) => (
              <input key={id} type="hidden" name="generi" value={id} />
            ))}
            {fields.generi && <p className="text-sm text-red-300">{fields.generi.join(" ")}</p>}
            {prefill && prefill.generi_tmdb.length > 0 && (
              <p className="text-xs text-white/45">Generi su TMDB: {prefill.generi_tmdb.join(", ")}. Quelli corrispondenti sono già selezionati.</p>
            )}
          </Card>

          <Card title="Altre immagini">
            <ImageDrop
              name="background"
              label="Immagine di sfondo"
              aspect="aspect-video"
              hint="Orizzontale, idealmente 1920×1080."
              existing={initial?.immagine_background}
              remote={remote(prefill?.background, "background_url")}
              removeName="rimuovi_background"
              error={fields.background}
            />
            <ImageDrop
              name="logo"
              label="Logo del titolo"
              aspect="aspect-[2/1]"
              hint="PNG con trasparenza: compare al posto del titolo."
              existing={initial?.logo}
              remote={remote(prefill?.logo, "logo_url")}
              removeName="rimuovi_logo"
              error={fields.logo}
            />
            {initial && <ExistingScreenshots items={initial.screenshots} />}
            {prefill && <RemoteScreenshots items={prefill.screenshots} />}
            <ImageDrop
              name="screenshots"
              label={editing ? "Nuovi screenshot" : "Screenshot"}
              aspect="aspect-video"
              multiple
              max={Math.max(MAX_SCREENSHOTS - existingShots, 1)}
              hint={`Fino a ${MAX_SCREENSHOTS} immagini in tutto per la galleria.`}
              error={fields.screenshots}
            />
          </Card>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Card title="Poster">
            <ImageDrop
              // Un poster scelto dall'elenco di TMDB sostituisce anche un file caricato a mano
              key={poster?.url ?? "nessuno"}
              name="poster"
              label="Poster"
              aspect="aspect-[2/3]"
              hint="Verticale 2:3, idealmente 800×1200."
              existing={initial?.immagine_poster}
              remote={remote(poster, "poster_url")}
              error={fields.poster}
              required={!editing}
            />
            {prefill?.posters && prefill.posters.length > 1 && <PosterPicker posters={prefill.posters} chosen={poster?.url} onChoose={setPoster} />}
          </Card>

          <div className="space-y-3 rounded-2xl bg-ink-3 p-5 ring-1 ring-white/10">
            {editing ? (
              <>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/10">
                  <input type="checkbox" name="bozza" defaultChecked={initial?.bozza} className="mt-0.5 h-5 w-5 accent-[#7b61ff]" />
                  <span>
                    <span className="block text-sm font-semibold text-white">Bozza</span>
                    <span className="block text-xs text-white/50">Nascosto al pubblico, visibile solo allo staff.</span>
                  </span>
                </label>
                <button type="submit" disabled={submitting} className={clsx(primaryButtonClass, "h-12 w-full text-[15px] disabled:opacity-60")}>
                  {submitting && intent === "save" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
                  {submitting && intent === "save" ? "Salvataggio…" : "Salva modifiche"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="submit"
                  name="intent"
                  value="publish"
                  disabled={submitting}
                  className={clsx(primaryButtonClass, "h-12 w-full text-[15px] disabled:opacity-60")}
                >
                  {submitting && intent === "publish" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
                  {submitting && intent === "publish" ? "Pubblicazione…" : "Pubblica"}
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="draft"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] text-sm font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-60"
                >
                  {submitting && intent === "draft" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
                  Salva come bozza
                </button>
              </>
            )}
            <p className="flex items-start gap-2 text-xs leading-relaxed text-white/45">
              <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Le immagini vengono convertite in WebP e ridimensionate automaticamente.
            </p>
          </div>
        </aside>
      </div>
    </Form>
  );
}

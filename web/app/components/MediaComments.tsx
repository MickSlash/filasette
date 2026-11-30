import BadgeMedal from "~/components/badges/BadgeMedal";
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { Link, useFetcher, useLocation } from "@remix-run/react";
import { ArrowDownUp, Check, Eye, EyeOff, Flag, ImagePlus, Loader2, LogIn, MessageCircle, Pencil, Send, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { borderPhotoStyle } from "~/components/profile/borders";
import type { AnimeComment } from "~/types/anime";
import { parseCommentText } from "~/utils/text-parser";
import AnimatedBackground from "~/components/comments/AnimatedBackground";
import { COMMENT_MAX_LENGTH, REPORT_REASONS, type CommentActionResult } from "~/components/comments/constants";
import { focusRing, primaryButtonClass } from "~/components/detail/DetailActions";

interface MediaCommentsProps {
  comments: AnimeComment[];
  /** URL assoluto del titolo ("/anime/slug/"): l'API dei commenti si costruisce da qui */
  mediaId: string;
  currentUser?: string;
  /** Lo staff può eliminare anche i commenti degli altri */
  isStaff?: boolean;
  currentUserAvatar?: string;
  currentUserBorder?: string;
  animatedImage?: string;
  staticImage?: string;
}

const PAGE_SIZE = 8;
const LONG_COMMENT = 320;

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Rome" });
const dateTimeFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "full", timeStyle: "short", timeZone: "Europe/Rome" });

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? { short: "", full: "" } : { short: dateFormat.format(date), full: dateTimeFormat.format(date) };
}

const ghostButton = clsx(
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50",
  focusRing,
);

/**
 * Avatar quadrato (come nel resto del sito) con l'eventuale bordo animato del profilo.
 * Il bordo sta dentro il riquadro (l'immagine si restringe un po'), così non esce dalla card.
 */
export function Avatar({
  src,
  name,
  border,
  size = "h-11 w-11",
  borderSize = "h-14 w-14",
}: {
  src?: string;
  name: string;
  border?: string | null;
  size?: string;
  /** Dimensione quando c'è il bordo (serve un po' più di spazio) */
  borderSize?: string;
}) {
  return (
    <div className={clsx("relative shrink-0", border ? borderSize : size)}>
      {/* Con il bordo la foto sta esattamente nel suo foro, che cambia da bordo a bordo */}
      <div className={clsx(!border && "h-full w-full")} style={border ? borderPhotoStyle() : undefined}>
        {src ? (
          <img src={src} alt="" loading="lazy" decoding="async" className={clsx("h-full w-full object-cover", !border && "ring-1 ring-white/15")} />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-white/10 text-sm font-bold uppercase text-white/70">{name[0]}</div>
        )}
      </div>
      {border && (
        <img src={border} alt="" aria-hidden loading="lazy" decoding="async" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
      )}
    </div>
  );
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Carica un'immagine sul server (tramite le API) e restituisce l'URL pubblico. */
async function uploadImage(file: File): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error("Formato non supportato: usa JPG, PNG, GIF o WebP.");
  if (file.size > IMAGE_MAX_BYTES) throw new Error("L'immagine supera i 5 MB.");
  const body = new FormData();
  body.append("image", file);
  const response = await fetch("/api/comment-image", { method: "POST", body });
  const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error || "Caricamento non riuscito: riprova.");
  return data.url;
}

/**
 * Campo di testo del commento: contatore, immagini (trascina, incolla o scegli un file),
 * spoiler, anteprima e invio con Ctrl/⌘+Invio.
 */
function CommentField({
  value,
  onChange,
  onSubmit,
  onCancel,
  onBusyChange,
  placeholder,
  autoFocus,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  /** true mentre un'immagine si sta caricando (per disattivare l'invio) */
  onBusyChange?: (busy: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
  label: string;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const remaining = COMMENT_MAX_LENGTH - value.length;

  useEffect(() => {
    onBusyChange?.(uploading > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploading]);

  // Altezza che segue il testo
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 360)}px`;
  }, [value, preview]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  /** Racchiude la selezione nel tag (o inserisce il tag vuoto) e lascia selezionato il contenuto */
  const insertTag = (tag: "spoiler", placeholder: string) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const inner = value.slice(start, end) || placeholder;
    const open = `[${tag}]`;
    const next = `${value.slice(0, start)}${open}${inner}[/${tag}]${value.slice(end)}`;
    onChange(next.slice(0, COMMENT_MAX_LENGTH));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + open.length, start + open.length + inner.length);
    });
  };

  /** Carica le immagini (max 3 alla volta) e inserisce [img]url[/img] dove si trovava il cursore */
  const uploadFiles = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith("image/")).slice(0, 3);
    if (!images.length) {
      setUploadError("Puoi caricare solo immagini (JPG, PNG, GIF o WebP).");
      return;
    }
    setUploadError(null);
    setPreview(false);
    let position = ref.current?.selectionEnd ?? valueRef.current.length;
    for (const file of images) {
      setUploading((n) => n + 1);
      try {
        const url = await uploadImage(file);
        const current = valueRef.current;
        position = Math.min(position, current.length);
        const before = current.slice(0, position);
        const tag = `${before && !before.endsWith("\n") ? "\n" : ""}[img]${url}[/img]\n`;
        if (current.length + tag.length > COMMENT_MAX_LENGTH) throw new Error("Non c'è più spazio nel commento per un'altra immagine.");
        const next = before + tag + current.slice(position);
        valueRef.current = next;
        onChange(next);
        position += tag.length;
      } catch (error) {
        setUploadError(error instanceof Error ? error.message : "Caricamento non riuscito.");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      onSubmit();
    } else if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      onCancel();
    }
  };

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div
        className="relative"
        onDragEnter={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => {
          if (hasFiles(event)) event.preventDefault();
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(false);
          uploadFiles(Array.from(event.dataTransfer.files));
        }}
      >
        {preview ? (
          <div className="min-h-[96px] rounded-xl bg-black/30 px-4 py-3 text-[15px] leading-relaxed text-white/90 ring-1 ring-inset ring-white/10">
            {value.trim() ? parseCommentText(value) : <span className="text-white/35">Niente da mostrare.</span>}
          </div>
        ) : (
          <textarea
            ref={ref}
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={(event) => {
              // Screenshot o immagine copiata: si carica invece di incollare
              const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
              if (files.length) {
                event.preventDefault();
                uploadFiles(files);
              }
            }}
            placeholder={placeholder}
            maxLength={COMMENT_MAX_LENGTH}
            rows={3}
            className="block min-h-[96px] w-full resize-none rounded-xl bg-black/30 px-4 py-3 text-[15px] leading-relaxed text-white outline-none ring-1 ring-inset ring-white/10 transition placeholder:text-white/35 focus:ring-2 focus:ring-primary/70"
          />
        )}

        {/* Zona di rilascio, visibile mentre si trascina un file */}
        {dragging && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-ink-3/95 text-sm font-semibold text-white">
            <ImagePlus className="h-6 w-6 text-primary" aria-hidden />
            Rilascia per caricare l'immagine
          </div>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) uploadFiles(files);
        }}
      />

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={uploading > 0}
          className={ghostButton}
          title="Carica un'immagine (o trascinala / incollala nel campo). Massimo 5 MB."
        >
          {uploading > 0 ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}
          {uploading > 0 ? "Caricamento…" : "Immagine"}
        </button>
        <button
          type="button"
          onClick={() => insertTag("spoiler", "testo dello spoiler")}
          disabled={preview}
          className={ghostButton}
          title="Nascondi uno spoiler con [spoiler]testo[/spoiler]: si legge passandoci sopra o toccandolo"
        >
          <EyeOff className="h-4 w-4" aria-hidden />
          Spoiler
        </button>
        <button type="button" onClick={() => setPreview((v) => !v)} aria-pressed={preview} className={clsx(ghostButton, preview && "bg-white/10 text-white")}>
          <Eye className="h-4 w-4" aria-hidden />
          Anteprima
        </button>
        <span
          className={clsx("ml-auto text-xs tabular-nums", remaining <= 50 ? "text-amber-300" : "text-white/40")}
          aria-live={remaining <= 50 ? "polite" : "off"}
        >
          {remaining <= 100 ? `${remaining} caratteri rimasti` : `${value.length}/${COMMENT_MAX_LENGTH}`}
        </span>
      </div>
      <p className="mt-1 hidden text-xs text-white/35 sm:block">Trascina o incolla un'immagine nel campo (JPG, PNG, GIF o WebP, max 5 MB).</p>
      <p className="sr-only" aria-live="polite">
        {uploading > 0 ? "Caricamento dell'immagine in corso" : ""}
      </p>
      <ErrorMessage message={uploadError ?? undefined} />
    </div>
  );
}

function ErrorMessage({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-4 py-2.5 text-sm text-red-300 ring-1 ring-inset ring-red-500/25">
      {message}
    </p>
  );
}

/** Nuovo commento */
function Composer({
  mediaId,
  user,
  avatar,
  border,
  fetcher,
}: {
  mediaId: string;
  user: string;
  avatar?: string;
  border?: string;
  fetcher: ReturnType<typeof useFetcher<CommentActionResult>>;
}) {
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const submitting = fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && !fetcher.data.success ? fetcher.data.error : undefined;

  // Pubblicato: si svuota il campo
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.success && fetcher.data.intent === "CREATE") {
      setText("");
      toast.success("Commento pubblicato");
    }
  }, [fetcher.state, fetcher.data]);

  const submit = () => {
    const commento = text.trim();
    if (!commento || submitting || uploading) return;
    fetcher.submit({ intent: "CREATE", mediaId, commento }, { method: "post", preventScrollReset: true });
  };

  return (
    <div className="rounded-2xl bg-ink-3 p-4 ring-1 ring-white/10 sm:p-5">
      <div className="flex gap-3 sm:gap-4">
        <Avatar src={avatar} name={user} border={border} size="hidden h-11 w-11 sm:block" />
        <div className="min-w-0 flex-1">
          <CommentField value={text} onChange={setText} onSubmit={submit} onBusyChange={setUploading} placeholder="Cosa ne pensi? Per gli spoiler usa il pulsante Spoiler…" label="Scrivi un commento" />
          <div className="mt-3 flex items-center justify-end gap-3">
            <span className="hidden text-xs text-white/35 sm:inline">Ctrl + Invio per pubblicare</span>
            <button type="button" onClick={submit} disabled={!text.trim() || submitting || uploading} className={clsx(primaryButtonClass, "h-10 px-5 text-sm disabled:cursor-not-allowed disabled:opacity-50")}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              {submitting ? "Pubblicazione…" : "Pubblica"}
            </button>
          </div>
          <ErrorMessage message={error} />
        </div>
      </div>
    </div>
  );
}

/** Un commento: testo espandibile; modifica ed eliminazione per l'autore, eliminazione per lo staff, segnalazione per gli altri utenti */
function CommentItem({
  comment,
  mediaId,
  isOwner,
  isStaff = false,
  canReport = false,
  pending,
  editing,
  onEditingChange,
}: {
  comment: AnimeComment;
  mediaId: string;
  isOwner: boolean;
  isStaff?: boolean;
  canReport?: boolean;
  pending?: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const fetcher = useFetcher<CommentActionResult>();
  const [draft, setDraft] = useState(comment.commento);
  const [expanded, setExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const [uploading, setUploading] = useState(false);
  const bodyId = useId();

  const intent = fetcher.formData?.get("intent");
  const removing = intent === "REMOVE" && fetcher.state !== "idle";
  const saving = intent === "UPDATE" && fetcher.state !== "idle";
  const sendingReport = intent === "REPORT" && fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && !fetcher.data.success ? fetcher.data.error : undefined;
  // Mentre si salva si mostra già il testo nuovo
  const text = saving ? String(fetcher.formData?.get("commento") ?? comment.commento) : comment.commento;
  // Solo testi lunghi: le immagini si vedono sempre intere (il taglio a righe non le accorcia)
  const long = text.replace(/\[img\].*?\[\/img\]/g, "").length > LONG_COMMENT;
  const date = formatDate(comment.data_commento);
  const video = comment.utente.commento_immagine?.immagine_animata;
  const staticBackground = comment.utente.background_image;

  useEffect(() => {
    if (editing) setDraft(comment.commento);
  }, [editing, comment.commento]);

  // Salvataggio riuscito: si chiude la modifica (in caso di errore resta aperta)
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.success && fetcher.data.intent === "UPDATE") {
      onEditingChange(false);
      toast.success("Commento modificato");
    } else if (fetcher.data.success && fetcher.data.intent === "REMOVE") {
      toast.success("Commento eliminato");
    } else if (!fetcher.data.success && fetcher.data.intent === "REMOVE") {
      toast.error("Commento non eliminato", { description: fetcher.data.error });
    } else if (fetcher.data.success && fetcher.data.intent === "REPORT") {
      setReporting(false);
      setReported(true);
      toast.success("Segnalazione inviata");
    } else if (!fetcher.data.success && fetcher.data.intent === "REPORT") {
      toast.error("Segnalazione non inviata", { description: fetcher.data.error });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const save = () => {
    const commento = draft.trim();
    if (!commento || uploading) return;
    if (commento === comment.commento) return onEditingChange(false);
    fetcher.submit({ intent: "UPDATE", mediaId, pk: String(comment.id), commento }, { method: "post", preventScrollReset: true });
  };

  const remove = () => {
    fetcher.submit({ intent: "REMOVE", mediaId, pk: String(comment.id) }, { method: "post", preventScrollReset: true });
  };

  const report = (motivo: string) => {
    fetcher.submit({ intent: "REPORT", mediaId, pk: String(comment.id), motivo }, { method: "post", preventScrollReset: true });
  };

  // Eliminato con successo: la lista si aggiorna dal loader, intanto il commento resta nascosto
  if (removing || (fetcher.state === "idle" && fetcher.data?.success && fetcher.data.intent === "REMOVE")) return null;

  return (
    <article
      aria-labelledby={`${bodyId}-author`}
      className={clsx(
        // Tutte le card alte uguali: autore in alto, commento sotto, lo sfondo del profilo resta visibile
        "group relative flex min-h-[200px] flex-col overflow-hidden rounded-2xl bg-ink-2 p-4 ring-1 transition-shadow sm:min-h-[260px] sm:p-6 lg:min-h-[300px]",
        isOwner ? "ring-primary/30" : "ring-white/10",
        pending && "opacity-70",
      )}
    >
      {video ? (
        <AnimatedBackground src={video} poster={staticBackground} overlay={false} className="opacity-60 group-hover:opacity-80" />
      ) : (
        staticBackground && (
          // Senza video: lo sfondo statico del profilo, più tenue
          <img
            src={staticBackground}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40 transition-opacity duration-500 group-hover:opacity-55"
          />
        )
      )}
      {/* Sfumature solo dove c'è il testo, così il resto dello sfondo resta pulito */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink-2 via-ink-2/75 to-transparent sm:via-ink-2/55" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2/3 bg-gradient-to-b from-ink-2/90 to-transparent" />

      <div className="relative w-full">
        {/* Autore in alto: avatar, nome e data */}
        <div className="flex items-center gap-3 sm:gap-4">
          <Avatar
            src={comment.utente.immagine_profilo}
            name={comment.utente.user}
            border={comment.utente.bordo_profilo}
            size="h-14 w-14 sm:h-16 sm:w-16"
            borderSize="h-[4.5rem] w-[4.5rem] sm:h-20 sm:w-20"
          />
          <header className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link
                id={`${bodyId}-author`}
                to={`/utente/${encodeURIComponent(comment.utente.user)}`}
                prefetch="intent"
                className={clsx("truncate text-[15px] font-semibold text-white hover:underline sm:text-base", focusRing)}
              >
                {comment.utente.user}
              </Link>
              {comment.utente.badge && <BadgeMedal badge={comment.utente.badge} size={20} />}
              {isOwner && <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">Tu</span>}
            </div>
            {pending ? (
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-white/50">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                Pubblicazione…
              </span>
            ) : (
              date.short && (
                <time dateTime={comment.data_commento} title={date.full} className="mt-0.5 block text-xs text-white/50">
                  {date.short}
                </time>
              )
            )}
          </header>
        </div>

        {/* Il commento sotto l'autore */}
        <div className="mt-4 sm:max-w-[65%]">

          {editing ? (
            <div className="mt-3">
              <CommentField
                value={draft}
                onChange={setDraft}
                onSubmit={save}
                onCancel={() => onEditingChange(false)}
                onBusyChange={setUploading}
                placeholder="Modifica il commento"
                label="Modifica il tuo commento"
                autoFocus
              />
              <div className="mt-3 flex justify-end gap-2">
                <button type="button" onClick={() => onEditingChange(false)} className={ghostButton}>
                  Annulla
                </button>
                <button type="button" onClick={save} disabled={!draft.trim() || saving || uploading} className={clsx(primaryButtonClass, "h-9 px-4 text-sm disabled:opacity-50")}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                  Salva
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                id={`${bodyId}-text`}
                className={clsx("break-words text-[15px] leading-relaxed text-white/85", long && !expanded && "line-clamp-4")}
              >
                {parseCommentText(text)}
              </div>
              {long && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={expanded}
                  aria-controls={`${bodyId}-text`}
                  className={clsx("mt-1 text-[13px] font-semibold text-indigo-300 hover:text-indigo-200", focusRing)}
                >
                  {expanded ? "Mostra meno" : "Mostra tutto"}
                </button>
              )}
            </>
          )}

          {(isOwner || isStaff || canReport) && !editing && !pending && (
            <div className="mt-3 flex flex-wrap items-center gap-1">
              {confirmDelete ? (
                <>
                  <span className="mr-1 text-[13px] text-white/70">Eliminare il commento?</span>
                  <button type="button" onClick={() => setConfirmDelete(false)} className={ghostButton}>
                    <X className="h-4 w-4" aria-hidden />
                    Annulla
                  </button>
                  <button type="button" onClick={remove} className={clsx(ghostButton, "text-red-300 hover:bg-red-500/15 hover:text-red-200")}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                    Elimina
                  </button>
                </>
              ) : reporting ? (
                <>
                  <span className="mr-1 text-[13px] text-white/70">Perché lo segnali?</span>
                  {REPORT_REASONS.map(({ value, label }) => (
                    <button key={value} type="button" disabled={sendingReport} onClick={() => report(value)} className={ghostButton}>
                      {label}
                    </button>
                  ))}
                  <button type="button" disabled={sendingReport} onClick={() => setReporting(false)} className={ghostButton}>
                    <X className="h-4 w-4" aria-hidden />
                    Annulla
                  </button>
                </>
              ) : (
                <>
                  {isOwner && (
                    <button type="button" onClick={() => onEditingChange(true)} className={ghostButton}>
                      <Pencil className="h-4 w-4" aria-hidden />
                      Modifica
                    </button>
                  )}
                  {(isOwner || isStaff) && (
                    <button type="button" onClick={() => setConfirmDelete(true)} className={ghostButton}>
                      <Trash2 className="h-4 w-4" aria-hidden />
                      Elimina
                    </button>
                  )}
                  {canReport &&
                    (reported ? (
                      <span className="inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-semibold text-white/50">
                        <Check className="h-4 w-4" aria-hidden />
                        Segnalato
                      </span>
                    ) : (
                      <button type="button" onClick={() => setReporting(true)} className={ghostButton}>
                        <Flag className="h-4 w-4" aria-hidden />
                        Segnala
                      </button>
                    ))}
                </>
              )}
            </div>
          )}
          <ErrorMessage message={error} />
        </div>
      </div>
    </article>
  );
}

// ID negativi per i commenti in attesa: non collidono mai con quelli del backend
let optimisticId = 0;

/** Commenti del titolo: scrittura, modifica ed eliminazione (un commento per utente, come impone il backend). */
export default function MediaComments({
  comments,
  mediaId,
  currentUser,
  isStaff = false,
  currentUserAvatar,
  currentUserBorder,
  animatedImage,
  staticImage,
}: MediaCommentsProps) {
  const createFetcher = useFetcher<CommentActionResult>();
  const location = useLocation();
  const [newestFirst, setNewestFirst] = useState(true);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [editingId, setEditingId] = useState<number | null>(null);
  const ownRef = useRef<HTMLLIElement>(null);

  const creating = createFetcher.state !== "idle" && createFetcher.formData?.get("intent") === "CREATE";
  const pendingComment = useMemo<AnimeComment | null>(
    () =>
      creating && currentUser
        ? {
            id: --optimisticId,
            media: 0,
            commento: String(createFetcher.formData?.get("commento") ?? ""),
            data_commento: new Date().toISOString(),
            utente: {
              user: currentUser,
              immagine_profilo: currentUserAvatar ?? "",
              immagine_mini_profilo: "",
              background_image: staticImage ?? "",
              bordo_profilo: currentUserBorder ?? "",
              commento_immagine: animatedImage ? { id: 0, immagine_animata: animatedImage } : undefined,
            },
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [creating],
  );

  const own = comments.find((comment) => comment.utente.user === currentUser) ?? null;
  const others = useMemo(() => {
    const list = comments.filter((comment) => comment !== own);
    const sorted = [...list].sort((a, b) => new Date(a.data_commento).getTime() - new Date(b.data_commento).getTime());
    return newestFirst ? sorted.reverse() : sorted;
  }, [comments, own, newestFirst]);

  const count = comments.length + (pendingComment ? 1 : 0);
  const loginHref = `/accedi?redirectTo=${encodeURIComponent(location.pathname + "#commenti")}`;

  const editOwn = () => {
    if (!own) return;
    setEditingId(own.id);
    ownRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <section aria-labelledby="commenti-title" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="commenti-title" className="flex items-center gap-3 font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
          Commenti
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-sans text-sm font-semibold tabular-nums text-white/70">{count}</span>
        </h2>
        {others.length > 1 && (
          <button type="button" onClick={() => setNewestFirst((v) => !v)} className={ghostButton} aria-label={`Ordina: ${newestFirst ? "più recenti prima" : "meno recenti prima"}`}>
            <ArrowDownUp className="h-4 w-4" aria-hidden />
            {newestFirst ? "Più recenti" : "Meno recenti"}
          </button>
        )}
      </div>

      {!currentUser ? (
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-ink-3 p-5 ring-1 ring-white/10 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[15px] text-white/70">Accedi per dire la tua su questo titolo e rispondere alla community.</p>
          <a href={loginHref} className={clsx(primaryButtonClass, "h-10 shrink-0 px-5 text-sm")}>
            <LogIn className="h-4 w-4" aria-hidden />
            Accedi per commentare
          </a>
        </div>
      ) : own && !pendingComment ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-primary/[0.08] p-4 ring-1 ring-inset ring-primary/25 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px] text-white/75">Hai già commentato questo titolo: puoi modificare o eliminare il tuo commento.</p>
          {editingId !== own.id && (
            <button type="button" onClick={editOwn} className={clsx(ghostButton, "bg-white/[0.06]")}>
              <Pencil className="h-4 w-4" aria-hidden />
              Modifica il tuo commento
            </button>
          )}
        </div>
      ) : (
        <Composer mediaId={mediaId} user={currentUser} avatar={currentUserAvatar} border={currentUserBorder} fetcher={createFetcher} />
      )}

      {count === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
          <MessageCircle className="h-8 w-8 text-white/25" aria-hidden />
          <p className="mt-3 font-semibold text-white/80">Ancora nessun commento</p>
          <p className="mt-1 text-sm text-white/45">Rompi il ghiaccio: il primo commento è tuo.</p>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Elenco dei commenti">
          {pendingComment && (
            <li>
              <CommentItem comment={pendingComment} mediaId={mediaId} isOwner pending editing={false} onEditingChange={() => {}} />
            </li>
          )}
          {own && (
            <li ref={ownRef}>
              <CommentItem
                comment={own}
                mediaId={mediaId}
                isOwner
                editing={editingId === own.id}
                onEditingChange={(value) => setEditingId(value ? own.id : null)}
              />
            </li>
          )}
          {others.slice(0, visible).map((comment) => (
            <li key={comment.id}>
              <CommentItem
                comment={comment}
                mediaId={mediaId}
                isOwner={false}
                isStaff={isStaff}
                canReport={Boolean(currentUser)}
                editing={false}
                onEditingChange={() => {}}
              />
            </li>
          ))}
        </ul>
      )}

      {others.length > visible && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + PAGE_SIZE)}
          className={clsx("inline-flex h-11 w-full items-center justify-center rounded-full bg-white/[0.06] text-sm font-semibold text-white/80 ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.1] hover:text-white", focusRing)}
        >
          Mostra altri commenti ({others.length - visible})
        </button>
      )}
    </section>
  );
}

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Link } from "@remix-run/react";
import clsx from "clsx";
import { Check, ListChecks, ListPlus, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { focusRing } from "~/components/detail/DetailActions";
import { useRootUser } from "~/components/detail/hooks";
import { LIST_NAME_MAX, postLists, type ListSummary, type ListsReply } from "~/utils/lists";

type Props = {
  kind: "film" | "anime" | "serietv";
  mediaId: number;
  title: string;
  /** Versione piccola (anteprima delle card) */
  compact?: boolean;
  /** Il menu si apre verso l'alto (in fondo all'anteprima delle card) */
  up?: boolean;
};

/**
 * "Aggiungi a una lista": menu con le proprie liste (si spuntano e si tolgono subito) e la
 * creazione di una lista nuova con dentro questo titolo.
 */
export default function AddToListButton({ kind, mediaId, title, compact = false, up = false }: Props) {
  const [open, setOpen] = useState(false);
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const menuId = useId();
  const box = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inAny = Boolean(lists?.some((l) => l.contiene));
  const { user } = useRootUser();

  const load = async () => {
    setError(null);
    try {
      const response = await fetch(`/api/liste?tipo=${kind}&id=${mediaId}`);
      const data = (await response.json()) as ListsReply;
      if (data.ok) setLists(data.liste ?? []);
      else setError(data.error ?? "Liste non disponibili.");
    } catch {
      setError("Liste non disponibili: riprova.");
    }
  };

  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, mediaId]);

  // Il menu sta sopra la pagina (le sezioni con overflow nascosto lo taglierebbero), accanto al pulsante
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const place = () => {
      const button = toggleRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(288, window.innerWidth - 32);
      const left = Math.min(Math.max(16, rect.right - width), window.innerWidth - 16 - width);
      setPosition(up ? { position: "fixed", left, width, bottom: window.innerHeight - rect.top + 8 } : { position: "fixed", left, width, top: rect.bottom + 8 });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, up]);

  // Fuori dal menu o con Esc si chiude
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = async (list: ListSummary) => {
    if (pending) return;
    const next = !list.contiene;
    setPending(list.slug);
    setLists((all) => all?.map((l) => (l.slug === list.slug ? { ...l, contiene: next, conteggio: l.conteggio + (next ? 1 : -1) } : l)) ?? null);
    const reply = await postLists({ azione: "titolo", slug: list.slug, tipo: kind, id: mediaId, presente: next });
    setPending(null);
    if (!reply.ok) {
      setLists((all) => all?.map((l) => (l.slug === list.slug ? { ...l, contiene: !next, conteggio: l.conteggio + (next ? -1 : 1) } : l)) ?? null);
      toast.error("Lista non aggiornata", { description: reply.error });
    } else toast.success(next ? `Aggiunto a «${list.nome}»` : `Tolto da «${list.nome}»`, { description: title });
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const nome = name.trim();
    if (!nome || pending) return;
    setPending("nuova");
    const reply = await postLists({ azione: "crea", nome, tipo: kind, id: mediaId });
    setPending(null);
    if (!reply.ok) {
      toast.error("Lista non creata", { description: reply.error });
      return;
    }
    toast.success(`Creata «${nome}»`, { description: `Con dentro ${title}` });
    setName("");
    setCreating(false);
    void load();
  };

  return (
    <div ref={box} className="relative">
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Aggiungi ${title} a una lista`}
        title="Aggiungi a una lista"
        className={clsx(
          "inline-flex items-center justify-center rounded-xl border transition-[transform,background-color,border-color] duration-200 active:scale-90 motion-reduce:transition-none",
          compact ? "h-10 w-10" : "h-12 w-12 sm:h-[3.25rem] sm:w-[3.25rem]",
          open || inAny ? "border-violet-400/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25" : "border-white/15 bg-white/[0.06] text-white backdrop-blur-md hover:border-white/25 hover:bg-white/[0.12]",
          focusRing,
        )}
      >
        {inAny ? <ListChecks className={compact ? "h-[18px] w-[18px]" : "h-5 w-5"} aria-hidden /> : <ListPlus className={compact ? "h-[18px] w-[18px]" : "h-5 w-5"} aria-hidden />}
      </button>

      {open && position && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="dialog"
          aria-label="Aggiungi a una lista"
          style={position}
          className="z-[80] rounded-2xl border border-white/10 bg-ink-2/95 p-2 text-left shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">Aggiungi a una lista</p>

          {error ? (
            <p role="alert" className="px-2 py-3 text-[13px] text-red-300">
              {error}
            </p>
          ) : !lists ? (
            <p className="flex items-center gap-2 px-2 py-3 text-[13px] text-white/55">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Carico le tue liste…
            </p>
          ) : lists.length === 0 ? (
            <p className="px-2 py-2 text-[13px] text-white/55">Non hai ancora liste: creane una qui sotto.</p>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {lists.map((list) => (
                <li key={list.slug}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={Boolean(list.contiene)}
                    disabled={Boolean(pending)}
                    onClick={() => toggle(list)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:cursor-progress"
                  >
                    <span
                      className={clsx(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                        list.contiene ? "border-violet-300 bg-violet-400 text-ink" : "border-white/25",
                      )}
                    >
                      {pending === list.slug ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : list.contiene && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-white">{list.nome}</span>
                      <span className="block text-[12px] tabular-nums text-white/45">
                        {list.conteggio} {list.conteggio === 1 ? "titolo" : "titoli"}
                        {list.visibilita === "privata" ? " · privata" : list.visibilita === "pubblica" ? " · pubblica" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-1 border-t border-line pt-1">
            {creating ? (
              <form onSubmit={create} className="flex items-center gap-1.5 p-1">
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={LIST_NAME_MAX}
                  placeholder="Nome della lista"
                  aria-label="Nome della nuova lista"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 text-[13px] text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!name.trim() || Boolean(pending)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-white px-3 text-[13px] font-semibold text-ink transition hover:bg-white/90 disabled:opacity-50"
                >
                  {pending === "nuova" && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                  Crea
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium text-white/80 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Nuova lista con questo titolo
              </button>
            )}
            {lists && lists.length > 0 && user?.user && (
              <Link to={`/utente/${encodeURIComponent(user.user)}#liste`} className="block rounded-lg px-2 py-1.5 text-[12px] text-white/45 transition hover:text-white">
                Gestisci le liste
              </Link>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
  useHover,
  useInteractions,
  useTransitionStyles,
} from "@floating-ui/react";
import { Link, useFetcher } from "@remix-run/react";
import clsx from "clsx";
import { toast } from "sonner";
import { Loader2, Search, ShieldCheck, UserCheck, UserPlus, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inputClass } from "~/components/auth/Field";
import type { FriendResult, UserCard } from "~/routes/api.amici";
import ProfileAvatar from "./ProfileAvatar";
import { SectionTitle, accentButtonClass } from "./ProfileMediaSection";

/** Pulsante segui / smetti di seguire, con stato ottimistico. */
export function FriendToggle({ user, friend, compact = false }: { user: string; friend: boolean; compact?: boolean }) {
  const fetcher = useFetcher<FriendResult>();
  const pending = fetcher.formData ? fetcher.formData.get("intent") === "add" : null;
  const confirmed = fetcher.state === "idle" && fetcher.data?.utente === user ? fetcher.data.amico : undefined;
  const isFriend = pending ?? confirmed ?? friend;
  const [hover, setHover] = useState(false);

  // Esito dell'aggiunta/rimozione come notifica breve
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || fetcher.data.utente !== user) return;
    if (!fetcher.data.ok) toast.error("Operazione non riuscita", { description: fetcher.data.message });
    else toast.success(fetcher.data.amico ? `Ora segui ${user}` : `Non segui più ${user}`);
  }, [fetcher.state, fetcher.data, user]);

  return (
    <fetcher.Form method="post" action="/api/amici" preventScrollReset>
      <input type="hidden" name="utente" value={user} />
      <input type="hidden" name="intent" value={isFriend ? "remove" : "add"} />
      <button
        type="submit"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-pressed={isFriend}
        className={clsx(
          "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
          compact ? "h-9 px-3.5 text-[13px]" : "h-11 px-5 text-sm",
          isFriend
            ? clsx("border border-white/15 bg-white/[0.08] text-white", hover && "border-red-400/40 bg-red-500/15 text-red-200")
            : "bg-primary text-white shadow-[0_10px_30px_-12px_rgba(123,97,255,0.9)] hover:bg-[#8f7aff]",
        )}
      >
        {isFriend ? <UserCheck className="h-4 w-4" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />}
        {isFriend ? (hover ? "Rimuovi" : "Amici") : "Aggiungi agli amici"}
      </button>
      {fetcher.state === "idle" && fetcher.data && !fetcher.data.ok && <p className="mt-1 text-xs text-red-300">{fetcher.data.message}</p>}
    </fetcher.Form>
  );
}

/** Card di un amico; al passaggio del mouse l'anteprima con bordo e biografia (come nel vecchio profilo). */
function FriendCard({ friend }: { friend: UserCard }) {
  const [open, setOpen] = useState(false);

  // L'anteprima va in un portale sopra tutta la pagina: la colonna del profilo taglia ciò che esce
  // ai lati. Sta sopra la card, scende sotto se in alto non c'è spazio e resta dentro lo schermo.
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "top",
    // In alto si lascia spazio alla barra di navigazione fissa
    middleware: [offset(12), flip({ padding: { top: 80, bottom: 12, left: 12, right: 12 } }), shift({ padding: { top: 80, bottom: 12, left: 12, right: 12 } })],
    whileElementsMounted: autoUpdate,
  });
  // Solo col mouse: sul touch il tocco apre direttamente il profilo
  const hover = useHover(context, { mouseOnly: true });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);
  const { isMounted, styles } = useTransitionStyles(context, {
    duration: 180,
    initial: { opacity: 0, transform: "translateY(6px) scale(0.97)" },
  });

  return (
    <li>
      <Link
        ref={refs.setReference}
        {...getReferenceProps()}
        to={`/utente/${encodeURIComponent(friend.user)}`}
        prefetch="intent"
        className="flex h-full flex-col items-center gap-3 rounded-xl bg-white/[0.05] p-4 text-center shadow-lg ring-1 ring-white/[0.06] transition duration-300 hover:-translate-y-1 hover:bg-white/[0.08] hover:shadow-[0_18px_40px_-18px_var(--accent)] hover:ring-[color-mix(in_srgb,var(--accent)_55%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <ProfileAvatar src={friend.immagine_profilo} border={friend.bordo_profilo} className="mt-2 h-24 w-24" />
        <span className="flex max-w-full items-center gap-1 truncate text-lg font-bold text-white" title={friend.user}>
          <span className="truncate">{friend.user}</span>
          {friend.is_staff && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Staff" />}
        </span>
      </Link>

      {isMounted && (
        <FloatingPortal>
          {/* Anteprima: non intercetta i clic */}
          <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} aria-hidden className="pointer-events-none z-[60]">
            <div style={styles} className="relative h-48 w-80 overflow-hidden rounded-2xl bg-ink-3 shadow-2xl ring-1 ring-white/15">
              <div className="absolute inset-0 bg-black/45" />
              <div className="relative flex gap-3 p-4">
                <ProfileAvatar src={friend.immagine_profilo} border={friend.bordo_profilo} className="m-1 h-14 w-14" />
                <p className="truncate pt-1 text-lg font-bold text-white">{friend.user}</p>
              </div>
              <p className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-4 py-3 text-sm text-white/85 backdrop-blur-sm">
                {friend.biografia || "Nessuna biografia."}
              </p>
            </div>
          </div>
        </FloatingPortal>
      )}
    </li>
  );
}

/** Finestra "Trova amici": ricerca degli utenti con aggiungi/rimuovi. */
function FindFriends({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useFetcher<{ ok: boolean; users: UserCard[]; message?: string }>();
  const [q, setQ] = useState("");

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      search.load("/api/amici?q=");
    }
    if (!open && el.open) el.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => search.load(`/api/amici?q=${encodeURIComponent(q.trim())}`), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const users = search.data?.users ?? [];

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      className="m-auto w-[min(92vw,640px)] rounded-2xl bg-ink-3 p-0 text-white ring-1 ring-white/15 backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[80svh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
          <h2 className="font-display text-2xl font-bold uppercase">Trova amici</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="p-5 pb-3">
          <label className="relative block">
            <span className="sr-only">Cerca utenti</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per username…" className={clsx(inputClass, "pl-10")} />
          </label>
        </div>
        <ul className="min-h-[200px] flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {search.state !== "idle" && users.length === 0 && (
            <li className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-white/50" aria-hidden />
            </li>
          )}
          {search.state === "idle" && users.length === 0 && <li className="py-8 text-center text-sm text-white/50">{search.data?.message ?? "Nessun utente trovato."}</li>}
          {users.map((u) => (
            <li key={u.user} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.04]">
              <Link to={`/utente/${encodeURIComponent(u.user)}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
                <ProfileAvatar src={u.immagine_profilo} border={u.bordo_profilo} className="m-1.5 h-11 w-11" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-white">{u.user}</span>
                  {u.biografia && <span className="block truncate text-xs text-white/50">{u.biografia}</span>}
                </span>
              </Link>
              <FriendToggle user={u.user} friend={u.amico} compact />
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}

/** Sezione "Lista amici" del profilo pubblico. */
export default function FriendsSection({ friends, isMe }: { friends: UserCard[]; isMe: boolean }) {
  const [finding, setFinding] = useState(false);

  return (
    <section aria-labelledby="amici-title" id="amici" className="scroll-mt-24">
      <SectionTitle id="amici-title" count={friends.length}>
        Lista amici
      </SectionTitle>
      {friends.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-white/[0.04] p-6 text-center ring-1 ring-inset ring-white/[0.06] sm:p-8">
          <p className="flex items-center gap-2 text-sm text-white/80 lg:text-lg">
            <Users className="h-4 w-4" aria-hidden />
            {isMe ? "Non hai ancora aggiunto nessun amico." : "Nessun amico da mostrare."}
          </p>
          {isMe && (
            <button type="button" onClick={() => setFinding(true)} className={clsx(accentButtonClass, "h-12 w-full px-8 text-sm md:w-fit md:text-base")}>
              <UserPlus className="h-4 w-4" aria-hidden />
              Trova amici
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
          {friends.map((friend) => (
            <FriendCard key={friend.user} friend={friend} />
          ))}
          {/* Come prima: l'ultima casella apre la ricerca */}
          {isMe && (
            <li>
              <button
                type="button"
                onClick={() => setFinding(true)}
                className="flex h-full min-h-[10rem] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 p-6 text-lg font-semibold text-white/80 transition hover:border-[color:var(--accent)] hover:bg-white/[0.05] hover:text-white"
              >
                <UserPlus className="h-6 w-6" aria-hidden />
                Cerca nuovi amici
              </button>
            </li>
          )}
        </ul>
      )}
      {isMe && <FindFriends open={finding} onClose={() => setFinding(false)} />}
    </section>
  );
}

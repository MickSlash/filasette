import { useState } from "react";
import { Link, useNavigate } from "@remix-run/react";
import clsx from "clsx";
import { EyeOff, Globe2, Link2, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { SectionTitle } from "~/components/profile/ProfileMediaSection";
import { thumb } from "~/utils/img";
import { LIST_NAME_MAX, postLists, VISIBILITY, type ListSummary, type ListVisibility } from "~/utils/lists";

export const VISIBILITY_ICON: Record<ListVisibility, typeof Globe2> = { privata: EyeOff, link: Link2, pubblica: Globe2 };

/** Copertina di una lista: le prime locandine affiancate, come uno scaffale. */
export function ListCover({ images, className }: { images: string[]; className?: string }) {
  const slots = Array.from({ length: 4 }, (_, i) => images[i] ?? null);
  return (
    <div className={clsx("grid grid-cols-4 gap-px overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10", className)}>
      {slots.map((src, i) => (
        <div key={i} className="aspect-[2/3] bg-ink-3">
          {src && <img src={thumb(src, 200)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        </div>
      ))}
    </div>
  );
}

export function ListCard({ list, showVisibility }: { list: ListSummary; showVisibility: boolean }) {
  const Icon = VISIBILITY_ICON[list.visibilita];
  return (
    <Link to={`/lista/${list.slug}`} prefetch="intent" className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
      <ListCover images={list.copertine} className="transition duration-300 group-hover:ring-[color-mix(in_srgb,var(--accent,#fff)_55%,transparent)]" />
      <p className="mt-3 truncate font-semibold text-white transition group-hover:text-[color:var(--accent,#fff)]">{list.nome}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-[13px] tabular-nums text-white/50">
        {list.conteggio} {list.conteggio === 1 ? "titolo" : "titoli"}
        {showVisibility && (
          <>
            <span aria-hidden>·</span>
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {VISIBILITY[list.visibilita].label}
          </>
        )}
      </p>
    </Link>
  );
}

/** Scelta della visibilità (tre pulsanti a scelta singola). */
export function VisibilityPicker({ value, onChange, disabled }: { value: ListVisibility; onChange: (v: ListVisibility) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Chi la vede" className="flex flex-wrap gap-2">
      {(Object.keys(VISIBILITY) as ListVisibility[]).map((v) => {
        const Icon = VISIBILITY_ICON[v];
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            disabled={disabled}
            onClick={() => onChange(v)}
            className={clsx(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50",
              value === v ? "border-white bg-white text-ink" : "border-white/15 text-white/70 hover:border-white/30 hover:text-white",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {VISIBILITY[v].label}
          </button>
        );
      })}
    </div>
  );
}

function NewList() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<ListVisibility>("link");
  const [busy, setBusy] = useState(false);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const reply = await postLists({ azione: "crea", nome: name.trim(), visibilita: visibility });
    setBusy(false);
    if (!reply.ok || !reply.slug) {
      toast.error("Lista non creata", { description: reply.error });
      return;
    }
    navigate(`/lista/${reply.slug}`);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex aspect-[8/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 text-white/60 transition hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <Plus className="h-6 w-6" aria-hidden />
        <span className="text-sm font-semibold">Nuova lista</span>
      </button>
    );
  }
  return (
    <form onSubmit={create} className="space-y-3 rounded-xl bg-white/[0.05] p-4 ring-1 ring-white/10">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={LIST_NAME_MAX}
        placeholder="Nome, es. «Horror anni '80»"
        aria-label="Nome della lista"
        className="h-10 w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 text-sm text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none"
      />
      <VisibilityPicker value={visibility} onChange={setVisibility} disabled={busy} />
      <p className="text-[12px] text-white/45">{VISIBILITY[visibility].hint}</p>
      <div className="flex gap-2">
        <button type="submit" disabled={!name.trim() || busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-4 text-[13px] font-semibold text-ink transition hover:bg-white/90 disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Crea la lista
        </button>
        <button type="button" onClick={() => setOpen(false)} className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-white/60 hover:bg-white/[0.06] hover:text-white">
          Annulla
        </button>
      </div>
    </form>
  );
}

/** Sezione "Liste" del profilo: tutte le proprie (con la visibilità) o le pubbliche di un altro. */
export default function ListsSection({ lists, isMe }: { lists: ListSummary[]; isMe: boolean }) {
  if (!isMe && lists.length === 0) return null;
  return (
    <section aria-labelledby="liste-title" id="liste" className="scroll-mt-24">
      <SectionTitle id="liste-title" count={lists.length}>
        Liste
      </SectionTitle>
      {isMe && lists.length === 0 && (
        <p className="mb-5 max-w-2xl text-sm text-white/60">
          Raccogli film, serie e anime in liste tue, con un nome: «Da vedere con gli amici», «I migliori del 2026»… Puoi tenerle private o condividerle con un link.
        </p>
      )}
      <ul className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {isMe && (
          <li>
            <NewList />
          </li>
        )}
        {lists.map((list) => (
          <li key={list.slug}>
            <ListCard list={list} showVisibility={isMe} />
          </li>
        ))}
      </ul>
    </section>
  );
}

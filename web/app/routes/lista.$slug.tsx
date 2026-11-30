import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useLoaderData, useNavigate, useRevalidator } from "@remix-run/react";
import clsx from "clsx";
import { Check, Loader2, Pencil, Share2, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import PosterCard from "~/components/catalog/PosterCard";
import { primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import { ListCover, VISIBILITY_ICON, VisibilityPicker } from "~/components/lists/ListsSection";
import { apiFetch } from "~/utils/lcApi.server";
import { LIST_DESCRIPTION_MAX, LIST_NAME_MAX, postLists, VISIBILITY, type ListDetail, type ListVisibility } from "~/utils/lists";
import { getToken } from "~/utils/session.server";

export async function loader({ params, request }: LoaderFunctionArgs) {
  const token = await getToken(request);
  let response: Response;
  try {
    response = await apiFetch(`liste/${encodeURIComponent(params.slug ?? "")}/`, { token, signal: request.signal });
  } catch {
    throw new Response("La lista non è disponibile in questo momento.", { status: 502 });
  }
  if (response.status === 404) throw new Response("Lista non trovata", { status: 404 });
  if (!response.ok) throw new Response("La lista non è disponibile in questo momento.", { status: 502 });
  const list = (await response.json()) as ListDetail;
  return json({ list, url: new URL(request.url).toString() }, { headers: { "Cache-Control": "private, no-store" } });
}

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  if (!data) return [{ title: "Lista non trovata | Filasette" }];
  const { list, url } = data;
  const title = `${list.nome} · lista di ${list.autore.user}`;
  const description = list.descrizione || `${list.titoli.length} titoli scelti da ${list.autore.user} su Filasette.`;
  const image = list.titoli.find((t) => t.immagine_poster)?.immagine_poster;
  return [
    { title: `${title} | Filasette` },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    ...(image ? [{ property: "og:image", content: image }] : []),
    // Le private non vanno nei motori di ricerca; nemmeno quelle "con il link"
    ...(list.visibilita !== "pubblica" ? [{ name: "robots", content: "noindex" }] : []),
  ];
};

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" });

function EditForm({ list, onDone }: { list: ListDetail; onDone: () => void }) {
  const [name, setName] = useState(list.nome);
  const [description, setDescription] = useState(list.descrizione);
  const [visibility, setVisibility] = useState<ListVisibility>(list.visibilita);
  const [busy, setBusy] = useState(false);
  const revalidator = useRevalidator();

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const reply = await postLists({ azione: "modifica", slug: list.slug, nome: name.trim(), descrizione: description.trim(), visibilita: visibility });
    setBusy(false);
    if (!reply.ok) {
      toast.error("Modifiche non salvate", { description: reply.error });
      return;
    }
    toast.success("Lista aggiornata");
    revalidator.revalidate();
    onDone();
  };

  const field = "w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 text-sm text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none";
  return (
    <form onSubmit={save} className="mt-6 max-w-2xl space-y-4 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-white/80">Nome</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={LIST_NAME_MAX} className={clsx(field, "h-11")} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-white/80">Descrizione</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={LIST_DESCRIPTION_MAX}
          rows={3}
          placeholder="Due righe su cosa c'è dentro (facoltativa)"
          className={clsx(field, "resize-y py-2.5")}
        />
        <span className="mt-1 block text-right text-[12px] tabular-nums text-white/35">
          {description.length}/{LIST_DESCRIPTION_MAX}
        </span>
      </label>
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-white/80">Chi la vede</span>
        <VisibilityPicker value={visibility} onChange={setVisibility} disabled={busy} />
        <p className="mt-2 text-[12.5px] text-white/50">{VISIBILITY[visibility].hint}</p>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={!name.trim() || busy} className={clsx(primaryButtonClass, "h-10 px-5 text-sm")}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Salva
        </button>
        <button type="button" onClick={onDone} className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-white/60 hover:bg-white/[0.06] hover:text-white">
          Annulla
        </button>
      </div>
    </form>
  );
}

export default function ListPage() {
  const { list, url } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const VisibilityIcon = VISIBILITY_ICON[list.visibilita];
  const shareable = list.visibilita !== "privata";

  const share = async () => {
    const data = { title: `${list.nome} · lista di ${list.autore.user}`, url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // condivisione annullata
    }
  };

  const removeTitle = async (kind: string, id: number, title: string) => {
    setBusy(`${kind}-${id}`);
    const reply = await postLists({ azione: "titolo", slug: list.slug, tipo: kind, id, presente: false });
    setBusy(null);
    if (!reply.ok) toast.error("Titolo non tolto", { description: reply.error });
    else {
      toast.success("Tolto dalla lista", { description: title });
      revalidator.revalidate();
    }
  };

  const deleteList = async () => {
    setBusy("lista");
    const reply = await postLists({ azione: "elimina", slug: list.slug });
    setBusy(null);
    if (!reply.ok) {
      toast.error("Lista non eliminata", { description: reply.error });
      return;
    }
    toast.success("Lista eliminata");
    navigate(`/utente/${encodeURIComponent(list.autore.user)}#liste`);
  };

  return (
    <main className="mx-auto min-h-[100svh] w-full max-w-page px-5 pb-24 pt-28 sm:px-8 lg:px-12">
      <header className="grid gap-8 border-b border-line pb-10 md:grid-cols-[minmax(0,1fr)_18rem] md:items-end">
        <div className="min-w-0">
          <Link to={`/utente/${encodeURIComponent(list.autore.user)}`} className="inline-flex items-center gap-2 text-[13px] text-white/55 transition hover:text-white">
            {list.autore.immagine_profilo && <img src={list.autore.immagine_profilo} alt="" className="h-6 w-6 rounded-full object-cover" />}
            Lista di <span className="font-semibold text-white/85">{list.autore.user}</span>
          </Link>
          <h1 className="mt-3 break-words font-display text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.03em] text-white sm:text-[3rem]">{list.nome}</h1>
          {list.descrizione && <p className="mt-3 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-white/65">{list.descrizione}</p>}
          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] tabular-nums text-white/45">
            <span>
              {list.titoli.length} {list.titoli.length === 1 ? "titolo" : "titoli"}
            </span>
            <span aria-hidden>·</span>
            <span>aggiornata il {dateFormat.format(new Date(list.aggiornato))}</span>
            {list.mia && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1" title={VISIBILITY[list.visibilita].hint}>
                  <VisibilityIcon className="h-3.5 w-3.5" aria-hidden />
                  {VISIBILITY[list.visibilita].label}
                </span>
              </>
            )}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {shareable && (
              <button type="button" onClick={share} className={clsx(primaryButtonClass, "h-11 px-5 text-sm")}>
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}
                {copied ? "Link copiato" : "Condividi"}
              </button>
            )}
            {list.mia && !editing && (
              <button type="button" onClick={() => setEditing(true)} className={clsx(secondaryButtonClass, "!h-11 !px-4 text-sm")}>
                <Pencil className="h-4 w-4" aria-hidden />
                Modifica
              </button>
            )}
            {list.mia &&
              (confirmDelete ? (
                <span className="inline-flex items-center gap-1 pl-1">
                  <span className="text-[13px] text-white/70">Eliminare la lista?</span>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] text-white/70 hover:bg-white/10 hover:text-white">
                    No
                  </button>
                  <button type="button" onClick={deleteList} disabled={busy === "lista"} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-red-300 hover:bg-red-500/15">
                    {busy === "lista" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                    Elimina
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-white/50 transition hover:bg-red-500/10 hover:text-red-300">
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Elimina
                </button>
              ))}
          </div>
          {list.mia && !shareable && <p className="mt-3 text-[12.5px] text-white/45">È privata: per condividerla, rendila visibile con il link.</p>}
        </div>
        <ListCover images={list.titoli.map((t) => t.immagine_poster ?? "").filter(Boolean)} className="hidden md:grid" />
      </header>

      {editing && <EditForm list={list} onDone={() => setEditing(false)} />}

      {list.titoli.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-line px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-white">La lista è vuota</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-white/55">
            {list.mia ? "Apri un film, una serie o un anime e usa il pulsante «Aggiungi a una lista»." : "Non ci sono ancora titoli."}
          </p>
          {list.mia && (
            <Link to="/film" className={clsx(primaryButtonClass, "mt-6 h-11 px-5 text-sm")}>
              Esplora il catalogo
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
          {list.titoli.map((t, index) => (
            <li key={`${t.kind}-${t.id}`} className="relative">
              <PosterCard href={t.absolute_url} title={t.titolo} poster={t.immagine_poster ?? ""} rating={t.voto} year={t.data_uscita} index={index} />
              {list.mia && (
                <button
                  type="button"
                  onClick={() => removeTitle(t.kind, t.id, t.titolo)}
                  disabled={busy === `${t.kind}-${t.id}`}
                  aria-label={`Togli ${t.titolo} dalla lista`}
                  title="Togli dalla lista"
                  className="absolute right-2 top-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white backdrop-blur transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  {busy === `${t.kind}-${t.id}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

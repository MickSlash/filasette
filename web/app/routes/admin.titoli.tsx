import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { CheckCircle2, ChevronLeft, ChevronRight, Loader2, Pencil, Search } from "lucide-react";
import AdminHeader, { AdminShell, KIND_LABEL, NewTitleLink } from "~/components/admin/AdminHeader";
import { inputClass } from "~/components/auth/Field";
import { ADMIN_KINDS, adminKind } from "~/components/admin/kinds";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Titoli | Admin Filasette" }, { name: "robots", content: "noindex" }];

type Row = {
  kind: "film" | "anime" | "serietv";
  id: number;
  titolo: string;
  absolute_url: string;
  bozza: boolean;
  immagine_poster: string | null;
  aggiornato_in_data: string | null;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const url = new URL(request.url);
  const kind = adminKind(url.searchParams.get("tipo"));
  const q = url.searchParams.get("q")?.trim() ?? "";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const search = new URLSearchParams({ page: String(page), ...(q ? { q } : {}) });
  const response = await apiFetch(`admin/${kind}/?${search}`, { token });
  const data = response.ok
    ? ((await response.json()) as { count: number; page: number; pages: number; results: Row[] })
    : { count: 0, page: 1, pages: 1, results: [] };
  return json({ kind, q, ...data, error: response.ok ? null : `Errore nel caricamento (${response.status}).` });
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });

export default function AdminTitles() {
  const { kind, q, count, page, pages, results, error } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const searching = navigation.state === "loading" && navigation.location?.pathname === "/admin/titoli";
  const deleted = params.get("eliminato");
  const pageLink = (p: number) => `?${new URLSearchParams({ tipo: kind, ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <AdminShell>
      <AdminHeader title="Titoli" description="Cerca un titolo per modificarlo, gestirne stagioni ed episodi o eliminarlo." actions={<NewTitleLink kind={kind} />} />

      {deleted && (
        <p role="status" className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 ring-1 ring-inset ring-emerald-400/30">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          &laquo;{deleted}&raquo; è stato eliminato.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div role="tablist" aria-label="Tipo di contenuto" className="inline-flex w-fit rounded-full bg-white/[0.06] p-1 ring-1 ring-white/10">
          {ADMIN_KINDS.map((k) => (
            <Link
              key={k}
              to={`?tipo=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              role="tab"
              aria-selected={k === kind}
              className={clsx(
                "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                k === kind ? "bg-white text-ink" : "text-white/60 hover:text-white",
              )}
            >
              {KIND_LABEL[k]}
            </Link>
          ))}
        </div>
        <Form method="get" className="relative flex-1 sm:max-w-md" role="search">
          <input type="hidden" name="tipo" value={kind} />
          <label htmlFor="admin-search" className="sr-only">
            Cerca per titolo
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
          <input id="admin-search" name="q" defaultValue={q} placeholder="Cerca per titolo…" className={clsx(inputClass, "pl-11 pr-10")} />
          {searching && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-white/50" aria-hidden />}
        </Form>
        <p className="text-sm tabular-nums text-white/45 sm:ml-auto">{count} titoli</p>
      </div>

      {error && <p className="mt-6 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200 ring-1 ring-inset ring-red-400/30">{error}</p>}

      {results.length === 0 && !error ? (
        <p className="mt-10 rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center text-white/60">
          {q ? `Nessun risultato per «${q}».` : "Nessun titolo."}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-ink-3 ring-1 ring-white/10">
          {results.map((row) => (
            <li key={row.id}>
              <Link
                to={`/admin/modifica/${row.kind}/${row.id}`}
                className="group flex items-center gap-4 px-4 py-3 transition hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:outline-none"
              >
                <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md bg-white/[0.05]">
                  {row.immagine_poster && <img src={row.immagine_poster} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{row.titolo}</p>
                  <p className="text-xs text-white/45">
                    {row.aggiornato_in_data ? `Aggiornato il ${dateFormat.format(new Date(row.aggiornato_in_data))}` : "—"}
                  </p>
                </div>
                {row.bozza && <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold text-black">Bozza</span>}
                <Pencil className="h-4 w-4 shrink-0 text-white/30 transition group-hover:text-white" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pagine" className="mt-6 flex items-center justify-center gap-3 text-sm">
          {page > 1 ? (
            <Link to={pageLink(page - 1)} className="inline-flex h-10 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08]">
              <ChevronLeft className="h-4 w-4" aria-hidden />
              Precedente
            </Link>
          ) : (
            <span className="w-[120px]" />
          )}
          <span className="tabular-nums text-white/60">
            Pagina {page} di {pages}
          </span>
          {page < pages ? (
            <Link to={pageLink(page + 1)} className="inline-flex h-10 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08]">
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

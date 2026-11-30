import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Clapperboard } from "lucide-react";
import AdminHeader, { AdminShell, KIND_LABEL, NewTitleLink } from "~/components/admin/AdminHeader";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Admin | Filasette" }, { name: "robots", content: "noindex" }];

type Recent = {
  kind: "film" | "anime" | "serietv";
  id: number;
  titolo: string;
  absolute_url: string;
  bozza: boolean;
  immagine_poster: string | null;
  creato_in_data: string | null;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const response = await apiFetch("admin/recenti/", { token });
  const recent = response.ok ? ((await response.json()) as Recent[]) : [];
  return json({ recent, error: response.ok ? null : `Non riesco a caricare gli ultimi titoli (${response.status}).` });
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });

export default function AdminIndex() {
  const { recent, error } = useLoaderData<typeof loader>();

  return (
    <AdminShell>
      <AdminHeader
        title="Panoramica"
        description="Gli ultimi titoli inseriti, bozze comprese: clicca per modificarli. Le bozze sono visibili solo allo staff."
        actions={
          <>
            <NewTitleLink kind="film" />
            <NewTitleLink kind="anime" />
            <NewTitleLink kind="serietv" />
          </>
        }
      />

      {error && <p className="mt-6 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200 ring-1 ring-inset ring-red-400/30">{error}</p>}

      {recent.length === 0 && !error ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center">
          <Clapperboard className="h-10 w-10 text-white/30" aria-hidden />
          <p className="mt-3 text-white/70">Ancora nessun titolo: inizia aggiungendone uno.</p>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
          {recent.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <Link to={`/admin/modifica/${item.kind}/${item.id}`} className="group block focus-visible:outline-none">
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-white/[0.04] ring-1 ring-white/10 transition group-hover:ring-white/30 group-focus-visible:ring-2 group-focus-visible:ring-white/80">
                  {item.immagine_poster && (
                    <img src={item.immagine_poster} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
                  )}
                  <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur">
                    {KIND_LABEL[item.kind]}
                  </span>
                  {item.bozza && (
                    <span className="absolute right-2 top-2 rounded-full bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold text-black">Bozza</span>
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-semibold text-white">{item.titolo}</p>
                {item.creato_in_data && <p className="text-xs text-white/45">{dateFormat.format(new Date(item.creato_in_data))}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}

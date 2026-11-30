import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import clsx from "clsx";
import { useState } from "react";
import AdminHeader, { AdminShell, KIND_LABEL } from "~/components/admin/AdminHeader";
import TitleForm, { Card, type AdminGenre } from "~/components/admin/TitleForm";
import TmdbSearch, { TmdbBadge } from "~/components/admin/TmdbSearch";
import type { TmdbPrefill } from "~/components/admin/tmdb";
import { ADMIN_KINDS, adminKind } from "~/components/admin/kinds";
import { callApi, failure, readMultipart, toApiForm, type ActionResult } from "~/utils/adminApi.server";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Nuovo titolo | Admin Filasette" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const kind = adminKind(new URL(request.url).searchParams.get("tipo"));
  const response = await apiFetch(`admin/generi/${kind}/`, { token });
  const genres = response.ok ? ((await response.json()) as AdminGenre[]) : [];
  return json({ kind, genres });
}

export async function action({ request }: ActionFunctionArgs) {
  const { token } = await requireStaff(request);
  const kind = adminKind(new URL(request.url).searchParams.get("tipo"));
  let form: FormData;
  try {
    form = await readMultipart(request);
  } catch {
    return failure({ message: "Un file supera i 20 MB." }, 413);
  }
  const body = toApiForm(form, ["intent", "tmdb_id"]);
  const tmdbId = Number(form.get("tmdb_id")) || null;
  if (form.get("intent") === "draft") body.set("bozza", "true");

  const { response, error } = await callApi(`admin/${kind}/`, { method: "POST", token, body });
  if (error || !response) return failure(error ?? { message: "Errore sconosciuto." }, response?.status ?? 502);
  const created = (await response.json()) as { id: number };
  // Dopo la creazione si passa alla modifica (per anime e serie: stagioni ed episodi)
  // L'id TMDB resta nell'indirizzo: serve a importare i nomi degli episodi
  return redirect(`/admin/modifica/${kind}/${created.id}?creato=1${tmdbId && kind !== "film" ? `&tmdb=${tmdbId}` : ""}`);
}

export default function NewTitle() {
  const { kind, genres } = useLoaderData<typeof loader>();
  const data = useActionData<ActionResult>();
  const navigation = useNavigation();
  const [prefill, setPrefill] = useState<TmdbPrefill | null>(null);

  return (
    <AdminShell>
      <AdminHeader title="Nuovo titolo" description="Compila i dati e carica le immagini: vengono convertite in WebP e ridimensionate automaticamente." />

      <div role="tablist" aria-label="Tipo di contenuto" className="mt-6 inline-flex rounded-full bg-white/[0.06] p-1 ring-1 ring-white/10">
        {ADMIN_KINDS.map((k) => (
          <Link
            key={k}
            to={`?tipo=${k}`}
            onClick={() => setPrefill(null)}
            role="tab"
            aria-selected={k === kind}
            replace
            className={clsx(
              "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              k === kind ? "bg-white text-ink" : "text-white/60 hover:text-white",
            )}
          >
            {KIND_LABEL[k]}
          </Link>
        ))}
      </div>

      <div className="mt-6">
        {prefill ? (
          <TmdbBadge prefill={prefill} kind={kind} onClear={() => setPrefill(null)} />
        ) : (
          <Card key={kind} title="Importa da TheMovieDB">
            <p className="-mt-1 text-sm text-white/55">
              Cerca il titolo e sceglilo: trama, voto, generi, trailer, poster, sfondo, logo e screenshot vengono compilati da soli. Oppure compila il form qui sotto a mano.
            </p>
            <TmdbSearch kind={kind} onPick={setPrefill} />
          </Card>
        )}
      </div>

      {/* key: cambiando tipo o scegliendo un titolo da TMDB il form riparte da zero */}
      <TitleForm
        key={`${kind}-${prefill?.tmdb_id ?? "mano"}`}
        kind={kind}
        prefill={prefill}
        hidden={prefill ? { tmdb_id: String(prefill.tmdb_id) } : undefined}
        genres={genres}
        fields={data?.fields}
        message={data?.message}
        submitting={navigation.state === "submitting"}
        intent={navigation.formData?.get("intent")}
      />
    </AdminShell>
  );
}

import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import AdminHeader, { AdminShell, KIND_LABEL } from "~/components/admin/AdminHeader";
import SeasonsManager from "~/components/admin/SeasonsManager";
import TitleForm, { type AdminGenre, type EditTitle } from "~/components/admin/TitleForm";
import { adminKind } from "~/components/admin/kinds";
import { callApi, failure, readMultipart, toApiForm, type ActionResult } from "~/utils/adminApi.server";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: `${data?.title.titolo ?? "Modifica"} | Admin Filasette` },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const kind = adminKind(params.kind);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw new Response("Titolo non trovato", { status: 404 });
  const [titleRes, genresRes] = await Promise.all([apiFetch(`admin/${kind}/${id}/`, { token }), apiFetch(`admin/generi/${kind}/`, { token })]);
  if (titleRes.status === 404) throw new Response("Titolo non trovato", { status: 404 });
  if (!titleRes.ok) throw new Response("Non riesco a caricare il titolo.", { status: titleRes.status });
  const title = (await titleRes.json()) as EditTitle;
  return json({
    kind,
    title,
    genres: genresRes.ok ? ((await genresRes.json()) as AdminGenre[]) : [],
  });
}

type BulkEpisode = { numero_episodio: number; nome_episodio: string; streaming_url: string };

/** Righe incollate → episodi. Formati: "numero | nome | link", "nome | link", "link". */
function parseBulk(text: string, first: number): { episodes: BulkEpisode[]; errors: string[] } {
  const episodes: BulkEpisode[] = [];
  const errors: string[] = [];
  let next = first;
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line, index) => {
      const parts = line.split(/\s*[|\t]\s*/);
      // "numero | nome | " (link da completare) va segnalato, non scambiato per "nome | link"
      if (parts.length >= 3 && !parts[parts.length - 1]) {
        errors.push(`Riga ${index + 1}: manca il link dell'episodio.`);
        next += 1;
        return;
      }
      while (parts.length && !parts[parts.length - 1]) parts.pop();
      let numero = next;
      let nome: string;
      let url: string;
      if (parts.length >= 3) {
        numero = Number(parts[0]);
        nome = parts.slice(1, -1).join(" | ");
        url = parts[parts.length - 1];
      } else if (parts.length === 2) {
        [nome, url] = parts;
      } else {
        url = parts[0];
        nome = `Episodio ${numero}`;
      }
      if (!Number.isInteger(numero)) errors.push(`Riga ${index + 1}: il numero dell'episodio non è valido.`);
      if (!/^https:\/\//.test(url)) errors.push(`Riga ${index + 1}: l'ultimo valore deve essere il link https://…`);
      episodes.push({ numero_episodio: numero, nome_episodio: nome, streaming_url: url });
      next = (Number.isInteger(numero) ? numero : next) + 1;
    });
  if (episodes.length === 0) errors.push("Incolla almeno una riga.");
  return { episodes, errors };
}

export async function action({ request, params }: ActionFunctionArgs) {
  const { token } = await requireStaff(request);
  const kind = adminKind(params.kind);
  const id = Number(params.id);

  let form: FormData;
  try {
    form = (request.headers.get("Content-Type") ?? "").includes("multipart/form-data") ? await readMultipart(request) : await request.formData();
  } catch {
    return failure({ message: "Un file supera i 20 MB." }, 413);
  }
  const intent = String(form.get("intent") ?? "");
  const value = (name: string) => String(form.get(name) ?? "");
  const jsonBody = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const run = async (path: string, init: RequestInit, notice: string) => {
    const { error } = await callApi(path, { ...init, token }, intent);
    if (error) return failure(error);
    return json<ActionResult>({ ok: true, intent, notice });
  };

  switch (intent) {
    case "save":
      return run(`admin/${kind}/${id}/`, { method: "POST", body: toApiForm(form, ["intent"]) }, "Modifiche salvate.");
    case "delete": {
      const { error } = await callApi(`admin/${kind}/${id}/`, { method: "DELETE", token }, intent);
      if (error) return failure(error);
      return redirect(`/admin/titoli?tipo=${kind}&eliminato=${encodeURIComponent(value("titolo"))}`);
    }
    case "season_create":
      return run(`admin/${kind}/${id}/stagioni/`, { method: "POST", ...jsonBody({ numero_stagione: value("numero_stagione") }) }, "Stagione creata.");
    case "season_delete":
      return run(`admin/${kind}/stagioni/${Number(value("season_id"))}/`, { method: "DELETE" }, "Stagione eliminata.");
    case "episode_create":
      return run(
        `admin/${kind}/stagioni/${Number(value("season_id"))}/episodi/`,
        { method: "POST", body: toApiForm(form, ["intent", "season_id"]) },
        "Episodio aggiunto.",
      );
    case "episode_update":
      return run(
        `admin/${kind}/episodi/${Number(value("episode_id"))}/`,
        { method: "POST", body: toApiForm(form, ["intent", "episode_id"]) },
        "Episodio salvato.",
      );
    case "episode_delete":
      return run(`admin/${kind}/episodi/${Number(value("episode_id"))}/`, { method: "DELETE" }, "Episodio eliminato.");
    case "special_create":
      return run(
        `admin/${kind}/stagioni/${Number(value("season_id"))}/speciali/`,
        { method: "POST", body: toApiForm(form, ["intent", "season_id"]) },
        "Speciale aggiunto.",
      );
    case "special_update":
      return run(
        `admin/${kind}/speciali/${Number(value("special_id"))}/`,
        { method: "POST", body: toApiForm(form, ["intent", "special_id"]) },
        "Speciale salvato.",
      );
    case "special_delete":
      return run(`admin/${kind}/speciali/${Number(value("special_id"))}/`, { method: "DELETE" }, "Speciale eliminato.");
    case "episodes_bulk": {
      const first = Number(value("primo_numero")) || 1;
      const { episodes, errors } = parseBulk(value("testo"), first);
      if (errors.length) return failure({ intent, fields: { testo: errors }, message: "Correggi le righe indicate." });
      return run(
        `admin/${kind}/stagioni/${Number(value("season_id"))}/episodi/blocco/`,
        { method: "POST", ...jsonBody({ episodi: episodes }) },
        `${episodes.length} episodi inseriti.`,
      );
    }
    case "episodes_rename": {
      let body: unknown;
      try {
        body = JSON.parse(value("dati"));
      } catch {
        return failure({ intent, message: "Dati non validi." });
      }
      const { response, error } = await callApi(
        `admin/${kind}/stagioni/${Number(value("season_id"))}/nomi/`,
        { method: "POST", token, ...jsonBody(body) },
        intent,
      );
      if (error || !response) return failure(error ?? { intent, message: "Errore sconosciuto." });
      const result = (await response.json()) as { rinominati: number; creati?: number; miniature: number };
      const parts = [`${result.rinominati} nomi aggiornati`];
      if (result.creati) parts.unshift(`${result.creati} episodi aggiunti`);
      if (result.miniature) parts.push(`${result.miniature} miniature aggiunte`);
      return json<ActionResult>({ ok: true, intent, notice: `${parts.join(", ")}.` });
    }
    case "episodes_frames": {
      // Miniature prese dal video (ffmpeg sul backend), a piccoli blocchi
      let body: unknown;
      try {
        body = JSON.parse(value("dati"));
      } catch {
        return failure({ intent, message: "Dati non validi." });
      }
      const { response, error } = await callApi(
        `admin/${kind}/stagioni/${Number(value("season_id"))}/miniature-video/`,
        { method: "POST", token, ...jsonBody(body) },
        intent,
      );
      if (error || !response) return failure(error ?? { intent, message: "Errore sconosciuto." });
      const result = (await response.json()) as { miniature: number; saltati: number; errori: { numero: number; messaggio: string }[] };
      return json({ ok: true, intent, frames: result });
    }
    default:
      return failure({ message: "Azione non riconosciuta." });
  }
}

/** Eliminazione del titolo con conferma esplicita. */
function DeleteTitle({ title }: { title: EditTitle }) {
  const navigation = useNavigation();
  const [armed, setArmed] = useState(false);
  const deleting = navigation.state === "submitting" && navigation.formData?.get("intent") === "delete";
  const episodes = title.stagioni.reduce((sum, s) => sum + s.episodi.length, 0);

  return (
    <section className="rounded-2xl bg-red-500/[0.06] p-5 ring-1 ring-inset ring-red-400/25">
      <h2 className="flex items-center gap-2 text-sm font-bold text-red-200">
        <AlertTriangle className="h-4 w-4" aria-hidden />
        Elimina il titolo
      </h2>
      <p className="mt-2 text-xs leading-relaxed text-white/55">
        Vengono cancellati anche commenti, preferiti, screenshot
        {title.stagioni.length > 0 ? `, ${title.stagioni.length} stagioni e ${episodes} episodi` : ""} e i link dei video. Non si può annullare.
      </p>
      <Form method="post" className="mt-3 space-y-3">
        <input type="hidden" name="intent" value="delete" />
        <input type="hidden" name="titolo" value={title.titolo} />
        <label className="flex items-center gap-2 text-sm text-white/75">
          <input type="checkbox" checked={armed} onChange={(e) => setArmed(e.target.checked)} className="h-4 w-4 accent-red-500" />
          Ho capito, voglio eliminarlo
        </label>
        <button
          type="submit"
          disabled={!armed || deleting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-red-500/90 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
          Elimina definitivamente
        </button>
      </Form>
    </section>
  );
}

export default function EditTitlePage() {
  const { kind, title, genres } = useLoaderData<typeof loader>();
  const data = useActionData<ActionResult>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const saved = data?.intent === "save" && data.ok;
  const justCreated = params.get("creato") === "1" && !data;
  const saveErrors = data?.intent === "save" || data?.intent === "delete" ? data : undefined;

  return (
    <AdminShell>
      <AdminHeader
        title={title.titolo}
        description={`${KIND_LABEL[kind]} · ${title.bozza ? "bozza, visibile solo allo staff" : "pubblicato"}`}
        actions={
          <>
            <Link
              to={title.absolute_url}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              Vedi la pagina
            </Link>
          </>
        }
      />

      {(saved || justCreated) && (
        <p role="status" className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 ring-1 ring-inset ring-emerald-400/30">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          {justCreated
            ? kind === "film"
              ? "Titolo creato."
              : "Titolo creato: ora aggiungi stagioni ed episodi qui sotto."
            : "Modifiche salvate."}
        </p>
      )}

      <TitleForm
        key={`${title.id}-${title.screenshots.map((s) => s.id).join(",")}-${title.immagine_poster}-${title.immagine_background}-${title.logo}`}
        kind={kind}
        genres={genres}
        initial={title}
        fields={saveErrors?.fields}
        message={saveErrors && !saveErrors.ok ? saveErrors.message : undefined}
        submitting={navigation.state === "submitting"}
        intent={navigation.formData?.get("intent")}
      />

      {kind !== "film" && <SeasonsManager seasons={title.stagioni} kind={kind} title={title.titolo} />}

      {/* Fuori dal form del titolo: un form non può contenerne un altro */}
      <div className="mt-6 lg:ml-auto lg:max-w-[380px]">
        <DeleteTitle title={title} />
      </div>
    </AdminShell>
  );
}

export function ErrorBoundary() {
  return (
    <AdminShell>
      <div className={clsx("mt-10 rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center")}>
        <p className="text-white/70">Titolo non trovato o non accessibile.</p>
        <Link to="/admin/titoli" className="mt-4 inline-block font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white">
          Torna all&apos;elenco dei titoli
        </Link>
      </div>
    </AdminShell>
  );
}

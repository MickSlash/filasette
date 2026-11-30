import { json, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useFetcher, useLoaderData } from "@remix-run/react";
import { Check, Flag, Loader2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import AdminHeader, { AdminShell, KIND_LABEL } from "~/components/admin/AdminHeader";
import { callApi, failure, type ActionResult } from "~/utils/adminApi.server";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";
import { REPORT_REASONS } from "~/components/comments/constants";

export const meta: MetaFunction = () => [{ title: "Segnalazioni | Admin Filasette" }, { name: "robots", content: "noindex" }];

type Report = {
  tipo: "film" | "anime" | "serietv";
  id: number;
  commento: string;
  data_commento: string;
  utente: string;
  titolo: string;
  url: string;
  segnalazioni: number;
  motivi: string[];
  ultima_segnalazione: string;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const response = await apiFetch("admin/commenti/segnalati/", { token });
  if (!response.ok) throw new Response("Segnalazioni non disponibili", { status: response.status });
  const { results } = (await response.json()) as { results: Report[] };
  return json({ reports: results });
}

/** `DISMISS`: il commento resta e le segnalazioni spariscono. `REMOVE`: elimina il commento. */
export async function action({ request }: ActionFunctionArgs) {
  const { token } = await requireStaff(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = Number(form.get("id"));
  const path = String(form.get("url") ?? "").match(/^\/(film|anime|serietv)\/([^/?#]+)\/?$/);
  if (!path || !Number.isInteger(id)) return failure({ intent, message: "Commento non valido." });
  const target =
    intent === "REMOVE" ? `${path[1]}/${path[2]}/commento/${id}/` : intent === "DISMISS" ? `admin/commenti/segnalati/${path[1]}/${id}/` : null;
  if (!target) return failure({ intent, message: "Operazione non valida." });
  const { error } = await callApi(target, { method: "DELETE", token }, intent);
  if (error) return failure(error);
  return json<ActionResult>({ ok: true, intent });
}

const reasonLabel = (value: string) => REPORT_REASONS.find((reason) => reason.value === value)?.label ?? value;
const plainText = (text: string) => text.replace(/\[img\].*?\[\/img\]/g, "[immagine]");

function ReportCard({ report }: { report: Report }) {
  const fetcher = useFetcher<ActionResult>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = fetcher.state !== "idle";
  const done = fetcher.state === "idle" && fetcher.data?.ok;

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.ok) toast.success(fetcher.data.intent === "REMOVE" ? "Commento eliminato" : "Segnalazioni archiviate");
    else toast.error("Operazione non riuscita", { description: fetcher.data.message });
  }, [fetcher.state, fetcher.data]);

  if (done) return null;
  const submit = (intent: "REMOVE" | "DISMISS") => fetcher.submit({ intent, id: String(report.id), url: report.url }, { method: "post" });
  const button = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors disabled:opacity-50";

  return (
    <li className="rounded-2xl bg-white/[0.035] p-5 ring-1 ring-white/10">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-200">
          <Flag className="h-3.5 w-3.5" aria-hidden />
          {report.segnalazioni}
        </span>
        {report.motivi.map((motivo) => (
          <span key={motivo} className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/70">
            {reasonLabel(motivo)}
          </span>
        ))}
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-white/85">{plainText(report.commento)}</p>
      <p className="mt-3 text-[13px] text-white/50">
        <Link to={`/utente/${encodeURIComponent(report.utente)}`} className="font-semibold text-white/75 hover:text-white">
          {report.utente}
        </Link>
        {" su "}
        <Link to={`${report.url}#commenti`} className="font-semibold text-white/75 hover:text-white">
          {report.titolo}
        </Link>
        {` · ${KIND_LABEL[report.tipo]} · ultima segnalazione ${new Date(report.ultima_segnalazione).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-1">
        {confirmDelete ? (
          <>
            <span className="mr-1 text-[13px] text-white/70">Eliminare il commento?</span>
            <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className={`${button} text-white/70 hover:bg-white/10 hover:text-white`}>
              Annulla
            </button>
            <button type="button" disabled={busy} onClick={() => submit("REMOVE")} className={`${button} text-red-300 hover:bg-red-500/15 hover:text-red-200`}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              Elimina
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={`${button} text-red-300 hover:bg-red-500/15 hover:text-red-200`}>
              <Trash2 className="h-4 w-4" aria-hidden />
              Elimina commento
            </button>
            <button type="button" disabled={busy} onClick={() => submit("DISMISS")} className={`${button} text-white/70 hover:bg-white/10 hover:text-white`}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              Tutto regolare
            </button>
          </>
        )}
      </div>
    </li>
  );
}

export default function AdminReports() {
  const { reports } = useLoaderData<typeof loader>();
  return (
    <AdminShell>
      <AdminHeader title="Segnalazioni" description="Commenti segnalati dagli utenti, prima quelli con più segnalazioni." />
      {reports.length === 0 ? (
        <p className="py-16 text-center text-sm text-white/45">Nessun commento segnalato.</p>
      ) : (
        <ul className="mt-6 grid gap-4 lg:grid-cols-2">
          {reports.map((report) => (
            <ReportCard key={`${report.tipo}-${report.id}`} report={report} />
          ))}
        </ul>
      )}
    </AdminShell>
  );
}

import { json } from "@remix-run/node";
import { COMMENT_MAX_LENGTH, REPORT_REASONS, type CommentActionResult, type CommentIntent } from "~/components/comments/constants";
import { apiFetch, readErrors } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

/**
 * Gestisce creazione, modifica, eliminazione e segnalazione dei commenti di un titolo.
 * `MediaComments` invia i form alla route corrente, quindi ogni pagina di dettaglio
 * (anime, film, serie TV) esporta un'action che delega qui.
 */
export async function handleMediaCommentAction(request: Request) {
  const formData = await request.formData();
  const intent = formData.get("intent") as CommentIntent | null;
  const reply = (body: CommentActionResult, status = 200) => json<CommentActionResult>({ intent: intent ?? undefined, ...body }, { status });

  if (intent !== "CREATE" && intent !== "UPDATE" && intent !== "REMOVE" && intent !== "REPORT") {
    return reply({ success: false, error: "Operazione non valida." }, 400);
  }

  const token = await getToken(request);
  if (!token) return reply({ success: false, error: "Accedi per commentare." }, 401);

  // mediaId è l'absolute_url del titolo, es. "/anime/frieren/"
  const mediaId = String(formData.get("mediaId") ?? "");
  const commento = String(formData.get("commento") ?? "").trim();
  const motivo = String(formData.get("motivo") ?? "");
  const pk = Number(formData.get("pk"));
  const path = mediaId.match(/^\/(film|anime|serietv)\/([^/?#]+)\/?$/);
  if (!path) return reply({ success: false, error: "Titolo non valido." }, 400);
  if (intent !== "CREATE" && !Number.isInteger(pk)) return reply({ success: false, error: "Commento non valido." }, 400);
  if (intent === "REPORT" && !REPORT_REASONS.some((reason) => reason.value === motivo)) {
    return reply({ success: false, error: "Motivo non valido." }, 400);
  }
  if (intent === "CREATE" || intent === "UPDATE") {
    if (!commento) return reply({ success: false, error: "Il commento è vuoto." }, 400);
    if (commento.length > COMMENT_MAX_LENGTH) {
      return reply({ success: false, error: `Il commento supera i ${COMMENT_MAX_LENGTH} caratteri.` }, 400);
    }
  }

  const base = `${path[1]}/${path[2]}`;
  const jsonBody = { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commento }) };
  let response: Response;
  try {
    if (intent === "CREATE") response = await apiFetch(`${base}/commenta/`, { method: "POST", token, ...jsonBody });
    else if (intent === "UPDATE") response = await apiFetch(`${base}/commento/${pk}/`, { method: "PATCH", token, ...jsonBody });
    else if (intent === "REPORT") {
      response = await apiFetch(`${base}/commento/${pk}/segnala/`, {
        method: "POST",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      });
    }
    else response = await apiFetch(`${base}/commento/${pk}/`, { method: "DELETE", token });
  } catch (error) {
    console.error("Errore azione commento:", error);
    return reply({ success: false, error: "Il server non risponde: riprova tra poco." }, 502);
  }

  if (!response.ok) {
    if (response.status === 401) return reply({ success: false, error: "Sessione scaduta: accedi di nuovo." }, 401);
    if (response.status === 404) {
      const error = intent === "CREATE" ? "Questo titolo non si può commentare (è una bozza o non esiste più)." : "Commento non trovato.";
      return reply({ success: false, error }, 404);
    }
    if (response.status === 429) {
      const error = intent === "REPORT" ? "Hai inviato troppe segnalazioni: riprova più tardi." : "Stai commentando troppo in fretta: riprova tra un minuto.";
      return reply({ success: false, error }, 429);
    }
    const { fields, message } = await readErrors(response);
    return reply({ success: false, error: fields.commento?.[0] ?? message }, response.status >= 500 ? 502 : response.status);
  }
  return reply({ success: true });
}

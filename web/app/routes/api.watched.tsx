import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";
import { normalizeHref, type MarkResult, type WatchedLists } from "~/utils/watched";

// Proxy dei "visti": l'elenco dei titoli visti per intero e dei preferiti (badge sulle locandine)
// e il segno a mano su film, episodi e titoli interi. Il token resta nel cookie
// httpOnly della sessione.

const KINDS = ["film", "anime", "serietv"];
const noStore = { "Cache-Control": "private, no-store" };

/** GET → WatchedLists */
export async function loader({ request }: LoaderFunctionArgs) {
  const empty: WatchedLists = { authenticated: false, visti: [], preferiti: [] };
  const token = await getToken(request);
  if (!token) return json(empty, { headers: noStore });
  try {
    const res = await apiFetch("visti/", { token, signal: request.signal, timeoutMs: 8000 });
    if (!res.ok) return json<WatchedLists>({ ...empty, authenticated: res.status !== 401, error: true }, { headers: noStore });
    const data = (await res.json()) as { visti?: string[]; preferiti?: string[] };
    return json<WatchedLists>(
      { authenticated: true, visti: (data.visti ?? []).map(normalizeHref), preferiti: (data.preferiti ?? []).map(normalizeHref) },
      { headers: noStore },
    );
  } catch {
    return json<WatchedLists>({ ...empty, authenticated: true, error: true }, { headers: noStore });
  }
}

/** POST JSON MarkRequest → MarkResult */
export async function action({ request }: ActionFunctionArgs) {
  const fail = (error: string, status: number) =>
    json<MarkResult>({ ok: false, visto: false, titoloVisto: false, url: null, contenuti: 0, error }, { status });
  if (request.method !== "POST") return fail("Metodo non consentito.", 405);
  const token = await getToken(request);
  if (!token) return fail("Accedi per segnare cosa hai visto.", 401);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Richiesta non valida.", 400);
  }
  const episodio = Number(body.episodio);
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const byEpisode = body.episodio !== undefined;
  if (!KINDS.includes(String(body.tipo)) || typeof body.visto !== "boolean" || (byEpisode ? !(Number.isInteger(episodio) && episodio > 0) : !slug)) {
    return fail("Richiesta non valida.", 400);
  }

  try {
    const res = await apiFetch("visto/", {
      token,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        byEpisode ? { tipo: body.tipo, episodio, speciale: body.speciale === true, visto: body.visto } : { tipo: body.tipo, slug, visto: body.visto },
      ),
      timeoutMs: 10000,
    });
    const data = (await res.json().catch(() => ({}))) as { visto?: boolean; titolo_visto?: boolean; url?: string; contenuti?: number; detail?: string };
    if (!res.ok) {
      const message = res.status === 429 ? "Stai andando troppo veloce: riprova tra un minuto." : data.detail || "Modifica non salvata.";
      return fail(message, res.status === 401 || res.status === 429 || res.status === 404 ? res.status : 502);
    }
    return json<MarkResult>({
      ok: true,
      visto: Boolean(data.visto),
      titoloVisto: Boolean(data.titolo_visto),
      url: data.url ? normalizeHref(data.url) : null,
      contenuti: data.contenuti ?? 0,
    });
  } catch {
    return fail("Modifica non salvata.", 502);
  }
}

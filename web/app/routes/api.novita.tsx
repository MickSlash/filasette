import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

// Proxy degli avvisi dei nuovi episodi dei Preferiti (campanella nella barra in alto).
// Chi non ha fatto l'accesso riceve un elenco vuoto.

export type NewEpisodesItem = {
  tipo: "anime" | "serietv";
  id: number;
  titolo: string;
  url: string;
  /** Pagina del primo episodio nuovo */
  href: string;
  poster: string | null;
  nuovi: number;
  /** Es. "S2 · E5" */
  etichetta: string;
};

export type NewEpisodes = { totale: number; elementi: NewEpisodesItem[] };

const EMPTY: NewEpisodes = { totale: 0, elementi: [] };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await getToken(request);
  if (!token) return json(EMPTY);
  try {
    const res = await apiFetch("novita/", { token, timeoutMs: 8000 });
    if (!res.ok) return json(EMPTY);
    return json((await res.json()) as NewEpisodes, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return json(EMPTY);
  }
}

/** POST JSON { tipo?, id? } → { ok }: senza tipo e id segna come letti tutti gli avvisi */
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return json({ ok: false }, { status: 405 });
  const token = await getToken(request);
  if (!token) return json({ ok: false }, { status: 401 });
  let body: { tipo?: unknown; id?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // corpo vuoto: tutti
  }
  const payload: Record<string, unknown> = {};
  if (body.tipo === "anime" || body.tipo === "serietv") {
    payload.tipo = body.tipo;
    const id = Number(body.id);
    if (Number.isInteger(id) && id > 0) payload.id = id;
  }
  try {
    const res = await apiFetch("novita/lette/", {
      token,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      timeoutMs: 8000,
    });
    return json({ ok: res.ok });
  } catch {
    return json({ ok: false });
  }
}

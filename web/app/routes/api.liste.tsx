import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";
import type { ListSummary, ListsReply } from "~/utils/lists";

// Proxy delle liste personali. Il token resta nel cookie httpOnly della sessione.
//   GET  ?tipo=&id=  → le mie liste (con `contiene` per quel titolo)
//   POST JSON ListsRequest

const KINDS = ["film", "anime", "serietv"];
const noStore = { "Cache-Control": "private, no-store" };

/** Primo messaggio d'errore delle API (campi o testo). */
async function errorOf(response: Response) {
  try {
    const data = (await response.json()) as Record<string, unknown>;
    if (typeof data.detail === "string") return data.detail;
    for (const value of Object.values(data)) if (Array.isArray(value) && value.length) return String(value[0]);
  } catch {
    // risposta senza corpo
  }
  return response.status === 429 ? "Troppe modifiche di fila: riprova tra poco." : "Non è andata: riprova.";
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await getToken(request);
  if (!token) return json<ListsReply>({ ok: false, error: "Accedi per usare le liste." }, { status: 401, headers: noStore });
  const url = new URL(request.url);
  const tipo = url.searchParams.get("tipo");
  const id = Number(url.searchParams.get("id"));
  const query = tipo && KINDS.includes(tipo) && Number.isInteger(id) && id > 0 ? `?tipo=${tipo}&id=${id}` : "";
  try {
    const response = await apiFetch(`liste/${query}`, { token, signal: request.signal, timeoutMs: 8000 });
    if (!response.ok) return json<ListsReply>({ ok: false, error: await errorOf(response) }, { status: response.status, headers: noStore });
    const data = (await response.json()) as { liste: ListSummary[] };
    return json<ListsReply>({ ok: true, liste: data.liste }, { headers: noStore });
  } catch {
    return json<ListsReply>({ ok: false, error: "Il server non risponde: riprova tra poco." }, { status: 502, headers: noStore });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const fail = (error: string, status = 400) => json<ListsReply>({ ok: false, error }, { status });
  const token = await getToken(request);
  if (!token) return fail("Accedi per usare le liste.", 401);
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Richiesta non valida.");
  }
  const slug = typeof body.slug === "string" && /^[A-Za-z0-9]{1,32}$/.test(body.slug) ? body.slug : null;
  const send = (path: string, method: string, data?: unknown) =>
    apiFetch(path, { token, method, headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined, timeoutMs: 10000 });

  try {
    switch (body.azione) {
      case "crea": {
        const tipo = KINDS.includes(String(body.tipo)) ? String(body.tipo) : undefined;
        const id = Number(body.id);
        const response = await send("liste/", "POST", {
          nome: String(body.nome ?? ""),
          descrizione: String(body.descrizione ?? ""),
          visibilita: body.visibilita,
          ...(tipo && Number.isInteger(id) && id > 0 ? { tipo, id } : {}),
        });
        if (!response.ok) return fail(await errorOf(response), response.status);
        const data = (await response.json()) as { slug: string };
        return json<ListsReply>({ ok: true, slug: data.slug });
      }
      case "titolo": {
        const id = Number(body.id);
        if (!slug || !KINDS.includes(String(body.tipo)) || !Number.isInteger(id) || typeof body.presente !== "boolean") return fail("Richiesta non valida.");
        const response = await send(`liste/${slug}/titoli/`, "POST", { tipo: body.tipo, id, presente: body.presente });
        if (!response.ok) return fail(await errorOf(response), response.status);
        return json<ListsReply>({ ok: true });
      }
      case "modifica": {
        if (!slug) return fail("Richiesta non valida.");
        const data: Record<string, string> = {};
        for (const key of ["nome", "descrizione", "visibilita"] as const) if (typeof body[key] === "string") data[key] = body[key] as string;
        const response = await send(`liste/${slug}/`, "PATCH", data);
        if (!response.ok) return fail(await errorOf(response), response.status);
        return json<ListsReply>({ ok: true });
      }
      case "elimina": {
        if (!slug) return fail("Richiesta non valida.");
        const response = await send(`liste/${slug}/`, "DELETE");
        if (!response.ok) return fail(await errorOf(response), response.status);
        return json<ListsReply>({ ok: true });
      }
      default:
        return fail("Operazione non valida.");
    }
  } catch {
    return fail("Il server non risponde: riprova tra poco.", 502);
  }
}

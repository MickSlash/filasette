import { json, type ActionFunctionArgs } from "@remix-run/node";
import { apiFetch, readErrors } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Caricamento di un'immagine per i commenti: la inoltra alle API (che la convertono in WebP)
 * e risponde con { url } da inserire come [img]url[/img].
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return json({ error: "Metodo non consentito." }, { status: 405 });

  const token = await getToken(request);
  if (!token) return json({ error: "Accedi per caricare immagini." }, { status: 401 });

  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (declared > MAX_BYTES + 64 * 1024) return json({ error: "L'immagine supera i 5 MB." }, { status: 413 });

  let file: File | null = null;
  try {
    const value = (await request.formData()).get("image");
    file = value instanceof File && value.size > 0 ? value : null;
  } catch {
    return json({ error: "File non valido." }, { status: 400 });
  }
  if (!file) return json({ error: "Nessuna immagine ricevuta." }, { status: 400 });
  if (file.size > MAX_BYTES) return json({ error: "L'immagine supera i 5 MB." }, { status: 413 });

  const body = new FormData();
  body.append("image", file, file.name || "immagine");
  try {
    const response = await apiFetch("commenti/immagine/", { method: "POST", token, body, timeoutMs: 60000 });
    if (response.ok) return json({ url: ((await response.json()) as { url: string }).url });
    if (response.status === 429) return json({ error: "Hai caricato troppe immagini: riprova tra qualche minuto." }, { status: 429 });
    if (response.status === 401) return json({ error: "Sessione scaduta: accedi di nuovo." }, { status: 401 });
    const { fields, message } = await readErrors(response);
    return json({ error: fields.image?.[0] ?? message }, { status: response.status >= 500 ? 502 : response.status });
  } catch (error) {
    console.error("Errore upload immagine commento:", error);
    return json({ error: "Caricamento non riuscito: riprova tra poco." }, { status: 502 });
  }
};

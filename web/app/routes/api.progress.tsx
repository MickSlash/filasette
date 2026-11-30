import { json, type ActionFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

// Proxy dell'avanzamento della visione: il player salva qui ogni pochi secondi, il token resta
// nel cookie httpOnly della sessione. Chi non ha fatto l'accesso non salva nulla.

export type ProgressInfo = { tempo: number; durata: number; completato: boolean; percentuale: number };

/** POST JSON { tipo, id, speciale?, tempo, durata } → { salvato } */
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return json({ salvato: false }, { status: 405 });
  const token = await getToken(request);
  if (!token) return json({ salvato: false });

  let body: { tipo?: unknown; id?: unknown; speciale?: unknown; tempo?: unknown; durata?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ salvato: false }, { status: 400 });
  }
  const id = Number(body.id);
  const tempo = Number(body.tempo);
  const durata = Number(body.durata);
  if (!["film", "anime", "serietv"].includes(String(body.tipo)) || !Number.isInteger(id) || !(durata > 0) || !(tempo >= 0)) {
    return json({ salvato: false }, { status: 400 });
  }

  try {
    const res = await apiFetch("progresso/", {
      token,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: body.tipo, id, speciale: body.speciale === true, tempo, durata }),
      timeoutMs: 8000,
    });
    return json({ salvato: res.ok });
  } catch {
    return json({ salvato: false });
  }
}

import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

/** Dati live del server per la pagina statistiche (solo staff), letti ogni pochi secondi. */
export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  try {
    const response = await apiFetch("admin/stats/live/", { token, timeoutMs: 5000, signal: request.signal });
    if (!response.ok) return json({ ok: false as const }, { status: response.status });
    return json({ ok: true as const, data: await response.json() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return json({ ok: false as const }, { status: 502 });
  }
}

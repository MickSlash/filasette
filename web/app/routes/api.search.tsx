import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";

/** Ricerca veloce della barra di ricerca: inoltra a /api/cerca/ delle API (risposta in cache). */
export async function loader({ request }: LoaderFunctionArgs) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return json({ data: [] });
  try {
    const response = await apiFetch(`cerca/?q=${encodeURIComponent(q.slice(0, 100))}`, { timeoutMs: 8000, signal: request.signal });
    if (!response.ok) return json({ data: [] }, { status: response.status >= 500 ? 502 : response.status });
    return json(await response.json(), { headers: { "Cache-Control": "public, max-age=60" } });
  } catch {
    return json({ data: [] }, { status: 502 });
  }
}

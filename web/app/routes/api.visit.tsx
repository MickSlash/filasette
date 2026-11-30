import type { ActionFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";

const NO_CONTENT = () => new Response(null, { status: 204 });

/** IP del visitatore: dietro Cloudflare/nginx dagli header del proxy, altrimenti nessuno. */
function clientIp(request: Request) {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    ""
  );
}

/**
 * Riceve il beacon delle pagine viste e lo inoltra alle API con la chiave condivisa (STATS_KEY).
 * Le API salvano solo contatori e un'impronta giornaliera anonima (non l'IP).
 */
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return NO_CONTENT();
  let percorso = "";
  try {
    percorso = String(((await request.json()) as { percorso?: unknown }).percorso ?? "").slice(0, 200);
  } catch {
    return NO_CONTENT();
  }
  if (!percorso.startsWith("/")) return NO_CONTENT();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.STATS_KEY) headers["X-Stats-Key"] = process.env.STATS_KEY;
  // Senza aspettare la risposta: il beacon non la legge comunque
  apiFetch("stats/visita/", {
    method: "POST",
    headers,
    timeoutMs: 3000,
    body: JSON.stringify({ percorso, ip: clientIp(request), ua: request.headers.get("user-agent") ?? "" }),
  }).catch(() => null);
  return NO_CONTENT();
}

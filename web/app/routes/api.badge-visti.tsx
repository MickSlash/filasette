import { json, type ActionFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

// Segna come visti gli avvisi dei nuovi badge (dopo che il sito li ha mostrati).
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return json({ ok: false }, { status: 405 });
  const token = await getToken(request);
  if (!token) return json({ ok: false }, { status: 401 });
  try {
    const res = await apiFetch("badge/visti/", { method: "POST", token, timeoutMs: 8000 });
    return json({ ok: res.ok }, { status: res.ok ? 200 : res.status });
  } catch {
    return json({ ok: false }, { status: 502 });
  }
}

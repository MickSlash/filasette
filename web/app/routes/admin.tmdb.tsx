import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { adminKind } from "~/components/admin/kinds";
import { apiFetch, readErrors } from "~/utils/lcApi.server";
import { requireStaff } from "~/utils/session.server";

/**
 * Proxy (solo staff) delle API TMDB del backend, usato dai componenti dell'admin con fetcher.load:
 * ?azione=cerca&tipo=anime&q=…  ·  ?azione=scheda&tipo=anime&id=…  ·  ?azione=stagione&id=…&n=…
 * Anche ?azione=ffmpeg (ffmpeg installato sul server, per le miniature prese dal video).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireStaff(request);
  const params = new URL(request.url).searchParams;
  const kind = adminKind(params.get("tipo"));
  const id = Number(params.get("id"));
  let path: string;
  switch (params.get("azione")) {
    case "cerca": {
      const q = (params.get("q") ?? "").trim().slice(0, 100);
      if (!q) return json({ ok: true, data: [] });
      path = `admin/tmdb/cerca/?tipo=${kind}&q=${encodeURIComponent(q)}`;
      break;
    }
    case "scheda":
      if (!Number.isInteger(id) || id <= 0) return json({ ok: false, message: "Id TMDB non valido." }, { status: 400 });
      path = `admin/tmdb/${kind}/${id}/`;
      break;
    case "stagione": {
      const n = Number(params.get("n"));
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(n) || n < 0) return json({ ok: false, message: "Serie o stagione non valida." }, { status: 400 });
      path = `admin/tmdb/tv/${id}/stagione/${n}/`;
      break;
    }
    case "ffmpeg":
      path = "admin/strumenti/ffmpeg/";
      break;
    default:
      return json({ ok: false, message: "Azione non valida." }, { status: 400 });
  }
  try {
    const response = await apiFetch(path, { token, timeoutMs: 45000 });
    if (response.ok) return json({ ok: true, data: await response.json() });
    if (response.status === 404) return json({ ok: false, message: "Non trovato su TMDB." }, { status: 404 });
    const { message } = await readErrors(response);
    return json({ ok: false, message }, { status: response.status });
  } catch {
    return json({ ok: false, message: "TMDB non risponde: riprova tra poco." }, { status: 502 });
  }
}

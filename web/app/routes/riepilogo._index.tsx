import { json, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import RecapView from "~/components/recap/RecapView";
import { apiFetch } from "~/utils/lcApi.server";
import { defaultRecapYear, FIRST_RECAP_YEAR, type Recap } from "~/utils/recap";
import { requireUser } from "~/utils/session.server";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: `Il tuo ${data?.recap.anno ?? ""} | Filasette` },
  { name: "robots", content: "noindex" },
];

/** `/riepilogo?anno=2026`: il proprio riepilogo (senza anno, quello in corso; a gennaio il precedente). */
export async function loader({ request }: LoaderFunctionArgs) {
  const { token } = await requireUser(request);
  const asked = Number(new URL(request.url).searchParams.get("anno"));
  const year = Number.isInteger(asked) && asked >= FIRST_RECAP_YEAR ? asked : defaultRecapYear();
  const response = await apiFetch(`riepilogo/${year}/`, { token, signal: request.signal, timeoutMs: 30_000 });
  if (response.status === 404) throw new Response("Riepilogo non disponibile per questo anno", { status: 404 });
  if (!response.ok) throw new Response("Il riepilogo non è disponibile in questo momento.", { status: 502 });
  return json({ recap: (await response.json()) as Recap }, { headers: { "Cache-Control": "private, no-store" } });
}

/** JSON `{anno, pubblico}`: rende pubblico (o privato) il proprio riepilogo. */
export async function action({ request }: ActionFunctionArgs) {
  const { token } = await requireUser(request);
  const body = (await request.json().catch(() => ({}))) as { anno?: unknown; pubblico?: unknown };
  const year = Number(body.anno);
  if (!Number.isInteger(year) || typeof body.pubblico !== "boolean") return json({ ok: false, message: "Richiesta non valida." }, { status: 400 });
  try {
    const response = await apiFetch(`riepilogo/${year}/condividi/`, {
      token,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pubblico: body.pubblico }),
    });
    if (!response.ok) return json({ ok: false, message: "Non è stato possibile cambiarlo: riprova." }, { status: response.status });
    return json({ ok: true, pubblico: body.pubblico });
  } catch {
    return json({ ok: false, message: "Il server non risponde: riprova tra poco." }, { status: 502 });
  }
}

export default function MyRecap() {
  const { recap } = useLoaderData<typeof loader>();
  return <RecapView recap={recap} isLogged />;
}

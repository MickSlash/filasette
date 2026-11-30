import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import RecapView from "~/components/recap/RecapView";
import { apiFetch } from "~/utils/lcApi.server";
import type { Recap } from "~/utils/recap";
import { getToken } from "~/utils/session.server";

/** `/riepilogo/2026/nome`: il riepilogo di un utente, se l'ha reso pubblico (o se è il proprio). */
export async function loader({ params, request }: LoaderFunctionArgs) {
  const token = await getToken(request);
  const year = Number(params.anno);
  if (!Number.isInteger(year)) throw new Response("Riepilogo non trovato", { status: 404 });
  let response: Response;
  try {
    response = await apiFetch(`riepilogo/${year}/${encodeURIComponent(params.username ?? "")}/`, { token, signal: request.signal, timeoutMs: 30_000 });
  } catch {
    throw new Response("Il riepilogo non è disponibile in questo momento.", { status: 502 });
  }
  if (response.status === 404) throw new Response("Riepilogo non trovato o non pubblico", { status: 404 });
  if (!response.ok) throw new Response("Il riepilogo non è disponibile in questo momento.", { status: 502 });
  return json({ recap: (await response.json()) as Recap, isLogged: Boolean(token), url: request.url });
}

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  if (!data) return [{ title: "Riepilogo non trovato | Filasette" }];
  const { recap, url } = data;
  const title = `Il ${recap.anno} di ${recap.utente.user} su Filasette`;
  const top = recap.top[0];
  const description = recap.vuoto
    ? `Il riepilogo del ${recap.anno} di ${recap.utente.user}.`
    : `${recap.ore} ore guardate${top ? `, soprattutto ${top.titolo}` : ""}${recap.generi[0] ? `. Genere preferito: ${recap.generi[0].nome}` : ""}.`;
  return [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    ...(top?.immagine_poster ? [{ property: "og:image", content: top.immagine_poster }] : []),
    { name: "robots", content: "noindex" },
  ];
};

export default function PublicRecap() {
  const { recap, isLogged } = useLoaderData<typeof loader>();
  return <RecapView recap={recap} isLogged={isLogged} />;
}

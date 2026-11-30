import { apiUrl } from "~/utils/lcApi.server";
import { json, type LoaderFunctionArgs } from "@remix-run/node";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);

  const page = url.searchParams.get("page") || "1";
  const search = url.searchParams.get("q") || "";
  const generi = url.searchParams.get("generi") || "";
  const voto = url.searchParams.get("voto") || "";
  const order_by = url.searchParams.get("order_by") || "";
  const lingua = url.searchParams.get("lingua") || "";

  const listEndpoint =
    process.env.ANIME_LIST_ENDPOINT || apiUrl("anime/");
  const listUrl = new URL(listEndpoint);

  listUrl.searchParams.set("page", page);
  if (search) listUrl.searchParams.set("search", search);
  if (generi) listUrl.searchParams.set("generi", generi);
  if (voto) listUrl.searchParams.set("voto", voto);
  if (order_by) listUrl.searchParams.set("order_by", order_by);
  if (lingua) listUrl.searchParams.set("lingua", lingua);

  const response = await fetch(listUrl, {
    headers: { Accept: "application/json" },
    signal: request.signal,
  });

  if (!response.ok) {
    throw new Response("Error fetching anime", { status: response.status });
  }

  const data = await response.json();

  return json(data, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}

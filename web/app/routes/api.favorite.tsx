import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

// Proxy server-side per le liste personali (preferiti e "guarda dopo"): il token resta nel cookie
// httpOnly della sessione, il browser non lo vede mai.
const MEDIA_TYPES = ["anime", "film", "serietv"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

export type FavoriteResponse = {
  authenticated: boolean;
  isFavorite: boolean;
  isWatchLater?: boolean;
  error?: boolean;
};

function parseMedia(type: unknown, id: unknown): { type: MediaType; id: number } | null {
  const mediaId = Number(id);
  if (!MEDIA_TYPES.includes(type as MediaType) || !Number.isInteger(mediaId) || mediaId <= 0) {
    return null;
  }
  return { type: type as MediaType, id: mediaId };
}

/** GET ?type=&id= → stato del titolo per l'utente (preferito e "guarda dopo"). */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const media = parseMedia(url.searchParams.get("type"), url.searchParams.get("id"));
  if (!media) return json<FavoriteResponse>({ authenticated: false, isFavorite: false, error: true }, { status: 400 });

  const token = await getToken(request);
  if (!token) return json<FavoriteResponse>({ authenticated: false, isFavorite: false });

  try {
    const res = await apiFetch(`my_profile/stato/${media.type}/${media.id}/`, { token });
    if (!res.ok) return json<FavoriteResponse>({ authenticated: res.status !== 401, isFavorite: false, error: true });
    const data = (await res.json()) as { preferito: boolean; guarda_dopo: boolean };
    return json<FavoriteResponse>({ authenticated: true, isFavorite: data.preferito, isWatchLater: data.guarda_dopo });
  } catch {
    return json<FavoriteResponse>({ authenticated: true, isFavorite: false, error: true });
  }
}

/** POST type, id, intent=add|remove, lista=preferiti|guarda_dopo. */
export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const media = parseMedia(formData.get("type"), formData.get("id"));
  const intent = formData.get("intent");
  const watchLater = formData.get("lista") === "guarda_dopo";
  if (!media || (intent !== "add" && intent !== "remove")) {
    return json<FavoriteResponse>({ authenticated: false, isFavorite: false, error: true }, { status: 400 });
  }

  const token = await getToken(request);
  if (!token) return json<FavoriteResponse>({ authenticated: false, isFavorite: false, error: true }, { status: 401 });

  const active = intent === "add";
  const [path, body] = watchLater
    ? ["my_profile/guarda_dopo/", { media_type: media.type, media_id: media.id, attivo: active }]
    : [`my_profile/${active ? "add_to_favorites" : "remove_from_favorites"}/`, { media_type: media.type, media_id: media.id }];
  // In caso d'errore si risponde con lo stato di prima, così il pulsante torna indietro
  const result = (value: boolean, error?: boolean): FavoriteResponse =>
    watchLater ? { authenticated: true, isFavorite: false, isWatchLater: value, error } : { authenticated: true, isFavorite: value, error };
  try {
    const res = await apiFetch(path, { method: "POST", token, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) return json<FavoriteResponse>({ ...result(!active, true), authenticated: res.status !== 401 }, { status: 502 });
    return json<FavoriteResponse>(result(active));
  } catch {
    return json<FavoriteResponse>(result(!active, true), { status: 502 });
  }
}

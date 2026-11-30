import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch, readErrors } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";

/** Utente in forma ridotta, come lo restituiscono le API (`/api/utenti/`, amici del profilo). */
export type UserCard = {
  user: string;
  immagine_profilo: string | null;
  immagine_mini_profilo: string | null;
  bordo_profilo: string | null;
  biografia: string | null;
  is_staff: boolean;
  amico: boolean;
};

export type FriendResult = { ok: boolean; utente?: string; amico?: boolean; message?: string };

/** GET ?q= → utenti da aggiungere agli amici (solo utenti loggati). */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await getToken(request);
  if (!token) return json({ ok: false, users: [] as UserCard[], message: "Accedi per cercare gli amici." }, { status: 401 });
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 50) ?? "";
  try {
    const response = await apiFetch(`utenti/?q=${encodeURIComponent(q)}`, { token, signal: request.signal });
    if (!response.ok) return json({ ok: false, users: [] as UserCard[], message: "Ricerca non riuscita." }, { status: 502 });
    return json({ ok: true, users: (await response.json()) as UserCard[] });
  } catch {
    return json({ ok: false, users: [] as UserCard[], message: "Il server non risponde." }, { status: 502 });
  }
}

/** POST utente + intent=add|remove: segui o smetti di seguire un utente. */
export async function action({ request }: ActionFunctionArgs) {
  const token = await getToken(request);
  if (!token) return json<FriendResult>({ ok: false, message: "Accedi per aggiungere amici." }, { status: 401 });
  const form = await request.formData();
  const utente = String(form.get("utente") ?? "").trim();
  const intent = form.get("intent");
  if (!utente || (intent !== "add" && intent !== "remove")) return json<FriendResult>({ ok: false, message: "Richiesta non valida." }, { status: 400 });
  try {
    const response = await apiFetch(intent === "add" ? "amici/aggiungi/" : "amici/rimuovi/", {
      method: "POST",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utente }),
    });
    if (!response.ok) {
      const { message } = await readErrors(response);
      return json<FriendResult>({ ok: false, utente, amico: intent === "remove", message }, { status: response.status });
    }
    return json<FriendResult>({ ok: true, utente, amico: intent === "add" });
  } catch {
    return json<FriendResult>({ ok: false, utente, amico: intent === "remove", message: "Il server non risponde." }, { status: 502 });
  }
}

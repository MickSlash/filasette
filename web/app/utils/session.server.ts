import { createCookieSessionStorage, redirect } from "@remix-run/node";
import type { User } from "~/types/types";
import { apiFetch } from "~/utils/lcApi.server";

// Sessione in un cookie firmato e httpOnly: contiene solo il token delle API,
// che così non è leggibile dal JavaScript del browser.
const secret = process.env.SESSION_SECRET;
if (!secret && process.env.NODE_ENV === "production") {
  throw new Error("SESSION_SECRET mancante: impostalo nel .env");
}

const storage = createCookieSessionStorage({
  cookie: {
    name: "__lc_session",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    secrets: [secret || "sviluppo-locale-non-usare-in-produzione"],
    maxAge: 60 * 60 * 24 * 30,
  },
});

const TOKEN_KEY = "token";

export type ApiUser = User & { is_staff?: boolean };

/** Percorso interno sicuro per i redirect (mai verso altri siti). */
export function safeRedirect(to: FormDataEntryValue | string | null | undefined, fallback = "/") {
  if (typeof to !== "string" || !to.startsWith("/") || to.startsWith("//") || to.startsWith("/\\")) return fallback;
  // Mai tornare alle pagine di accesso/uscita dopo il login
  if (/^\/(accedi|registrati|esci)(\/|\?|$)/.test(to)) return fallback;
  return to;
}

export async function getToken(request: Request): Promise<string | null> {
  const session = await storage.getSession(request.headers.get("Cookie"));
  const token = session.get(TOKEN_KEY);
  return typeof token === "string" && token ? token : null;
}

/**
 * Profilo dell'utente loggato. `rejected` solo se le API dicono che il token non vale più
 * (401/403): se non rispondono (riavvio, errore) l'accesso resta e si riprova alla pagina dopo.
 */
export async function checkUser(request: Request): Promise<{ result: { user: ApiUser; token: string } | null; rejected: boolean }> {
  const token = await getToken(request);
  if (!token) return { result: null, rejected: false };
  try {
    const response = await apiFetch("my_profile/", { token, timeoutMs: 8000 });
    if (response.status === 401 || response.status === 403) return { result: null, rejected: true };
    if (!response.ok) return { result: null, rejected: false };
    return { result: { user: (await response.json()) as ApiUser, token }, rejected: false };
  } catch {
    return { result: null, rejected: false };
  }
}

/** Profilo dell'utente loggato, o null (token assente, scaduto o API non raggiungibile). */
export async function getUser(request: Request): Promise<{ user: ApiUser; token: string } | null> {
  return (await checkUser(request)).result;
}

/** Salva il token nella sessione e reindirizza. */
export async function createUserSession(request: Request, token: string, redirectTo: string) {
  const session = await storage.getSession(request.headers.get("Cookie"));
  session.set(TOKEN_KEY, token);
  return redirect(redirectTo, { headers: { "Set-Cookie": await storage.commitSession(session) } });
}

/** Cookie che svuota la sessione. */
export async function clearSessionCookie(request: Request) {
  const session = await storage.getSession(request.headers.get("Cookie"));
  return storage.destroySession(session);
}

export async function logout(request: Request, redirectTo = "/") {
  const token = await getToken(request);
  if (token) {
    // Invalida il token anche sulle API (se non rispondono, il cookie viene comunque cancellato)
    await apiFetch("auth/logout/", { method: "POST", token, timeoutMs: 5000 }).catch(() => null);
  }
  return redirect(redirectTo, { headers: { "Set-Cookie": await clearSessionCookie(request) } });
}

/** Utente loggato obbligatorio: altrimenti alla pagina di accesso, poi si torna qui. */
export async function requireUser(request: Request) {
  const result = await getUser(request);
  if (!result) {
    const url = new URL(request.url);
    throw redirect(`/accedi?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
  }
  return result;
}

/** Utente dello staff obbligatorio (area admin). */
export async function requireStaff(request: Request) {
  const result = await requireUser(request);
  if (!result.user.is_staff) {
    throw new Response("Questa sezione è riservata allo staff.", { status: 403 });
  }
  return result;
}

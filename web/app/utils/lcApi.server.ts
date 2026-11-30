// Client per le API Rust di Filasette. L'indirizzo si imposta con API_URL.

export const LC_API = (process.env.API_URL || "http://localhost:8080/api").replace(/\/+$/, "");

/** URL completo di un endpoint, es. apiUrl("film/il-giovane-hitler/") */
export function apiUrl(path: string) {
  return `${LC_API}/${path.replace(/^\/+/, "")}`;
}

type ApiInit = RequestInit & { token?: string | null; timeoutMs?: number };

/** fetch verso le API con il token dell'utente (se c'è) e un timeout. */
export function apiFetch(path: string, { token, timeoutMs = 15000, headers, signal, ...init }: ApiInit = {}) {
  const merged = new Headers(headers);
  if (!merged.has("Accept")) merged.set("Accept", "application/json");
  if (token) merged.set("Authorization", `Token ${token}`);
  return fetch(apiUrl(path), { ...init, headers: merged, signal: signal ?? AbortSignal.timeout(timeoutMs) });
}

/** Errori di validazione restituiti dalle API: { campo: ["messaggio", ...] } */
export type FieldErrors = Record<string, string[]>;

/** Legge gli errori per campo (o il messaggio generale `detail`) da una risposta non riuscita. */
export async function readErrors(response: Response): Promise<{ fields: FieldErrors; message: string }> {
  try {
    const data = (await response.json()) as Record<string, unknown>;
    if (typeof data.detail === "string") return { fields: {}, message: data.detail };
    const fields: FieldErrors = {};
    for (const [key, value] of Object.entries(data)) {
      if (Array.isArray(value)) fields[key] = value.map(String);
    }
    const message = fields.non_field_errors?.[0] ?? (Object.keys(fields).length ? "Controlla i campi evidenziati." : "Qualcosa è andato storto.");
    return { fields, message };
  } catch {
    return { fields: {}, message: `Errore del server (${response.status}).` };
  }
}

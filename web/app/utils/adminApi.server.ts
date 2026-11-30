import { json, unstable_createMemoryUploadHandler, unstable_parseMultipartFormData } from "@remix-run/node";
import { apiFetch, readErrors, type FieldErrors } from "~/utils/lcApi.server";

export { ADMIN_KINDS, adminKind, type AdminKind } from "~/components/admin/kinds";

export type ActionResult = { ok?: boolean; intent?: string; fields?: FieldErrors; message?: string; notice?: string };

const MAX_FILE = 20 * 1024 * 1024;

/** Legge un form multipart (file in memoria, massimo 20 MB l'uno). */
export async function readMultipart(request: Request) {
  return unstable_parseMultipartFormData(request, unstable_createMemoryUploadHandler({ maxPartSize: MAX_FILE }));
}

/** Copia i campi di un form verso un nuovo FormData per le API: toglie i file vuoti e i campi indicati. */
export function toApiForm(form: FormData, skip: string[] = []) {
  const body = new FormData();
  for (const [key, value] of form.entries()) {
    if (skip.includes(key)) continue;
    if (typeof value === "string") body.append(key, value);
    else if (value.size > 0) body.append(key, value, value.name);
  }
  return body;
}

/** Chiama le API e trasforma un errore in un risultato da mostrare nel form. */
export async function callApi(
  path: string,
  init: RequestInit & { token: string },
  intent?: string,
): Promise<{ response: Response | null; error: ActionResult | null }> {
  let response: Response;
  try {
    response = await apiFetch(path, { ...init, timeoutMs: 120_000 });
  } catch {
    return { response: null, error: { intent, message: "Il server non risponde: riprova tra poco." } };
  }
  if (response.ok) return { response, error: null };
  const { fields, message } = await readErrors(response);
  return { response, error: { intent, fields, message } };
}

export function failure(result: ActionResult, status = 400) {
  return json<ActionResult>(result, { status });
}

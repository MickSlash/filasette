// Tipi di contenuto dell'admin: usati sia dai loader (server) sia dai componenti (browser).
export const ADMIN_KINDS = ["film", "anime", "serietv"] as const;
export type AdminKind = (typeof ADMIN_KINDS)[number];

export function adminKind(value: string | null | undefined): AdminKind {
  return ADMIN_KINDS.includes(value as AdminKind) ? (value as AdminKind) : "film";
}

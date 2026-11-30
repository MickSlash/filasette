/** Lunghezza massima di un commento accettata dal backend (Commento.commento, max_length=1000) */
export const COMMENT_MAX_LENGTH = 1000;

export type CommentIntent = "CREATE" | "UPDATE" | "REMOVE" | "REPORT";

/** Motivi di segnalazione (gli stessi accettati dal backend) */
export const REPORT_REASONS = [
  { value: "spam", label: "Spam" },
  { value: "offensivo", label: "Offensivo" },
  { value: "spoiler", label: "Spoiler" },
  { value: "altro", label: "Altro" },
] as const;

/** Risposta dell'action dei commenti (condivisa tra server e componente) */
export interface CommentActionResult {
  success: boolean;
  intent?: CommentIntent;
  error?: string;
}

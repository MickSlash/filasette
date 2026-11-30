import clsx from "clsx";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type InputHTMLAttributes } from "react";

/** Campo di testo del sistema di design: linea sottile, si illumina al focus. Usato in tutto il sito. */
export const inputClass =
  "block h-12 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-[15px] text-white outline-none transition-[border-color,background-color,box-shadow] placeholder:text-white/30 hover:border-white/20 focus:border-white/40 focus:bg-white/[0.05] focus:shadow-[0_0_0_4px_rgba(255,255,255,0.06)]";

/** Campo del form con etichetta, errore e (per le password) pulsante mostra/nascondi. */
export default function Field({
  label,
  error,
  hint,
  type = "text",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string[]; hint?: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  const describedBy = error?.length ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-white/70">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error?.length ? true : undefined}
          aria-describedby={describedBy}
          className={clsx(inputClass, isPassword && "pr-12", error?.length && "border-red-400/60 hover:border-red-400/70 focus:border-red-400")}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Nascondi la password" : "Mostra la password"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-white/50 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {visible ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
          </button>
        )}
      </div>
      {error?.length ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-300">
          {error.join(" ")}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-white/40">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Messaggio d'errore generale del form. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/[0.08] px-4 py-3 text-sm text-red-200">
      {message}
    </p>
  );
}

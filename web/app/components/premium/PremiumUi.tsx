import { Link } from "@remix-run/react";
import clsx from "clsx";
import { Crown, Lock } from "lucide-react";
import type { ReactNode } from "react";

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** Etichetta "Premium" accanto al nome (profilo pubblico, anteprima del profilo). */
export function PremiumBadge({ small = false, className }: { small?: boolean; className?: string }) {
  return (
    <span
      title="Abbonato Premium"
      className={clsx(
        "inline-flex items-center gap-1 rounded-full bg-white/[0.1] font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur-sm",
        small ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs",
        className,
      )}
    >
      <Crown className={clsx("text-[color:var(--accent,#ffffff)]", small ? "h-3 w-3" : "h-3.5 w-3.5")} aria-hidden />
      Premium
    </span>
  );
}

/** Piccolo lucchetto "Premium" con il link alla pagina degli abbonamenti, per chi non è abbonato. */
export function PremiumLock({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-white/[0.03] px-4 py-3 ring-1 ring-inset ring-line", className)}>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80 ring-1 ring-inset ring-white/15">
        <Lock className="h-3 w-3" aria-hidden />
        Premium
      </span>
      {children && <p className="min-w-0 flex-1 text-sm text-white/60">{children}</p>}
      <Link to="/premium" prefetch="intent" className={clsx("shrink-0 rounded text-sm font-semibold text-white underline-offset-4 hover:underline", focusRing)}>
        Scopri Premium →
      </Link>
    </div>
  );
}

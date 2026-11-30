import type { ReactNode } from "react";
import { Link } from "@remix-run/react";
import { ArrowRight } from "lucide-react";
import clsx from "clsx";
import { focusRing } from "~/components/detail/DetailActions";

/** Contenitore delle sezioni della homepage: stessa larghezza e margini della pagina di dettaglio. */
export const HOME_CONTAINER = "mx-auto w-full max-w-page px-5 sm:px-8 lg:px-12";

interface SectionHeaderProps {
  id: string;
  title: ReactNode;
  /** Testo piccolo sopra il titolo */
  eyebrow?: ReactNode;
  description?: ReactNode;
  href?: string;
  hrefLabel?: string;
  /** Controlli a destra del titolo (es. frecce di scorrimento), al posto di "Vedi tutto" */
  actions?: ReactNode;
}

/** Titolo della sezione (stile editoriale: occhiello piccolo, titolo pulito) con collegamento "Vedi tutto". */
export default function SectionHeader({ id, title, eyebrow, description, href, hrefLabel = "Vedi tutto", actions }: SectionHeaderProps) {
  return (
    <div className="flex items-end justify-between gap-6 border-b border-line pb-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">{eyebrow}</div>}
        <h2 id={`${id}-title`} className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
          {title}
        </h2>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-white/50 sm:text-[15px]">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {href && !actions && (
        <Link
          to={href}
          prefetch="intent"
          className={clsx(
            "group inline-flex shrink-0 items-center gap-1.5 rounded-lg py-1 text-sm font-medium text-white/55 transition-colors hover:text-white",
            focusRing,
          )}
        >
          {hrefLabel}
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
        </Link>
      )}
    </div>
  );
}

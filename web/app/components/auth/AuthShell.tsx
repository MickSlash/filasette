import type { ReactNode } from "react";
import { thumb } from "~/utils/img";

/**
 * Layout delle pagine di accesso e registrazione, in due colonne su desktop: a sinistra un
 * mosaico di locandine con il marchio, a destra il modulo su fondo pulito. Su telefono solo il modulo.
 */
export default function AuthShell({
  posters,
  title,
  subtitle,
  children,
  footer,
}: {
  posters: string[];
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="grid min-h-[100svh] bg-ink lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Colonna del marchio (decorativa) */}
      <aside aria-hidden className="relative hidden overflow-hidden border-r border-line lg:block">
        <div className="absolute inset-0 grid -translate-y-10 rotate-[-6deg] scale-[1.35] grid-cols-4 gap-3 opacity-70">
          {posters.map((src, i) => (
            <img key={`${src}-${i}`} src={thumb(src, 240)} alt="" loading="lazy" decoding="async" className="aspect-[2/3] w-full rounded-lg object-cover" />
          ))}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-ink/60" />
        <div className="absolute inset-x-0 bottom-0 p-12 xl:p-16">
          <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-eyebrow text-white/55">
            <span className="h-px w-8 bg-white/40" />
            Filasette
          </p>
          <p className="mt-5 max-w-md font-display text-[clamp(2.2rem,3.4vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-white">
            Anime, film e serie TV. In un unico posto.
          </p>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/55">Riprendi da dove avevi lasciato, salva i preferiti e commenta con la community.</p>
        </div>
      </aside>

      {/* Modulo */}
      <div className="flex items-center justify-center px-5 pb-16 pt-28 sm:px-8">
        <div className="w-full max-w-[400px]">
          <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.03em] text-white">{title}</h1>
          <p className="mt-2 text-[15px] text-white/55">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-8 border-t border-line pt-6 text-sm text-white/55">{footer}</p>
        </div>
      </div>
    </main>
  );
}

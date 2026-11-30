import { Link } from '@remix-run/react';
import { ArrowRight, Crown } from 'lucide-react';

interface PremiumPromoCardProps {
  title: string;
  subtitle?: string;
  imageUrl: string;
}

/**
 * Card che presenta Premium nelle pagine di dettaglio, mostrata solo a chi non è abbonato.
 * Premium riguarda il profilo (sfondo video, temi, badge), non i video: quelli si guardano senza abbonamento.
 */
export default function PremiumPromoCard({
  title,
  subtitle,
  imageUrl,
}: PremiumPromoCardProps) {
  return (
    <section aria-label={title}>
      <Link
        to="/premium"
        prefetch="intent"
        className="group relative isolate block overflow-hidden rounded-2xl bg-ink-2 ring-1 ring-white/10 transition-shadow duration-300 hover:ring-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
      >
        {/* Immagine: in alto su mobile, a destra su desktop; la maschera la sfuma senza linee di stacco */}
        <div aria-hidden className="absolute inset-x-0 top-0 -z-20 h-56 sm:h-64 md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-[64%]">
          {imageUrl && (
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-700 ease-out [mask-image:linear-gradient(to_bottom,black_40%,transparent)] group-hover:scale-[1.03] motion-reduce:transition-none md:[mask-image:linear-gradient(to_right,transparent,black_50%)]"
            />
          )}
        </div>
        <div aria-hidden className="absolute -left-24 -top-24 -z-10 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />

        <div className="flex flex-col gap-4 px-6 pb-7 pt-44 sm:px-10 sm:pb-10 sm:pt-52 md:max-w-[52%] md:justify-center md:py-14 md:pl-12 lg:py-16 lg:pl-14 md:min-h-[300px]">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-eyebrow text-white/55">
            <Crown className="h-3.5 w-3.5" aria-hidden />
            Premium
          </p>
          <h2 className="font-display text-[clamp(1.75rem,3.4vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-white [text-wrap:balance]">
            {title}
          </h2>
          {subtitle && (
            <p className="max-w-md text-[15px] leading-relaxed text-white/70 sm:text-base">{subtitle}</p>
          )}
          <span className="mt-2 inline-flex h-12 w-fit items-center gap-2.5 rounded-xl bg-white px-6 text-[15px] font-semibold text-ink transition-colors duration-200 group-hover:bg-white/90">
            Scopri Premium
            <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
          </span>
          <p className="text-xs text-white/40">Demo con PayPal Sandbox: nessun addebito reale.</p>
        </div>
      </Link>
    </section>
  );
}

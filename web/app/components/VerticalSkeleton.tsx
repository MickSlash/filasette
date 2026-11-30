import { memo } from "react";

/** Segnaposto dell'intestazione del catalogo: stesse misure e stessa impaginazione di Hero.tsx. */
const VerticalCarouselSkeleton = () => (
  <div aria-hidden className="relative h-[62vh] min-h-[420px] w-full overflow-hidden bg-ink lg:max-h-[640px]">
    {/* Muro di locandine appena accennato */}
    <div className="absolute inset-0 grid -translate-y-8 rotate-[-4deg] scale-110 grid-cols-4 gap-4 opacity-60 sm:grid-cols-6 lg:grid-cols-8">
      {Array.from({ length: 32 }, (_, i) => (
        <div key={i} className="skeleton aspect-[2/3] rounded-lg" style={{ animationDelay: `${(i % 8) * 80}ms` }} />
      ))}
    </div>
    <div className="absolute inset-0 bg-ink/70" />
    <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-ink via-ink/80 to-transparent" />
    <div className="absolute inset-x-0 bottom-0">
      <div className="mx-auto w-full max-w-page px-5 pb-10 sm:px-8 lg:px-12 lg:pb-14">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton mt-5 h-[clamp(3rem,9vw,6.5rem)] w-[min(70%,26rem)] rounded-xl" />
        <div className="skeleton mt-6 h-4 w-[min(85%,32rem)]" />
      </div>
    </div>
  </div>
);

export default memo(VerticalCarouselSkeleton);

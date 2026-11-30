import { AnimatePresence, motion } from "framer-motion";
import { PrimaryButton } from "./DetailActions";
import type { PrimaryAction } from "./types";

interface StickyDetailBarProps {
  visible: boolean;
  title: string;
  poster: string;
  sections: { id: string; label: string }[];
  primaryAction: PrimaryAction | null;
}

/** Barra compatta che compare sotto la navbar quando l'hero esce dallo schermo. */
export default function StickyDetailBar({ visible, title, poster, sections, primaryAction }: StickyDetailBarProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: -16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -16, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-0 top-16 z-[90] border-b border-line bg-ink/85 backdrop-blur-xl backdrop-saturate-150"
        >
          <div className="mx-auto flex h-14 w-full max-w-page items-center gap-3 px-5 sm:gap-4 sm:px-8 lg:px-12">
            {poster && (
              <img src={poster} alt="" className="hidden h-9 w-6 shrink-0 rounded object-cover ring-1 ring-white/10 sm:block" />
            )}
            <p className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold tracking-[-0.01em] text-white sm:text-base">{title}</p>
            {sections.length > 1 && (
              <nav aria-label="Sezioni della pagina" className="hidden items-center gap-1 md:flex">
                {sections.map((section) => (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    {section.label}
                  </a>
                ))}
              </nav>
            )}
            <PrimaryButton action={primaryAction} compact />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

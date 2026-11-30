import { motion } from "framer-motion";

// --- COMPONENTE BOTTONE BANDIERA ---

interface FlagButtonProps {
  active: boolean;
  onClick: () => void;
  flagSrc: string;
  label: string;
  count?: number;
  theme: "green" | "red";
}

function FlagButton({
  active,
  onClick,
  flagSrc,
  label,
  count,
  theme,
}: FlagButtonProps) {
  const isGreen = theme === "green";

  // Classi dinamiche in base al tema e stato
  const activeClass = isGreen
    ? "bg-emerald-950/40 border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.15)]"
    : "bg-red-950/40 border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.15)]";

  const inactiveClass =
    "bg-neutral-900 border-neutral-800 hover:bg-neutral-800 hover:border-neutral-600";

  const countBadgeClass = isGreen
    ? "bg-emerald-600 text-white"
    : "bg-red-600 text-white";

  return (
    <motion.button
      onClick={onClick}
      whileHover="hover"
      whileTap={{ scale: 0.96 }}
      className={`
                group relative flex items-center gap-3 px-5 py-3 rounded-xl border transition-all duration-300
                ${active ? activeClass : inactiveClass}
            `}
    >
      {/* Bandiera con animazione Wave */}
      <motion.div
        variants={{
          hover: {
            rotate: [0, -10, 10, -5, 5, 0],
            transition: { duration: 0.5 },
          },
        }}
        className="relative w-7 h-5 overflow-hidden rounded shadow-sm"
      >
        <img src={flagSrc} alt="flag" className="w-full h-full object-cover" />
        {/* Effetto lucido sulla bandiera */}
        <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent pointer-events-none" />
      </motion.div>

      <div className="flex flex-col items-start">
        <span
          className={`text-sm font-bold tracking-wide ${
            active ? "text-white" : "text-slate-400 group-hover:text-slate-200"
          }`}
        >
          {label}
        </span>
      </div>

      {/* Contatore (Badge) */}
      {typeof count === "number" && count > 0 && (
        <span
          className={`ml-2 text-[11px] px-2 py-0.5 rounded-md font-bold ${
            active ? "bg-white/20 text-white" : countBadgeClass
          }`}
        >
          {count}
        </span>
      )}

      {/* Glow Sfondo quando attivo */}
      {active && (
        <motion.div
          layoutId={`active-bg-${theme}`}
          className={`absolute inset-0 rounded-xl -z-10 opacity-20 blur-md ${
            isGreen ? "bg-emerald-500" : "bg-red-500"
          }`}
        />
      )}
    </motion.button>
  );
}

export default FlagButton;

import BadgeMedal from "~/components/badges/BadgeMedal";
import { PremiumBadge } from "~/components/premium/PremiumUi";
import clsx from "clsx";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { BorderedPhoto } from "./ProfileAvatar";
import ThemeEffect from "./ThemeEffect";
import { getTheme, withAlpha } from "./themes";

/** Variabili CSS dell'accento del tema, da mettere sul contenitore della pagina. */
export function themeStyle(themeName: string | null | undefined): CSSProperties {
  const theme = getTheme(themeName);
  return { "--accent": theme.accent, "--accent2": theme.accent2 } as CSSProperties;
}

/** Sfondo scelto dall'utente, fisso dietro tutta la pagina e scurito, con i bagliori del tema. */
export function ProfileAmbient({ background, themeName, fixed = true }: { background: string | null; themeName?: string | null; fixed?: boolean }) {
  const theme = getTheme(themeName);
  return (
    <div aria-hidden className={clsx("pointer-events-none inset-0 -z-10 overflow-hidden bg-ink", fixed ? "fixed" : "absolute")}>
      {background && <img src={background} alt="" className="h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-ink/80" />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(45% 40% at 5% 15%, ${withAlpha(theme.accent, 0.22)}, transparent 70%), radial-gradient(40% 40% at 95% 60%, ${withAlpha(theme.accent2, 0.2)}, transparent 70%)`,
        }}
      />
    </div>
  );
}

/** Avatar con il bordo, l'alone che ruota nei colori del tema e una leggera inclinazione col mouse. */
export function AuraAvatar({ src, border, alt, className, still = false }: { src: string | null; border: string | null; alt: string; className?: string; still?: boolean }) {
  const reduced = useReducedMotion();
  const rx = useSpring(useMotionValue(0), { stiffness: 200, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 200, damping: 18 });
  const tilt = (event: MouseEvent<HTMLDivElement>) => {
    if (reduced || still) return;
    const rect = event.currentTarget.getBoundingClientRect();
    ry.set(((event.clientX - rect.left) / rect.width - 0.5) * 18);
    rx.set(-((event.clientY - rect.top) / rect.height - 0.5) * 18);
  };
  return (
    <motion.div
      onMouseMove={tilt}
      onMouseLeave={() => {
        rx.set(0);
        ry.set(0);
      }}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 700 }}
      className={clsx("relative shrink-0", className)}
    >
      {/* Alone: gradiente conico che ruota dietro l'avatar */}
      <div
        aria-hidden
        className={clsx("absolute -inset-5 rounded-[30%] opacity-80 blur-2xl", !reduced && "animate-[spin_9s_linear_infinite]")}
        style={{ backgroundImage: "conic-gradient(from 0deg, var(--accent), var(--accent2), transparent, var(--accent))" }}
      />
      <div className="relative h-full w-full">
        {border ? (
          // Foto nel foro del bordo (che cambia da bordo a bordo), bordo un po' più grande del riquadro
          <BorderedPhoto src={src} border={border} alt={alt} photoClassName="rounded-[4%] shadow-2xl" shadow />
        ) : src ? (
          <img src={src} alt={alt} className="h-full w-full rounded-[22%] object-cover shadow-2xl ring-2 ring-white/20" />
        ) : (
          <div className="h-full w-full rounded-[22%] bg-white/10" />
        )}
      </div>
    </motion.div>
  );
}

/**
 * Testata del profilo: copertina grande in cima alla colonna, avatar con il
 * bordo che la sovrappone a sinistra, nome in grande e riquadro della biografia a destra.
 * `preview` = versione ridotta per l'anteprima nelle impostazioni.
 */
export default function ProfileHero({
  username,
  avatar,
  border,
  cover,
  themeName,
  isStaff = false,
  premium = false,
  badge = null,
  bio,
  actions,
  meta,
  preview = false,
}: {
  username: string;
  avatar: string | null;
  border: string | null;
  cover: string | null;
  themeName: string;
  isStaff?: boolean;
  /** Abbonato Premium: etichetta accanto al nome. */
  premium?: boolean;
  /** Badge in vetrina, accanto al nome. */
  badge?: string | null;
  bio: string;
  actions?: ReactNode;
  meta?: ReactNode;
  preview?: boolean;
}) {
  const theme = getTheme(themeName);
  const reduced = useReducedMotion();
  const still = preview || reduced;

  return (
    <div className="relative">
      <div className={clsx("relative w-full overflow-hidden", preview ? "h-40" : "h-64 sm:h-80 md:h-[30rem]")}>
        {cover && (
          <motion.img
            src={cover}
            alt=""
            initial={still ? false : { scale: 1.06, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {/* Tinta nei colori del tema */}
        <div
          aria-hidden
          className="absolute inset-0 mix-blend-multiply"
          style={{ backgroundImage: `linear-gradient(135deg, ${withAlpha(theme.accent, 0.3)}, ${withAlpha(theme.accent2, 0.3)})` }}
        />
        {/* Effetto animato del tema: stelle, petali, neve, braci, aurora o scintille.
            Sotto le sfumature: sfuma insieme alla copertina, senza bordo netto */}
        <ThemeEffect effect={theme.effect} accent={theme.accent} accent2={theme.accent2} />
        {/* Velo in alto: la barra di navigazione resta leggibile anche su copertine chiare */}
        {!preview && <div aria-hidden className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/60 to-transparent" />}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-2 via-ink-2/50 to-transparent" />
      </div>

      <div
        className={clsx(
          "relative flex flex-col items-center md:flex-row md:items-end",
          preview ? "-mt-14 gap-3 px-4 sm:flex-row sm:items-end" : "-mt-32 gap-8 px-5 sm:px-8 md:-mt-40",
        )}
      >
        <motion.div
          initial={still ? false : { scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", duration: 0.6 }}
          className="shrink-0"
        >
          {/* Come prima: la foto (non il bordo, che sporge) finisce in basso allineata alla biografia */}
          <AuraAvatar
            src={avatar}
            border={border}
            alt={`Avatar di ${username}`}
            still={preview}
            className={preview ? "m-3 h-24 w-24 sm:mb-0" : "m-5 h-44 w-44 md:m-7 md:mb-0 md:h-60 md:w-60"}
          />
        </motion.div>

        <motion.div
          initial={still ? false : { y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.2 }}
          className={clsx("flex w-full min-w-0 flex-1 flex-col items-center", preview ? "gap-3" : "gap-6")}
        >
          <div className="flex flex-wrap items-center justify-center gap-3">
            <h1 className={clsx("break-all text-center font-display font-bold uppercase", preview ? "text-2xl" : "text-4xl md:text-5xl lg:text-6xl")}>
              <span className="bg-clip-text text-transparent" style={{ backgroundImage: "linear-gradient(100deg, #fff 40%, var(--accent) 80%, var(--accent2))" }}>
                {username}
              </span>
            </h1>
            {badge && !(isStaff && badge === "staff") && <BadgeMedal badge={badge} size={preview ? 32 : 44} />}
            {isStaff && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] px-3 py-1 text-xs font-semibold text-white ring-1 ring-inset ring-[color-mix(in_srgb,var(--accent)_55%,transparent)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                Staff
              </span>
            )}
            {premium && <PremiumBadge small={preview} />}
          </div>
          {actions}

          <div className={clsx("relative w-full rounded-3xl border-2 border-[color-mix(in_srgb,var(--accent)_22%,transparent)] bg-black/25 shadow-2xl", preview ? "p-4" : "p-5 md:p-8")}>
            {/* Filo di luce in alto nei colori del tema */}
            <div aria-hidden className="absolute inset-x-10 top-0 h-px" style={{ backgroundImage: "linear-gradient(90deg, transparent, var(--accent), var(--accent2), transparent)" }} />
            <h2 className={clsx("text-center font-bold uppercase text-[color:var(--accent)]", preview ? "text-sm" : "text-base lg:text-2xl")}>Biografia</h2>
            <p className={clsx("mt-3 whitespace-pre-line text-white/85", preview ? "text-sm" : "text-sm lg:text-lg")}>{bio}</p>
            {meta && <div className="mt-4 text-center text-xs text-white/45">{meta}</div>}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

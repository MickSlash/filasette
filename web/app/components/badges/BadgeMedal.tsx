import clsx from "clsx";
import { Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { badgeIcon, badgeInfo, toneFor, type BadgeTone } from "./badges";

/** Metallo dell'anello (gradiente conico) e colore dell'icona per ogni livello. */
const TONES: Record<BadgeTone, { ring: string; icon: string }> = {
  bronzo: { ring: "conic-gradient(from 210deg, #f0bf93, #8a4f2b 30%, #f0bf93 52%, #8a4f2b 76%, #f0bf93)", icon: "#f3c9a3" },
  argento: { ring: "conic-gradient(from 210deg, #f6f7f9, #848b95 30%, #f6f7f9 52%, #848b95 76%, #f6f7f9)", icon: "#eef1f5" },
  oro: { ring: "conic-gradient(from 210deg, #ffe7a1, #a8711a 30%, #ffe7a1 52%, #a8711a 76%, #ffe7a1)", icon: "#ffe199" },
  platino: { ring: "conic-gradient(from 210deg, #eaf8ff, #9ab8d6 22%, #d9ccff 40%, #eaf8ff 55%, #84a8c9 78%, #eaf8ff)", icon: "#e3f1ff" },
  speciale: { ring: "conic-gradient(from 210deg, #f1e9ff, #7b61ff 28%, #e3d9ff 50%, #5a45d6 76%, #f1e9ff)", icon: "#e7ddff" },
  bloccato: { ring: "conic-gradient(from 210deg, #3a3a40, #1f1f23 30%, #3a3a40 52%, #1f1f23 76%, #3a3a40)", icon: "rgba(255,255,255,0.3)" },
};

/** Sotto questa misura la medaglia diventa un disco pieno con l'icona scura, più leggibile. */
const MINI_MAX = 28;

type Props = {
  /** Chiave dei commenti (`famiglia:livello` o speciale) oppure solo la famiglia con `tier`. */
  badge: string;
  tier?: number;
  /** Da sbloccare: medaglia grigia con il lucchetto. */
  locked?: boolean;
  size?: number;
  className?: string;
  /** Nasconde la medaglia ai lettori di schermo (quando il nome è già scritto accanto). */
  decorative?: boolean;
};

/** Medaglia di un badge: anello di metallo del livello, interno scuro e icona del tipo. */
export default function BadgeMedal({ badge, tier, locked = false, size = 64, className, decorative = false }: Props) {
  const info = badgeInfo(badge, tier);
  if (!info) return null;
  const tone = TONES[locked ? "bloccato" : toneFor(info.tier)];
  const mini = size <= MINI_MAX;
  const Icon = locked && !mini ? Lock : badgeIcon(info.key);
  const iconSize = Math.round(size * (mini ? 0.64 : 0.42));
  const style: CSSProperties = { width: size, height: size, background: tone.ring };

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : locked ? `${info.name}: da sbloccare` : info.label}
      title={locked ? `${info.name}: da sbloccare` : info.label}
      style={style}
      className={clsx(
        "relative inline-grid shrink-0 place-items-center rounded-full ring-1 ring-black/60",
        size >= 40 && "shadow-[0_6px_18px_-6px_rgba(0,0,0,0.7)]",
        className,
      )}
    >
      {!mini && (
        <span
          aria-hidden
          className="absolute rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_0_0_1px_rgba(0,0,0,0.6)]"
          style={{ inset: Math.max(2, Math.round(size * 0.09)), background: "radial-gradient(120% 90% at 30% 20%, #26262b, #111113 55%, #070708)" }}
        />
      )}
      <Icon
        aria-hidden
        className="relative"
        strokeWidth={mini ? 2.4 : 1.75}
        style={{ width: iconSize, height: iconSize, color: mini ? (locked ? "rgba(255,255,255,0.45)" : "#141416") : tone.icon }}
      />
    </span>
  );
}

import { SectionTitle } from "~/components/profile/ProfileMediaSection";
import BadgeMedal from "./BadgeMedal";
import { TIER_NAMES, type BadgeBoardData, type BadgeFamily } from "./badges";

const PER_TIER = ["per il bronzo", "per l'argento", "per l'oro", "per il platino"];
const number = (n: number) => n.toLocaleString("it-IT");

/** "12 di 50 commenti per l'oro", oppure il livello massimo raggiunto. */
function progressText(family: BadgeFamily) {
  if (family.livello >= 4) return { text: "Livello massimo", ratio: 1 };
  const target = family.soglie[family.livello];
  const previous = family.livello > 0 ? family.soglie[family.livello - 1] : 0;
  const unit = target === 1 ? family.unita[0] : family.unita[1];
  return {
    text: `${number(Math.min(family.valore, target))} di ${number(target)} ${unit} ${PER_TIER[family.livello]}`,
    ratio: Math.max(0, Math.min(1, (family.valore - previous) / (target - previous))),
  };
}

function FamilyItem({ family }: { family: BadgeFamily }) {
  const locked = family.livello === 0;
  const { text, ratio } = progressText(family);
  return (
    <li className="flex flex-col items-center text-center">
      <BadgeMedal badge={family.chiave} tier={Math.max(1, family.livello)} locked={locked} size={72} decorative />
      <p className="mt-3 font-semibold text-white">{family.nome}</p>
      <p className={locked ? "text-sm text-white/45" : "text-sm text-[color:var(--accent)]"}>{locked ? "Da sbloccare" : TIER_NAMES[family.livello - 1]}</p>
      <div
        role="progressbar"
        aria-label={`${family.nome}: ${text}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
        className="mt-3 h-1 w-full max-w-[9rem] overflow-hidden rounded-full bg-white/10"
      >
        <div className="h-full rounded-full bg-[color:var(--accent)] transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${ratio * 100}%` }} />
      </div>
      <p className="mt-2 max-w-[11rem] text-xs tabular-nums text-white/50">{text}</p>
    </li>
  );
}

/** Bacheca dei badge del profilo pubblico: livelli raggiunti, prossimi traguardi e speciali. */
export default function BadgeBoard({ board, isMe }: { board: BadgeBoardData; isMe: boolean }) {
  const owned = board.famiglie.filter((f) => f.livello > 0).length + board.speciali.length;
  return (
    <section aria-labelledby="badge-title" id="badge" className="scroll-mt-24">
      <SectionTitle id="badge-title" count={owned}>
        Badge
      </SectionTitle>
      {board.speciali.length > 0 && (
        <ul className="mb-10 flex flex-wrap gap-x-10 gap-y-5">
          {board.speciali.map((special) => (
            <li key={special.chiave} className="flex items-center gap-4">
              <BadgeMedal badge={special.chiave} tier={0} size={56} decorative />
              <div>
                <p className="font-semibold text-white">{special.nome}</p>
                <p className="text-sm text-white/55">{special.descrizione}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
        {board.famiglie.map((family) => (
          <FamilyItem key={family.chiave} family={family} />
        ))}
      </ul>
      {isMe && owned === 0 && (
        <p className="mt-8 text-center text-sm text-white/45">Commenta, guarda film ed episodi e fai amicizia per ottenere i primi badge.</p>
      )}
    </section>
  );
}

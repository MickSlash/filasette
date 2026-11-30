import { Link } from "@remix-run/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import BadgeMedal from "./BadgeMedal";
import { badgeInfo, type NewBadge } from "./badges";

/** Quanti badge mostrare uno per uno; oltre, un solo avviso riassuntivo. */
const ONE_BY_ONE = 3;

/**
 * Avvisa dei badge appena ottenuti (arrivano con il profilo dell'utente) e li segna come visti,
 * così l'avviso compare una volta sola.
 */
export default function NewBadgeToasts({ badges, username }: { badges: NewBadge[] | undefined; username: string | undefined }) {
  const shown = useRef(new Set<string>());

  useEffect(() => {
    if (!username || !badges?.length) return;
    const fresh = badges.filter((b) => !shown.current.has(`${b.chiave}:${b.livello}`));
    if (fresh.length === 0) return;
    fresh.forEach((b) => shown.current.add(`${b.chiave}:${b.livello}`));
    const profile = `/utente/${encodeURIComponent(username)}#badge`;

    if (fresh.length <= ONE_BY_ONE) {
      fresh.forEach((badge, i) => {
        const key = badge.livello > 0 ? `${badge.chiave}:${badge.livello}` : badge.chiave;
        window.setTimeout(
          () =>
            toast(
              <div className="flex items-center gap-3">
                <BadgeMedal badge={key} size={40} decorative />
                <div className="min-w-0">
                  <p className="font-medium">Nuovo badge: {badgeInfo(key)?.label ?? badge.nome}</p>
                  <Link to={profile} className="text-[13px] text-white/55 underline-offset-4 hover:text-white hover:underline">
                    Guardalo nel profilo
                  </Link>
                </div>
              </div>,
              { duration: 6000 },
            ),
          i * 700,
        );
      });
    } else {
      const first = fresh[0];
      toast(
        <div className="flex items-center gap-3">
          <BadgeMedal badge={first.livello > 0 ? `${first.chiave}:${first.livello}` : first.chiave} size={40} decorative />
          <div className="min-w-0">
            <p className="font-medium">Hai {fresh.length} nuovi badge</p>
            <Link to={profile} className="text-[13px] text-white/55 underline-offset-4 hover:text-white hover:underline">
              Guardali nel profilo
            </Link>
          </div>
        </div>,
        { duration: 8000 },
      );
    }
    // Una richiesta semplice: non serve ricaricare i dati della pagina
    fetch("/api/badge-visti", { method: "POST" }).catch(() => {});
  }, [badges, username]);

  return null;
}

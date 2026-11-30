import type { CSSProperties } from "react";

/**
 * Foro dei bordi del profilo (li fornisce il backend), in frazioni dell'immagine:
 * [sinistra, alto, destra, basso]. Centrato all'82%, come le cornici di Steam.
 */
const HOLE: [number, number, number, number] = [0.09, 0.09, 0.91, 0.91];

/** La foto entra di poco sotto il bordo: niente fessure dovute agli arrotondamenti. */
const TUCK = 0.006;

/** Quanto il bordo esce dal riquadro dell'avatar: 1,22 volte, come le cornici di Steam. */
export const FRAME_OUTSET = "-11%";

/** Posizione della foto dentro un riquadro grande quanto il bordo: proprio nel suo foro. */
export function borderPhotoStyle(): CSSProperties {
  const [l, t, r, b] = [HOLE[0] - TUCK, HOLE[1] - TUCK, HOLE[2] + TUCK, HOLE[3] + TUCK];
  return { position: "absolute", left: `${l * 100}%`, top: `${t * 100}%`, width: `${(r - l) * 100}%`, height: `${(b - t) * 100}%` };
}

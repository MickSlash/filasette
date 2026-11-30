import clsx from "clsx";
import { FRAME_OUTSET, borderPhotoStyle } from "./borders";

/**
 * Foto e bordo del profilo. Il bordo esce di poco dal riquadro (come su Steam) e la foto sta
 * nel suo foro.
 */
export function BorderedPhoto({ src, border, alt = "", photoClassName, shadow = false }: { src: string | null | undefined; border: string; alt?: string; photoClassName?: string; shadow?: boolean }) {
  return (
    <span className="pointer-events-none absolute" style={{ inset: FRAME_OUTSET }}>
      {src ? (
        <img src={src} alt={alt} loading="lazy" style={borderPhotoStyle()} className={clsx("object-cover", photoClassName)} />
      ) : (
        <span style={borderPhotoStyle()} className="bg-white/10" />
      )}
      <img src={border} alt="" aria-hidden loading="lazy" className={clsx("absolute inset-0 h-full w-full object-contain", shadow && "drop-shadow-xl")} />
    </span>
  );
}

/**
 * Avatar quadrato con il bordo del profilo sopra (le cornici sono fatte per avatar quadrati,
 * come su Steam). Senza bordo: angoli arrotondati e un anello sottile.
 */
export default function ProfileAvatar({
  src,
  border,
  alt = "",
  className,
}: {
  src: string | null | undefined;
  border?: string | null;
  alt?: string;
  /** Dimensioni, es. "h-12 w-12" */
  className?: string;
}) {
  return (
    <span className={clsx("relative inline-block shrink-0", className)}>
      {border ? (
        <BorderedPhoto src={src} border={border} alt={alt} />
      ) : src ? (
        <img src={src} alt={alt} loading="lazy" className="h-full w-full rounded-2xl object-cover ring-1 ring-white/15" />
      ) : (
        <span className="block h-full w-full rounded-2xl bg-white/10" />
      )}
    </span>
  );
}

import clsx from "clsx";
import { SITE_NAME } from "~/utils/brand";

/** Marchio e scritta di Filasette: file SVG, nitidi a ogni dimensione. */
export default function BrandLogo({ size = "md", className }: { size?: "md" | "lg"; className?: string }) {
  return (
    <span className={clsx("flex w-fit items-center gap-2 sm:gap-2.5", className)}>
      <img src="/brand/filasette-mark.svg" alt="" width={444} height={312} className={clsx("w-auto", size === "lg" ? "h-10" : "h-7 sm:h-8")} />
      <img
        src="/brand/filasette-wordmark.svg"
        alt={SITE_NAME}
        width={374}
        height={64}
        className={clsx("w-auto min-w-0 object-contain object-left", size === "lg" ? "h-[22px]" : "h-[13px] min-[400px]:h-[15px] sm:h-[18px]")}
      />
    </span>
  );
}

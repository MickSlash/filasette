import { useEffect, useRef, useState } from "react";
import { useNavigation } from "@remix-run/react";

/**
 * Barra sottile in cima alla pagina durante le navigazioni Remix: compare solo se il
 * caricamento dura più di 150 ms, così le navigazioni istantanee non lampeggiano.
 */
export default function NavigationProgress() {
  const navigation = useNavigation();
  const loading = navigation.state === "loading";
  const [phase, setPhase] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(timer.current);
    if (loading) {
      timer.current = setTimeout(() => setPhase("loading"), 150);
    } else {
      setPhase((prev) => (prev === "loading" ? "done" : "idle"));
      timer.current = setTimeout(() => setPhase("idle"), 400);
    }
    return () => clearTimeout(timer.current);
  }, [loading]);

  return (
    <div
      role="progressbar"
      aria-hidden={phase === "idle"}
      aria-label="Caricamento pagina"
      className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[2px]"
    >
      <div
        className="h-full origin-left bg-white/90"
        style={{
          transform: `scaleX(${phase === "idle" ? 0 : phase === "loading" ? 0.75 : 1})`,
          opacity: phase === "done" ? 0 : 1,
          transition:
            phase === "loading"
              ? "transform 8s cubic-bezier(0.1, 0.7, 0.2, 1)"
              : phase === "done"
                ? "transform 0.2s ease-out, opacity 0.3s ease 0.15s"
                : "none",
        }}
      />
    </div>
  );
}

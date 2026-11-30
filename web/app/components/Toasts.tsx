import { Toaster } from "sonner";

/**
 * Notifiche brevi del sito (preferiti, commenti, amici, errori): in basso al centro, nello stile
 * del sistema di design. Su telefono stanno sopra la barra in basso. Si usano con `toast()` di sonner.
 */
export default function Toasts() {
  return (
    <Toaster
      position="bottom-center"
      theme="dark"
      gap={8}
      offset={24}
      mobileOffset={{ bottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-center gap-3 rounded-xl border border-white/10 bg-ink-2/95 px-4 py-3 text-[14px] text-white shadow-[0_20px_50px_-15px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:w-[360px]",
          title: "font-medium",
          description: "text-[13px] text-white/55",
          icon: "shrink-0",
          success: "[&_[data-icon]]:text-emerald-300",
          error: "border-red-400/25 [&_[data-icon]]:text-red-300",
          actionButton: "ml-auto rounded-lg bg-white px-2.5 py-1 text-[13px] font-semibold text-ink",
        },
      }}
    />
  );
}

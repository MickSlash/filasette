import { useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import VideoPlayer from "~/components/VideoTrailer";
import { useModal } from "./hooks";

interface TrailerModalProps {
  open: boolean;
  onClose: () => void;
  src: string;
  title: string;
  poster?: string | null;
}

function TrailerDialog({ onClose, src, title, poster }: Omit<TrailerModalProps, "open">) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(true, onClose, dialogRef);

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Trailer di ${title}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm sm:p-10"
    >
      <button
        type="button"
        onClick={onClose}
        data-autofocus
        aria-label="Chiudi trailer"
        className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative aspect-video w-full max-w-6xl overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/10"
      >
        <VideoPlayer src={src} title={title} poster={poster ?? undefined} autoPlay />
      </motion.div>
    </motion.div>
  );
}

export default function TrailerModal({ open, ...props }: TrailerModalProps) {
  return <AnimatePresence>{open && <TrailerDialog {...props} />}</AnimatePresence>;
}

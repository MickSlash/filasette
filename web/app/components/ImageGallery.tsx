import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import clsx from 'clsx';
import { useModal } from '~/components/detail/hooks';

interface ScreenshotData {
  id: number;
  immagini: string;
}

interface GalleryProps {
  images: ScreenshotData[];
  initialIndex?: number;
  title?: string;
  onClose: () => void;
}

const SWIPE_THRESHOLD = 50;

export default function ImageGallery({ images, initialIndex = 0, title, onClose }: GalleryProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);
  const [direction, setDirection] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<number | null>(null);

  useModal(true, onClose, dialogRef);

  const go = useCallback(
    (delta: number) => {
      if (images.length <= 1) return;
      setDirection(delta);
      setCurrentIndex((prev) => (prev + delta + images.length) % images.length);
    },
    [images.length],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [go]);

  if (!images || images.length === 0) return null;

  const currentImage = images[currentIndex];
  const label = title ? `Immagini di ${title}` : 'Galleria immagini';

  const onPointerDown = (e: PointerEvent) => {
    swipeStart.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (swipeStart.current === null) return;
    const distance = e.clientX - swipeStart.current;
    swipeStart.current = null;
    if (Math.abs(distance) > SWIPE_THRESHOLD) go(distance < 0 ? 1 : -1);
  };

  const navButton =
    'absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/15 backdrop-blur-md transition-[background-color,transform] hover:bg-black/75 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:flex';

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[150] flex flex-col bg-[#05060a]/95 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Barra superiore: contatore e chiusura sempre dentro lo schermo */}
      <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4">
        <p className="text-sm font-medium text-white/70" aria-live="polite">
          <span className="font-semibold text-white">{currentIndex + 1}</span> / {images.length}
          {title && <span className="hidden sm:inline"> · {title}</span>}
        </p>
        <button
          type="button"
          onClick={onClose}
          data-autofocus
          aria-label="Chiudi galleria"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {/* Immagine: object-contain per non ritagliare gli screenshot */}
      <div
        className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center px-4 sm:px-20"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.img
            key={currentImage.id}
            src={currentImage.immagini}
            alt={`Screenshot ${currentIndex + 1} di ${images.length}${title ? ` – ${title}` : ''}`}
            custom={direction}
            initial={{ opacity: 0, x: direction * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -40 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            draggable={false}
            className="max-h-full max-w-full select-none rounded-xl object-contain shadow-2xl"
          />
        </AnimatePresence>

        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Immagine precedente" className={clsx(navButton, 'left-4')}>
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Immagine successiva" className={clsx(navButton, 'right-4')}>
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
          </>
        )}
      </div>

      {/* Miniature */}
      {images.length > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 pb-5 pt-4 scrollbar-hide sm:gap-3 sm:pb-6">
          {images.map((img, idx) => (
            <button
              key={img.id}
              type="button"
              onClick={() => {
                setDirection(idx > currentIndex ? 1 : -1);
                setCurrentIndex(idx);
              }}
              aria-label={`Vai allo screenshot ${idx + 1}`}
              aria-current={idx === currentIndex}
              className={clsx(
                'h-14 w-24 shrink-0 overflow-hidden rounded-lg ring-2 transition-[opacity,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-white/80 sm:h-16 sm:w-28',
                idx === currentIndex ? 'opacity-100 ring-white' : 'opacity-50 ring-transparent hover:opacity-90',
              )}
            >
              <img src={img.immagini} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}

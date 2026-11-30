import { motion, AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface CarouselProps {
  items: JSX.Element[];
  itemsPerSlide?: number; // Numero di elementi da mostrare per slide
}

export default function Carousel({ items, itemsPerSlide = 1 }: CarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);

  const nextSlide = () => {
    setCurrentIndex((prevIndex) => (prevIndex + 1) % Math.ceil(items.length / itemsPerSlide));
  };

  const prevSlide = () => {
    setCurrentIndex((prevIndex) => (prevIndex - 1 + Math.ceil(items.length / itemsPerSlide)) % Math.ceil(items.length / itemsPerSlide));
  };

  // Divide gli elementi in gruppi per slide
  const groupedItems = [];
  for (let i = 0; i < items.length; i += itemsPerSlide) {
    groupedItems.push(items.slice(i, i + itemsPerSlide));
  }

  return (
    <div className="relative w-full">
      <div className="flex justify-end gap-2 mb-4">
        <button
          onClick={prevSlide}
          className="p-2 rounded-full bg-gray-600 hover:bg-gray-800 transition-colors"
          aria-label="Precedente"
        >
          <ChevronLeft color="white" className="w-6 h-6" />
        </button>
        <button
          onClick={nextSlide}
          className="p-2 rounded-full bg-gray-600 hover:bg-gray-800 transition-colors"
          aria-label="Successivo"
        >
          <ChevronRight color="white" className="w-6 h-6" />
        </button>
      </div>

      <div className="overflow-hidden">
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={currentIndex}
            initial={{ x: 1000, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -1000, opacity: 0 }}
            transition={{ 
              type: "spring",
              stiffness: 300,
              damping: 30,
              duration: 0.5 
            }}
            className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 w-full min-h-[400px]"
          >
            {groupedItems[currentIndex].map((item, index) => (
              <div key={index} className="w-full aspect-[2/3] relative">
                {item}
              </div>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
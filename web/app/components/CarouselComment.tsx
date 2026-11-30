import { useLoaderData, useOutletContext } from "@remix-run/react";
import Carousel from "react-multi-carousel";
import "react-multi-carousel/lib/styles.css";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { User, VideoResults } from "../types/types";


// @ts-ignore
const RMCarousel = Carousel.default? Carousel.default: Carousel;

const responsive = {
  superLargeDesktop: {
    // the naming can be any, depends on you.
    breakpoint: { max: 4000, min: 3000 },
    items: 5,
  },
  desktop: {
    breakpoint: { max: 3000, min: 1024 },
    items: 3,
  },
  tablet: {
    breakpoint: { max: 1024, min: 464 },
    items: 2,
  },
  mobile: {
    breakpoint: { max: 464, min: 0 },
    items: 1,
  },
};

interface CarouselCommentProps {
  onSelectedVideo: (video: VideoResults) => void;
}

export default function CarouselComment({
  onSelectedVideo,
}: CarouselCommentProps) {
  const user = useOutletContext<User>();
  const videos = useLoaderData<VideoResults[]>();
  const [selectedVideo, setSelectedVideo] = useState<VideoResults | null>(null);

  useEffect(() => {
    // Quando videos cambia o quando il componente viene montato, seleziona il video iniziale
    const initialVideo = videos.find((video) => video.id === user.commento_immagine) || videos[0];
    setSelectedVideo(initialVideo);
    onSelectedVideo(initialVideo);  // Esegui questa chiamata fuori dal render
  }, [videos, user.commento_immagine, onSelectedVideo]);  // Dipendenze dell'uso

  const handleSelectedVideo = (video: VideoResults) => {
    setSelectedVideo(video);
    onSelectedVideo(video);

  };

  return (
    <RMCarousel
      infinite
      containerClass="w-full grid grid-cols-3 my-4 pt-8"
      itemClass="w-full"
      responsive={responsive}
    >
      {videos.map((video) => (
        <motion.button
          key={video.id}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => handleSelectedVideo(video)}
          className={`relative aspect-video rounded-lg overflow-hidden mx-2 ${
            selectedVideo?.id === video.id ? "ring-2 ring-blue-500" : ""
          }`}
        >
          <video
            src={video.immagine_animata || ""}
            playsInline
            autoPlay
            loop
            className="w-full h-full object-cover"
            muted
          />
        </motion.button>
      ))}
    </RMCarousel>
  );
}

import React, { memo } from 'react';
import ImageView from 'react-native-image-viewing';

interface ImageGalleryProps {
  images: Array<{ id: number; immagini: string }>;
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
}

const ImageGallery = ({ images, initialIndex, visible, onClose }: ImageGalleryProps) => {
  // Trasforma il formato delle immagini per la libreria
  const imageUrls = images.map((item) => ({
    uri: item.immagini,
  }));

  return (
    <ImageView
      images={imageUrls}
      imageIndex={initialIndex}
      visible={visible}
      onRequestClose={onClose}
      swipeToCloseEnabled={true}
      doubleTapToZoomEnabled={true}
      backgroundColor="black"
    />
  );
};

export default memo(ImageGallery);
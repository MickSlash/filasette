import React, { useEffect, useState, useRef } from "react";
import ReactCrop, { type Crop } from "react-image-crop";

type CropImageProps = {
  imageSrc: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  imageLoaded: boolean;
  onClose: () => void; // Aggiunto callback per chiudere.
};

const CropImage = ({ imageSrc, onChange, imageLoaded, onClose }: CropImageProps) => {
  const [crop, setCrop] = useState<Crop>();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (imageLoaded && dialog) {
      dialog.showModal();
    }
  }, [imageLoaded]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.close();
    onClose(); // Chiama il callback per aggiornare lo stato del genitore.
  };

  return (
    <dialog ref={dialogRef} id="crop-modal" className="modal">
      <div className="modal-box">
        <form method="dialog">
          <button
            className="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
            onClick={handleClose} // Chiudi il modal e aggiorna lo stato.
          >
            ✕
          </button>
        </form>
        <h3 className="font-bold text-lg">Ritaglia l'immagine</h3>
        <div className="w-full flex flex-col items-center">
          <ReactCrop
            minHeight={256}
            minWidth={256}
            crop={crop}
            onChange={(c) => setCrop(c)}
            aspect={1}
          >
            <img
              src={imageSrc}
              alt="Avatar"
              className="w-full h-full object-cover"
            />
          </ReactCrop>
        </div>
      </div>
    </dialog>
  );
};

export default CropImage;

import React, { useRef, useState } from "react";
import toast from "react-hot-toast";
import { Form, useNavigation } from "@remix-run/react";
import { ImageUp, Save } from "lucide-react";

interface ChangeAvatarProps {
  selectedImage: string;
  onChangeImage: (image: string) => void;
  borderImage: string | null;
}

export const ChangeAvatar = ({
  selectedImage,
  onChangeImage,
  borderImage,
}: ChangeAvatarProps) => {
  const navigation = useNavigation();
  const [imageSrc, setImageSrc] = useState(selectedImage);
  const [showCropModal, setShowCropModal] = useState(false);
  const [isDisabled, setIsDisabled] = useState(true);

  const isLoading = navigation.state === "submitting"; // Stato di caricamento


  const handleOnImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error(
        "Il file selezionato supera il peso massimo consentito (5 MB)."
      );
      event.target.value = "";
      return;
    }

    const image_url = URL.createObjectURL(file);
    setImageSrc(image_url);
    onChangeImage(image_url);
    setShowCropModal(true); // Mostra il modal.
    setIsDisabled(false);
    if (isLoading) {
      event.target.value = "";
    }
  };


  const handleCloseModal = () => {
    setShowCropModal(false); // Resetta lo stato del modal.
  };

  return (
    <div className="max-h-full p-4 rounded-lg bg-black/20 mt-16 sm:mt-0">
      <h2 className="text-2xl font-bold md:mb-4 mb-12 text-white">Cambia Avatar</h2>

      <div className="w-full flex flex-col items-center relative">
        {/* Contenitore Avatar con bordo */}
        <div className="relative">
          {/* Bordo */}
          {borderImage && (
            <div className="absolute z-10 inset-0 scale-125">
              <img
                src={borderImage}
                alt="Avatar Border"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          {/* Avatar */}
          <img
            alt="User Avatar"
            src={imageSrc}
            className="relative w-[256px] h-[256px] object-cover"
          />
        </div>

        <Form
          className="flex flex-col justify-center gap-4 mt-16"
          id="change-avatar"
          method="patch"
          encType="multipart/form-data"
        >
          {/* Pulsante */}
          <label className="btn btn-primary uppercase" htmlFor="input_file">
            <ImageUp /> Seleziona Immagine
          </label>

          <input
            id="input_file"
            name="avatar"
            className="hidden"
            type="file"
            accept="image/*"
            onChange={handleOnImageChange}
          />

          <button
            type="submit"
            className="btn btn-primary uppercase disabled:cursor-not-allowed"
            disabled={isDisabled || isLoading}
          >
            <Save />
            {isLoading ? "Caricamento in corso..." : "Salva Avatar"}
          </button>
        </Form>
        <p className="text-slate-500 p-4">
          Le dimensioni standard dell'avatar sono 256px x 256px. Il peso massimo
          del file è di 5 MB.
        </p>
      </div>
    </div>
  );
};

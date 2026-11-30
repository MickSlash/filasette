import React, { useState } from "react";
import toast from "react-hot-toast";
import { Form, useNavigation } from "@remix-run/react";
import { ImageUp, Save } from "lucide-react";

interface ChangeMiniProfileProps {
  selectedImage: string;
  onChangeImage: (image: string) => void;
}

export const ChangeMiniProfile = ({ selectedImage, onChangeImage }: ChangeMiniProfileProps) => {
  const navigation = useNavigation();
  const [imageSrc, setImageSrc] = useState(selectedImage);
  const [isDisabled, setIsDisabled] = useState(true);

  const isLoading = navigation.state === "submitting"; // Stato di caricamento

  const handleOnImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      toast.error("Il file selezionato supera il peso massimo consentito (10 MB).");
      event.target.value = "";
      return;
    }

    const image_url = URL.createObjectURL(file);
    setImageSrc(image_url);
    onChangeImage(image_url);
    setIsDisabled(false);
    if (isLoading) {
      event.target.value = "";
    }
  };

  return (
    <div className="max-h-full p-4 rounded-lg bg-black/20">
      <h2 className="text-2xl font-bold mb-4 text-white">Cambia Immagine Copertina (Mini Profilo)</h2>

      <div className="w-full flex flex-col items-center relative">
        {/* Contenitore */}
        <div className="w-full xl:h-[40rem]">
          {/* Immagine */}
          <img
            alt="User Mini Profile Image"
            src={imageSrc}
            className="w-full h-full object-fill"
          />
        </div>

        {/* Form */}
        <Form className="flex flex-col justify-center gap-4 mt-16" id="change-miniprofile" method="patch" encType="multipart/form-data">
        
        {/* Pulsante */}
        <label className="btn btn-primary uppercase" htmlFor="input_file_mini_profile">
        <ImageUp /> Seleziona Immagine Copertina
        </label>
        
          <input
            id="input_file_mini_profile"
            name="miniprofile_image"
            className="hidden"
            type="file"
            accept="image/*"
            onChange={handleOnImageChange}
          />

          <button
            type="submit"
            className="btn btn-primary uppercase disabled:cursor-not-allowed"
            disabled={isLoading || isDisabled}
          >
            <Save />
            {isLoading ? "Caricamento in corso..." : "Salva Immagine Copertina"}
          </button>
        </Form>
        <p className="text-slate-500 p-4">
            Le dimensioni standard per l'immagine di copertina sono 1920px x 1080px. Il peso massimo
            del file è di 10 MB.
        </p>
      </div>
    </div>
  );
};

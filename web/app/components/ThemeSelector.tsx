import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { useFetcher } from "@remix-run/react"; // Hook per le richieste lato client
import type { ProfileTheme } from '~/types/types';
import { useEffect } from 'react';
import toast from 'react-hot-toast';


const themes: ProfileTheme[] = [
  { id: 1, name: 'NightMidnight', color: 'to right, rgb(36, 36, 62)', secondaryColor: 'rgb(48, 43, 99), rgb(15, 12, 41)' },
  { id: 2, name: 'DeathStar', color: 'to right, rgb(65, 67, 69)', secondaryColor: 'rgb(35, 37, 38)' },
  { id: 3, name: 'DefaultTheme', color: '90deg, rgb(41, 82, 112) 0%', secondaryColor: 'rgb(83, 65, 118) 100%' },
];

interface ThemeSelectorProps {
  selectedTheme: string;
  onThemeChange: (theme: string) => void;
}

export default function ThemeSelector({ selectedTheme, onThemeChange }: ThemeSelectorProps) {
  const fetcher = useFetcher();

  const handleThemeChange = (theme: string) => {
    // Invia i dati tramite fetcher.submit
    fetcher.submit(
      { theme }, // Dati inviati
      { method: "post", action: "/profilo?index" } // Route dell'Action
    );
    onThemeChange(theme); // Aggiorna lo stato locale o globale
  };


    // Gestione dei messaggi di caricamento
    useEffect(() => {
      // @ts-ignore
      if (fetcher.data?.success) {
        // @ts-ignore
        toast.success(fetcher.data?.success);
      }
      // @ts-ignore
      else if (fetcher.data?.error) {
        // @ts-ignore
        toast.error(fetcher.data?.error);
      }
    }, [fetcher.data]);

  return (
    <div className="max-h-full p-4 rounded-lg bg-black/20">
    <h2 className="text-2xl font-bold mb-4 text-white">Cambia Tema</h2>
    <div className="flex flex-wrap justify-center xl:grid xl:grid-cols-3 lg:mx-auto gap-4 max-w-screen-lg">
      {themes.map((theme) => (
        <motion.button
          key={theme.id}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => handleThemeChange(theme.name)}
          className="relative lg:w-64 lg:h-64 md:w-32 md:h-32 w-24 h-24 flex rounded-full lg:p-1"
          style={{ background: `linear-gradient(${theme.color}, ${theme.secondaryColor})` }}
        >
          <div
            className="lg:w-64 lg:h-64 md:w-32 md:h-32 w-24 h-24 rounded-full flex items-center justify-center"
            style={{ background: `linear-gradient(${theme.color}, ${theme.secondaryColor})` }}
          >
            {selectedTheme === theme.name && (
              <Check className="w-12 h-12 text-white" />
            )}
          </div>
        </motion.button>
      ))}
    </div>
    </div>
  );
}
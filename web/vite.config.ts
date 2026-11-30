import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";
import path from "path";


export default defineConfig({
  resolve: {
    alias: {
      "~": path.resolve(__dirname, "./app"), // Deve corrispondere a tsconfig.json
    },
  },
  // Preparate subito in sviluppo: se Vite le scopre solo aprendo la pagina che le usa
  // (es. i grafici delle statistiche) ricarica e per un attimo convivono due copie di React
  optimizeDeps: {
    include: ["recharts", "framer-motion", "hls.js"],
  },
  plugins: [
    remix({
    ssr: true,
  })],
});
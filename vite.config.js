import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// El commit con el que se está compilando. Vercel lo pone solo en el build, y
// la función /api/version devuelve exactamente el mismo valor en ese deploy.
// Comparar los dos es comparar "qué versión tengo abierta" contra "qué versión
// está publicada". Fuera de Vercel queda vacío y el aviso usa el método viejo.
const VERSION_DEL_BUILD =
  process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "";

export function separarLibrerias(id) {
  if (!id.includes("node_modules")) return undefined;
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "lib-react";
  if (id.includes("@supabase")) return "lib-supabase";
  if (/recharts|d3-|victory-vendor|lodash|react-smooth|recharts-scale|decimal\.js|eventemitter3|fast-equals|react-transition-group|tiny-invariant|clsx|dom-helpers/.test(id)) return "lib-graficos";
  if (id.includes("lucide-react")) return "lib-iconos";
  // El resto queda donde lo ponga Vite: así lo que se carga recién al usarlo
  // (el lector de texto de las fotos) no se baja al abrir la app.
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  define: { __DG_VERSION__: JSON.stringify(VERSION_DEL_BUILD) },
  // Que el link de seguimiento abra también en teléfonos viejos de clientes
  // (iPhone con iOS 12-13, Android con Chrome 70+).
  build: {
    target: ["es2018", "chrome70", "safari12", "firefox68", "edge79"],
    // Las librerías van en archivos aparte (18/12/2026). Cambian muy poco, así
    // que el celular las guarda y en cada versión nueva baja solo la app.
    rollupOptions: { output: { manualChunks: separarLibrerias } },
  },
});

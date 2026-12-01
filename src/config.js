const rawNegocio = String(import.meta.env?.VITE_NEGOCIO || "").trim();
const NEGOCIO = !rawNegocio || /almac[eé]n\s+quique/i.test(rawNegocio)
  ? "Despensa Quique"
  : rawNegocio;

// Configuración cargada 100% desde variables de entorno (.env)
export const CONFIG = {
  WHATSAPP_NUMBER: import.meta.env?.VITE_WHATSAPP_NUMBER || "",
  NEGOCIO,
  INSTAGRAM_URL: import.meta.env?.VITE_INSTAGRAM_URL || "https://instagram.com/almacen.quique",
  INSTAGRAM_HANDLE: import.meta.env?.VITE_INSTAGRAM_HANDLE || "@almacen.quique",
  CATALOGO_URL: import.meta.env?.VITE_CATALOGO_URL || "",
  SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL || "",
  SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY || "",

  MENSAJE_CONSULTA: "Hola {negocio}, quería hacerles una consulta sobre los productos. ¡Gracias!",
  MENSAJE_PEDIDO: {
    saludo: "Hola {negocio}, te dejo mi pedido:",
    pie: "Avisame cuando esté listo para pasar. ¡Gracias!"
  }
};

if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) {
  console.error("Configuración incompleta: Faltan las variables VITE_SUPABASE_URL y/o VITE_SUPABASE_ANON_KEY en tu entorno.");
}

if (typeof window !== 'undefined') {
  window.QUIQUE_CONFIG = CONFIG;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      if (import.meta.env?.DEV) {
        navigator.serviceWorker.getRegistrations()
          .then(regs => regs.forEach(reg => reg.unregister()))
          .catch(() => {});
      } else {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
    });
  }
}

/// <reference types="vite/client" />

/** Versión de `app/package.json`, inyectada por Vite en la compilación y en las pruebas. */
declare const __VERSION_APP__: string;

interface ImportMetaEnv {
  /** `demo` solo en el build demostración (`npm run build:demo`). */
  readonly VITE_MODO?: string;
  readonly VITE_SUPABASE_URL?: string;
  /** Clave pública `anon` de Supabase (nunca la `service_role`). */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

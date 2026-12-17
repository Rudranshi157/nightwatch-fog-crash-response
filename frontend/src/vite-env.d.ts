/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_OPERATOR_KEY?: string;
  readonly VITE_SIMULATOR_KEY?: string;
  readonly VITE_USE_MOCK?: string;
  readonly VITE_OPERATOR_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

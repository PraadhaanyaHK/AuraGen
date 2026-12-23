/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_AURAGEN_PERFORMANCE_DIAGNOSTICS?: string;
  readonly VITE_TELEMETRY_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

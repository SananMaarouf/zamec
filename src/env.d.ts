/// <reference types="astro/client" />

interface ImportMetaEnv {
  /**
   * Exact origin of the Sanity Studio that is allowed to frame this site in the
   * Theme preview. Unset = local loopback Studio origins only; a deployed site
   * stays inactive without it.
   */
  readonly PUBLIC_THEME_STUDIO_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
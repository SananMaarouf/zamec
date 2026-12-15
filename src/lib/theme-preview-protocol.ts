/**
 * Shared contract for the Studio ↔ site theme preview.
 *
 * The Studio opens a real published site page in an iframe with the
 * `__themePreview=1` marker. The site's preview bridge (`site-theme-preview.ts`)
 * is only active when it is embedded, sees that marker, and can identify an
 * explicit Studio origin. Both sides then exchange small postMessage payloads:
 *
 *   site → Studio   `theme-preview:ready`   (a page has loaded)
 *   site → Studio   `theme-preview:region`  (a region was picked)
 *   Studio → site   `theme-preview:ping`    (probe sent on every iframe load)
 *   Studio → site   `theme-preview:apply`   (palette + fixed light/dark mode)
 *   Studio → site   `theme-preview:interaction` (Browse or Pick colors)
 *
 * This module is framework-free and is imported by the Astro bundle, the
 * browser bridge, the Studio component and the tests. Keep it free of DOM and
 * React imports.
 */

import { THEME_TOKENS } from "./theme-tokens.ts";

export const THEME_PREVIEW_PROTOCOL_VERSION = 1;

/** Query parameter that opts a page into the preview-only behaviour. */
export const THEME_PREVIEW_QUERY_PARAM = "__themePreview";
export const THEME_PREVIEW_QUERY_VALUE = "1";

/**
 * The fixed palette mode is carried in the URL too, so the page can suppress
 * the stored light/dark preference before first paint. The authoritative mode
 * still arrives in `theme-preview:apply`.
 */
export const THEME_PREVIEW_MODE_QUERY_PARAM = "__themePreviewMode";

/**
 * sessionStorage marker written by the bridge only after a strict `apply`
 * handshake. The inline head script reads it before first paint on subsequent
 * intra-site navigations, so the query-fixed mode is never honoured in an
 * ordinary public/same-origin embed that merely appends the query.
 */
export const THEME_PREVIEW_HANDSHAKE_STORAGE_KEY = "__themePreviewHandshake";

export type ThemePreviewMode = "light" | "dark";
export type ThemePreviewInteraction = "browse" | "pick";

export type ThemePreviewTokenName = string;

/** Effective palette keyed by CSS token name (`background`, `card`, …). */
export type ThemePreviewPalette = Record<ThemePreviewTokenName, string>;

export interface ThemePreviewReadyMessage {
  type: "theme-preview:ready";
  version: typeof THEME_PREVIEW_PROTOCOL_VERSION;
  /** The page that just loaded, for diagnostics only. */
  url: string;
}

export interface ThemePreviewRegionMessage {
  type: "theme-preview:region";
  version: typeof THEME_PREVIEW_PROTOCOL_VERSION;
  regionId: string;
  label: string;
  /** Whitelisted token names that apply to this region. */
  tokens: string[];
}

export interface ThemePreviewApplyMessage {
  type: "theme-preview:apply";
  version: typeof THEME_PREVIEW_PROTOCOL_VERSION;
  mode: ThemePreviewMode;
  palette: ThemePreviewPalette;
}

export interface ThemePreviewInteractionMessage {
  type: "theme-preview:interaction";
  version: typeof THEME_PREVIEW_PROTOCOL_VERSION;
  interaction: ThemePreviewInteraction;
}

/**
 * Studio → site probe sent on every iframe `load`. The bridge answers with a
 * fresh ready, which closes the race between the iframe load event and the
 * bridge attaching its listener.
 */
export interface ThemePreviewPingMessage {
  type: "theme-preview:ping";
  version: typeof THEME_PREVIEW_PROTOCOL_VERSION;
}

export type SiteToStudioMessage =
  | ThemePreviewReadyMessage
  | ThemePreviewRegionMessage;

export type StudioToSiteMessage =
  | ThemePreviewApplyMessage
  | ThemePreviewInteractionMessage
  | ThemePreviewPingMessage;

/** Every token the site can render, keyed by CSS custom property name. */
export const THEME_TOKEN_NAMES: ReadonlySet<string> = new Set(
  THEME_TOKENS.map((token) => token.name),
);

const HEX_RE =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const MAX_URL_LENGTH = 2048;
const MAX_ID_LENGTH = 80;
const MAX_LABEL_LENGTH = 80;

/** True for a known CSS token name (`card-foreground`, `muted-2`, …). */
export function isThemeTokenName(value: unknown): value is string {
  return typeof value === "string" && THEME_TOKEN_NAMES.has(value);
}

/**
 * Normalize a CSS hex color the same way `src/lib/theme.ts` accepts it.
 * Returns lowercase `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`, or `null`.
 * Anything else — named colors, `var(...)`, `url(...)`, injection attempts — is
 * rejected.
 */
export function normalizePreviewHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!HEX_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

/**
 * Drop unknown tokens and invalid colors. Used when *building* outbound
 * payloads, so the site can never receive a token the CSS does not own.
 */
export function sanitizePalette(input: unknown): ThemePreviewPalette {
  const out: ThemePreviewPalette = {};
  if (!isRecord(input)) return out;
  for (const [name, value] of Object.entries(input)) {
    if (!isThemeTokenName(name)) continue;
    const hex = normalizePreviewHex(value);
    if (hex) out[name] = hex;
  }
  return out;
}

/**
 * Strict palette validation for messages coming *into* the site or Studio:
 * a single unknown key or malformed value rejects the whole message.
 */
function strictPalette(input: unknown): ThemePreviewPalette | null {
  if (!isRecord(input)) return null;
  const out: ThemePreviewPalette = {};
  for (const [name, value] of Object.entries(input)) {
    if (!isThemeTokenName(name)) return null;
    const hex = normalizePreviewHex(value);
    if (!hex) return null;
    out[name] = hex;
  }
  return Object.keys(out).length ? out : null;
}

/** Deduplicate and whitelist a region's token names. */
export function sanitizeTokenList(input: unknown): string[] {
  const values = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(/\s+/)
      : [];
  const out: string[] = [];
  for (const value of values) {
    if (isThemeTokenName(value) && !out.includes(value)) out.push(value);
  }
  return out;
}

export function isThemePreviewMode(value: unknown): value is ThemePreviewMode {
  return value === "light" || value === "dark";
}

export function isThemePreviewInteraction(
  value: unknown,
): value is ThemePreviewInteraction {
  return value === "browse" || value === "pick";
}

export function createReadyMessage(url: string): ThemePreviewReadyMessage {
  return {
    type: "theme-preview:ready",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    url: url.slice(0, MAX_URL_LENGTH),
  };
}

export function createRegionMessage(
  regionId: string,
  label: string,
  tokens: unknown,
): ThemePreviewRegionMessage | null {
  const cleanId = cleanString(regionId, MAX_ID_LENGTH);
  const cleanLabel = cleanString(label, MAX_LABEL_LENGTH);
  const cleanTokens = sanitizeTokenList(tokens);
  if (!cleanId || !cleanLabel || !cleanTokens.length) return null;
  return {
    type: "theme-preview:region",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    regionId: cleanId,
    label: cleanLabel,
    tokens: cleanTokens,
  };
}

export function createApplyMessage(
  mode: ThemePreviewMode,
  palette: ThemePreviewPalette,
): ThemePreviewApplyMessage {
  return {
    type: "theme-preview:apply",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    mode,
    palette: sanitizePalette(palette),
  };
}

export function createInteractionMessage(
  interaction: ThemePreviewInteraction,
): ThemePreviewInteractionMessage {
  return {
    type: "theme-preview:interaction",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    interaction,
  };
}

export function createPingMessage(): ThemePreviewPingMessage {
  return {
    type: "theme-preview:ping",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
  };
}

/** Strict parser for messages produced by the site bridge. */
export function parseSiteToStudioMessage(
  input: unknown,
): SiteToStudioMessage | null {
  if (!isRecord(input)) return null;
  if (input.version !== THEME_PREVIEW_PROTOCOL_VERSION) return null;

  if (input.type === "theme-preview:ready") {
    if (typeof input.url !== "string") return null;
    return createReadyMessage(input.url);
  }

  if (input.type === "theme-preview:region") {
    if (typeof input.regionId !== "string" || typeof input.label !== "string") {
      return null;
    }
    return createRegionMessage(input.regionId, input.label, input.tokens);
  }

  return null;
}

/** Strict parser for messages produced by the Studio preview dialog. */
export function parseStudioToSiteMessage(
  input: unknown,
): StudioToSiteMessage | null {
  if (!isRecord(input)) return null;
  if (input.version !== THEME_PREVIEW_PROTOCOL_VERSION) return null;

  if (input.type === "theme-preview:apply") {
    if (!isThemePreviewMode(input.mode)) return null;
    const palette = strictPalette(input.palette);
    if (!palette) return null;
    return {
      type: "theme-preview:apply",
      version: THEME_PREVIEW_PROTOCOL_VERSION,
      mode: input.mode,
      palette,
    };
  }

  if (input.type === "theme-preview:interaction") {
    if (!isThemePreviewInteraction(input.interaction)) return null;
    return {
      type: "theme-preview:interaction",
      version: THEME_PREVIEW_PROTOCOL_VERSION,
      interaction: input.interaction,
    };
  }

  if (input.type === "theme-preview:ping") {
    return createPingMessage();
  }

  return null;
}

/* ── URL helpers ──────────────────────────────────────────────────────────── */

export function isThemePreviewSearch(search: string): boolean {
  return (
    new URLSearchParams(search).get(THEME_PREVIEW_QUERY_PARAM) ===
    THEME_PREVIEW_QUERY_VALUE
  );
}

export function themePreviewModeFromSearch(
  search: string,
): ThemePreviewMode | null {
  const value = new URLSearchParams(search).get(THEME_PREVIEW_MODE_QUERY_PARAM);
  return isThemePreviewMode(value) ? value : null;
}

/** Copy an internal link and keep the preview marker + fixed mode on it. */
export function withThemePreviewParams(
  url: URL,
  mode: ThemePreviewMode,
): URL {
  const next = new URL(url.toString());
  next.searchParams.set(THEME_PREVIEW_QUERY_PARAM, THEME_PREVIEW_QUERY_VALUE);
  next.searchParams.set(THEME_PREVIEW_MODE_QUERY_PARAM, mode);
  return next;
}

/* ── Origin helpers ───────────────────────────────────────────────────────── */

const LOOPBACK_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
  "::1",
]);

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname);
}

const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function isBracketedIpv6Host(hostname: string): boolean {
  if (!hostname.startsWith("[") || !hostname.endsWith("]")) return false;
  const inner = hostname.slice(1, -1);
  return inner.length > 0 && inner.includes(":") && /^[0-9a-f:.]+$/i.test(inner);
}

function isPlainHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253) return false;
  return hostname.split(".").every((label) => HOST_LABEL_RE.test(label));
}

/**
 * The one strict validator used for both the built `_headers` CSP and the
 * browser bridge: a concrete HTTP(S) origin, never a wildcard. Credentials,
 * paths, query strings, hashes, unknown schemes, invalid hostnames and
 * non-loopback HTTP are all rejected. `https://*.example.com` does not pass.
 */
export function normalizeStudioOrigin(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;

  const { hostname } = url;
  if (!isPlainHostname(hostname) && !isBracketedIpv6Host(hostname)) return null;
  if (url.protocol === "http:" && !isLoopbackHostname(hostname)) return null;

  return url.origin;
}

/**
 * Build the CSP `frame-ancestors` origin list for the built `_headers`.
 *
 * The immediate parent is the Studio origin. Some hosts (notably the
 * `sanity.io` Dashboard) embed the Studio in turn, and CSP requires every
 * ancestor in the chain to be allowlisted, so an optional extra ancestor origin
 * may be configured. It is validated by the same strict origin rule and is
 * ignored (with `invalidAncestor`) unless the Studio origin is valid. The list
 * is deduplicated; a non-string/empty ancestor means "standalone Studio".
 */
export function resolveFrameAncestorOrigins(
  studioValue: unknown,
  ancestorValue: unknown,
): { origins: string[] | null; invalidAncestor: boolean } {
  const studio = normalizeStudioOrigin(studioValue);
  if (!studio) return { origins: null, invalidAncestor: false };

  if (ancestorValue === undefined || ancestorValue === null) {
    return { origins: [studio], invalidAncestor: false };
  }
  if (typeof ancestorValue === "string" && !ancestorValue.trim()) {
    return { origins: [studio], invalidAncestor: false };
  }

  const ancestor = normalizeStudioOrigin(ancestorValue);
  if (!ancestor) return { origins: [studio], invalidAncestor: true };
  return {
    origins: ancestor === studio ? [studio] : [studio, ancestor],
    invalidAncestor: false,
  };
}

/** Normalize the configured preview site URL (origin + optional base path). */
export function normalizePreviewSiteUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Loopback Studio origins. Deliberately the three standard host spellings on
 * the Studio dev port — not "any origin", and not "any loopback port".
 */
export const LOOPBACK_STUDIO_ORIGINS: readonly string[] = [
  "http://localhost:3333",
  "http://127.0.0.1:3333",
  "http://[::1]:3333",
];

/** Standard local Astro dev site for the Studio's loopback hostname. */
export function loopbackSiteUrl(hostname: string): string | null {
  if (!isLoopbackHostname(hostname)) return null;
  const host = hostname === "::1" ? "[::1]" : hostname;
  return `http://${host}:4321/`;
}
